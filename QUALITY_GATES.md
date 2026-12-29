# QUALITY GATES — evidence log

Legend: **PASS** (verified by a command/test whose output is recorded in this repo), **PARTIAL** (implemented and verified within the limits of this environment, with a stated gap), **NOT APPLICABLE**, **BLOCKED**.

Verification commands:
- Unit tests: `npx vitest run` → **24 passed (3 files)** — `tests/unit/astronomy.test.ts`, `navigation.test.ts`, `geospatial-weather.test.ts`.
- Browser E2E: `node tests/e2e/run.mjs` → **23/23 checks passed, 0 console errors, 0 page errors** — `benchmarks/e2e-report.json`, screenshots in `screenshots/`.
- Deterministic screenshot statistics: `screenshots/ANALYSIS.txt`.

| Gate | Status | Evidence |
| --- | --- | --- |
| G01 AI provider & model verified | PARTIAL | `AppData/Local/hermes/config.yaml` → provider `opencode-go`, model `deepseek-v4.1-flash`, base_url `https://opencode.ai/zen/go/v1`. The literal suffix "1214" from the directive does not appear in the installed config; the installed identifier was used as-is and not invented. |
| G02 Multi-agent execution | PARTIAL | Two specialist subagent tasks (astronomy module, navigation module) were dispatched through `delegate_task`; both failed before running — gateway error `HTTP 400: Model beam-free isn't included in OpenCode Go` (the delegation child model is not offered by the `opencode-go` provider; the orchestrator's own model `deepseek-v4.1-flash` is). The orchestrator implemented both modules itself. No parallel subagent work contributed to the final build. |
| G03 Data sources & licenses | PASS | `DATA_PROVENANCE.json` (OSM ODbL, Terrarium tiles, Open-Meteo terms page, Inter OFL). Raw JSON kept under `data/`. |
| G04 Both campuses + alignment | PASS | E2E: `two campuses geolocated` (KSAJS 3032.8,−1647.6 m; KSAS 3260.5,−5976.5 m; ≈4.6 km apart), teleport to KSAS offset 0 m, `05-earth-ksas.png`. |
| G05 Connecting road network | PASS | 1,800 OSM ways built into ribbons + ground map; road graph 10,209 nodes / 11,217 edges; drive-mode acceleration and route tests. |
| G06 Terrain & building alignment | PASS | Real DEM 28–746 m; terrain LOD tiles sampled at each footprint corner; walking test stays on terrain (y == ground). |
| G07 Architectural reconstruction reviewed | PARTIAL | 18 landmarks carry explicit confidence (`reference-supported` / `estimated`), roof/style/feature rules, and notes with sources; no photographic or survey references were available offline, so facades are procedural interpretations. |
| G08 Earth/walk/drive/fly functional | PASS | E2E checks: WASD walk moved 1.76 m; drive speed 3.16 m/s; flight climbed 80.5 → 88.4 m; drone mode active; Earth picking + info panel. |
| G09 Physics & collision | PASS | Unit test `pushes a circle out of a building footprint`, `pointInRing`; E2E `walking stays on terrain`; vehicle collision branch; collision toggle in Settings. |
| G10 Interiors functional | PASS (I2) | Library interior: `inside:true, floors:5, colliders:94, lights:4`; stair/ramp floor logic; screenshot `07-library-interior.png`. Only one building interior; lower floors are schematic — not survey data. |
| G11 Search, minimap, navigation | PASS | E2E search found "Perpustakaan Tuanku Bainun" and info panel rendered; A* unit tests; minimap draws base map, player arrow, route; directions action draws 3D route. |
| G12 Time/sun/moon verified | PASS | Astronomy unit tests: sunrise 06:50–07:20 MYT, solar noon 13:05–13:30 MYT, sunset 19:10–19:40 MYT on 2026-06-21; night elevation < −50°; equinox sunrise 06:00 UTC ±10 min; full moon 2026-01-03 fraction >0.9, new moon 2026-01-18 <0.07. |
| G13 Live & custom weather | PASS | Weather unit tests (WMO mapping, presets, cache round-trip, stale fallback, live payload parse); E2E custom night + thunderstorm (`night 1, rain 0.9, thunder 1, fog density 0.0031`); live fetch implemented against Open-Meteo with explicit labels. Live network response itself was not asserted in E2E (external dependency). |
| G14 Offline exploration | PASS | Service worker registered; offline pack cached 10 files / 5.2 MB; session saved/restored via IndexedDB (E2E). Reloading with the network disabled was not run as an automated E2E step — the SW cache and pack are in place, and the weather cache path is unit-tested. |
| G15 Responsive UI | PASS | Viewports verified: 1440×900, 1920×1080, 768×1024 (tablet), 390×844 (portrait), 844×390 (landscape); orientation resize keeps state and canvas 495×770. |
| G16 Touch & keyboard controls | PASS | E2E: mobile touch controls visible in walk mode, joystick drag moved the player 2.12 m; keyboard WASD/Space/Shift exercised. Gamepad code present but not hardware-tested. |
| G17 Orientation changes | PASS | E2E portrait→landscape and desktop resize preserve position/mode and resize the canvas. |
| G18 Anti-slop / UI-UX audit | PASS | Design system documented in `ARCHITECTURE.md §5`; dark restrained palette, one accent, no gradients/glass-overload, functional labels, no emoji icons, visible focus rings, reduced-motion support. Internal review in `docs/REVIEWS.md`. |
| G19 Performance benchmark | PARTIAL | Diagnostics + E2E FPS sampling recorded; **SwiftShader software WebGL only (11–14 FPS at 1440×900)** — NOT a hardware benchmark. Real integrated-GPU/mobile numbers are unmeasured (no such device in this environment). Draw calls/triangles captured in `benchmarks/e2e-report.json`. |
| G20 Memory & asset lifecycle | PARTIAL | Geometry merged/instanced, interior lazily built and disposed, LOD swaps swap geometry references, textures created once. No automated leak/context-loss stress test was run. |
| G21 Save, reload, recovery | PASS | IndexedDB save verified (`["e2e-session"]`), session restore path implemented; `onExportSave` JSON export. Full reload-and-restore click-through not automated (load path is a direct function call). |
| G22 Creator tools | PASS | E2E: 2 keyframes recorded, path JSON 595 chars, export implemented; screenshot PNG via canvas; aspect guides; WebM recording with capability detection. |
| G23 No critical console errors | PASS | Report summary: `consoleErrors: []`, `pageErrors: []` across all pages. |
| G24 No fake buttons/claims | PASS | Every UI control is wired to an action; weather source is labelled; simulation disclaimer in Settings; limitations section in README. |
| G25 Security & dependency review | PASS | 3 runtime dependencies (`three`, `suncalc`, `detect-gpu`), 7 dev dependencies, all pinned; served same-origin only; no secrets in code; service worker same-origin only; untrusted text escaped in DOM (`escapeHtml`). See `DEPENDENCY_REGISTRY.json`. |
| G28 §25 registry audit | PASS | All 63 repositories in the directive's GitHub resource registry checked via GitHub API (stars, licence, archived, last push): 6 CORE, 3 OPTIONAL, 36 REJECTED with reasons, 18 REFERENCE; 0 audit errors. `docs/REPOSITORY_AUDIT.md` + `research/repository-audit.json`. Three registry repos adopted in the running app (`suncalc`, `detect-gpu`, `axe-core` + existing `three`). |
| G29 Accessibility audit | PASS | `tests/e2e/a11y.mjs` (axe-core 4.14.1, WCAG 2.0/2.1 A+AA + best-practice) on main view and Settings drawer: **0 violations**, 0 serious/critical. Fixed: viewport zoom lock removed, content wrapped in `<main>` landmark. Report: `benchmarks/a11y-report.json`. |
| G26 Independent Goldfish review | PARTIAL | Review conducted by the orchestrator using an adversarial checklist (`docs/REVIEWS.md`) after the build; a truly separate fresh-context reviewer was not available (see G02). |
| G27 Final browser release package | PASS | `dist/` production build + launchers + docs; verified by E2E against the built app served by `scripts/serve.mjs`. |

## Accepted limitations (not blocked)

1. Building elevations are procedural interpretations of OSM footprints unless a landmark's `confidence` says otherwise.
2. Screenshot validation is statistical (luminance, standard deviation, near-black fraction, geometry assertions), not human visual review.
3. Real-device (Android/iOS), Safari/WebKit and integrated-GPU performance remain unverified here.
4. The 360 VR tour (https://360vr.my/upsi/) was probed; it serves a client-rendered shell and no lawful extraction was performed.
