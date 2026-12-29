"""Audit every repository in the directive's §25 GitHub resource registry.

Uses the authenticated `gh api` CLI (5000 req/h) to record stars, license, archived flag,
last push and language, then writes research/repository-audit.json + docs/REPOSITORY_AUDIT.md.
"""
import json, pathlib, subprocess, datetime, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "research" / "repository-audit.json"
MD = ROOT / "docs" / "REPOSITORY_AUDIT.md"

# (repo, section, decision, reason)
REGISTRY = [
    ("mrdoob/three.js", "Rendering", "CORE", "Primary WebGL engine (three 0.188.0) for terrain, buildings, sky, all modes."),
    ("whidrubeld/three-map-terrain", "Rendering", "REJECTED", "Single heightmap plane; our world is DEM mesh tiles with 3-level LOD from real Terrarium data."),
    ("tordanik/OSM2World", "Rendering", "REFERENCE", "Java desktop OSM->3D reference for roof/facade rules; our pipeline is browser/TS and offline Python."),
    ("YusufEminoglu/osm_3d_model", "Rendering", "REJECTED", "Small Python demo; scripts/build_world.py covers extrusion, roofs, areas, roads with ODbL data."),
    ("StrandedKitty/streets-gl", "Rendering", "REFERENCE", "Browser OSM vector-tile renderer reference; requires external tile servers (offline conflicts)."),
    ("tentone/geo-three", "Rendering", "REJECTED", "Quadtree map tiles need online tile servers; our world is a fixed 6x7.3 km local dataset."),
    ("NASA-AMMOS/3DTilesRendererJS", "Rendering", "REJECTED", "No 3D Tiles dataset available; not applicable to vector OSM + DEM."),
    ("mapbox/martini", "Rendering", "REJECTED", "RTIN heightmap mesh encoder; we build DEM tiles server-side in Python and ship binary grid."),
    ("geotiffjs/geotiff.js", "Rendering", "REJECTED", "Terrarium PNG tiles are decoded offline to a float grid; no GeoTIFF in pipeline."),
    ("tyrasd/osmtogeojson", "Geospatial", "REJECTED", "Python build_world.py already converts Overpass JSON to local-metre GeoJSON-like structures."),
    ("proj4js/proj4js", "Geospatial", "REJECTED", "Single local equirectangular projection (lat0 3.670, lon0 101.498) round-trip tested; no datum transforms."),
    ("Turfjs/turf", "Geospatial", "REJECTED", "Area/centroid/point-in-polygon/bookkeeping done by src/geospatial/geom.ts (~120 lines) with unit tests."),
    ("mapbox/earcut", "Geospatial", "REJECTED", "three.js ShapeUtils.triangulateShape already used for every footprint; duplicate responsibility."),
    ("gkjohnson/three-geojson", "Geospatial", "REJECTED", "Runtime OSM/GeoJSON loader not needed; world.json is pre-processed."),
    ("mourner/flatbush", "Geospatial", "REJECTED", "Coarse 96 m hash grid is enough for 701 footprints; no measured hot spot needing a faster index."),
    ("charmlinn/blueprint3d-modern", "Interiors", "REFERENCE", "JS floorplan editor concepts for I2 interior; our interior is generated in three from a facility list."),
    ("jttdev/open3dFloorplan", "Interiors", "REFERENCE", "Floorplan-from-image reference; no licensed floorplan imagery available."),
    ("gkjohnson/three-bvh-csg", "Interiors", "REJECTED", "No CSG operations needed; interior shapes are boxes/planes."),
    ("mistic100/Photo-Sphere-Viewer", "Interiors", "REJECTED", "No lawful panorama imagery available (360vr.my is a client shell)."),
    ("dimforge/rapier", "Physics", "OPTIONAL", "Not adopted: analytical terrain + polygon collision + kinematic vehicle cover requirements; WASM size ~1 MB. Toggle in Settings; revisit if ragdolls/rigid bodies are needed."),
    ("gkjohnson/three-mesh-bvh", "Physics", "REJECTED", "Building picking uses footprint polygon tests; no mesh raycast hot spot."),
    ("yomotsu/camera-controls", "Camera", "REJECTED", "Earth orbit is ~60 lines of damped spherical coordinates in the controller; camera-controls would duplicate it."),
    ("isaac-mason/recast-navigation-js", "Navigation", "REJECTED", "Directive URL 404s; repo now isaac-mason/recast-navigation-js (MIT). Vehicles follow the OSM road graph; no navmesh needed."),
    ("swift502/Sketchbook", "Reference", "REFERENCE", "WebGL open-world reference (driving controls, third-person camera ideas); TS/three stack differs."),
    ("anvaka/ngraph.path", "Navigation", "REJECTED", "src/navigation/graph.ts implements A* with a binary heap and a 10k-node unit-tested graph."),
    ("Project-OSRM/osrm-backend", "Navigation", "REJECTED", "C++ server; overkill for a 6 km local graph routed in the browser."),
    ("eclipse-sumo/sumo", "Traffic", "REFERENCE", "Directive: prefer lightweight internal traffic simulation; spawn schedule/flow ideas only."),
    ("iwaszm/Traffic-Scenario-Builder", "Traffic", "REJECTED", "UNITY tool; not usable in browser."),
    ("webtrackerxy/3d-city-million-cars", "Traffic", "REFERENCE", "Instanced traffic scaling ideas; our pooled agents use 14 cars + 26 pedestrians on real OSM lanes."),
    ("dgreenheck/ez-tree", "Vegetation", "OPTIONAL", "Not adopted: procedural tree meshes are heavy per instance; current instanced low-poly canopy is far cheaper. Revisit for hero trees."),
    ("yomotsu/vegetation", "Vegetation", "REJECTED", "WebGL2 instancing wrapper duplicates our own InstancedMesh code."),
    ("takram-design-engineering/three-geospatial", "Atmosphere", "REFERENCE", "Atmospheric scattering reference; three Sky + mie/rayleigh tuning already implemented."),
    ("pmndrs/postprocessing", "Post-processing", "REJECTED", "npm install ERESOLVE: latest 6.39.6 peers three >=0.168.0 <0.188.0 vs pinned three 0.188.0; incompatible, not forced."),
    ("open-meteo/open-meteo", "Weather", "REFERENCE", "Self-hosting the API needs Docker+model data; we call the public API (Terms: free, attribution)."),
    ("mourner/suncalc", "Astronomy", "CORE", "ADOPTED runtime v2.1.4 in src/environment/astronomy.ts (sun/moon position, rise/set, phase); 8 unit tests pass."),
    ("zeux/meshoptimizer", "Optimization", "REJECTED", "Geometry is procedural and merged to ~9 draw calls; no imported high-poly assets to compress."),
    ("donmccurdy/glTF-Transform", "Optimization", "REJECTED", "No glTF assets in project."),
    ("BinomialLLC/basis_universal", "Optimization", "REJECTED", "Procedural canvas textures; no KTX2 pipeline."),
    ("pmndrs/detect-gpu", "Optimization", "CORE", "ADOPTED runtime v5.0.70 in src/engine/engine.ts; benchmarks served locally under public/detect-gpu/benchmarks."),
    ("RenaudRohlinger/stats-gl", "Optimization", "REJECTED", "Diagnostics overlay already reports FPS/frame p95/draw calls/triangles/heap/GPU."),
    ("GoogleChromeLabs/comlink", "Optimization", "REJECTED", "No web-worker heavy computation currently; world build is offline."),
    ("yoannmoinet/nipplejs", "Touch", "REJECTED", "Custom joystick (~60 lines) handles pointerdown/move/up + touch capture; tested in E2E."),
    ("pmndrs/use-gesture", "Touch", "REJECTED", "React-oriented; UI is vanilla TS DOM."),
    ("ThFrAng/Three.js-PointerLockControls-mobile", "Touch", "REJECTED", "Pointer lock + drag look already in src/input/input.ts for desktop and touch."),
    ("sparkjsdev/spark", "Touch", "REJECTED", "Gaussian splat renderer not needed; no splat data."),
    ("vite-pwa/vite-plugin-pwa", "Offline", "REJECTED", "Hand-written sw.js (1.8 kB) verified in E2E: shell precache, offline pack, same-origin only."),
    ("GoogleChrome/workbox", "Offline", "REJECTED", "Workbox runtime not needed for the small shell; avoids extra runtime dependency."),
    ("dexie/Dexie.js", "Storage", "REJECTED", "IndexedDB wrapper in src/storage/storage.ts (~60 lines) covers saves/list/delete/estimate."),
    ("jakearchibald/idb", "Storage", "REJECTED", "Same as Dexie: no need for a wrapper at this size."),
    ("101arrowz/fflate", "Storage", "REJECTED", "No compression needed; saves are small JSON."),
    ("microsoft/playwright", "Testing", "CORE", "E2E verification of 23 checks across 5 viewports (dev dependency)."),
    ("vitest-dev/vitest", "Testing", "CORE", "Unit tests for astronomy, navigation, projection, weather (dev dependency)."),
    ("dequelabs/axe-core", "Testing", "CORE", "ADOPTED dev v4.14.1 in tests/e2e/a11y.mjs; 0 WCAG 2.1 AA + best-practice violations in main and settings views."),
    ("GoogleChrome/lighthouse", "Testing", "OPTIONAL", "Not adopted: needs a full Chrome trace run per build; Playwright perf timings + diagnostics cover our loop. Revisit before public release."),
    ("chrislaupama/threejs-game-studio", "Reference", "REFERENCE", "Open-world structure ideas (mode manager, terrain loop); not copied."),
    ("nicksonthc/ghibli-threejs", "Reference", "REFERENCE", "Atmosphere/toon reference only; art direction not imitated."),
    ("google/elephant-goldfish-model", "Methodology", "REFERENCE", "Goldfish independent-review checklist applied in docs/REVIEWS.md (run as self-review; fresh-context worker unavailable)."),
    ("obra/superpowers", "Methodology", "REFERENCE", "Workflow applied via the installed skill: spec, task graph, TDD, verification."),
    ("DietrichGebert/ponytail", "Methodology", "REFERENCE", "Lazy-senior rule applied; this registry records every rejection reason."),
    ("JuliusBrussee/caveman", "Methodology", "REFERENCE", "Terse status reporting; evidence preserved."),
    ("nextlevelbuilder/ui-ux-pro-max-skill", "Methodology", "REFERENCE", "Design-system tokens/contrast/responsive layout checklist applied in styles.css."),
    ("heydamir/unslop", "Methodology", "REFERENCE", "Visual quality checklist applied in review."),
    ("miqdadbadjuber/anti-slop", "Methodology", "REFERENCE", "UI/copy/code anti-slop gates listed in QUALITY_GATES.md G18."),
]


