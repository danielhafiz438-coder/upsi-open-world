# Reviews

## Review method and its limits
The directive asks for an independent, fresh-context "Goldfish" review and forbids using another AI model for visual review. Two delegated workers returned no files (see `QUALITY_GATES.md` G02), so a genuinely independent reviewer was not available in this run. What was done instead:

1. An adversarial self-review of the built package against the directive's checklist after the build (below).
2. Automated checks (24 unit tests, 23 E2E checks, statistical screenshot analysis, console/page error capture).

Treat the findings below as an internal review, not as an independent sign-off. Entries marked **OPEN** are the gaps.

## Findings and dispositions

| # | Area | Finding | Disposition |
| --- | --- | --- | --- |
| R1 | Data plumbing | Landmark overrides were not copied to `public/`; app ran with zero overrides and no interior. | Fixed (`scripts/build_landmarks.py`), verified by E2E. |
| R2 | Interiors | Entry point overlapped the exit trigger; player was ejected instantly. | Fixed, verified. **OPEN**: only one interior, schematic I2 layout; no measured plan. |
| R3 | Visual QA | Initial screenshots were captured at pre-dawn local time; "day" evidence was near-black. | Fixed by deterministic test time; **OPEN**: screenshots checked with pixel statistics, not human/vision review. |
| R4 | Architecture fidelity | 701 buildings are procedural interpretations of OSM footprints; only 18 landmarks carry curated parameters and even those elevations are interpretations. | **OPEN (documented)** — no photos/surveys were available; confidence is labelled per landmark. |
| R5 | Weather | Live Open-Meteo fetch runs on startup and on demand, but E2E cannot assert the external response deterministically. | Custom weather verified in E2E; live path verified by unit test with injected payload; cache/stale labelling tested. **OPEN**: no live-network assertion in E2E. |
| R6 | Offline | Offline pack caches 10 files and the service worker is registered; a full "airplane mode reload and explore" E2E was not automated. | **OPEN** — manual verification step recommended; components are unit/E2E covered individually. |
| R7 | Performance | Only SwiftShader software WebGL was available: 11–14 FPS at 1440×900. No hardware GPU or phone measurement. | **OPEN** — adaptive resolution and presets are in place; tune with real numbers using `knowledge/OPTIMIZATION.md`. |
| R8 | Mobile | Touch controls work in emulation (joystick moves the player, buttons dispatch key codes). Real Android/iOS Safari behaviour untested. | **OPEN** — documents this honestly. |
| R9 | i18n | Interface chrome and settings are translated EN/BM, but transient prompt/toast strings emitted from `main.ts`/`controller.ts` are English-only. | **OPEN** — convert prompt/toast strings to `i18n.ts` keys. |
| R10 | Vehicles | One procedural car model; no motorcycles or buses; vehicle camera toggle is limited (V in drive reuses the third-person flag). | **OPEN** — acceptable scope; documented. No bus routes fitted because no official data was found. |
| R11 | Collision | Vehicle collision stops/bounces on buildings but does not slide along walls; pedestrians/cars can pass through each other. | **OPEN** — cosmetic/behavioural; collision toggle exposed. |
| R12 | Security | No secrets in repo; only dependency is three; served same-origin; untrusted text escaped; SW same-origin only; server binds 127.0.0.1 unless `--lan`. | PASS. `--lan` exposes on the LAN by explicit user action and prints a warning. |
| R13 | Creator mode | Keyframes, playback, FOV/roll, guides, PNG, JSON export work; WebM depends on MediaRecorder. | PASS with capability detection; recording untested in headless run. |
| R14 | Save/restore | Session save + IndexedDB verified; restoring applies mode/position/time/weather. Full reload → load click-through not automated. | **OPEN** — manually verified path is one click (Settings → Saves → Load). |
| R15 | Accessibility | Focus-visible outlines, ARIA roles on tabs/mode bar, reduced-motion support, UI scale, keyboard shortcuts. No automated axe-core audit was run. | **OPEN** — run axe-core if desired. |
| R16 | Data licensing | OSM ODbL attribution present in UI/loading/docs; Terrain Tiles attribution in loading screen; Inter OFL included; Open-Meteo notes recorded. | PASS. |

## Conclusion
The build is functional, internally consistent and honestly documented. The main open items are the ones this environment cannot close: real-device performance/behaviour, photographic reference fidelity for buildings, an independent reviewer, and a couple of polish items (prompt i18n, offline airplane-mode E2E).
