# Agent rules (project-local)

> `AGENTS.md` is a protected instruction file and was not created without owner approval; the same rules live here.

1. **Local-first development and mandatory GitHub synchronization.** Develop in local branches or worktrees. At each verified milestone and completed version, review changes, run relevant tests, check secrets and licensing, commit only reviewed files, push to the authorized origin (danielhafiz438-coder/upsi-open-world), and verify the remote commit. Preserve visibility. Never force-push or upload credentials, private configuration, or unauthorized assets. Deployment and changes to Pages require separate authorization.
2. **Provider/model.** Hermes with OpenCode Go (`opencode-go`), model `deepseek-v4.1-flash` only. No fallbacks, no other AI providers. Verify `config.yaml` before claiming a model id; do not invent suffixes.
3. **No invented geography.** Buildings come from `data/osm/world.osm.json` → `data/world/world.json`. Unknown facts (heights, opening hours, room plans, bus routes) stay unknown or explicitly `estimated` in `data/overrides/landmarks.json`.
4. **Coordinates.** Local metres from `src/geospatial/projection.ts` (lat0 3.670, lon0 101.498). Never hard-code world geometry in UI/controller code.
5. **Rebuild data properly.** `python scripts/fetch_osm.py` → `build_world.py` → `build_landmarks.py`; terrain via `fetch_dem.py`. Outputs go to `data/` and `public/data/`. Do not hand-edit `public/data`.
6. **Dependency rule.** Runtime dependency is `three` only. Adding a package requires justification in `DEPENDENCY_REGISTRY.json`.
7. **Test before claiming.** `npx vitest run` and `node tests/e2e/run.mjs` must pass; check `benchmarks/e2e-report.json` for console/page errors. Screenshots are verified statistically (`screenshots/ANALYSIS.txt`), never claimed as human-inspected.
8. **Weather honesty.** Live Open-Meteo data keeps `fetchedAt`, `stale`, `source`; cached data is always labelled cached.
9. **Simulation honesty.** Traffic/pedestrians are simulations (disclaimer in Settings → Simulation).
10. **Secrets.** No keys, tokens or credentials in source, assets, docs or commits.
11. **UI rules.** Follow `ARCHITECTURE.md §5`: one accent colour, functional labels, no emoji icons, focus-visible states, reduced-motion support, EN/BM strings via `i18n.ts`.
12. **Git.** Use branches/worktrees for experiments; commit messages state what changed and what was verified. Never rewrite history you did not create.
13. **Knowledge.** Record mistakes and fixes in `knowledge/`. Do not repeat known failed approaches.
14. **Performance.** Keep merged geometry/instancing; justify per-building meshes with diagnostics numbers (`?dev=1`).
