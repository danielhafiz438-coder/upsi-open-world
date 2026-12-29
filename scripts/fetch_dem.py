"""Download Terrarium elevation tiles (AWS Open Data elevation-tiles-prod, public domain-ish
Mapzen/Terrarium format) and merge into a local float32 height grid.

Outputs:
  data/terrain/tiles/z14/<x>/<y>.png   raw tiles (cached)
  data/terrain/heightgrid.f32          row-major float32 metres, north row first
  data/terrain/heightgrid.json         grid metadata + stats

Run: python scripts/fetch_dem.py
"""
import json, math, pathlib, sys, time, urllib.request
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "terrain"
TILE_DIR = OUT_DIR / "tiles" / "z14"
Z = 14
# Must match src/geospatial/projection.ts WORLD bounds.
LAT_MIN, LAT_MAX = 3.670, 3.736
LON_MIN, LON_MAX = 101.498, 101.552
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"


def lon_to_tx(lon, z=Z):
    return (lon + 180.0) / 360.0 * (2 ** z)


def lat_to_ty(lat, z=Z):
    r = math.radians(lat)
    return (1.0 - math.asinh(math.tan(r)) / math.pi) / 2.0 * (2 ** z)


def tx_to_lon(x, z=Z):
    return x / (2 ** z) * 360.0 - 180.0


def ty_to_lat(y, z=Z):
    n = math.pi - 2.0 * math.pi * y / (2 ** z)
    return math.degrees(math.atan(math.sinh(n)))


def download(z, x, y):
    p = TILE_DIR / str(x) / f"{y}.png"
    if p.exists() and p.stat().st_size > 500:
        return p
    p.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(4):
        try:
            req = urllib.request.Request(URL.format(z=z, x=x, y=y), headers={"User-Agent": "UPSI-OpenWorld-local-dev/1.0"})
            with urllib.request.urlopen(req, timeout=40) as r:
                p.write_bytes(r.read())
            return p
        except Exception as e:
            print("retry", z, x, y, e, file=sys.stderr)
            time.sleep(1.5 * (attempt + 1))
    raise SystemExit(f"failed to download tile {z}/{x}/{y}")


def main():
    tx0, tx1 = int(lon_to_tx(LON_MIN)), int(lon_to_tx(LON_MAX))
    ty0, ty1 = int(lat_to_ty(LAT_MAX)), int(lat_to_ty(LAT_MIN))
    tiles_x, tiles_y = tx1 - tx0 + 1, ty1 - ty0 + 1
    print(f"tiles z{Z}: x {tx0}..{tx1} ({tiles_x}), y {ty0}..{ty1} ({tiles_y})")
    w, h = tiles_x * 256, tiles_y * 256
    grid = [0.0] * (w * h)
    for j, ty in enumerate(range(ty0, ty1 + 1)):
        for i, tx in enumerate(range(tx0, tx1 + 1)):
            p = download(Z, tx, ty)
            img = Image.open(p).convert("RGB")
            px = img.load()
            for yy in range(256):
                row = (j * 256 + yy) * w + i * 256
                for xx in range(256):
                    r, g, b = px[xx, yy]
                    grid[row + xx] = (r * 256.0 + g + b / 256.0) - 32768.0
        print("row", j + 1, "/", tiles_y)

    # Grid geographic bounds = full tile coverage, north row first.
    north = ty_to_lat(ty0, Z)
    south = ty_to_lat(ty1 + 1, Z)
    west = tx_to_lon(tx0, Z)
    east = tx_to_lon(tx1 + 1, Z)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    import struct
    (OUT_DIR / "heightgrid.f32").write_bytes(struct.pack("<%df" % len(grid), *grid))
    meta = {"source": "AWS Open Data elevation-tiles-prod (Terrarium, Mapzen/Amazon)", "license": "Public domain / Mapzen Terrain Tiles (attribution requested)",
            "zoom": Z, "width": w, "height": h, "north": north, "south": south, "west": west, "east": east,
            "encoding": "float32 metres, row-major, north row first, Web-Mercator pixel rows",
            "min": min(grid), "max": max(grid),
            "accuracy_note": "Terrarium tiles are ~30-90 m source DEM resampled to ~9 m/px; not survey grade."}
    (OUT_DIR / "heightgrid.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print("height grid", w, "x", h, "min", meta["min"], "max", meta["max"])


if __name__ == "__main__":
    main()
