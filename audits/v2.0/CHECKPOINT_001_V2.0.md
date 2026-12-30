# V2.0 Checkpoint 001 — Initial Candidate Inventory, Static Usage Trace, Static Gap/Provenance Inventory

Status: CHECKPOINT_ONLY — NOT A V2.0 COMPLETION OR PASS REPORT
Project: upsi-open-world
Task record: upsi-v2-master (approved / dispatch-approved)
Base commit: e4f4c7f3c34bd8bfb01e62093130eadd9572740d
Branch: codex/hermes-bootstrap
Generated: 2026-12-30 (UTC)
Authorization: V2.0 only; owner has approved roadmap versions in order.

## Scope completed in this checkpoint

- Reconciled candidate repository inventory from owner context Part F1–F11 and tracked project records.
- Traced source locations for existing dependency usage by static inspection only.
- Created dependency-aware V2.0 audit queue with deliverables mapped to tasks.
- Created initial static gap and provenance inventory with known limitations.
- No application files changed. No builds published. No push or commit performed. No third-party repository code executed. No secrets disclosed.

## Candidate reconciliation

- Owner context (MASTER_CONTEXT.md Part F1–F11): 66 repository entries.
- Tracked project records (research/repository-audit.json, docs/REPOSITORY_AUDIT.md, scripts/audit_repos.py): 63 entries.
- Union inventory: 66 entries (all tracked candidates are within owner context; 3 owner-context F11 candidates are absent from tracked project records: JuliusBrussee/skills, Vanszs/AntiSlopUI, vanshverma09/Cavemen).
- URL alias: owner-context `isaacmason/recast-navigation-js` vs project canonical `isaac-mason/recast-navigation-js` (prior audit noted 404/rename); verify canonical availability in T-V2-002/T-V2-003.

## Existing direct usage traced (static, not runtime re-tested)

Runtime dependencies:
- `three` 0.188.0 — package.json:21, package-lock.json:2162-2166; imports across src/ (renderer, Sky, terrain, buildings, roads, interior, vegetation mergeGeometries, etc.).
- `suncalc` 2.1.4 — package.json:20, package-lock.json:2157-2160; src/environment/astronomy.ts:10,19,25,51-52.
- `detect-gpu` 5.0.70 — package.json:19, package-lock.json:1458-1461; src/engine/engine.ts:2,108-127; public/detect-gpu/benchmarks (16 JSON files, missing provenance record).

Development/test dependencies:
- `playwright` 1.55.0 — tests/e2e/run.mjs:5, a11y.mjs:4, live-smoke.mjs:3.
- `vitest` 3.2.4 — tests/unit/*.test.ts:1; vite.config.ts:12-15.
- `axe-core` 4.14.1 — tests/e2e/a11y.mjs:10,32,36,49; benchmarks/a11y-report.json.

Tooling/preprocessing:
- `typescript` 5.9.3 and `vite` 8.4.6 configured via package.json/tsconfig/vite.config.ts.
- Python Pillow used by scripts/analyze_screenshots.py and scripts/fetch_dem.py (version unpinned; verify in license/security audit).

Lockfile-only transitive packages NOT imported by project source:
- @dimforge/rapier3d-compat 0.21.0, fflate 0.8.4, meshoptimizer 1.1.1, @tweenjs/tween.js 23.1.3 (transitive dev dependencies of @types/three). Do not count as utilization.

All other 60 candidates: current_utilization UNVERIFIED pending deep source audit; prior project decision/reason recorded only as historical context.

## Initial static gaps (see STATIC_GAP_PROVENANCE_INVENTORY.json for evidence)

- GAP-001 registry reconciliation mismatch (66 vs 63; 3 missing F11 candidates; recast alias).
- GAP-002 prior repository audit is API-metadata/decision-only; no reviewed commits/source/security/algorithm evidence.
- GAP-003 reference/methodology utilization claims unverified; independent review unavailable in V1.
- GAP-004 lockfile-only transitive dependency false-positive risk.
- GAP-005 dependency pinning claims vs caret ranges and unpinned Pillow.
- GAP-006 geographic baseline not revalidated from primary sources; mirror snapshot 2026-12-22T19:58:33Z.
- GAP-007 provenance/license gaps (detect-gpu benchmarks missing from provenance; Terrarium license ambiguity; Inter font source chain; Open-Meteo terms; ODbL obligations).
- GAP-008 UPSI 360 VR tour availability-only prior check; mandatory reinspection and scene inventory missing.
- GAP-009 architectural/interior evidence and I2 schematic classification need review; no visual comparison yet.
- GAP-010 prior quality gate statuses include partial/self-reported evidence; reports not re-run in checkpoint 001.
- GAP-011 defensive security observations (force-push deploy script, LAN bind option, third-party Overpass mirror first, innerHTML usage, no CSP meta, transitive dev packages) — risks and mitigations only, no probing/exploits.
- GAP-012 recorded research source limitations (Overpass mirrors, OpenTopography key, live weather not E2E-asserted, missing official bus routes/elevations/floor plans).

## Resume point

Next incomplete task: T-V2-002 — reconcile owner-only F11 candidates and recast URL alias (see AUTONOMOUS_TASK_GRAPH.json).

Do not write a final PASS report until complete source, licensing, geography and virtual-tour evidence and Codex independent sign-off are present.
