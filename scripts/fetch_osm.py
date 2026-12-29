"""Fetch UPSI-area OpenStreetMap features via Overpass into data/osm/world.osm.json.

Usage: python scripts/fetch_osm.py [mirror_url]
Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json, sys, time, urllib.request, urllib.parse, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "osm" / "world.osm.json"
MIRRORS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
# World extent: main campus (Tanjong Malim), Proton City campus, corridor, surroundings.
BBOX = (3.670, 101.498, 3.736, 101.552)  # south, west, north, east

QUERY = """[out:json][timeout:180];
(
  way["building"]({b});
  relation["building"]({b});
  way["highway"]({b});
  way["landuse"]({b});
  relation["landuse"]({b});
  way["natural"]({b});
  relation["natural"]({b});
  way["leisure"]({b});
  relation["leisure"]({b});
  way["waterway"]({b});
  relation["waterway"]({b});
  way["railway"]({b});
  relation["amenity"="university"]({b});
  way["amenity"="university"]({b});
  node["amenity"]({b});
  node["tourism"]({b});
  node["place"]({b});
  node["highway"="bus_stop"]({b});
  node["barrier"]({b});
  relation["tourism"]({b});
);
out geom tags;
"""


def fetch(query):
    data = urllib.parse.urlencode({"data": query}).encode()
    last = None
    for url in MIRRORS:
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": "UPSI-OpenWorld-local-dev/1.0"})
            with urllib.request.urlopen(req, timeout=200) as r:
                body = r.read().decode("utf-8")
            doc = json.loads(body)
            if "elements" in doc:
                return doc
            last = body[:300]
        except Exception as e:  # try next mirror
            last = repr(e)
            print("mirror failed:", url, last, file=sys.stderr)
            time.sleep(2)
    raise SystemExit("all overpass mirrors failed: %s" % last)


def main():
    b = ",".join(str(v) for v in BBOX)
    doc = fetch(QUERY.format(b=b))
    doc["_meta"] = {"source": "OpenStreetMap via Overpass API", "license": "ODbL-1.0",
                    "bbox": BBOX, "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc), encoding="utf-8")
    els = doc["elements"]
    print("saved", OUT, "elements", len(els), "size_kb", OUT.stat().st_size // 1024)


if __name__ == "__main__":
    main()
