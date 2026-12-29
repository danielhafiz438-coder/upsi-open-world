"""Convert raw Overpass JSON into compact local-metre world data for the browser app.

Input : data/osm/world.osm.json
Output: data/world/world.json  and  public/data/world/world.json

Projection (must match src/geospatial/projection.ts):
    x = (lon - LON0) * 111320 * cos(LAT0)   (metres, east +)
    z = -(lat - LAT0) * 110574              (metres, north is -z)
Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json, math, pathlib, sys, time
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "osm" / "world.osm.json"
OUT = ROOT / "data" / "world" / "world.json"
PUB = ROOT / "public" / "data" / "world" / "world.json"
LAT0, LON0 = 3.670, 101.498
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))

# Estimate parameters per building kind when OSM has no height/levels (clearly marked "estimated").
LEVEL_H = 3.4
KIND_LEVELS = {
    "university": 3, "college": 3, "school": 2, "kindergarten": 1, "research_institute": 3,
    "dormitory": 4, "hotel": 5, "residential": 2, "apartments": 4, "house": 1, "terrace": 2,
    "semi": 2, "detached": 2, "bungalow": 2, "retail": 2, "commercial": 3, "office": 4,
    "industrial": 2, "warehouse": 2, "factory": 2, "hospital": 5, "clinic": 2, " mosque": 1,
    "mosque": 2, "church": 2, "place_of_worship": 2, "surau": 1, "hall": 2, "civic": 3,
    "public": 3, "government": 4, "transportation": 1, "roof": 1, "service": 1, "yes": 2,
    "garage": 1, "garages": 1, "shed": 1, "carport": 1, "kiosk": 1, "toilets": 1, "stadium": 3,
    "sports_hall": 2, "pavilion": 1, "guardhouse": 1,
}
# Named landmark overrides live in data/overrides/landmarks.json and are merged by the app.

ROAD_WIDTH = {
    "motorway": 14.0, "trunk": 14.0, "primary": 13.0, "secondary": 10.0, "tertiary": 8.0,
    "unclassified": 6.5, "residential": 6.5, "living_street": 5.0, "service": 5.0,
    "track": 3.5, "pedestrian": 4.0, "footway": 2.5, "path": 2.0, "cycleway": 2.0,
    "steps": 1.8, "bridleway": 1.5, "primary_link": 7.0, "secondary_link": 6.0, "tertiary_link": 6.0,
    "motorway_link": 7.0, "trunk_link": 7.0, "bus_stop": 0, "construction": 0, "proposed": 0,
}
AREA_KINDS = {
    "forest": "forest", "wood": "forest", "scrub": "scrub", "grass": "grass", "grassland": "grass",
    "meadow": "grass", "park": "park", "garden": "park", "pitch": "pitch", "playground": "park",
    "farmland": "farmland", "orchard": "farmland", "plantation": "farmland", "residential": "residential",
    "commercial": "commercial", "industrial": "industrial", "education": "education",
    "university": "education", "school": "education", "religious": "religious", "cemetery": "cemetery",
    "recreation_ground": "park", "village_green": "grass", "basin": "water", "reservoir": "water",
    "water": "water", "wetland": "scrub", "military": "industrial", "retail": "commercial",
    "construction": "bare", "bare_rock": "bare", "sand": "bare", "quarry": "bare",
}


def proj(lat, lon):
    return [round((lon - LON0) * M_LON, 2), round(-(lat - LAT0) * M_LAT, 2)]


def polyline(geom):
    return [proj(p["lat"], p["lon"]) for p in geom if "lat" in p]


def close_ring(pts):
    if len(pts) >= 2 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts


def area_m2(ring):
    a = 0.0
    for i in range(len(ring)):
        x1, z1 = ring[i]
        x2, z2 = ring[(i + 1) % len(ring)]
        a += x1 * z2 - x2 * z1
    return abs(a) / 2.0


def centroid(ring):
    if not ring:
        return [0, 0]
    return [round(sum(p[0] for p in ring) / len(ring), 1), round(sum(p[1] for p in ring) / len(ring), 1)]


def norm_kind(tags):
    parts = ["building"]
    return (tags.get("building") or "yes").lower()


def estimate_levels(tags, ring_area):
    for key in ("building:levels",):
        try:
            return float(tags[key]), "osm:building:levels"
        except Exception:
            pass
    # fall back to footprint size heuristics, clearly flagged as estimated
    kind = (tags.get("building") or "yes").lower()
    base = KIND_LEVELS.get(kind, 2)
    if tags.get("amenity") == "university" or tags.get("office"):
        base = max(base, 3)
    if ring_area > 4000:
        base = max(base, 4)
    elif ring_area > 1500 and base < 3:
        base = 3
    return float(base), "estimated"


def relation_rings(rel):
    """Assemble outer rings from relation members' geometry (best effort)."""
    segs = []
    for m in rel.get("members", []):
        if m.get("type") == "way" and m.get("role") in ("outer", "") and m.get("geometry"):
            pts = polyline(m["geometry"])
            if len(pts) >= 2:
                segs.append(pts)
    rings, used = [], [False] * len(segs)
    for i, s in enumerate(segs):
        if used[i]:
            continue
        used[i] = True
        ring = list(s)
        changed = True
        while changed and ring[0] != ring[-1]:
            changed = False
            for j, t in enumerate(segs):
                if used[j]:
                    continue
                if t[0] == ring[-1]:
                    ring += t[1:]; used[j] = True; changed = True; break
                if t[-1] == ring[-1]:
                    ring += list(reversed(t))[1:]; used[j] = True; changed = True; break
        ring = close_ring(ring)
        if len(ring) >= 3:
            rings.append(ring)
    return rings


