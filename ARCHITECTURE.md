# UPSI Open World — Architecture

## 1. Shape of the system

```
scripts/  (offline Python preprocessing)        src/  (browser app, TypeScript, Vite)
  fetch_osm.py   Overpass -> data/osm            main.ts      boot, wiring, UI actions
  fetch_dem.py   Terrarium -> heightgrid.f32     engine/      WebGLRenderer, loop, adaptive quality, diagnostics
  build_world.py OSM -> local-metre world.json   geospatial/  projection, terrain (DEM sampler + tiles), geom helpers
  build_landmarks.py override validation/copy    world/       world loader, buildings, roads, ground map, vegetation,
  serve.mjs      local static server                          street lights, interior, procedural textures
```

Data flows one way at build time: `data/osm/world.osm.json` → `world.json` (metres) → browser. Source data, overrides and generated meshes stay separate: `data/overrides/landmarks.json` is merged at runtime, so correcting a building never needs regenerating the world.

## 2. Coordinate system

- Projection: local equirectangular anchored at **lat0 = 3.670, lon0 = 101.498** (south-west corner of the world).
  `x = (lon − lon0) · 111320 · cos(lat0)` (east), `z = −(lat − lat0) · 110574` (south), `y` = Metres above sea level from the DEM.
- World extent: 0 … 5998.95 m east, −7297.88 … 0 m south (6.0 × 7.3 km). Units are metres everywhere in the simulation.
- The same constants live in `src/geospatial/projection.ts` and `scripts/build_world.py` (`LAT0, LON0`) and are unit-tested for round-trip accuracy.
- The world is small enough (≈7 km) that 32-bit float positions stay stable without a floating origin; the camera near plane is 0.4 m and far 42 km, with the sky dome scaled 30 km and re-centred on the camera.
- Terrain heights come from the Terrarium elevation grid (`data/terrain/heightgrid.f32`, z14, 768×1024, ≈8.2 m/px, 28–746 m). `Terrain.sample()` is bilinear in Web-Mercator pixel space.

## 3. Rendering and geometry

- **Three.js r188**, WebGL 2, ACES tone mapping, PCF soft shadows (single directional sun), no post-processing chain (deliberately: integrated-GPU budget).
- **Terrain**: 512 m tiles, 3 LOD levels (64 / 24 / 8 segments) switched by camera distance (420 m / 1300 m). A painted 2048² ground map (land use, water, roads, building pads) drapes the terrain as its colour map so distant ground stays coherent without extra geometry.
- **Buildings**: 701 OSM footprints → extruded walls with per-style facade textures and vertex colours; roof choices (flat + parapet, gable, hip, dome + drum), canopies with columns, balconies, minarets. All geometry for a material bucket is merged into one mesh (≈6 wall styles + 2 roof buckets + detail = ~9 draw calls for the whole campus). Landmark overrides (`data/overrides/landmarks.json`) supply storey counts, roof type, style, feature flags, colours, confidence and notes.
- **Roads**: drivable ways become terrain-conforming ribbon meshes (merged into one mesh), dashed centre lines for primary/secondary/tertiary in a second mesh; footways are narrower lighter ribbons.
- **Vegetation**: one InstancedMesh for trunks, one for canopies (≈3,400 instances) sampled deterministically inside vegetated OSM areas plus street trees.
- **Street lights**: instanced poles/arms/heads + additive ground glow quads, driven by the night factor.
- **Interior**: Perpustakaan Tuanku Bainun is generated at an isolated origin (x = 12 km) — 5 floors, ramp stairwell, atrium balustrade, shelving with vertex-coloured book spines, reading tables, labels, 4 point lights. It is created lazily on first entry and disposed with the rest of the scene at unload.

## 4. Simulation

