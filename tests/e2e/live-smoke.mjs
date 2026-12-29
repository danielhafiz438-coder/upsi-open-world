// Live smoke check for the GitHub Pages deployment.
// Usage: node tests/e2e/live-smoke.mjs https://danielhafiz438-coder.github.io/upsi-open-world/
import { chromium } from 'playwright';
import { existsSync, readdirSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const URL = process.argv[2] || 'https://danielhafiz438-coder.github.io/upsi-open-world/';

function findChromium() {
  const base = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright');
  if (!existsSync(base)) return undefined;
  const dirs = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d));
  dirs.sort((a, b) => Math.abs(parseInt(a.split('-')[1]) - 1187) - Math.abs(parseInt(b.split('-')[1]) - 1187));
  for (const d of dirs) {
    for (const sub of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
      const p = path.join(base, d, sub);
      if (existsSync(p)) return p;
    }
  }
  return undefined;
}

const errors = [];
const browser = await chromium.launch({
  headless: true,
  executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 200)}`));
page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()} ${r.url()}`); });

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__upsi && !document.getElementById('loading'), null, { timeout: 120000 });
await page.evaluate(() => {
  const u = window.__upsi;
  u.env.setLocalTime(2026, 5, 21, 10, 0);
  u.env.setPreset('partly');
});
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join('screenshots', '16-live-github-pages.png') });

const info = await page.evaluate(() => {
  const u = window.__upsi;
  return {
    title: document.title,
    fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight}`),
    inter: document.fonts.check('16px Inter'),
    world: u.world ? { buildings: u.world.data.buildings.length, roads: u.world.data.roads.length } : null,
    mode: u.controller.mode,
    marker: !!document.getElementById('loading'),
    location: location.href,
  };
});
console.log(JSON.stringify({ url: URL, info, errors, errorCount: errors.length }, null, 2));
await browser.close();
process.exit(errors.length === 0 && info.world ? 0 : 1);
