# UPSI Open World — User Guide

## Launch
1. Double-click `START-UPSI-OPEN-WORLD.bat` in the project folder.
2. The console builds if needed, starts the server at `http://localhost:4173/` and opens your browser.
3. To stop, close the console window (or press Ctrl+C) — the server shuts down gracefully.
4. Phones/tablets on the same Wi-Fi: run `START-UPSI-OPEN-WORLD-LAN.bat` and open the printed address. This is private-network only; never expose port 4173 to the internet.

## Screen layout
- Top: mode bar (Earth, Walk, Drive, Fly, Drone, Creator), search box, Settings gear.
- Bottom-left: coordinates, altitude/floor, campus clock (Malaysia time), weather + source badge (live / cached / custom).
- Bottom-right: compass and minimap (roads, land use, your arrow, route line, selected building outline).
- Centre prompt: what the interact key does right now.

## Modes
- **Earth** (key 1) — drag to orbit, right-drag or Shift+drag to pan, wheel to zoom, Q/E rotate. Click a building for its information card. Double-click the ground to land there and walk.
- **Walk** (2) — WASD move, mouse look, Shift sprint, Space jump, C/Ctrl crouch, V toggles third person. Near Perpustakaan Tuanku Bainun's entrance, press E to go inside; walk back to the south doorway to leave.
- **Drive** (3) — spawns a car where you stand. W/S throttle/brake, A/D steer, Space handbrake, V camera, E exits. Traffic keeps left as in Malaysia.
- **Fly** (4) — WASD flight, Space up, C/Ctrl down, Shift boost, mouse look.
- **Drone** (5) — slow damped hover camera.
- **Creator** (6) — free camera; add keyframes (K or button), set duration/FOV/roll, Play to preview, choose a frame guide (16:9, 9:16, 1:1, 21:9), capture PNG (P), export camera path JSON, record WebM where supported.

## Settings
- **Graphics**: Auto/Low/Medium/High/Ultra preset (Auto detects device), FOV, look sensitivity, invert Y, reduce motion, UI scale.
- **Time**: real time, custom date/time (Malaysia), accelerated, frozen. Shows today's sunrise, sunset and moon phase for Tanjong Malim.
- **Weather**: fetch live Open-Meteo weather (labelled live or cached), presets (clear → thunderstorm), sliders for cloud, rain, fog, wind speed and direction. Weather source and timestamp are shown in the panel and status card.
- **Audio**: master volume, mute. Sound begins after your first click/key press (browser policy).
- **Simulation**: traffic density, pedestrian density, simulation speed, freeze, collision toggle, reset world. Traffic and pedestrians are simulated on real OpenStreetMap roads.
- **Controls**: key reference.
- **Language**: English / Bahasa Melayu.
- **Offline**: download the offline pack (caches app shell + world data in this browser), see storage usage, clear offline data.
- **Saves**: name and save your session, load, delete, export a save as JSON.
- **Developer**: diagnostics overlay toggle (also `?dev=1` or Ctrl+Shift+D).

## Tips
- Search "perpustakaan", "masjid", "akademik" to jump between landmarks.
- After selecting a building, press **Directions** to draw a walking/driving route from where you stand. **Teleport here** moves you next to it.
- To explore Kampus Sultan Azlan Shah, search for "Kompleks Akademik" or drag the Earth view north ~4.6 km.
- Weather and time are independent: you can use live weather with a custom night, or a custom thunderstorm at real time.
- Offline: once the offline pack is cached, reloading without a network keeps the world, search, navigation, interiors and custom weather working; live weather is clearly marked as cached/stale.

## Troubleshooting
- Black page: your browser could not create WebGL 2 — use a recent Chrome, Edge, Firefox or Safari.
- "World data failed to load": start the app through the launcher or `npm run start`, not by opening `index.html` directly.
- Fonts look plain: the local server must be running (it serves `fonts/`).
- If the graphics context is lost (GPU reset, tab backgrounded a long time), the app shows a restore message and recovers when the browser restores the context.