def main():
    doc = json.loads(SRC.read_text(encoding="utf-8"))
    els = doc["elements"]
    buildings, roads, areas, water, pois, bus_stops = [], [], [], [], [], []

    for e in els:
        t = e.get("tags", {})
        et = e.get("type")
        if et == "node":
            lat, lon = e.get("lat"), e.get("lon")
            if lat is None:
                continue
            x, z = proj(lat, lon)
            name = t.get("name")
            if t.get("highway") == "bus_stop":
                bus_stops.append({"id": e["id"], "name": name, "x": x, "z": z})
            if name:
                kind = (t.get("amenity") or t.get("tourism") or t.get("leisure") or t.get("shop")
                        or t.get("historic") or t.get("office") or t.get("place") or "poi")
                pois.append({"id": e["id"], "name": name, "kind": kind, "x": x, "z": z})
            continue

        if et == "way":
            geom = e.get("geometry") or []
            pts = polyline(geom)
            if len(pts) < 2:
                continue
            if "building" in t:
                ring = close_ring(pts)
                if len(ring) < 3:
                    continue
                a = area_m2(ring)
                if a < 4:
                    continue
                levels, src = estimate_levels(t, a)
                height = None
                for hk in ("height", "building:height"):
                    if hk in t:
                        try:
                            height = float(str(t[hk]).replace("m", "").strip())
                        except Exception:
                            pass
                b = {
                    "id": e["id"], "name": t.get("name"), "kind": norm_kind(t),
                    "amenity": t.get("amenity"), "tourism": t.get("tourism"),
                    "levels": levels, "height": round(height if height else levels * LEVEL_H, 1),
                    "heightSource": "osm:height" if height else src,
                    "area": round(a), "footprint": ring, "center": centroid(ring),
                }
                for k in ("building:material", "roof:shape", "building:colour", "roof:colour", "addr:street", "operator", "description"):
                    if k in t:
                        b[k] = t[k]
                buildings.append(b)
                continue

            hw = t.get("highway")
            if hw:
                if hw in ("bus_stop", "crossing", "traffic_signals", "elevator"):
                    if hw == "crossing":
                        pass
                    else:
                        continue
                cls = hw
                roads.append({
                    "id": e["id"], "cls": cls, "name": t.get("name"), "pts": pts,
                    "width": ROAD_WIDTH.get(cls, 6.0),
                    "oneway": t.get("oneway") in ("yes", "true", "1", "-1"),
                    "reverse": t.get("oneway") == "-1",
                    "bridge": t.get("bridge") in ("yes", "viaduct"),
                    "surface": t.get("surface"),
                    "lanes": t.get("lanes"),
                })
                continue

            # areas (closed ways)
            if pts[0] != pts[-1]:
                continue
            ring = close_ring(pts)
            if len(ring) < 3:
                continue
            mapped = None
            wtr = t.get("waterway")
            if wtr in ("riverbank", "dock", "river", "stream", "canal"):
                mapped = "water"
            if "natural" in t and t["natural"] in AREA_KINDS and t["natural"] in ("water", "wetland", "wood", "scrub", "sand", "bare_rock"):
                mapped = AREA_KINDS[t["natural"]]
            if "leisure" in t and t["leisure"] in AREA_KINDS:
                mapped = AREA_KINDS[t["leisure"]]
            if "landuse" in t and t["landuse"] in AREA_KINDS:
                mapped = AREA_KINDS[t["landuse"]]
            if "amenity" in t and t["amenity"] in ("university", "college", "school", "place_of_worship", "grave_yard"):
                mapped = AREA_KINDS.get(t["amenity"], mapped)
            if "tourism" in t and t["tourism"] in ("camp_site", "theme_park", "zoo", "attraction"):
                mapped = "park"
            if mapped is None:
                continue
            item = {"id": e["id"], "kind": mapped, "name": t.get("name"), "pts": ring}
            (water if mapped == "water" else areas).append(item)
            continue

        if et == "relation":
            mapped = None
            if "landuse" in t and t["landuse"] in AREA_KINDS:
                mapped = AREA_KINDS[t["landuse"]]
            if "natural" in t and t["natural"] in AREA_KINDS:
                mapped = AREA_KINDS[t["natural"]]
            if "leisure" in t and t["leisure"] in AREA_KINDS:
                mapped = AREA_KINDS[t["leisure"]]
            if "amenity" in t and t["amenity"] in ("university", "college", "school"):
                mapped = "education"
            if mapped is None:
                continue
            for idx, ring in enumerate(relation_rings(e)):
                item = {"id": e["id"] * 100 + idx, "kind": mapped, "name": t.get("name"), "pts": ring}
                (water if mapped == "water" else areas).append(item)

    # dedupe areas by rounded ring key
    seen = set()
    dedup = []
    for a in areas:
        key = (a["kind"], a["pts"][0][0], a["pts"][0][1], len(a["pts"]), round(area_m2(a["pts"])))
        if key in seen:
            continue
        seen.add(key)
        a["area"] = round(area_m2(a["pts"]))
        dedup.append(a)

    world = {
        "meta": {
            "name": "UPSI Open World", "projection": "local-equirectangular", "lat0": LAT0, "lon0": LON0,
            "mPerDegLat": M_LAT, "mPerDegLon": round(M_LON, 2), "units": "metres",
            "boundsLat": [3.670, 3.736], "boundsLon": [101.498, 101.552],
            "source": "OpenStreetMap contributors", "license": "ODbL-1.0",
            "fetchedAt": doc.get("_meta", {}).get("fetched_at"),
            "builtAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "counts": {"buildings": len(buildings), "roads": len(roads), "areas": len(dedup), "water": len(water), "pois": len(pois), "busStops": len(bus_stops)},
        },
        "buildings": buildings, "roads": roads, "areas": dedup, "water": water, "pois": pois, "busStops": bus_stops,
    }
    for out in (OUT, PUB):
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(world, separators=(",", ":")), encoding="utf-8")
    print("world:", world["meta"]["counts"], "size_kb", OUT.stat().st_size // 1024)


if __name__ == "__main__":
    main()
