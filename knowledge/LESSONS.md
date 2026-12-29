# LESSONS — UPSI Open World

1. **Write reconnaissance to disk, not to stdout.** Tool output can be pruned; every Overpass/DEM result is saved as a file (`data/osm/world.osm.json`, `data/terrain/*`) before analysis.
2. **One broken Overpass mirror is normal.** `overpass-api.de` returned `000`, kumi/private.coffee `504`; `maps.mail.ru/osm/tools/overpass/api/interpreter` answered in ~16 s. `scripts/fetch_osm.py` tries mirrors in order and validates the JSON before writing.
3. **Validate data on both sides of a boundary.** `docs/AGENT_RULES.md` rule 5 exists because `public/data/overrides/landmarks.json` was missing while `data/overrides/landmarks.json` existed — the app booted with zero landmark overrides and no library interior, and only the E2E console-error/404 check made it visible. Build scripts must copy every runtime file.
4. **Spawn points must not sit inside exit triggers.** The library interior entry was at `z = D/2 − 3`, inside the "near south door → exit" zone, so the player was ejected on the first frame. Place entry points at least 4 m away from leave-triggers and test with an E2E assertion on `insideLibrary`.
5. **Vite 8 (rolldown) rejects `output.manualChunks` objects.** Remove the option or use `codeSplitting.groups`. A single 720 kB chunk is fine at this size.
6. **CSS `url()` for public assets must be root-absolute (`/fonts/...`).** Relative `./fonts/` resolved to `/assets/fonts/` after bundling and only warned at build time.
7. **Playwright version vs installed browser builds.** PW 1.55 expects chromium-1187; this machine has 1194/1243. Resolve an existing `chromium-*/chrome-win*/chrome.exe` and pass `executablePath` instead of downloading 150 MB.
8. **Real-time tests are non-deterministic.** E2E ran at 05:00 MYT (pre-dawn) so "desktop" screenshots were nearly black. Fix: set a fixed daytime in the page before screenshots, keep one explicit night/rain step, and assert luminance statistics offline.
9. **Weather cache semantics.** "Stale" means older than the cache window, not merely "loaded from cache". Keep `stale` for age and use `live: false` + a `cached …` note for offline reads.
10. **Synthetic pointer events cannot `setPointerCapture`.** Wrap it in try/catch so automated joystick tests and some browsers do not throw.
11. **three r188 deprecations:** `Sky` uniforms no longer expose `turbidity` (fold into `mieCoefficient`). Check the console after upgrading three.
