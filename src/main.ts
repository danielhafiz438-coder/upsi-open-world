import './ui/styles.css';
import * as THREE from 'three';
import { Engine } from './engine/engine';
import { Terrain } from './geospatial/terrain';
import { project, unproject, CAMPUS } from './geospatial/projection';
import { createWorld, loadWorldData, type WorldRuntime } from './world/world';
import { buildStreetLights } from './world/streetlights';
import { Environment, type TimeMode } from './environment/environment';
import { fetchLiveWeather, readWeatherCache, presetWeather, type Condition, type WeatherState } from './environment/weather';
import { RoadGraph } from './navigation/graph';
import { Traffic } from './traffic/traffic';
import { AudioEngine } from './audio/audio';
import { Input } from './input/input';
import { Controller, type ModeName } from './modes/controller';
import { UI, type UIActions, type UIState } from './ui/ui';
import { saveSession, requestPersistent, storageEstimate, type SavedSession } from './storage/storage';
import type { LandmarkSpec } from './world/types';
import type { Collider } from './world/buildings';
import font400Url from './assets/fonts/Inter-400.woff2?url';
import font700Url from './assets/fonts/Inter-700.woff2?url';

// Bundled Inter via hashed URLs so the app works at the domain root or under a sub-path (e.g. GitHub Pages)
{
  const style = document.createElement('style');
  style.textContent =
    `@font-face{font-family:'Inter';src:url(${JSON.stringify(font400Url)}) format('woff2');font-weight:400;font-display:swap}` +
    `@font-face{font-family:'Inter';src:url(${JSON.stringify(font700Url)}) format('woff2');font-weight:700;font-display:swap}`;
  document.head.append(style);
}

const SETTINGS_KEY = 'upsi-openworld.settings.v1';
const OFFLINE_CACHE = 'upsi-world-pack-v1';

interface PersistedSettings {
  lang: 'en' | 'ms';
  quality: string;
  fov: number;
  sensitivity: number;
  invertY: boolean;
  reduceMotion: boolean;
  uiScale: number;
  volume: number;
  muted: boolean;
  traffic: number;
  peds: number;
}

const DEFAULTS: PersistedSettings = {
  lang: 'en', quality: 'auto', fov: 60, sensitivity: 1, invertY: false, reduceMotion: false,
  uiScale: 1, volume: 0.6, muted: false, traffic: 0.6, peds: 0.6,
};

function loadSettings(): PersistedSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...DEFAULTS };
}
function storeSettings(s: PersistedSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* quota */ }
}

