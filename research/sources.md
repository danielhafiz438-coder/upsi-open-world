# Research notes — sources consulted (2026-12-30)

## Geography
- Nominatim lookup "Universiti Pendidikan Sultan Idris" → node 14387158858 (FMSP UPSI, Tanjong Malim, Muallim, Perak, 35900): 3.6819398, 101.5246195.
- Overpass (mirror maps.mail.ru/osm/tools/overpass/api/interpreter, bbox 3.670–3.736 N, 101.498–101.552 E) — raw output in `data/osm/world.osm.json`:
  - 701 buildings, 1,800 road ways, 136 land-use/leisure areas, 6 water bodies, 116 named POIs, 22 bus stops.
  - Two campus polygons (`amenity=university` relations/ways): Kampus Sultan Abdul Jalil Shah (Tanjong Malim) around 3.685, 101.525 and Kampus Sultan Azlan Shah (Proton City) around 3.724, 101.527.
  - Named campus landmarks found in OSM: Perpustakaan Tuanku Bainun, Masjid Al-Mursyidin, Muzium Pendidikan Nasional, Kompleks Akademik, Bangunan E-Learning, Kompleks Malim Sarjana, Bitarasiswa, Bangunan IPSI, Kompleks Dewan Kuliah, Auditorium, Galeri Seni, Dewan Konvensyen, Bangunan Yusuf Ahmad, Pusat ICT UPSI, Anjung Pateh Gajah Muda.
- Distance between campus reference points: ≈ 4.6 km north along the connecting road corridor (Jalan Slim / Proton City road).

## Elevation
- AWS Open Data Terrain Tiles (Terrarium) z14, `s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`; 12 tiles merged to a 768×1024 grid; elevation 28.4–746.1 m (hills to the east of Tanjong Malim).

## Architectural / institutional references
- Perpustakaan Tuanku Bainun — official library pages (`pustaka2.upsi.edu.my`): five-storey building, 13,063 m² floor area, lifts, exhibition area, bookshop, café, 24-hour reading room, discussion rooms, IT training room, research rooms, surau, viewing room, archive/conservation facilities. Used for the `levels: 5` override and the schematic I2 interior facility list. Facade/massing remain a procedural interpretation.
- UPSI campus pages (`upsi.edu.my/kampus-kami/`) — faculty/building associations (e.g. Kompleks Malim Sarjana for FSK) used as context; no measured plans obtained.
- Other named buildings: only OSM footprints + names; storey counts, roof shapes and facades are explicitly marked `estimated`.

## 360 VR tour (mandatory reference check)
- `https://360vr.my/upsi/` returned HTTP 200 with a ~3 KB client-rendered shell. No panorama metadata, scene identifiers, navigation links or 3D assets are exposed in the served HTML. No extraction, scraping or redistribution was performed; the tour is referenced by link only. Because the tour is client-rendered and no lawful downloadable imagery was available, it could not be used as pixel-level reference for facades.

## Service/network probes
- Open-Meteo: `api.open-meteo.com` reachable (200) — used for live weather (labelled model data).
- Overpass endpoint reliability: overpass-api.de timed out (000); kumi.systems and private.coffee returned 504; maps.mail.ru answered in ~16 s and was used.
- OpenTopography DEM required an API key (401) → Terrarium tiles used instead.
- Tile/style probes: demotiles.maplibre.org 200, tiles.openfreemap.org 200 (not used at runtime; we do not depend on external tile servers).
