# UPSI Open World

**Live (GitHub Pages):** https://danielhafiz438-coder.github.io/upsi-open-world/
**Source:** https://github.com/danielhafiz438-coder/upsi-open-world

Browser-based open-world simulation of **Universiti Pendidikan Sultan Idris (UPSI)**, Tanjong Malim, Perak — built locally, tested locally, delivered locally.

- Explore both campuses (Kampus Sultan Abdul Jalil Shah, Tanjong Malim; Kampus Sultan Azlan Shah, Proton City) plus the ~4.6 km connecting corridor and surrounding terrain.
- Real geography: OpenStreetMap buildings/roads/land use + AWS Terrain Tiles (Terrarium) elevation, 701 OSM buildings, 1,800 road segments.
- Walk, drive, fly, drone, Earth (orbit) modes, plus a Creator (cinematic) camera mode.
- Real astronomy (sun, moon phase, sunrise/sunset from NOAA equations), live weather from Open-Meteo with explicit cache/staleness labelling, custom weather presets, rain, fog, lightning, wet surfaces, night lights.
- Explorable interior: Perpustakaan Tuanku Bainun (5 floors, schematic I2 layout based on the published facility list).
- Offline world pack cached in the browser (Cache Storage + service worker), local sessions in IndexedDB.
- English + Bahasa Melayu UI, desktop + touch controls.

## Quick start (Windows, one click)

1. Double-click **`START-UPSI-OPEN-WORLD.bat`**.
   - Installs npm dependencies if missing, builds if `dist/` is missing, starts the local server on `http://localhost:4173/`, opens your browser.
   - Close the console window (or Ctrl+C) to stop the server.
2. For a phone or tablet on the same private Wi-Fi: run **`START-UPSI-OPEN-WORLD-LAN.bat`** and open the printed LAN address. Never forward the port to the internet.

Manual equivalent:

```bash
npm install
npm run build
npm run start        # node scripts/serve.mjs --dist --port 4173 --open
```