function download(name: string, content: string | Blob, type = 'application/json') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function boot() {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  let engine: Engine;
  try {
    engine = new Engine(canvas);
  } catch (err) {
    document.getElementById('loading')?.remove();
    const box = document.getElementById('error-box')!;
    box.hidden = false;
    document.getElementById('error-text')!.textContent = 'This browser or device could not create a WebGL 2 context. The 3D world cannot be displayed here.';
    console.error(err);
    return;
  }
  const loading = (pct: number, text: string) => {
    const fill = document.getElementById('loading-fill');
    const step = document.getElementById('loading-step');
    if (fill) fill.style.width = `${pct}%`;
    if (step) step.textContent = text;
  };
  let ui: UI | null = null;
  try {
    const settings = loadSettings();
    loading(8, 'Loading elevation grid (Terrarium DEM)…');
    const terrain = await Terrain.load('./data/terrain/');
    loading(30, 'Loading OpenStreetMap world data…');
    const worldData = await loadWorldData('./');
    let overrides: LandmarkSpec[] = [];
    try {
      overrides = await (await fetch('./data/overrides/landmarks.json')).json();
    } catch { overrides = []; }
    loading(48, 'Building terrain and architecture…');
    const world = createWorld(worldData, terrain, overrides);
    const lights = buildStreetLights(worldData, terrain);
    engine.scene.add(world.group, world.terrainGroup, lights.group);
    const specMap = world.specs;

    loading(64, 'Starting environment systems…');
    const wetMats: THREE.MeshStandardMaterial[] = [world.facadeMats['wall:modern'], world.facadeMats['wall:glass']].filter(Boolean);
    const terrainMat = (world.terrainGroup.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    wetMats.push(terrainMat);
    const env = new Environment(engine.scene, { lat: CAMPUS.ksajs.lat, lon: CAMPUS.ksajs.lon, wetMaterials: wetMats });
    env.setWeather(presetWeather('partly', env.weather), 'Custom weather');
    const cached = readWeatherCache();
    if (cached) env.setWeather({ ...cached.state, stale: true, source: 'live' }, 'Cached Open-Meteo data (refreshing…)');

    loading(76, 'Indexing roads and navigation…');
    const graph = RoadGraph.build(worldData.roads);
    const traffic = new Traffic(engine.scene, worldData, terrain);
    traffic.density = settings.traffic;
    traffic.pedDensity = settings.peds;
    const audio = new AudioEngine();
    audio.setVolume(settings.volume);
    audio.setMuted(settings.muted);
    const input = new Input();
    input.wantLock = false;
    input.attach(canvas);

    const controller = new Controller({
      input, terrain, world, engine, audio, camera: engine.camera, scene: engine.scene,
      onSelect: (c) => { if (c) ui?.renderInfo(c); else ui?.clearInfo(); },
      onModeChange: (m) => { ui?.setMode(m); input.wantLock = m !== 'earth'; },
      onToast: (m) => ui?.toast(m),
      onInterior: (inside) => { ui?.toast(inside ? 'Perpustakaan Tuanku Bainun — provisional interior layout (I2)' : 'Back outside'); },
    });
    controller.settings.fov = settings.fov;
    controller.settings.sensitivity = 0.0022 * settings.sensitivity;
    controller.settings.invertY = settings.invertY;
    controller.settings.reduceMotion = settings.reduceMotion;
    controller.settings.collision = true;
    input.wantLock = false;
    engine.camera.fov = settings.fov;
    engine.camera.updateProjectionMatrix();
    let diagVisible = new URLSearchParams(location.search).has('dev');
    let lastSave: SavedSession | null = null;
    let recorder: MediaRecorder | null = null;
    let recoChunks: Blob[] = [];

    const finishWeather = (r: Awaited<ReturnType<typeof fetchLiveWeather>>) => {
      env.setWeather(r.state, r.note);
      ui?.setWeatherUI(r.state);
    };
    // live weather on startup, if network is available
    fetchLiveWeather(CAMPUS.ksajs.lat, CAMPUS.ksajs.lon).then(finishWeather).catch(() => undefined);

    const findColliderAt = (x: number, z: number): Collider | null => world.buildingAt(x, z);

    const actions: UIActions = {
      setLang: (l) => { settings.lang = l; storeSettings(settings); ui!.lang = l; ui!.applyI18n(); ui!.setMode(controller.mode); },
      setMode: (m) => {
        if (m === 'cinematic' && controller.mode !== 'cinematic') controller.setMode('cinematic');
        else controller.setMode(m);
        input.wantLock = m !== 'earth';
      },
      search: (q) => world.search(q).map((it) => ({ ...it, sub: `${it.sub} · ${(unproject(it.x, it.z).lat).toFixed(4)}, ${(unproject(it.x, it.z).lon).toFixed(4)}` })),
      onResult: (item) => {
        if (controller.mode === 'earth') {
          controller.earth.target.set(item.x, terrain.sample(item.x, item.z), item.z);
          controller.earth.dist = Math.min(controller.earth.dist, 420);
        } else {
          const [rx, rz] = world.resolveCollision(item.x + 6, item.z + 6, 0.5);
          controller.teleport(rx, rz);
        }
        const col = findColliderAt(item.x, item.z);
        if (col) { controller.selected = col; ui!.renderInfo(col); }
        ui!.toast(item.label);
      },
      onDirections: (item) => { void item; },
      onTeleportSelected: () => {
        if (!controller.selected) return;
        const cx = (controller.selected.minX + controller.selected.maxX) / 2;
        const cz = (controller.selected.minZ + controller.selected.maxZ) / 2;
        const [rx, rz] = world.resolveCollision(cx + 14, cz + 14, 0.6);
        controller.teleport(rx, rz, controller.mode === 'earth' ? 'walk' : undefined);
        ui!.toast('Teleported');
      },
      onDirectionsSelected: () => {
        if (!controller.selected) return;
        const cx = (controller.selected.minX + controller.selected.maxX) / 2;
        const cz = (controller.selected.minZ + controller.selected.maxZ) / 2;
        const driveRoute = graph.route([controller.pos.x, controller.pos.z], [cx, cz], { mode: 'drive' });
        const r = driveRoute ?? graph.route([controller.pos.x, controller.pos.z], [cx, cz], { mode: 'walk' });
        if (!r) { ui!.toast('No route found on the road graph'); return; }
        controller.setRoute(r.points);
        ui!.toast(`${driveRoute ? 'Driving' : 'Walking'} route: ${(r.distance / 1000).toFixed(2)} km`);
      },
      onEnterLibrary: () => controller.enterLibrary(),
      closeInfo: () => { controller.selected = null; },
      onQuality: (q) => {
        settings.quality = q;
        storeSettings(settings);
        engine.setPreset(q as Parameters<Engine['setPreset']>[0]);
        env.quality.shadows = engine.quality.shadows;
        env.quality.particleDensity = engine.quality.particleDensity;
        ui!.toast(`Graphics preset: ${q}`);
      },
      onFov: (v) => { settings.fov = v; controller.settings.fov = v; storeSettings(settings); },
      onSensitivity: (v) => { settings.sensitivity = v; controller.settings.sensitivity = 0.0022 * v; storeSettings(settings); },
      onInvert: (b) => { settings.invertY = b; controller.settings.invertY = b; storeSettings(settings); },
      onReduceMotion: (b) => { settings.reduceMotion = b; controller.settings.reduceMotion = b; storeSettings(settings); },
      onUiScale: (v) => { settings.uiScale = v; storeSettings(settings); document.documentElement.style.setProperty('--ui-scale', String(v)); },
      onTimeMode: (m) => {
        env.setTimeMode(m as TimeMode);
        if (m === 'custom' || m === 'accelerated' || m === 'frozen') env.customTime = env.customTime ?? new Date();
        const myt = new Date(env.customTime.getTime() + 8 * 3600000);
        ui!.setTimeUI(m, myt, env.timeScale);
      },
      onCustomDate: (y, mo, d, h, mi) => {
        env.setLocalTime(y, mo, d, h, mi);
        ui!.setTimeUI('frozen', new Date(Date.UTC(y, mo, d, h, mi)), env.timeScale);
      },
      onTimeSpeed: (k) => { env.timeScale = k; },
      onResetTime: () => { env.resetToRealWorld(); ui!.setTimeUI('real', new Date(Date.now() + 8 * 3600000), env.timeScale); ui!.toast('Time reset to real world (Asia/Kuala_Lumpur)'); },
      onWeatherLive: () => {
        ui!.toast('Fetching live weather from Open-Meteo…');
        fetchLiveWeather(CAMPUS.ksajs.lat, CAMPUS.ksajs.lon).then((r) => {
          finishWeather(r);
          ui!.toast(r.live ? 'Live weather updated (Open-Meteo)' : r.note);
        });
      },
      onWeatherPreset: (c) => { env.setPreset(c as Condition); ui!.setWeatherUI(env.weather); },
      onWeatherParam: (k, v) => {
        const w: WeatherState = { ...env.weather, [k]: v, source: 'custom', stale: false };
        env.setWeather(w, 'Custom weather');
        ui!.setWeatherUI(w);
      },
      onAudioVolume: (v) => { settings.volume = v; audio.setVolume(v); storeSettings(settings); },
      onAudioMute: (b) => { settings.muted = b; audio.setMuted(b); storeSettings(settings); },
      onTraffic: (v) => { settings.traffic = v; traffic.density = v; storeSettings(settings); },
      onPeds: (v) => { settings.peds = v; traffic.pedDensity = v; storeSettings(settings); },
      onSimSpeed: (v) => { traffic.simSpeed = v; },
      onFreeze: (b) => { traffic.frozen = b; },
      onCollision: (b) => { controller.settings.collision = b; },
      onResetWorld: () => {
        controller.resetToSpawn();
        ui!.toast('World state reset');
      },
      onSave: async (name) => {
        const s: SavedSession = {
          name, savedAt: Date.now(), mode: controller.mode,
          x: controller.pos.x, y: controller.pos.y, z: controller.pos.z,
          yaw: controller.yaw, pitch: controller.pitch,
          vehicle: controller.vehicle.present ? { x: controller.vehicle.x, z: controller.vehicle.z, heading: controller.vehicle.heading } : null,
          timeMode: env.timeMode, customTime: env.customTime.toISOString(), weather: env.weather,
          waypoints: controller.route ? [] : [],
        };
        lastSave = s;
        await saveSession(s);
        ui!.toast('Session saved');
      },
      onLoad: (s) => {
        controller.teleport(s.x, s.z);
        controller.yaw = s.yaw; controller.pitch = s.pitch;
        controller.pos.y = s.y;
        if (s.vehicle) {
          controller.vehicle.present = true;
          controller.vehicle.x = s.vehicle.x; controller.vehicle.z = s.vehicle.z; controller.vehicle.heading = s.vehicle.heading;
        }
        env.setTimeMode(s.timeMode as TimeMode);
        if (s.customTime) env.customTime = new Date(s.customTime);
        if (s.weather) { env.setWeather(s.weather as WeatherState, 'Restored session weather'); ui!.setWeatherUI(env.weather); }
        controller.setMode(s.mode as ModeName);
        ui!.toast('Session restored');
      },
      onExportSave: () => {
        if (!lastSave) { ui!.toast('Save a session first'); return; }
        download('upsi-openworld-save.json', JSON.stringify(lastSave, null, 2));
        ui!.toast('Save exported');
      },
      onOfflineDownload: async () => {
        if (!('caches' in window)) return 'Cache Storage is not available in this browser';
        try {
          const cache = await caches.open(OFFLINE_CACHE);
          const urls = ['./', './index.html', './data/world/world.json', './data/terrain/heightgrid.json', './data/terrain/heightgrid.f32', './data/overrides/landmarks.json', './manifest.webmanifest', './icon.svg'];
          const failed: string[] = [];
          for (const u of urls) {
            try {
              const res = await fetch(u, { cache: 'reload' });
              if (!res.ok) { failed.push(`${u} (${res.status})`); continue; }
              await cache.put(u, res);
            } catch (err) { failed.push(`${u} (${(err as Error).message})`); }
          }
          await requestPersistent();
          let count = (await cache.keys()).length;
          try {
            const keys = await cache.keys();
            count = keys.length;
            // also cache the built app shell assets referenced by index.html
            const html = await (await fetch('./index.html')).text();
            const assets = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.(?:js|css))"/g)].map((m) => './' + m[1]);
            for (const a of assets) { await cache.add(a).catch(() => undefined); count++; }
          } catch { /* optional */ }
          const est = await storageEstimate();
          ui!.toast('Offline pack cached');
          return `Cached ${count} files${est ? ` · ${est.usageMb} MB used` : ''}${failed.length ? ` · failed: ${failed.join(', ')}` : ''}`;
        } catch (err) {
          return 'Offline caching failed: ' + (err as Error).message;
        }
      },
      onOfflineClear: async () => {
        if (!('caches' in window)) return 'Cache Storage is not available';
        const ok = await caches.delete(OFFLINE_CACHE);
        ui!.toast('Offline data cleared');
        return ok ? 'Offline pack removed' : 'No offline pack found';
      },
      onCreator: (action, value) => {
        if (action === 'add') controller.addKeyframe();
        else if (action === 'play') {
          const c = controller.cinematic;
          if (c.playing) { controller.playCinematic(false); } else {
            if (c.keys.length < 2) { ui!.toast('Add at least two keyframes first'); return; }
            controller.setMode('cinematic');
            controller.settings.thirdPerson = false;
            controller.playCinematic(true);
          }
        } else if (action === 'clear') { controller.clearKeyframes(); ui!.toast('Camera path cleared'); }
        else if (action === 'shot') {
          const data = engine.screenshot('image/png');
          const a = document.createElement('a');
          a.href = data; a.download = `upsi-openworld-${Date.now()}.png`; a.click();
          ui!.toast('Screenshot saved');
        } else if (action === 'export') {
          download('upsi-openworld-camera-path.json', controller.exportCinematicJSON());
          ui!.toast('Camera path exported');
        } else if (action === 'record') {
          if (recorder && recorder.state === 'recording') {
            recorder.stop();
            return;
          }
          const stream = (canvas as HTMLCanvasElement & { captureStream?: (fps: number) => MediaStream }).captureStream?.(60);
          if (!stream || typeof MediaRecorder === 'undefined') { ui!.toast('Video recording is not supported in this browser'); return; }
          try {
            recoChunks = [];
            recorder = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm' });
            recorder.ondataavailable = (e) => { if (e.data.size) recoChunks.push(e.data); };
            recorder.onstop = () => {
              download(`upsi-openworld-${Date.now()}.webm`, new Blob(recoChunks, { type: 'video/webm' }), 'video/webm');
              ui!.toast('Recording saved (WebM)');
            };
            recorder.start();
            ui!.toast('Recording… press Record again to stop');
          } catch (err) { ui!.toast('Recording failed: ' + (err as Error).message); }
        } else if (action === 'fov') {
          controller.settings.fov = Number(value);
          engine.camera.fov = Number(value);
        } else if (action === 'roll') { controller.cinematic.roll = Number(value); }
        else if (action === 'duration') { controller.cinematic.duration = Math.max(2, Number(value)); }
        else if (action === 'aspect') {
          const guides = document.getElementById('guides')!;
          const frame = document.getElementById('guides-frame')!;
          if (value === '__zoomIn') { controller.earth.dist = Math.max(20, controller.earth.dist * 0.7); return; }
          if (value === '__zoomOut') { controller.earth.dist = Math.min(7000, controller.earth.dist * 1.4); return; }
          if (!value || value === 'none') { guides.hidden = true; return; }
          guides.hidden = false;
          const [rw, rh] = String(value).split(':').map(Number);
          const vw = window.innerWidth, vh = window.innerHeight;
          const ar = rw / rh;
          let w = vw, h = vw / ar;
          if (h > vh) { h = vh; w = vh * ar; }
          frame.style.width = `${w}px`;
          frame.style.height = `${h}px`;
        }
      },
    };

    ui = new UI(actions, worldData, specMap, settings.lang);
    document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale));
    ui.setTouchDevice(input.isTouch());
    ui.setMode('earth');
    ui.setWeatherUI(env.weather);
    ui.setTimeUI('real', new Date(Date.now() + 8 * 3600000), env.timeScale);
    const qSel = document.getElementById('q-preset') as HTMLSelectElement | null;
    if (qSel) qSel.value = settings.quality;
    const fovEl = document.getElementById('q-fov') as HTMLInputElement | null;
    if (fovEl) { fovEl.value = String(settings.fov); const o = document.getElementById('q-fov-out'); if (o) o.textContent = `${settings.fov}°`; }
    const sensEl = document.getElementById('q-sens') as HTMLInputElement | null;
    if (sensEl) { sensEl.value = String(Math.round(settings.sensitivity * 100)); const o = document.getElementById('q-sens-out'); if (o) o.textContent = settings.sensitivity.toFixed(1); }
    const uiEl = document.getElementById('q-ui') as HTMLInputElement | null;
    if (uiEl) uiEl.value = String(settings.uiScale);
    const volEl = document.getElementById('au-vol') as HTMLInputElement | null;
    if (volEl) volEl.value = String(settings.volume);
    if (settings.quality !== 'auto') engine.setPreset(settings.quality as Parameters<Engine['setPreset']>[0]);
    env.quality.shadows = engine.quality.shadows;
    env.quality.particleDensity = engine.quality.particleDensity;

    // pointer picking / dblclick teleport in Earth mode
    let downAt = { x: 0, y: 0, t: 0 };
    canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerup', (e) => {
      if (e.button !== 0) return;
      const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
      if (controller.mode === 'earth' && moved < 5) {
        controller.pickAt(e.clientX, e.clientY);
      }
    });
    canvas.addEventListener('dblclick', (e) => {
      if (controller.mode !== 'earth') return;
      const pt = controller.groundPointAt(e.clientX, e.clientY);
      if (pt) { controller.teleport(pt[0], pt[1], 'walk'); controller.pitch = 0; }
    });

    // touch joystick
    const joy = document.getElementById('joy');
    const knob = document.getElementById('joy-knob');
    if (joy && knob) {
      let joyId: number | null = null;
      const center = () => { const r = joy.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 - 22 }; };
      const moveJoy = (e: PointerEvent) => {
        const c = center();
        let dx = e.clientX - c.x, dy = e.clientY - c.y;
        const len = Math.hypot(dx, dy);
        if (len > c.r) { dx = (dx / len) * c.r; dy = (dy / len) * c.r; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        input.mobile.moveX = dx / c.r;
        input.mobile.moveY = dy / c.r;
      };
      joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; try { joy.setPointerCapture(e.pointerId); } catch { /* synthetic pointers have no capture */ } moveJoy(e); });
      joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) moveJoy(e); });
      const end = (e: PointerEvent) => {
        if (e.pointerId !== joyId) return;
        joyId = null;
        knob.style.transform = 'translate(0px, 0px)';
        input.mobile.moveX = 0; input.mobile.moveY = 0;
      };
      joy.addEventListener('pointerup', end);
      joy.addEventListener('pointercancel', end);
    }
    // touch action buttons -> synthetic key events feed the same action map
    document.querySelectorAll<HTMLButtonElement>('.tbtn').forEach((btn) => {
      const code = btn.dataset.code!;
      const press = (e: PointerEvent) => {
        e.preventDefault();
        btn.classList.add('on');
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      };
      const release = () => {
        btn.classList.remove('on');
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });

    // global hotkeys
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') return;
      const modes: Record<string, ModeName> = { Digit1: 'earth', Digit2: 'walk', Digit3: 'drive', Digit4: 'fly', Digit5: 'drone', Digit6: 'cinematic' };
      if (modes[e.code]) { actions.setMode(modes[e.code]); return; }
      if (e.code === 'KeyP' && controller.mode === 'cinematic') actions.onCreator('shot');
      if (e.code === 'KeyK' && controller.mode === 'cinematic') controller.addKeyframe();
      if (e.code === 'KeyV' && controller.mode === 'walk') controller.settings.thirdPerson = !controller.settings.thirdPerson;
      if (e.code === 'KeyD' && e.ctrlKey && e.shiftKey) { diagVisible = !diagVisible; const d = document.getElementById('diag'); if (d) d.hidden = !diagVisible; }
    });

    // audio unlock on first gesture
    const unlock = () => { audio.init(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    // context loss UI
    engine.onContextLost = () => { ui?.setContextLost(true); };
    engine.onContextRestored = () => { ui?.setContextLost(false); ui?.toast('Graphics context restored'); };
    engine.onFrame = (dt) => {
      if (diagVisible) {
        const d = document.getElementById('diag');
        if (d && d.hidden) d.hidden = false;
      }
      // walk-mode vehicle entry prompt handling
      if (controller.mode === 'walk' && !controller.insideLibrary && controller.vehicle.present) {
        const dv = Math.hypot(controller.pos.x - controller.vehicle.x, controller.pos.z - controller.vehicle.z);
        if (dv < 4.2 && input.consume('interact')) {
          controller.setMode('drive');
        }
      }
      controller.update(dt);
      env.update(dt, engine.camera, engine.renderer);
      (world as WorldRuntime & { updateLOD?: (c: THREE.Vector3) => void }).updateLOD?.(engine.camera.position);
      world.setNight(env.nightFactor);
      lights.setNight(env.nightFactor);
      const vehLights = controller.mode === 'drive' ? controller.vehicleLights() : null;
      if (vehLights) { vehLights[0].emissiveIntensity = 0.3 + env.nightFactor * 2.2; vehLights[1].emissiveIntensity = 0.25 + env.nightFactor * 1.4; }
      traffic.update(dt, engine.camera.position, env.nightFactor);
      const mytHour = new Date(env.now.getTime() + 8 * 3600000).getUTCHours() + new Date(env.now.getTime() + 8 * 3600000).getUTCMinutes() / 60;
      traffic.setCounts(mytHour);
      audio.update(dt, { night: env.nightFactor, windSpeed: env.weather.windSpeed, rain: env.weather.rain, indoors: controller.insideLibrary, day: env.dayFactor });
      if (controller.insideLibrary) {
        if (engine.scene.fog) (engine.scene.fog as THREE.FogExp2).density *= 0.05;
      }
      // prompts
      let prompt: string | null = null;
      if (controller.mode === 'walk' && !controller.insideLibrary) {
        if (controller.libraryColliderActive() && controller.nearLibraryDoor()) prompt = 'E — Enter Perpustakaan Tuanku Bainun';
        else if (controller.vehicle.present && Math.hypot(controller.pos.x - controller.vehicle.x, controller.pos.z - controller.vehicle.z) < 4.2) prompt = 'E — Drive vehicle';
      } else if (controller.mode === 'walk' && controller.insideLibrary) prompt = 'Walk to the south entrance to leave';
      else if (controller.mode === 'drive') prompt = 'E — Exit vehicle · V — camera';
      if (controller.mode === 'fly' || controller.mode === 'drone') prompt = 'Space ascend · C / Ctrl descend · Shift boost';
      if (controller.mode === 'earth' && !controller.selected) prompt = 'Click a building for details · double-click the ground to walk there';
      ui!.setPrompt(prompt);

      const d = engine.diagnostics();
      const myt = new Date(env.now.getTime() + 8 * 3600000);
      const state: UIState = {
        mode: controller.mode, x: controller.pos.x, z: controller.pos.z,
        lat: unproject(controller.pos.x, controller.pos.z).lat, lon: unproject(controller.pos.x, controller.pos.z).lon,
        alt: controller.insideLibrary ? controller.interiorFloor * 4.2 + 1.7 : Math.max(0, controller.pos.y - terrain.sample(controller.pos.x, controller.pos.z)),
        yaw: controller.yaw, speedKmh: controller.mode === 'drive' ? Math.abs(controller.vehicle.speed) * 3.6 : 0,
        indoor: controller.insideLibrary, floor: controller.interiorFloor,
        time: env.now, sunrise: env.sunrise, sunset: env.sunset, moonName: env.moonPos.name, moonFrac: env.moonPos.fraction,
        weather: env.weather, weatherNote: env.weatherNote,
        fps: d.fps, frameMs: d.frameMs, p95: d.p95Ms, drawCalls: d.drawCalls, triangles: d.triangles,
        gpu: d.gpu, resolution: d.resolution, memoryMb: d.memoryMb, adaptive: d.adaptiveScale,
        prompt, selected: controller.selected, diag: diagVisible,
        route: controller.route ? Array.from({ length: 0 }, () => [0, 0] as [number, number]) : null,
        keys: controller.cinematic.keys.length,
      };
      ui!.update(state);
    };

    loading(92, 'Compiling shaders…');
    engine.start();
    // first render then reveal the app
    requestAnimationFrame(() => {
      loading(100, 'Ready');
      setTimeout(() => ui!.hideLoading(), 220);
    });

    // expose a small debug handle for local verification scripts (read-only helpers)
    (window as unknown as { __upsi?: unknown }).__upsi = {
      engine, world, terrain, env, controller, graph, traffic, input, ui,
      camp: { ksajs: project(CAMPUS.ksajs.lat, CAMPUS.ksajs.lon), ksas: project(CAMPUS.ksas.lat, CAMPUS.ksas.lon) },
    };
  } catch (err) {
    console.error(err);
    if (ui) ui.showFatal('World data or rendering failed to load: ' + (err as Error).message);
    else {
      document.getElementById('loading')?.remove();
      const box = document.getElementById('error-box');
      if (box) {
        box.hidden = false;
        document.getElementById('error-text')!.textContent = 'World data failed to load: ' + (err as Error).message;
      }
    }
  }
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

boot().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading');
  if (l) l.remove();
  const box = document.getElementById('error-box');
  if (box) { box.hidden = false; document.getElementById('error-text')!.textContent = String(err); }
});
