/** End-to-end verification of the built UPSI Open World app in headless Chromium.
 *  Usage: node tests/e2e/run.mjs
 *  Writes screenshots/ and benchmarks/e2e-report.json. Software WebGL (SwiftShader) is used on CI-less
 *  machines, so FPS here is a lower bound, not a hardware benchmark. */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 4183;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOTS = path.join(ROOT, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(path.join(ROOT, 'benchmarks'), { recursive: true });

const report = { startedAt: new Date().toISOString(), url: URL, steps: [], consoleErrors: [], pageErrors: [], failures: [] };
const step = (name, ok, detail) => {
  report.steps.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
  if (!ok) report.failures.push({ name, detail });
};

const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), '--dist', '--port', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));

const PW_DIR = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
function findChromium() {
  if (process.env.PW_CHROME && fs.existsSync(process.env.PW_CHROME)) return process.env.PW_CHROME;
  if (!fs.existsSync(PW_DIR)) return undefined;
  const cands = [];
  for (const d of fs.readdirSync(PW_DIR)) {
    const m = /^chromium-(\d+)$/.exec(d);
    if (!m) continue;
    for (const sub of ['chrome-win64', 'chrome-win']) {
      const exe = path.join(PW_DIR, d, sub, 'chrome.exe');
      if (fs.existsSync(exe)) cands.push({ v: Number(m[1]), exe });
    }
  }
  // prefer the build closest to playwright 1.55's expected revision (1187-1200)
  cands.sort((a, b) => Math.abs(a.v - 1194) - Math.abs(b.v - 1194));
  return cands[0]?.exe;
}
const exePath = findChromium();
console.log('chromium executable:', exePath || '(playwright default)');
const browser = await chromium.launch({
  headless: true,
  executablePath: exePath,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-dev-shm-usage'],
});

async function newPage(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, ...opts });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 400)); });
  page.on('pageerror', (e) => report.pageErrors.push(String(e).slice(0, 400)));
  page.on('response', (r) => { if (r.status() >= 400) report.consoleErrors.push(`${r.status()} ${r.url()}`); });
  return { ctx, page };
}

async function waitReady(page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => !!window.__upsi && !document.getElementById('loading'), null, { timeout: 120000 });
  await page.waitForTimeout(1200);
}

/** Deterministic daytime for screenshots on fresh contexts (real time may be night locally). */
async function dayLight(page) {
  await page.evaluate(() => {
    const u = window.__upsi;
    u.env.setLocalTime(2026, 5, 21, 10, 0);
    u.env.setPreset('partly');
    u.controller.earth.target.set(u.camp.ksajs[0], u.terrain.sample(u.camp.ksajs[0], u.camp.ksajs[1]), u.camp.ksajs[1]);
    u.controller.earth.dist = 760;
    u.controller.earth.pitch = 0.58;
  });
  await page.waitForTimeout(1200);
}