- **Modes** (`src/modes/controller.ts`): `earth` (damped orbit camera, picking, double-click to walk), `walk` (first/third person, gravity, jump, crouch, building + terrain collision, ramp stairs indoors), `drive` (kinematic bicycle model, left-hand lane convention, building collision, chase or hood camera), `fly`, `drone` (damped hover), `cinematic` (keyframe recording + smooth playback).
- **Collision**: building footprints are polygon colliders in a 96 m hash grid; circle-vs-polygon push-out resolves penetration in ≤3 passes. Vehicles use radius 1.9 m, walkers 0.42 m. Interior collisions are AABBs per floor.
- **Traffic/pedestrians**: pooled agents assigned to random real road polylines within 380–450 m of the viewer, moving in the left-hand lane, re-targeted every 3 s, density modulated by local time of day. Explicitly a simulation.
- **Navigation**: `RoadGraph` snaps waypoints to 0.5 m and builds 10,209 nodes / 11,217 directed edges; A* with a binary heap, separate walk/drive adjacency (drive excludes footways/paths/steps and honours oneway).
- **Environment**: solar position and sunrise/sunset from NOAA equations; lunar position/phase from a low-precision series; three.js `Sky` for the atmosphere; custom fbm cloud shell; rain streaks as LineSegments; exponential fog; emissive window map on facades; wetness drifts toward the rain target and dries slowly; lightning flashes from a point light.
- **Weather**: Open-Meteo current conditions mapped from WMO codes into cloud/rain/fog/thunder parameters; cached in localStorage with `fetchedAt`; stale/offline data is always labelled `cached` in the UI and in `WeatherState`.

## 5. UI

Vanilla TypeScript DOM (no framework) with a hand-written design system in `src/ui/styles.css` (dark neutral palette, one accent `#5cc8f0`, Inter, 10 px radii, safe-area insets, reduced-motion media query, focus-visible outlines, responsive breakpoints at 980/720 px). `UIState` is pushed every frame; text and minimap redraw are throttled (180 ms / 90 ms). Minimap base is pre-rendered once to a 768² canvas. English/Malay strings live in `src/ui/i18n.ts`.

## 6. Offline and storage

- Service worker (`public/sw.js`): app-shell precache, network-first navigation with cache fallback, cache-first static assets, same-origin only (weather API excluded).
- Settings → Offline caches the world pack (`world.json`, `heightgrid.f32/json`, `landmarks.json`, shell assets) in Cache Storage and requests persistent storage.
- Sessions are stored in IndexedDB (`upsi-openworld/sessions`) and can be exported as JSON; preferences live in localStorage.
- `scripts/serve.mjs` supports HTTP Range headers and correct MIME types, binds 127.0.0.1 by default, `--lan` binds 0.0.0.0 for private-network phone testing (documented as private-only).

## 7. Performance strategy

- Merged static geometry (few draw calls), instancing for vegetation and lamps, terrain LOD, simulation pooling, no post-processing, single directional shadow map re-centred on the camera.
- Adaptive internal resolution: 0.9 s cooldown, EMA frame time, drops 12 % when > 30 ms twice, recovers 8 % after 6 fast checks, clamped 0.55–1.0.
- Presets: low (no shadows, 0.8 PR), medium (1024 shadow, 1.0), high (2048, 1.5), ultra (2048, 2.0); `auto` picks from pointer type, hardwareConcurrency, deviceMemory and the unmasked GPU string.
- Diagnostics overlay (`?dev=1` or Ctrl+Shift+D): FPS, frame time, p95, draw calls, triangles, JS heap, GPU string, render resolution, adaptive scale.

## 8. What was intentionally not built, and why

- **Rapier physics** — the product needs ground following, building collision and a vehicle; a 250-line analytical resolver covers these without a WASM dependency (ponytail rule: ten lines beat a package). Toggle available in Settings → Simulation.
- **Cesium/MapLibre/OSM2World/streets-gl** — the directive fixes Three.js as the primary engine; custom OSM-to-mesh generation is ~600 lines and keeps geometry budget under our control.
- **Campus bus lines** — no official route or stop-pattern dataset was found; bus-stop positions from OSM are shown, but no routes/schedules are invented.
- **Photoreal exterior textures / 360 panoramas** — no licensed imagery was available and the 360vr.my tour is a client-rendered shell; facade textures are procedural and documented as such.
