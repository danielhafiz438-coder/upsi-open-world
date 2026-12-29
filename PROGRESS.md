# UPSI Open World — Progress

Built locally under directive §39 (nothing pushed/published during the build). Later published to GitHub Pages at the owner's explicit request — see below.

## 2026-12-30 — public GitHub Pages deployment (owner-authorized)

At the owner's explicit request ("now cane nak online benda ni, aq nk tengok"), the §39 local-only restriction was lifted for this project: created public repo `danielhafiz438-coder/upsi-open-world` (master = source), pushed `dist/` to `gh-pages`, Pages live at https://danielhafiz438-coder.github.io/upsi-open-world/. Fonts switched to hashed asset URLs so the build works under the `/upsi-open-world/` sub-path. Live smoke test (`tests/e2e/live-smoke.mjs`): 701 buildings / 1,800 roads loaded, Inter 400+700 loaded, 0 console/page/HTTP errors, screenshot `16-live-github-pages.png`.

## 2026-12-30 — build complete (v0.1.0 local)

Done and verified:
1. Workspace: `C:/Users/danie/projects/UPSI-OPEN-WORLD`, local git repository only.
2. Environment verified: Hermes provider `opencode-go`, model `deepseek-v4.1-flash`; Node 24, npm 11, git, Python 3.14 + Pillow.
3. Research/data: Overpass extraction over 3.670–3.736 N / 101.498–101.552 E (701 buildings, 1,800 road ways, 136 land-use areas, 6 water bodies, 116 named POIs, 22 bus stops); Terrarium DEM z14 merged to 768×1024 float grid (28.4–746.1 m); campus coordinates confirmed; 360vr.my/upsi probed (client shell, nothing extracted); landmark references gathered from official library pages.
4. Architecture: `ARCHITECTURE.md`; provenance `DATA_PROVENANCE.json`; dependency registry `DEPENDENCY_REGISTRY.json`.
5. Engine + world: terrain LOD, 701 buildings with procedural architecture + 18 landmark overrides, road ribbons + markings, ground map, 3,404 instanced trees, street lamps, colliders + spatial hash, search index.
6. Modes: Earth, Walk (1st/3rd person, jump, crouch), Drive (left-hand lane, camera toggle), Fly, Drone, Creator (keyframes, playback, JSON export, screenshot, WebM).
7. Interiors: Perpustakaan Tuanku Bainun I2 interior (5 floors, stairs, railings, shelving, tables, lights) — enter/exit works.
8. Environment: NOAA sun, lunar phase, Sky, clouds, rain, fog, lightning, wetness, night windows/lamps, procedural audio (wind/rain/birds/footsteps/thunder).
9. Weather: Open-Meteo live + presets + sliders + stale-labelled cache.
10. Living world: pooled cars + pedestrians on real OSM roads, time-of-day density, simulation disclaimer.
11. Navigation: search, A* walk/drive routing, minimap, route line, teleport, directions.
12. UI: design system, EN/BM i18n, settings tabs (graphics/time/weather/audio/simulation/controls/language/offline/saves/diagnostics), info panel, touch joystick + buttons, responsive breakpoints, safe-area insets, focus states, reduced motion.
13. Offline/PWA: manifest, service worker, offline pack (10 files / 5.2 MB cached in E2E), IndexedDB sessions, export.
14. Launcher: `START-UPSI-OPEN-WORLD.bat` (build if needed, serve on 4173, open browser), `START-UPSI-OPEN-WORLD-LAN.bat` for private-network phones/tablets.
15. Tests: unit 24/24 pass; E2E 23/23 pass with 0 console/page errors; 15 screenshots + deterministic analysis.

## Known gaps (see QUALITY_GATES.md)
- Real-device (Android/iOS/Safari) testing and hardware GPU benchmarking not possible in this environment.
- Building elevations are procedural interpretations (18 landmarks explicitly labelled).
- Only one interior, schematic I2.
- Multi-agent subagents did not deliver files; work was finished by the orchestrator.

## Next steps if continued
- Add real reference photos for landmarks and refine massing per building (override system is ready).
- Measure on a real integrated-GPU laptop and a Redmi Note 12-class phone; tune presets from those numbers.
- Add more interiors from lawful public floor plans.
- Add campus bus route data if an official dataset becomes available (do not invent).
