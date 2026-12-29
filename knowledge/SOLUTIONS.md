# SOLUTIONS — proven approaches in this repo

## S1 — OSM → local-metre world in one pass
`scripts/build_world.py` converts the Overpass JSON into `{buildings, roads, areas, water, pois, busStops}` in metres using the shared constants (lat0 3.670, lon0 101.498). Keep every consumer on those constants; `tests/unit/geospatial-weather.test.ts` guards the round-trip.

## S2 — Building geometry without per-building draw calls
`src/world/buildings.ts` accumulates geometry into material buckets (`wall:<style>`, `roof:flat|tile`, `detail`) and emits one merged mesh per bucket. 701 buildings ≈ 9 draw calls, ~45k triangles. Landmark overrides only change parameters, never the bucket structure.

## S3 — Terrain LOD with no cracks
Each 512 m tile carries three prebuilt geometries (64/24/8 segments) and swaps by distance (420 m / 1300 m). UVs are world-normalised so the 2048² ground map drapes identically at every LOD.

## S4 — Collision without a physics engine
`world.resolveCollision(x, z, r)` indexes footprints in a 96 m grid and pushes the circle out of the polygon (≤3 passes). Interiors use AABB push-out per floor. Vehicles use radius 1.9 m and reverse a little on impact.

## S5 — Deterministic weather cache handling
`fetchLiveWeather()` returns `{state, live, note}`; on failure it returns the cached state with `stale = age > 15 min` and a note that always contains "cached". Unit-tested with injected `fetch`.

## S6 — Content-hash-free service worker, safe updates
`public/sw.js` caches navigation responses network-first and static assets cache-first, same-origin only, and deletes old `upsi-shell-*` caches on activate. The offline pack lives in a separate cache (`upsi-world-pack-v1`) so clearing it never breaks the app shell.

## S7 — Headless WebGL verification on a machine without a GPU
Chromium flags `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` give a working WebGL 2 context, letting E2E exercise the full render path (11–14 FPS software — recorded as a lower bound, not a benchmark).

## S8 — Screenshot evidence without a vision model
`scripts/analyze_screenshots.py` computes mean luminance, contrast (sd) and near-black fraction per screenshot; combined with DOM/geometry assertions this detects black frames, missing UI and night/day mistakes deterministically.