def gh(path):
    try:
        out = subprocess.run(["gh", "api", path], capture_output=True, text=True, timeout=25)
        if out.returncode != 0:
            return None, (out.stderr or "").strip().splitlines()[0][:160] if out.stderr else "error"
        return json.loads(out.stdout), None
    except Exception as e:  # noqa: BLE001
        return None, str(e)[:160]


def main():
    existing = {}
    if OUT.exists():
        try:
            existing = {e["repo"]: e for e in json.loads(OUT.read_text(encoding="utf-8")).get("repos", [])}
        except Exception:
            existing = {}
    rows = []
    for repo, section, decision, reason in REGISTRY:
        meta = existing.get(repo)
        if not meta or "error" in meta:
            data, err = gh(f"repos/{repo}")
            if err:
                meta = {"repo": repo, "section": section, "decision": decision, "reason": reason, "error": err}
            else:
                meta = {
                    "repo": repo, "section": section, "decision": decision, "reason": reason,
                    "url": data.get("html_url"), "description": (data.get("description") or "")[:140],
                    "language": data.get("language"), "stars": data.get("stargazers_count"),
                    "archived": data.get("archived"), "license": (data.get("license") or {}).get("spdx_id"),
                    "pushed_at": data.get("pushed_at"),
                }
        meta["section"] = section
        meta["decision"] = decision
        meta["reason"] = reason
        rows.append(meta)
    doc = {
        "source": "GitHub REST API via authenticated gh CLI",
        "checked_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "total": len(rows),
        "audited": sum(1 for r in rows if "error" not in r),
        "errors": sum(1 for r in rows if "error" in r),
        "counts": {d: sum(1 for r in rows if r["decision"] == d) for d in ("CORE", "OPTIONAL", "REJECTED", "REFERENCE")},
        "repos": rows,
    }
    OUT.write_text(json.dumps(doc, indent=1), encoding="utf-8")

    lines = ["# Repository audit (§25 GitHub resource registry)", "",
             f"Checked {doc['checked_at']} via GitHub API.", "",
             f"**{doc['total']} repositories** — {doc['counts']['CORE']} CORE, {doc['counts']['OPTIONAL']} OPTIONAL, {doc['counts']['REJECTED']} REJECTED, {doc['counts']['REFERENCE']} REFERENCE. Audited: {doc['audited']}, errors: {doc['errors']}.", "",
             "| Repository | Section | Stars | License | Archived | Last push | Decision | Reason |",
             "| --- | --- | --- | --- | --- | --- | --- | --- |"]
    for r in rows:
        if "error" in r:
            lines.append(f"| {r['repo']} | {r['section']} | — | — | — | — | {r['decision']} | {r['reason']} *(audit error: {r['error']})* |")
        else:
            lines.append(f"| [{r['repo']}]({r['url']}) | {r['section']} | {r['stars']} | {r['license'] or '?'} | {'yes' if r['archived'] else 'no'} | {str(r['pushed_at'])[:10]} | **{r['decision']}** | {r['reason']} |")
    MD.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps({k: doc[k] for k in ("total", "audited", "errors", "counts")}))
    for r in rows:
        print(f"{r['decision']:9s} {r['repo']:46s} {r.get('stars', '-')!s:>7} {str(r.get('license')):12s} arch={r.get('archived')} push={str(r.get('pushed_at'))[:10]}")


if __name__ == "__main__":
    sys.exit(main())
