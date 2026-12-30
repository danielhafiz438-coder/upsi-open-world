# MISTAKES — incidents and root causes

## M1 — Landmark overrides never reached the browser
- Problem: app booted with no landmark specs; library interior unavailable; 404 on `data/overrides/landmarks.json`.
- Evidence: E2E `library interior (I2) loads…` failed with `inside:false`; console 404 listed in `benchmarks/e2e-report.json`.
- Root cause: `data/overrides/landmarks.json` was never copied into `public/data/overrides/`.
- Correction: added `scripts/build_landmarks.py` (validates + copies), ran it, rebuilt.
- Verification: E2E now reports `inside:true, floors:5, colliders:94` and 0 console errors.
- Prevention: every `data/` input consumed at runtime needs a copy step in the build pipeline and at least one E2E assertion on its consumer.

## M2 — Interior entry teleport immediately exited
- Problem: `enterLibrary()` placed the player at `[0, D/2 − 3]`, inside the exit zone (`z > z1 − 3.2`, `|x| < 2.4`), so the next frame moved them outside.
- Evidence: debug evaluate showed `inside:false` ~0 ms after the call.
- Root cause: entry point and exit trigger overlapped spatially.
- Correction: entry moved to `[0, 6]`, exit threshold to `z1 − 1.4`; entry/exit constants documented in `interior.ts`.
- Verification: E2E interior test passes.
- Prevention: keep spawn points at least one room's width away from triggers; build an explicit test for entering and exiting.

## M3 — First "day" screenshots were captured at night
- Problem: screenshot luminance means 9–32/255 for desktop/mobile/tablet shots.
- Evidence: `screenshots/ANALYSIS.txt`.
- Root cause: tests used real-world time, which was pre-dawn in Kuala Lumpur; new browser contexts reset app state.
- Correction: E2E sets 2026-06-21 10:00 MYT + `partly` before the screenshot set and on fresh contexts; one explicit night+thunder step kept.
- Verification: re-analysis shows daytime shots 74–146 mean luminance; night shot stays dark (22) by design.
- Prevention: never base screenshot tests on wall-clock time.

## M4 — Fonts 404 in production CSS
- Problem: build warning "didn't resolve at build time" for `./fonts/Inter-*.woff2`.
- Root cause: CSS is emitted into `dist/assets/`, so relative URLs resolved to `dist/assets/fonts/`.
- Correction: use root-absolute `/fonts/Inter-*.woff2` (served from `public/fonts`).
- Verification: `dist/fonts` exists, build warning gone, UI renders Inter in screenshots.

## M5 — Delegated subtask workers produced no files
- Problem: two `delegate_task` children (astronomy, navigation) returned without creating `src/environment/astronomy.ts` / `src/navigation/graph.ts`.
- Evidence: `ls` after the task tool showed no files; `delegate_task list` had no live children.
- Root cause: now known from the gateway notification — `HTTP 400: Model beam-free isn't included in OpenCode Go`. The delegation route defaulted to child model `beam-free`, which the `opencode-go` provider rejects, so no child ever ran (4.29 s, 1 API call).
- Correction: orchestrator implemented both modules and their unit tests directly; recorded honestly in `QUALITY_GATES.md` (G02) and `PROGRESS.md`.
- Prevention: never assume a child wrote files; verify paths and outputs before proceeding.

## M6 — suncalc v2 units differ from v1
- Problem: after swapping astronomy.ts to suncalc, unit tests got azimuth 130°+ at morning and moon elevation −593°.
- Evidence: `npx vitest run tests/unit/astronomy.test.ts` failures; direct probe returned azimuth 3767, altitude 1454 from `getPosition()`.
- Root cause: installed `suncalc@2.1.4` (latest) returns **degrees** with azimuth clockwise from north, altitude refraction-corrected — v1 returned radians with azimuth from south/westward.
- Correction: removed the radian→degree and +180° conversions; pass values straight through. All 8 astronomy tests pass.
- Prevention: check the installed major version's API instead of relying on recall of a library you last read about at v1.

## M7 — postprocessing peer range excludes three 0.188
- Problem: `npm i suncalc detect-gpu postprocessing` failed `ERESOLVE`.
- Evidence: `postprocessing@6.39.6` peers `three >= 0.168.0 < 0.188.0`; project pins `three@0.188.0`.
- Correction: did not use `--force`; marked `pmndrs/postprocessing` REJECTED in `docs/REPOSITORY_AUDIT.md` with the exact peer range as evidence.
- Prevention: check peerDependencies before promising a library; a rejection with a verifiable reason is a valid audit outcome.

## M8 — root-absolute `/fonts/…` breaks under a GitHub Pages sub-path
- Problem: build worked at `http://localhost:4173/` but fonts would 404 at `https://<user>.github.io/upsi-open-world/`.
- Evidence: Vite base is `./` for the sub-path; CSS `url('/fonts/…')` stays absolute.
- Correction: fonts moved to `src/assets/fonts` and imported with `?url` in `main.ts`, injecting `@font-face` with hashed URLs. Live smoke test shows Inter 400+700 loaded.
- Prevention: for any deploy under a sub-path, prefer imported asset URLs over public-dir absolute paths.

## M9 — three r188 Sky defaults render a white sky
- Problem: sky was blown-out white `(245,250,253)` at 10:00 despite clear weather, and partly-cloudy looked like haze.
- Evidence: probe of `sky.material.uniforms` showed `rayleigh` 3.0 (old Preetham default) and `cloudCoverage` 0.4 with built-in raymarched clouds enabled by default in r188 (`Sky.js` is a BoxGeometry with `cloudCoverage`, `cloudDensity`, `cloudElevation`, `cloudScale`, `cloudSpeed`, `time` uniforms).
- Correction: `rayleigh` 0.62 (+ low-sun boost), `turbidity` 2.0, drive the built-in cloud uniforms from weather/wind; removed the project's own cloud shell (duplicate). Measured sky pixel after: `(180,212,241)`.
- Prevention: measure rendered pixels when tuning sky/lighting instead of judging by eye; check the shader's uniform defaults after a major library upgrade.
