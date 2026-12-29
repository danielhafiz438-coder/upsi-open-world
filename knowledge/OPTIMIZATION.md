# OPTIMIZATION — decisions and measurements

## Applied
| Technique | Effect |
| --- | --- |
| Merged material buckets for all 701 buildings | ~9 draw calls for buildings instead of ~2,100 |
| Single merged road mesh + one markings mesh | 2 draw calls for 1,800 road ways |
| InstancedMesh for trees (3,404) and street lamps | 2 + 4 draw calls instead of thousands |
| Terrain tile LOD 64/24/8 segments at 420 m / 1300 m | nearby terrain at ~8 m, distant terrain at ~32 m segments |
| Painted 2048² ground map on terrain | no extra geometry for land use/road paint |
| Adaptive internal resolution (0.55–1.0, 0.9 s cooldown) | protects frame rate on weak GPUs with hysteresis |
| Pooled traffic/pedestrian agents (14 + 26 max) re-targeted every 3 s | bounded cost, no per-frame allocation of meshes |
| Throttled UI text (180 ms) and minimap (90 ms) redraws | DOM/2D overhead decoupled from render loop |
| Texture reuse via 7 facade texture pairs + 3 roof textures | small GPU texture footprint |
| Lazy interior construction, built on first entry | ~0 cost until the library is visited |

## Measured (this machine, headless Chromium + SwiftShader software WebGL)
- E2E `benchmarks/e2e-report.json`: FPS samples `[13, 12, 11, 11, 11, 11]` at 1440×900; diagnostics captured draw calls/triangles/resolution.
- World: 701 buildings, 44,784 building triangles, 3,404 tree instances, 10,209 graph nodes.
- Build size: `dist/assets/index-*.js` ≈ 723 kB (196 kB gzip), CSS ≈ 15 kB (4 kB gzip); world data `world.json` ≈ 748 kB, terrain `heightgrid.f32` 3.0 MB.

## Not measured (blocked in this environment)
- Hardware GPU FPS (integrated AMD Radeon / Redmi Note 12 class) — no such device available.
- Memory over a long session; GPU memory pressure; thermal throttling.
- Real thermal/battery behaviour on phones.

## Tuning knobs if hardware numbers come in low
1. Lower terrain high-LOD distance (420 → 300 m) in `src/world/world.ts`.
2. Reduce tree cap (3400 → 2000) in `src/world/vegetation.ts`.
3. Disable shadows (`quality.shadows=false`) — preset "low" already does this.
4. Reduce cloud sphere segments (32×16 → 16×8) and rain count.
5. Lower `maxPixelRatio` in `src/engine/engine.ts` presets.
