# Repository audit (§25 GitHub resource registry)

Checked 2026-12-29T21:37:35+00:00 via GitHub API.

**63 repositories** — 6 CORE, 3 OPTIONAL, 36 REJECTED, 18 REFERENCE. Audited: 63, errors: 0.

| Repository | Section | Stars | License | Archived | Last push | Decision | Reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [mrdoob/three.js](https://github.com/mrdoob/three.js) | Rendering | 123358 | MIT | no | 2026-12-29 | **CORE** | Primary WebGL engine (three 0.188.0) for terrain, buildings, sky, all modes. |
| [whidrubeld/three-map-terrain](https://github.com/whidrubeld/three-map-terrain) | Rendering | 34 | MIT | no | 2026-12-08 | **REJECTED** | Single heightmap plane; our world is DEM mesh tiles with 3-level LOD from real Terrarium data. |
| [tordanik/OSM2World](https://github.com/tordanik/OSM2World) | Rendering | 916 | MIT | no | 2026-12-23 | **REFERENCE** | Java desktop OSM->3D reference for roof/facade rules; our pipeline is browser/TS and offline Python. |
| [YusufEminoglu/osm_3d_model](https://github.com/YusufEminoglu/osm_3d_model) | Rendering | 13 | MIT | no | 2026-11-15 | **REJECTED** | Small Python demo; scripts/build_world.py covers extrusion, roofs, areas, roads with ODbL data. |
| [StrandedKitty/streets-gl](https://github.com/StrandedKitty/streets-gl) | Rendering | 1147 | MIT | no | 2025-08-21 | **REFERENCE** | Browser OSM vector-tile renderer reference; requires external tile servers (offline conflicts). |
| [tentone/geo-three](https://github.com/tentone/geo-three) | Rendering | 967 | MIT | no | 2026-04-05 | **REJECTED** | Quadtree map tiles need online tile servers; our world is a fixed 6x7.3 km local dataset. |
| [NASA-AMMOS/3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS) | Rendering | 2603 | Apache-2.0 | no | 2026-12-15 | **REJECTED** | No 3D Tiles dataset available; not applicable to vector OSM + DEM. |
| [mapbox/martini](https://github.com/mapbox/martini) | Rendering | 665 | ISC | no | 2026-06-24 | **REJECTED** | RTIN heightmap mesh encoder; we build DEM tiles server-side in Python and ship binary grid. |
| [geotiffjs/geotiff.js](https://github.com/geotiffjs/geotiff.js) | Rendering | 1065 | MIT | no | 2026-12-22 | **REJECTED** | Terrarium PNG tiles are decoded offline to a float grid; no GeoTIFF in pipeline. |
| [tyrasd/osmtogeojson](https://github.com/tyrasd/osmtogeojson) | Geospatial | 750 | MIT | no | 2026-04-23 | **REJECTED** | Python build_world.py already converts Overpass JSON to local-metre GeoJSON-like structures. |
| [proj4js/proj4js](https://github.com/proj4js/proj4js) | Geospatial | 2250 | NOASSERTION | no | 2026-12-26 | **REJECTED** | Single local equirectangular projection (lat0 3.670, lon0 101.498) round-trip tested; no datum transforms. |
| [Turfjs/turf](https://github.com/Turfjs/turf) | Geospatial | 10600 | MIT | no | 2026-12-28 | **REJECTED** | Area/centroid/point-in-polygon/bookkeeping done by src/geospatial/geom.ts (~120 lines) with unit tests. |
| [mapbox/earcut](https://github.com/mapbox/earcut) | Geospatial | 2654 | ISC | no | 2026-12-22 | **REJECTED** | three.js ShapeUtils.triangulateShape already used for every footprint; duplicate responsibility. |
| [gkjohnson/three-geojson](https://github.com/gkjohnson/three-geojson) | Geospatial | 241 | MIT | no | 2026-09-30 | **REJECTED** | Runtime OSM/GeoJSON loader not needed; world.json is pre-processed. |
| [mourner/flatbush](https://github.com/mourner/flatbush) | Geospatial | 1633 | ISC | no | 2026-12-28 | **REJECTED** | Coarse 96 m hash grid is enough for 701 footprints; no measured hot spot needing a faster index. |
| [charmlinn/blueprint3d-modern](https://github.com/charmlinn/blueprint3d-modern) | Interiors | 166 | MIT | no | 2026-05-22 | **REFERENCE** | JS floorplan editor concepts for I2 interior; our interior is generated in three from a facility list. |
| [jttdev/open3dFloorplan](https://github.com/jttdev/open3dFloorplan) | Interiors | 1 | MIT | no | 2026-07-20 | **REFERENCE** | Floorplan-from-image reference; no licensed floorplan imagery available. |
| [gkjohnson/three-bvh-csg](https://github.com/gkjohnson/three-bvh-csg) | Interiors | 974 | MIT | no | 2026-11-24 | **REJECTED** | No CSG operations needed; interior shapes are boxes/planes. |
| [mistic100/Photo-Sphere-Viewer](https://github.com/mistic100/Photo-Sphere-Viewer) | Interiors | 2432 | MIT | no | 2026-12-26 | **REJECTED** | No lawful panorama imagery available (360vr.my is a client shell). |
| [dimforge/rapier](https://github.com/dimforge/rapier) | Physics | 6630 | Apache-2.0 | no | 2026-11-01 | **OPTIONAL** | Not adopted: analytical terrain + polygon collision + kinematic vehicle cover requirements; WASM size ~1 MB. Toggle in Settings; revisit if ragdolls/rigid bodies are needed. |
| [gkjohnson/three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | Physics | 3689 | MIT | no | 2026-12-16 | **REJECTED** | Building picking uses footprint polygon tests; no mesh raycast hot spot. |
| [yomotsu/camera-controls](https://github.com/yomotsu/camera-controls) | Camera | 2490 | MIT | no | 2026-10-21 | **REJECTED** | Earth orbit is ~60 lines of damped spherical coordinates in the controller; camera-controls would duplicate it. |
| [isaac-mason/recast-navigation-js](https://github.com/isaac-mason/recast-navigation-js) | Navigation | 469 | MIT | no | 2026-10-30 | **REJECTED** | Directive URL 404s; repo now isaac-mason/recast-navigation-js (MIT). Vehicles follow the OSM road graph; no navmesh needed. |
| [swift502/Sketchbook](https://github.com/swift502/Sketchbook) | Reference | 1759 | MIT | yes | 2024-10-10 | **REFERENCE** | WebGL open-world reference (driving controls, third-person camera ideas); TS/three stack differs. |
| [anvaka/ngraph.path](https://github.com/anvaka/ngraph.path) | Navigation | 3135 | MIT | no | 2026-07-27 | **REJECTED** | src/navigation/graph.ts implements A* with a binary heap and a 10k-node unit-tested graph. |
| [Project-OSRM/osrm-backend](https://github.com/Project-OSRM/osrm-backend) | Navigation | 8332 | BSD-2-Clause | no | 2026-12-25 | **REJECTED** | C++ server; overkill for a 6 km local graph routed in the browser. |
| [eclipse-sumo/sumo](https://github.com/eclipse-sumo/sumo) | Traffic | 4357 | EPL-2.0 | no | 2026-12-28 | **REFERENCE** | Directive: prefer lightweight internal traffic simulation; spawn schedule/flow ideas only. |
| [iwaszm/Traffic-Scenario-Builder](https://github.com/iwaszm/Traffic-Scenario-Builder) | Traffic | 0 | ? | no | 2026-02-08 | **REJECTED** | UNITY tool; not usable in browser. |
| [webtrackerxy/3d-city-million-cars](https://github.com/webtrackerxy/3d-city-million-cars) | Traffic | 5 | ? | no | 2026-09-21 | **REFERENCE** | Instanced traffic scaling ideas; our pooled agents use 14 cars + 26 pedestrians on real OSM lanes. |
| [dgreenheck/ez-tree](https://github.com/dgreenheck/ez-tree) | Vegetation | 1909 | MIT | no | 2026-07-16 | **OPTIONAL** | Not adopted: procedural tree meshes are heavy per instance; current instanced low-poly canopy is far cheaper. Revisit for hero trees. |
| [yomotsu/vegetation](https://github.com/yomotsu/vegetation) | Vegetation | 1 | MIT | no | 2026-12-01 | **REJECTED** | WebGL2 instancing wrapper duplicates our own InstancedMesh code. |
| [takram-design-engineering/three-geospatial](https://github.com/takram-design-engineering/three-geospatial) | Atmosphere | 1882 | MIT | no | 2026-05-27 | **REFERENCE** | Atmospheric scattering reference; three Sky + mie/rayleigh tuning already implemented. |
| [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | Post-processing | 3243 | Zlib | no | 2026-12-29 | **REJECTED** | npm install ERESOLVE: latest 6.39.6 peers three >=0.168.0 <0.188.0 vs pinned three 0.188.0; incompatible, not forced. |
| [open-meteo/open-meteo](https://github.com/open-meteo/open-meteo) | Weather | 6901 | AGPL-3.0 | no | 2026-12-28 | **REFERENCE** | Self-hosting the API needs Docker+model data; we call the public API (Terms: free, attribution). |
| [mourner/suncalc](https://github.com/mourner/suncalc) | Astronomy | 3533 | BSD-2-Clause | no | 2026-12-29 | **CORE** | ADOPTED runtime v2.1.4 in src/environment/astronomy.ts (sun/moon position, rise/set, phase); 8 unit tests pass. |
| [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer) | Optimization | 9768 | MIT | no | 2026-12-29 | **REJECTED** | Geometry is procedural and merged to ~9 draw calls; no imported high-poly assets to compress. |
| [donmccurdy/glTF-Transform](https://github.com/donmccurdy/glTF-Transform) | Optimization | 2254 | MIT | no | 2026-12-29 | **REJECTED** | No glTF assets in project. |
| [BinomialLLC/basis_universal](https://github.com/BinomialLLC/basis_universal) | Optimization | 3187 | Apache-2.0 | no | 2026-12-24 | **REJECTED** | Procedural canvas textures; no KTX2 pipeline. |
| [pmndrs/detect-gpu](https://github.com/pmndrs/detect-gpu) | Optimization | 1235 | MIT | no | 2026-12-27 | **CORE** | ADOPTED runtime v5.0.70 in src/engine/engine.ts; benchmarks served locally under public/detect-gpu/benchmarks. |
| [RenaudRohlinger/stats-gl](https://github.com/RenaudRohlinger/stats-gl) | Optimization | 292 | ? | no | 2026-07-10 | **REJECTED** | Diagnostics overlay already reports FPS/frame p95/draw calls/triangles/heap/GPU. |
| [GoogleChromeLabs/comlink](https://github.com/GoogleChromeLabs/comlink) | Optimization | 12824 | Apache-2.0 | no | 2026-12-12 | **REJECTED** | No web-worker heavy computation currently; world build is offline. |
| [yoannmoinet/nipplejs](https://github.com/yoannmoinet/nipplejs) | Touch | 1954 | MIT | no | 2026-05-26 | **REJECTED** | Custom joystick (~60 lines) handles pointerdown/move/up + touch capture; tested in E2E. |
| [pmndrs/use-gesture](https://github.com/pmndrs/use-gesture) | Touch | 9638 | MIT | no | 2024-07-15 | **REJECTED** | React-oriented; UI is vanilla TS DOM. |
| [ThFrAng/Three.js-PointerLockControls-mobile](https://github.com/ThFrAng/Three.js-PointerLockControls-mobile) | Touch | 2 | ? | no | 2026-06-02 | **REJECTED** | Pointer lock + drag look already in src/input/input.ts for desktop and touch. |
| [sparkjsdev/spark](https://github.com/sparkjsdev/spark) | Touch | 4242 | MIT | no | 2026-12-25 | **REJECTED** | Gaussian splat renderer not needed; no splat data. |
| [vite-pwa/vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) | Offline | 4337 | MIT | no | 2026-12-12 | **REJECTED** | Hand-written sw.js (1.8 kB) verified in E2E: shell precache, offline pack, same-origin only. |
| [GoogleChrome/workbox](https://github.com/GoogleChrome/workbox) | Offline | 13096 | MIT | no | 2026-12-24 | **REJECTED** | Workbox runtime not needed for the small shell; avoids extra runtime dependency. |
| [dexie/Dexie.js](https://github.com/dexie/Dexie.js) | Storage | 14729 | Apache-2.0 | no | 2026-12-25 | **REJECTED** | IndexedDB wrapper in src/storage/storage.ts (~60 lines) covers saves/list/delete/estimate. |
| [jakearchibald/idb](https://github.com/jakearchibald/idb) | Storage | 7460 | ISC | no | 2026-10-06 | **REJECTED** | Same as Dexie: no need for a wrapper at this size. |
| [101arrowz/fflate](https://github.com/101arrowz/fflate) | Storage | 3159 | MIT | no | 2026-12-07 | **REJECTED** | No compression needed; saves are small JSON. |
| [microsoft/playwright](https://github.com/microsoft/playwright) | Testing | 103820 | Apache-2.0 | no | 2026-12-29 | **CORE** | E2E verification of 23 checks across 5 viewports (dev dependency). |
| [vitest-dev/vitest](https://github.com/vitest-dev/vitest) | Testing | 17693 | MIT | no | 2026-12-29 | **CORE** | Unit tests for astronomy, navigation, projection, weather (dev dependency). |
| [dequelabs/axe-core](https://github.com/dequelabs/axe-core) | Testing | 8099 | MPL-2.0 | no | 2026-12-24 | **CORE** | ADOPTED dev v4.14.1 in tests/e2e/a11y.mjs; 0 WCAG 2.1 AA + best-practice violations in main and settings views. |
| [GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse) | Testing | 31459 | Apache-2.0 | no | 2026-12-29 | **OPTIONAL** | Not adopted: needs a full Chrome trace run per build; Playwright perf timings + diagnostics cover our loop. Revisit before public release. |
| [chrislaupama/threejs-game-studio](https://github.com/chrislaupama/threejs-game-studio) | Reference | 9 | MIT | no | 2026-07-17 | **REFERENCE** | Open-world structure ideas (mode manager, terrain loop); not copied. |
| [nicksonthc/ghibli-threejs](https://github.com/nicksonthc/ghibli-threejs) | Reference | 10 | MIT | no | 2026-12-06 | **REFERENCE** | Atmosphere/toon reference only; art direction not imitated. |
| [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model) | Methodology | 28662 | Apache-2.0 | no | 2026-12-29 | **REFERENCE** | Goldfish independent-review checklist applied in docs/REVIEWS.md (run as self-review; fresh-context worker unavailable). |
| [obra/superpowers](https://github.com/obra/superpowers) | Methodology | 345552 | MIT | no | 2026-12-25 | **REFERENCE** | Workflow applied via the installed skill: spec, task graph, TDD, verification. |
| [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | Methodology | 221811 | MIT | no | 2026-12-14 | **REFERENCE** | Lazy-senior rule applied; this registry records every rejection reason. |
| [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) | Methodology | 129439 | Apache-2.0 | no | 2026-12-28 | **REFERENCE** | Terse status reporting; evidence preserved. |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | Methodology | 175717 | MIT | no | 2026-12-29 | **REFERENCE** | Design-system tokens/contrast/responsive layout checklist applied in styles.css. |
| [heydamir/unslop](https://github.com/heydamir/unslop) | Methodology | 35197 | CC-BY-4.0 | no | 2026-12-26 | **REFERENCE** | Visual quality checklist applied in review. |
| [miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) | Methodology | 12058 | MIT | no | 2026-12-28 | **REFERENCE** | UI/copy/code anti-slop gates listed in QUALITY_GATES.md G18. |
