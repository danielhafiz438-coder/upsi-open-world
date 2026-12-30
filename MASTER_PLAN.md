# MASTER_PLAN — UPSI Open World

1. Preflight & workspace isolation (local-first) — done.
2. Research: OSM extraction, DEM, campus coordinates, VR tour availability, landmark references — done (`research/`).
3. Architecture, projection, data schema, provenance — done (`ARCHITECTURE.md`, `DATA_PROVENANCE.json`).
4. Engine foundation: renderer, loop, input abstraction, adaptive quality, diagnostics — done.
5. Geographic reconstruction: terrain LOD, roads, areas, buildings, colliders, search — done.
6. Architectural production: facade/roof/procedural generator + landmark overrides — done (procedural; no photos available).
7. Exploration modes: Earth, Walk, Drive, Fly, Drone, Creator — done.
8. Interiors: library I2 interior, enter/exit, stairs — done.
9. Environment: sun/moon astronomy, sky, clouds, rain, fog, lightning, wetness, lights, audio — done.
10. Living world: traffic + pedestrian simulation — done.
11. Interface: design system, i18n EN/BM, settings, info panel, minimap, touch controls — done.
12. Offline & creator: service worker, offline pack, IndexedDB saves, creator mode, WebM recording — done.
13. Integration, regression tests (24 unit, 23 E2E) — done.
14. Optimization: merged geometry, instancing, LOD, adaptive resolution — done.
15. Independent review (internal adversarial checklist) — done (`docs/REVIEWS.md`); external model review not used.
16. Release package: dist build, launchers, README, user guide, benchmark + screenshot evidence — done.

## Explicitly deferred (requires owner or data not available offline)
- Real-device performance verification and Safari testing.
- Survey-grade building reconstruction and further interiors.
- Campus bus routes (no official dataset).
- Public deployment / GitHub publishing / cloud sync (forbidden by §39; separate future authorization required).