Development server with hot reload: `npm run dev` (http://127.0.0.1:5173).

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | WASD / arrows | Left joystick |
| Look | Mouse (click canvas to capture) | Drag the view |
| Sprint / boost | Shift | Sprint button |
| Jump / ascend | Space | Jump button |
| Crouch / descend | C / Ctrl | (fly: descend via Ctrl-mapped button on keyboard) |
| Interact (enter vehicle, enter library) | E or F | Interact button |
| Toggle third person (walk / camera in drive) | V | — |
| Enter/leave Earth mode | 1 … 6 switch modes | Mode bar at top |
| Earth: rotate / pan / zoom | Left-drag / right-drag (or Shift+drag) / wheel | Drag + +/− buttons |
| Creator: add keyframe / screenshot | K / P | panel buttons |

Double-click the ground in Earth mode to walk there. Click any building in Earth mode for its information card.

## Features

- **World**: 6.0 × 7.3 km terrain mesh with distance LOD (real elevation 28–746 m), 701 OSM buildings, 18 landmark overrides (library, mosque, heritage buildings, academic complexes), merged road ribbons with markings, land-use ground map, instanced trees, street lamps.
- **Architecture**: per-building facade styles (modern, glass curtain wall, heritage, mosque with dome/minaret, hall, industrial, residential), roof types (flat, gable, hip, dome), parapets, canopies with columns, balconies, night-lit windows. Heights marked as OSM or estimated; landmarks carry explicit confidence + notes in `data/overrides/landmarks.json`.
- **Modes**: Earth, Walk (first/third person), Drive (left-hand traffic, simple vehicle model), Fly, Drone, Creator.
- **Living world**: simulated cars (left-hand lane) and pedestrians along real OSM roads, time-of-day density, labelled as simulation in Settings.
- **Environment**: real date/time or custom/accelerated/frozen (Asia/Kuala_Lumpur), NOAA sun position, moon phase, sky model, drifting clouds, rain, fog, lightning, wet surfaces drying over time, night lamps, procedural audio (wind/rain/birds/footsteps/thunder).
- **Navigation**: search over named buildings/POIs/bus stops, A* walking/driving routes drawn in 3D and on the minimap, teleport.
- **Interior**: Perpustakaan Tuanku Bainun — 5 floors, stairwell, atrium railings, shelving, reading tables, labels; leave through the south entrance.
- **Offline**: service worker shell cache + downloadable offline pack (Settings → Offline), IndexedDB sessions, save export.
- **Creator**: camera keyframes, path playback, FOV/roll, aspect guides, PNG screenshot, camera path JSON export, WebM recording where supported.
- **Diagnostics**: `?dev=1` or Ctrl+Shift+D shows FPS, frame time, p95, draw calls, triangles, memory, GPU, resolution, adaptive scale.

## Deploying updates (GitHub Pages)

The site is served from the `gh-pages` branch (build output only, `.nojekyll`), while `master` holds the source.

```
npm run build && npm run deploy
```

`npm run deploy` copies `dist/` to a temp dir and force-pushes it to `gh-pages`; Pages rebuilds in ~30–60 s. Verify with `node tests/e2e/live-smoke.mjs` (checks the live URL loads the world, fonts and has zero console errors).

## Data sources & attribution

- Buildings, roads, land use, POIs: © OpenStreetMap contributors, ODbL 1.0 (extracted via Overpass API; raw JSON in `data/osm/world.osm.json`).
- Elevation: AWS Open Data Terrain Tiles (Terrarium/Mapzen), z14, ~9 m/px.
- Weather: Open-Meteo (model forecast) — explicitly labelled "live (Open-Meteo)" / "cached".
- Fonts: Inter (SIL Open Font License, `public/fonts/OFL-inter.txt`).
- VR reference: https://360vr.my/upsi/ was checked for availability only (single-page shell); no panorama imagery was extracted or redistributed.

Full provenance, confidence and limitations: `DATA_PROVENANCE.json` and the "Limitations" section below.

## Honest limitations

- Major named buildings use OSM footprints with **procedural interpretations** of facades/roofs unless marked "verified"; they are not survey-grade reconstructions and may differ from the real elevations.
- Interior of the library is a **schematic I2 layout** derived from the published facility list; it is not a measured floor plan. No other building interiors are modelled.
- Weather is Open-Meteo model data, not campus sensors. Offline, the app clearly labels cached weather as cached/stale.
- Traffic/pedestrians are simulations on real roads, not live positions.
- No campus bus route data was available, so no bus lines or schedules are invented.
- Real-device testing (actual Android/iOS phones, Safari/WebKit, integrated-GPU desktop) was not possible in this environment; verification used headless Chromium (SwiftShader software WebGL) at 15 viewport sizes plus code-level checks. See `benchmarks/e2e-report.json`.
- Automated screenshots were verified with deterministic pixel/geometry statistics, not human visual inspection.

## Dependencies & verification

Adopted from the directive's §25 registry (see `docs/REPOSITORY_AUDIT.md`, all 63 repositories audited):

| Package | Version | Role |
| --- | --- | --- |
| `three` | 0.188.0 | renderer |
| `suncalc` | 2.1.4 | sun/moon position, sunrise/sunset, moon phase (`src/environment/astronomy.ts`) |
| `detect-gpu` | 5.0.70 | GPU-tier refinement of the "auto" preset (`src/engine/engine.ts`; local benchmarks) |

Dev: `typescript`, `vite`, `vitest`, `playwright`, `axe-core`.

```
npx tsc --noEmit            # type check
npx vitest run              # 24 unit tests
node tests/e2e/run.mjs      # 23 browser checks (local server on 4183)
node tests/e2e/a11y.mjs     # axe-core WCAG 2.1 AA audit against a running build
node tests/e2e/live-smoke.mjs  # smoke test the live GitHub Pages URL
```

## Docs

`ARCHITECTURE.md` · `PROGRESS.md` · `QUALITY_GATES.md` · `TASK_REGISTRY.json` · `DEPENDENCY_REGISTRY.json` · `docs/REPOSITORY_AUDIT.md` · `DATA_PROVENANCE.json` · `knowledge/LESSONS.md` · `docs/USER_GUIDE.md` · `docs/REVIEWS.md` · `docs/AGENT_RULES.md` · `docs/ATTRIBUTION.md` · `research/sources.md` · `research/repository-audit.json`
