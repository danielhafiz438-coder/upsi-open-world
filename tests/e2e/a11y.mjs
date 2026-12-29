// Accessibility audit (axe-core) against a running UPSI Open World build.
// Usage: node tests/e2e/a11y.mjs [http://localhost:4173/]
// Writes benchmarks/a11y-report.json and exits 1 on serious/critical violations.
import { chromium } from 'playwright';
import { existsSync, readdirSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const URL = process.argv[2] || 'http://localhost:4173/';
const AXE = path.resolve('node_modules', 'axe-core', 'axe.min.js');

function findChromium() {
  const base = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright');
  if (!existsSync(base)) return undefined;
  const dirs = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d));
  dirs.sort((a, b) => Math.abs(parseInt(a.split('-')[1]) - 1187) - Math.abs(parseInt(b.split('-')[1]) - 1187));
  for (const d of dirs) for (const sub of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
    const p = path.join(base, d, sub);
    if (existsSync(p)) return p;
  }
  return undefined;
}

const browser = await chromium.launch({
  headless: true, executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => !!window.__upsi && !document.getElementById('loading'), null, { timeout: 120000 });
await page.waitForTimeout(600);
await page.addScriptTag({ content: readFileSync(AXE, 'utf8') });

const runAxe = () => page.evaluate(async () => {
  // @ts-ignore axe is injected at runtime
  const r = await window.axe.run(document, { resultTypes: ['violations'], runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] } });
  return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 4).map((n) => n.target.join(' ')) }));
});

const views = { main: await runAxe() };
// open the settings dialog and audit it too
await page.click('#btn-settings').catch(() => {});
await page.waitForTimeout(400);
views.settings = await runAxe();

const all = [...views.main.map((v) => ({ ...v, view: 'main' })), ...views.settings.map((v) => ({ ...v, view: 'settings' }))];
const bad = all.filter((v) => v.impact === 'serious' || v.impact === 'critical');
mkdirSync('benchmarks', { recursive: true });
writeFileSync('benchmarks/a11y-report.json', JSON.stringify({ url: URL, checked_at: new Date().toISOString(), axe: 'axe-core', views, seriousOrCritical: bad.length }, null, 2));
console.log(JSON.stringify({ violations: all.map((v) => `${v.view}:${v.id}(${v.impact},${v.nodes})`), seriousOrCritical: bad.length, details: all }, null, 2));
await browser.close();
process.exit(bad.length === 0 ? 0 : 1);