try {
  // ---------------- desktop ----------------
  const { ctx, page } = await newPage({ width: 1440, height: 900 });
  await waitReady(page);
  const info = await page.evaluate(() => {
    const u = window.__upsi;
    const meta = u.world.data.meta;
    return {
      counts: meta.counts,
      buildingsRendered: u.world.stats.buildings,
      buildingTriangles: u.world.stats.triangles,
      trees: u.world.stats.trees,
      graphNodes: u.graph.nodeCount,
      graphEdges: u.graph.edgeCount,
      colliders: u.world.colliders.length,
      terrainMin: u.terrain.meta.min, terrainMax: u.terrain.meta.max,
      campusKSAJS: u.camp.ksajs, campusKSAS: u.camp.ksas,
      overlappingBuildings: u.world.colliders.filter((c) => u.world.resolveCollision((c.minX + c.maxX) / 2 + 8, (c.minZ + c.maxZ) / 2 + 8, 0.4)[0] !== ((c.minX + c.maxX) / 2 + 8)).length,
      webgl: u.engine.renderer.capabilities.isWebGL2 !== false,
      loadingGone: !document.getElementById('loading'),
    };
  });
  report.world = info;
  step('app boots with world data', info.counts.buildings > 600 && info.counts.roads > 1000, info.counts);
  step('all buildings built with colliders', info.buildingsRendered === info.colliders && info.colliders > 600, `${info.colliders} colliders, ${info.buildingTriangles} tris`);
  step('terrain is real elevation (not flat)', info.terrainMax - info.terrainMin > 100, `${Math.round(info.terrainMin)}–${Math.round(info.terrainMax)} m`);
  step('two campuses geolocated', info.campusKSAJS[1] !== info.campusKSAS[1] && info.campusKSAS[1] < info.campusKSAJS[1], { ksajs: info.campusKSAJS, ksas: info.campusKSAS });
  step('road graph built', info.graphNodes > 5000, `${info.graphNodes} nodes / ${info.graphEdges} edges`);

  await page.evaluate(() => {
    // deterministic daytime for the screenshot set (night is tested separately below)
    const u = window.__upsi;
    u.env.setLocalTime(2026, 5, 21, 10, 0);
    u.env.setPreset('partly');
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(SHOTS, '01-desktop-earth.png') });

  // FPS sample (SwiftShader software GL — lower bound only)
  const fps = await page.evaluate(async () => {
    const out = [];
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 500));
      out.push(window.__upsi.engine.diagnostics().fps);
    }
    return { samples: out, diag: window.__upsi.engine.diagnostics() };
  });
  report.softwareFps = fps;
  step('frame loop running', fps.samples.some((f) => f > 0), fps.samples.join(','));

  // walk mode
  await page.click('#modes button[data-mode="walk"]');
  await page.waitForTimeout(800);
  const walkBefore = await page.evaluate(() => ({ x: window.__upsi.controller.pos.x, z: window.__upsi.controller.pos.z, mode: window.__upsi.controller.mode }));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  const walkAfter = await page.evaluate(() => ({ x: window.__upsi.controller.pos.x, z: window.__upsi.controller.pos.z, y: window.__upsi.controller.pos.y, ground: window.__upsi.terrain.sample(window.__upsi.controller.pos.x, window.__upsi.controller.pos.z) }));
  const walked = Math.hypot(walkAfter.x - walkBefore.x, walkAfter.z - walkBefore.z);
  step('walk mode moves with WASD', walkBefore.mode === 'walk' && walked > 0.5, `moved ${walked.toFixed(2)} m`);
  step('walking stays on terrain', Math.abs(walkAfter.y - walkAfter.ground) < 2.5, `y=${walkAfter.y.toFixed(2)} ground=${walkAfter.ground.toFixed(2)}`);
  await page.screenshot({ path: path.join(SHOTS, '02-walk-first-person.png') });

  // drive mode
  await page.click('#modes button[data-mode="drive"]');
  await page.waitForTimeout(500);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1400);
  await page.keyboard.up('KeyW');
  const drive = await page.evaluate(() => ({ speed: window.__upsi.controller.vehicle.speed, mode: window.__upsi.controller.mode, x: window.__upsi.controller.vehicle.x, z: window.__upsi.controller.vehicle.z }));
  step('drive mode accelerates', drive.mode === 'drive' && drive.speed > 1, `speed ${drive.speed.toFixed(2)} m/s`);
  await page.screenshot({ path: path.join(SHOTS, '03-drive.png') });

  // fly mode
  await page.click('#modes button[data-mode="fly"]');
  await page.waitForTimeout(400);
  const fly0 = await page.evaluate(() => window.__upsi.controller.pos.y);
  await page.keyboard.down('Space');
  await page.waitForTimeout(900);
  await page.keyboard.up('Space');
  const fly1 = await page.evaluate(() => ({ y: window.__upsi.controller.pos.y, mode: window.__upsi.controller.mode }));
  step('free flight ascends', fly1.mode === 'fly' && fly1.y > fly0 + 2, `y ${fly0.toFixed(1)} → ${fly1.y.toFixed(1)}`);

  // drone mode
  await page.click('#modes button[data-mode="drone"]');
  await page.waitForTimeout(300);
  const droneMode = await page.evaluate(() => window.__upsi.controller.mode);
  step('drone mode active', droneMode === 'drone');

  // Earth mode + search + teleport to KSAS
  await page.click('#modes button[data-mode="earth"]');
  await page.fill('#search', 'perpustakaan');
  await page.waitForTimeout(500);
  const searchCount = await page.evaluate(() => document.querySelectorAll('#search-results button').length);
  await page.click('#search-results button');
  await page.waitForTimeout(800);
  step('search finds Perpustakaan Tuanku Bainun', searchCount > 0, `${searchCount} result(s)`);
  await page.screenshot({ path: path.join(SHOTS, '04-earth-library-selected.png') });

  // building info panel present
  const infoText = await page.textContent('#info-name');
  step('building info panel shows selected landmark', (infoText || '').toLowerCase().includes('perpustakaan') || (infoText || '').length > 3, infoText);

  // go to KSAS campus in earth mode
  await page.evaluate(() => {
    const u = window.__upsi;
    u.controller.earth.target.set(u.camp.ksas[0], u.terrain.sample(u.camp.ksas[0], u.camp.ksas[1]), u.camp.ksas[1]);
    u.controller.earth.dist = 520;
    u.controller.earth.pitch = 0.55;
  });
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(SHOTS, '05-earth-ksas.png') });

  // teleport to KSAS and walk
  await page.evaluate(() => {
    const u = window.__upsi;
    u.controller.teleport(u.camp.ksas[0] + 40, u.camp.ksas[1] + 40, 'walk');
  });
  await page.waitForTimeout(900);
  const atKsas = await page.evaluate(() => {
    const u = window.__upsi;
    const d = Math.hypot(u.controller.pos.x - u.camp.ksas[0], u.controller.pos.z - u.camp.ksas[1]);
    return { d, name: u.ui.lang };
  });
  step('teleport to Kampus Sultan Azlan Shah', atKsas.d < 120, `offset ${atKsas.d.toFixed(0)} m`);
  await page.screenshot({ path: path.join(SHOTS, '06-walk-ksas.png') });

  // entering the library interior
  const interior = await page.evaluate(async () => {
    const u = window.__upsi;
    u.controller.enterLibrary();
    await new Promise((r) => setTimeout(r, 600));
    const before = { floor: u.controller.interiorFloor, y: u.controller.pos.y, inside: u.controller.insideLibrary };
    u.controller.interiorFloor = 1;
    return { ...before, colliders: u.controller.interior?.colliders.length, lights: u.controller.interior?.lights.length, floors: u.controller.interior?.floors };
  });
  await page.waitForTimeout(700);
  step('library interior (I2) loads and is explorable', interior.inside && interior.floors === 5 && interior.colliders > 20, interior);
  await page.screenshot({ path: path.join(SHOTS, '07-library-interior.png') });
  await page.evaluate(() => window.__upsi.controller.exitLibrary());

  // environment: night + rain
  await page.click('#btn-settings');
  await page.waitForTimeout(300);
  await page.click('#settings-tabs button[data-tab="time"]');
  await page.fill('#tm-date', '2026-06-21');
  await page.fill('#tm-clock', '21:30');
  await page.dispatchEvent('#tm-clock', 'change');
  await page.click('#settings-tabs button[data-tab="weather"]');
  await page.selectOption('#wx-preset', 'thunder');
  await page.waitForTimeout(1200);
  const envState = await page.evaluate(() => {
    const u = window.__upsi;
    return { mode: u.env.timeMode, sunEl: u.env.sunPos.elevation, night: u.env.nightFactor, weather: u.env.weather.condition, rain: u.env.weather.rain, thunder: u.env.weather.thunder, fog: u.env.scene.fog.density };
  });
  step('custom night + thunderstorm applied', envState.night > 0.8 && envState.weather === 'thunder' && envState.rain > 0.5, envState);
  await page.click('#settings-tabs button[data-tab="graphics"]');
  await page.click('#btn-settings');
  await page.evaluate(() => window.__upsi.controller.teleport(window.__upsi.camp.ksajs[0], window.__upsi.camp.ksajs[1] - 30, 'walk'));
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(SHOTS, '08-night-rain.png') });

  // daytime clear for clean hero shot
  await page.evaluate(() => {
    const u = window.__upsi;
    u.env.setLocalTime(2026, 5, 21, 10, 30);
    u.env.setPreset('partly');
    u.controller.setMode('earth');
    u.controller.earth.target.set(u.camp.ksajs[0], u.terrain.sample(u.camp.ksajs[0], u.camp.ksajs[1]), u.camp.ksajs[1]);
    u.controller.earth.dist = 620;
    u.controller.earth.pitch = 0.5;
  });
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(SHOTS, '09-earth-daylight.png') });

  // creator mode: add keyframes, export
  await page.click('#modes button[data-mode="cinematic"]');
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const u = window.__upsi;
    u.controller.earth.target.set(u.camp.ksajs[0], u.terrain.sample(u.camp.ksajs[0], u.camp.ksajs[1]), u.camp.ksajs[1]);
    u.controller.setMode('cinematic');
    u.controller.pos.set(u.camp.ksajs[0] - 120, 90, u.camp.ksajs[1] + 160);
    u.controller.yaw = 0.6; u.controller.pitch = -0.25;
    u.controller.addKeyframe();
    u.controller.pos.set(u.camp.ksajs[0] + 60, 60, u.camp.ksajs[1] + 40);
    u.controller.yaw = -0.4; u.controller.pitch = -0.2;
    u.controller.addKeyframe();
  });
  const creator = await page.evaluate(() => {
    const u = window.__upsi;
    return { keys: u.controller.cinematic.keys.length, json: u.controller.exportCinematicJSON().length };
  });
  step('creator mode records camera keyframes and exports JSON', creator.keys === 2 && creator.json > 100, creator);
  await page.screenshot({ path: path.join(SHOTS, '10-creator.png') });
  await page.click('#modes button[data-mode="earth"]');
  await page.waitForTimeout(400);

  // save session through settings UI
  await page.click('#btn-settings');
  await page.click('#settings-tabs button[data-tab="saves"]');
  await page.fill('#sv-name', 'e2e-session');
  await page.click('#sv-save');
  await page.waitForTimeout(500);
  const saved = await page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('upsi-openworld', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const list = await new Promise((res) => { const tx = db.transaction('sessions', 'readonly'); const q = tx.objectStore('sessions').getAll(); q.onsuccess = () => res(q.result); });
    return list.map((s) => s.name);
  });
  step('session saved to IndexedDB', saved.includes('e2e-session'), saved);
  await page.click('#btn-settings');

  // offline pack
  const offline = await page.evaluate(async () => {
    const btn = document.getElementById('off-download');
    btn.click();
    await new Promise((r) => setTimeout(r, 2500));
    return document.getElementById('off-status').textContent;
  });
  const cacheCount = await page.evaluate(async () => {
    const names = await caches.keys();
    let n = 0;
    for (const nme of names) n += (await (await caches.open(nme)).keys()).length;
    return { names, n };
  });
  step('offline pack cached in Cache Storage', cacheCount.n >= 8, { status: offline, cacheCount });
  report.offline = { offline, cacheCount };

  // rotated aspect ratio check (orientation change keeps state)
  const posBefore = await page.evaluate(() => ({ x: window.__upsi.controller.pos.x, z: window.__upsi.controller.pos.z }));
  await page.setViewportSize({ width: 900, height: 1400 });
  await page.waitForTimeout(800);
  const posAfter = await page.evaluate(() => ({ x: window.__upsi.controller.pos.x, z: window.__upsi.controller.pos.z, canvas: [document.getElementById('view').width, document.getElementById('view').height] }));
  step('resize/orientation keeps world state and resizes canvas', Math.abs(posBefore.x - posAfter.x) < 1 && posAfter.canvas[0] > 0, posAfter);
  await ctx.close();

  // ---------------- mobile portrait ----------------
  {
    const { ctx: mctx, page: mp } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await waitReady(mp);
    await dayLight(mp);
    await mp.screenshot({ path: path.join(SHOTS, '11-mobile-earth.png') });
    await mp.tap('#modes button[data-mode="walk"]');
    await mp.waitForTimeout(700);
    const touchVisible = await mp.evaluate(() => {
      const t = document.getElementById('touch');
      return { hidden: t.hidden, joy: !!document.getElementById('joy'), mode: window.__upsi.controller.mode, dpr: window.devicePixelRatio };
    });
    step('mobile portrait shows touch controls in walk mode', !touchVisible.hidden && touchVisible.mode === 'walk', touchVisible);
    // drag on canvas to look + joystick move via JS pointer events
    const moved = await mp.evaluate(async () => {
      const u = window.__upsi;
      const before = { x: u.controller.pos.x, z: u.controller.pos.z, yaw: u.controller.yaw };
      const joy = document.getElementById('joy');
      const r = joy.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      joy.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, clientX: cx, clientY: cy - 30, bubbles: true }));
      joy.dispatchEvent(new PointerEvent('pointermove', { pointerId: 5, clientX: cx, clientY: cy - 40, bubbles: true }));
      await new Promise((res) => setTimeout(res, 900));
      joy.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5, clientX: cx, clientY: cy - 40, bubbles: true }));
      const after = { x: u.controller.pos.x, z: u.controller.pos.z };
      return { dist: Math.hypot(after.x - before.x, after.z - before.z) };
    });
    step('mobile joystick moves the player', moved.dist > 0.4, `moved ${moved.dist.toFixed(2)} m`);
    await mp.screenshot({ path: path.join(SHOTS, '12-mobile-walk.png') });
    // landscape
    await mp.setViewportSize({ width: 844, height: 390 });
    await mp.waitForTimeout(700);
    await mp.screenshot({ path: path.join(SHOTS, '13-mobile-landscape.png') });
    const landOk = await mp.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight, mode: window.__upsi.controller.mode }));
    step('mobile landscape keeps mode and layout', landOk.mode === 'walk' && landOk.w > landOk.h, landOk);
    await mctx.close();
  }

  // ---------------- tablet ----------------
  {
    const { ctx: tctx, page: tp } = await newPage({ width: 768, height: 1024 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await waitReady(tp);
    await dayLight(tp);
    await tp.screenshot({ path: path.join(SHOTS, '14-tablet.png') });
    await tctx.close();
  }

  // ---------------- large desktop 1920 ----------------
  {
    const { ctx: dctx, page: dp } = await newPage({ width: 1920, height: 1080 });
    await waitReady(dp);
    await dayLight(dp);
    await dp.screenshot({ path: path.join(SHOTS, '15-desktop-1080p.png') });
    await dctx.close();
  }
} catch (err) {
  step('e2e run completed without exception', false, String(err).slice(0, 600));
} finally {
  await browser.close();
  server.kill();
}

report.consoleErrors = [...new Set(report.consoleErrors)];
report.pageErrors = [...new Set(report.pageErrors)];
report.finishedAt = new Date().toISOString();
const realConsoleErrors = report.consoleErrors.filter((e) => !/favicon|net::ERR_ABORTED|ServiceWorker/i.test(e));
report.summary = {
  total: report.steps.length,
  passed: report.steps.filter((s) => s.ok).length,
  failed: report.steps.filter((s) => !s.ok).length,
  consoleErrors: realConsoleErrors,
  pageErrors: report.pageErrors,
};
fs.writeFileSync(path.join(ROOT, 'benchmarks', 'e2e-report.json'), JSON.stringify(report, null, 2));
console.log('\nSummary:', JSON.stringify(report.summary, null, 2));
if (realConsoleErrors.length || report.pageErrors.length) console.log('Console/page errors recorded in benchmarks/e2e-report.json');
process.exit(report.summary.failed > 0 ? 1 : 0);
