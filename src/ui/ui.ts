import './styles.css';
import { t, conditionLabel, MODE_LABEL, type Lang } from './i18n';
import type { WorldData, BuildingData, LandmarkSpec } from '../world/types';
import type { Collider } from '../world/buildings';
import type { ModeName } from '../modes/controller';
import type { WeatherState } from '../environment/weather';
import { listSessions, deleteSession, storageEstimate, type SavedSession } from '../storage/storage';

export interface UIState {
  mode: ModeName;
  x: number; z: number; lat: number; lon: number; alt: number;
  yaw: number; speedKmh: number;
  indoor: boolean; floor: number;
  time: Date; sunrise: Date | null; sunset: Date | null; moonName: string; moonFrac: number;
  weather: WeatherState; weatherNote: string;
  fps: number; frameMs: number; p95: number; drawCalls: number; triangles: number; gpu: string; resolution: string; memoryMb: number | null; adaptive: number;
  prompt: string | null;
  selected: Collider | null;
  diag: boolean;
  route: [number, number][] | null;
  keys: number;
}

export interface UIActions {
  setLang(l: Lang): void;
  setMode(m: ModeName): void;
  search(q: string): { label: string; sub: string; x: number; z: number; kind: string }[];
  onResult(item: { label: string; sub: string; x: number; z: number; kind: string }): void;
  onDirections(item: { label: string; x: number; z: number }): void;
  onTeleportSelected(): void;
  onDirectionsSelected(): void;
  onEnterLibrary(): void;
  closeInfo(): void;
  onQuality(q: string): void;
  onFov(v: number): void;
  onSensitivity(v: number): void;
  onInvert(b: boolean): void;
  onReduceMotion(b: boolean): void;
  onUiScale(v: number): void;
  onTimeMode(m: string): void;
  onCustomDate(y: number, mo: number, d: number, h: number, mi: number): void;
  onTimeSpeed(k: number): void;
  onResetTime(): void;
  onWeatherLive(): void;
  onWeatherPreset(c: string): void;
  onWeatherParam(k: 'cloud' | 'rain' | 'fog' | 'windSpeed' | 'windDir', v: number): void;
  onAudioVolume(v: number): void;
  onAudioMute(b: boolean): void;
  onTraffic(v: number): void;
  onPeds(v: number): void;
  onSimSpeed(v: number): void;
  onFreeze(b: boolean): void;
  onCollision(b: boolean): void;
  onResetWorld(): void;
  onSave(name: string): Promise<void>;
  onLoad(s: SavedSession): void;
  onOfflineDownload(): Promise<string>;
  onOfflineClear(): Promise<string>;
  onExportSave(): void;
  onCreator(action: 'add' | 'play' | 'clear' | 'shot' | 'export' | 'record' | 'aspect' | 'fov' | 'roll' | 'duration' | 'stop', value?: string | number): void;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const TABS: { id: string; key: string }[] = [
  { id: 'graphics', key: 'tab.graphics' }, { id: 'time', key: 'tab.time' }, { id: 'weather', key: 'tab.weather' },
  { id: 'audio', key: 'tab.audio' }, { id: 'simulation', key: 'tab.simulation' }, { id: 'controls', key: 'tab.controls' },
  { id: 'language', key: 'tab.language' }, { id: 'offline', key: 'tab.offline' }, { id: 'saves', key: 'tab.saves' },
  { id: 'diagnostics', key: 'tab.diagnostics' },
];

export class UI {
  lang: Lang = 'en';
  private a: UIActions;
  private world: WorldData;
  private specs: Map<number, LandmarkSpec>;
  private mapBase: HTMLCanvasElement;
  private lastStatus = 0;
  private lastMap = 0;
  private toastTimer = 0;
  private state: UIState | null = null;
  private activeTab = 'graphics';
  private mapRoads: [number, number][][] = [];
  private selected: Collider | null = null;
  private wPts: number[] = [];
  private mapMeta: { lat0: number; lon0: number; mPerDegLat: number; mPerDegLon: number };
  private searchTimer = 0;

  constructor(a: UIActions, world: WorldData, specs: Map<number, LandmarkSpec>, lang: Lang) {
    this.a = a;
    this.world = world;
    this.specs = specs;
    this.lang = lang;
    this.mapMeta = { lat0: world.meta.lat0, lon0: world.meta.lon0, mPerDegLat: world.meta.mPerDegLat, mPerDegLon: world.meta.mPerDegLon };
    this.mapBase = this.renderMapBase();
    this.buildTabs();
    this.bindEvents();
    this.applyI18n();
    (window as unknown as { __ui?: UI }).__ui = this;
  }

  applyI18n() {
    document.documentElement.lang = this.lang === 'ms' ? 'ms' : 'en';
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n!, this.lang); });
    document.querySelectorAll<HTMLInputElement>('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh!, this.lang); });
    document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle!, this.lang); });
    $('map-label').textContent = this.lang === 'ms' ? 'Kampus Sultan Abdul Jalil Shah' : 'Kampus Sultan Abdul Jalil Shah';
    this.buildTabs();
    this.buildPanes();
    if (this.selected) this.renderInfo(this.selected);
  }

  setLoading(pct: number, text: string) {
    const fill = $('loading-fill');
    if (fill) fill.style.width = `${Math.min(100, Math.max(4, pct))}%`;
    const step = $('loading-step');
    if (step) step.textContent = text;
  }

  hideLoading() {
    const l = $('loading');
    if (!l) return;
    l.classList.add('done');
    setTimeout(() => l.remove(), 500);
    $('ui').hidden = false;
    $('status').hidden = false;
    document.querySelector<HTMLElement>('.map-stack')?.removeAttribute('hidden');
  }

  showFatal(msg: string) {
    $('loading')?.remove();
    const box = $('error-box');
    if (box) {
      (box.querySelector('#error-text') as HTMLElement).textContent = msg;
      box.hidden = false;
    }
  }

  setContextLost(lost: boolean) {
    const o = $('ctx-lost');
    if (o) o.hidden = !lost;
  }

  toast(msg: string) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    el.classList.remove('fade');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { el.classList.add('fade'); window.setTimeout(() => { el.hidden = true; }, 260); }, 2400);
  }

  setMode(m: ModeName) {
    document.querySelectorAll<HTMLButtonElement>('#modes button').forEach((b) => {
      const on = b.dataset.mode === m;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.body.classList.remove('mode-earth', 'mode-walk', 'mode-drive', 'mode-fly', 'mode-drone', 'mode-cinematic');
    document.body.classList.add('mode-' + m);
    const cr = $('creator');
    if (cr) cr.hidden = m !== 'cinematic';
    const touch = $('touch');
    if (touch) touch.hidden = !(document.body.classList.contains('touch-device') && m !== 'earth');
    const jumpBtn = $('tbtn-jump');
    if (jumpBtn) jumpBtn.dataset.i18n = m === 'walk' ? 'controls.jump' : 'controls.jump';
  }

  setTouchDevice(v: boolean) {
    document.body.classList.toggle('touch-device', v);
    const touch = $('touch');
    if (touch) touch.hidden = !(v && document.body.classList.contains('mode-walk'));
    document.body.classList.toggle('is-touch', v);
  }

  setPrompt(text: string | null) {
    const p = $('prompt');
    if (!p) return;
    if (!text) { p.hidden = true; return; }
    p.hidden = false;
    p.textContent = text;
  }

  renderInfo(c: Collider) {
    this.selected = c;
    const info = $('info');
    if (!info) return;
    const b = this.world.buildings.find((x) => x.id === c.id) as BuildingData | undefined;
    const spec = this.specs.get(c.id);
    const named = b?.name || spec?.name;
    $('info-kind').textContent = b ? (b.amenity === 'university' ? 'UPSI campus' : b.kind.replace(/_/g, ' ')) : 'structure';
    $('info-name').textContent = named || t('info.unnamed', this.lang);
    const { lat, lon } = this.latLon((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2);
    const levels = spec?.levels ?? (b ? Math.max(1, Math.round(b.levels)) : 1);
    const height = spec?.height ?? (b ? b.height : Math.round(c.top));
    const rows: [string, string][] = [
      [t('info.levels', this.lang), `${levels}`],
      [t('info.height', this.lang), `${Math.round(height)} m`],
      [t('info.area', this.lang), b ? `${b.area} m²` : '—'],
      [t('info.coords', this.lang), `${lat.toFixed(5)}, ${lon.toFixed(5)}`],
      [t('info.confidence', this.lang), spec?.confidence ?? (b?.heightSource === 'estimated' ? 'estimated' : 'reference-supported')],
    ];
    const grid = $('info-grid');
    grid.innerHTML = rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('');
    const src = $('info-source');
    src.innerHTML = (spec?.note ? `<div>${escapeHtml(spec.note)}</div>` : '') +
      `<div>${escapeHtml(t('info.source', this.lang))}: ${b?.heightSource === 'estimated' ? 'OpenStreetMap footprint, estimated height' : b?.heightSource ?? 'OpenStreetMap'}</div>` +
      (spec?.source ? `<div><a href="${escapeAttr(spec.source)}" target="_blank" rel="noreferrer noopener">${escapeHtml(spec.source)}</a></div>` : '');
    $('info-enter').hidden = !(c.interior === 'library');
    info.hidden = false;
  }

  clearInfo() {
    this.selected = null;
    $('info').hidden = true;
  }

  private latLon(x: number, z: number) {
    return { lat: this.mapMeta.lat0 - z / this.mapMeta.mPerDegLat, lon: this.mapMeta.lon0 + x / this.mapMeta.mPerDegLon };
  }

  private buildTabs() {
    const tabs = $('settings-tabs');
    if (!tabs) return;
    tabs.innerHTML = TABS.map((tb) => `<button data-tab="${tb.id}" role="tab" aria-selected="${tb.id === this.activeTab}">${escapeHtml(t(tb.key, this.lang))}</button>`).join('');
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.onclick = () => {
        this.activeTab = b.dataset.tab!;
        tabs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
        document.querySelectorAll<HTMLElement>('.pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === this.activeTab));
      };
    });
    document.querySelectorAll<HTMLElement>('.pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === this.activeTab));
  }

  private buildPanes() {
    const panes = $('settings-panes');
    if (!panes) return;
    const L = (k: string) => escapeHtml(t(k, this.lang));
    const range = (id: string, labelKey: string, min: number, max: number, step: number, value: number, outFmt: (v: number) => string) =>
      `<div class="field"><label for="${id}">${L(labelKey)} <output id="${id}-out">${outFmt(value)}</output></label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"/></div>`;
    const toggle = (id: string, labelKey: string, on: boolean) =>
      `<div class="field toggle"><label for="${id}">${L(labelKey)}</label><input id="${id}" type="checkbox" ${on ? 'checked' : ''}/></div>`;

    panes.innerHTML = `
      <section class="pane" data-pane="graphics">
        <div class="field"><label for="q-preset">${L('graphics.quality')}</label>
          <select id="q-preset">
            <option value="auto">${L('graphics.auto')}</option><option value="low">${L('graphics.low')}</option>
            <option value="medium">${L('graphics.medium')}</option><option value="high">${L('graphics.high')}</option><option value="ultra">${L('graphics.ultra')}</option>
          </select></div>
        ${range('q-fov', 'graphics.fov', 35, 90, 1, 60, (v) => `${v}°`)}
        ${range('q-sens', 'graphics.sensitivity', 0.2, 3, 0.1, 1, (v) => v.toFixed(1))}
        ${toggle('q-invert', 'graphics.invert', false)}
        ${toggle('q-reduce', 'graphics.reduce', false)}
        ${range('q-ui', 'graphics.uiScale', 0.85, 1.3, 0.05, 1, (v) => v.toFixed(2))}
        <div class="note small" id="q-info">—</div>
      </section>
      <section class="pane" data-pane="time">
        <div class="field"><label for="tm-mode">${L('time.mode')}</label>
          <select id="tm-mode"><option value="real">${L('time.real')}</option><option value="custom">${L('time.custom')}</option>
          <option value="accelerated">${L('time.accelerated')}</option><option value="frozen">${L('time.frozen')}</option></select></div>
        <div class="field"><label for="tm-date">${L('time.date')}</label><input id="tm-date" type="date"/></div>
        <div class="field"><label for="tm-clock">${L('time.clock')}</label><input id="tm-clock" type="time"/></div>
        ${range('tm-speed', 'time.speed', 1, 600, 1, 60, (v) => `${v}×`)}
        <div class="note small" id="tm-info">—</div>
        <div class="row"><button class="btn" id="tm-reset">${L('time.reset')}</button></div>
      </section>
      <section class="pane" data-pane="weather">
        <div class="field"><label>${L('weather.mode')}</label><div class="muted small" id="wx-note">—</div></div>
        <div class="row"><button class="btn primary" id="wx-live">${L('weather.liveBtn')}</button></div>
        <div class="field"><label for="wx-preset">${L('weather.preset')}</label>
          <select id="wx-preset">
            <option value="clear">${L('weather.clear')}</option><option value="partly">${L('weather.partly')}</option>
            <option value="overcast">${L('weather.overcast')}</option><option value="fog">${L('weather.fogPreset')}</option>
            <option value="drizzle">${L('weather.drizzle')}</option><option value="rain">${L('weather.rainPreset')}</option>
            <option value="heavy-rain">${L('weather.heavy-rain')}</option><option value="thunder">${L('weather.thunder')}</option>
          </select></div>
        ${range('wx-cloud', 'weather.cloud', 0, 1, 0.01, 0.35, (v) => `${Math.round(v * 100)}%`)}
        ${range('wx-rain', 'weather.rain', 0, 1, 0.01, 0, (v) => `${Math.round(v * 100)}%`)}
        ${range('wx-fog', 'weather.fog', 0, 1, 0.01, 0, (v) => `${Math.round(v * 100)}%`)}
        ${range('wx-wind', 'weather.wind', 0, 60, 1, 8, (v) => `${v} km/h`)}
        ${range('wx-winddir', 'weather.windDir', 0, 360, 5, 60, (v) => `${v}°`)}
        <div class="note small" id="wx-source">—</div>
      </section>
      <section class="pane" data-pane="audio">
        ${range('au-vol', 'audio.master', 0, 1, 0.02, 0.6, (v) => `${Math.round(v * 100)}%`)}
        ${toggle('au-mute', 'audio.mute', false)}
        <div class="note small">${L('audio.note')}</div>
      </section>
      <section class="pane" data-pane="simulation">
        <div class="note small">${L('sim.note')}</div>
        ${range('sm-traffic', 'sim.traffic', 0, 1, 0.05, 0.6, (v) => `${Math.round(v * 100)}%`)}
        ${range('sm-peds', 'sim.pedestrians', 0, 1, 0.05, 0.6, (v) => `${Math.round(v * 100)}%`)}
        ${range('sm-speed', 'sim.speed', 0.25, 4, 0.25, 1, (v) => `${v}×`)}
        ${toggle('sm-freeze', 'sim.freeze', false)}
        ${toggle('sm-collide', 'sim.collision', true)}
        <div class="row"><button class="btn" id="sm-reset">${L('sim.reset')}</button></div>
      </section>
      <section class="pane" data-pane="controls">
        <div class="note small">
          <div><strong>${L('controls.walk')}</strong> — WASD / arrows · mouse look · ${L('controls.sprint')}: Shift · ${L('controls.jump')}: Space · ${L('controls.crouch')}: C / Ctrl</div>
          <div style="margin-top:6px">${L('controls.earth')}</div>
          <div style="margin-top:6px">${L('controls.flight')}</div>
          <div style="margin-top:6px">${L('controls.interact')}: E / F · ${L('controls.view')}: V</div>
        </div>
      </section>
      <section class="pane" data-pane="language">
        <div class="row"><button class="btn" id="lang-en">English</button><button class="btn" id="lang-ms">Bahasa Melayu</button></div>
      </section>
      <section class="pane" data-pane="offline">
        <div class="note small">${L('offline.desc')}</div>
        <div class="field"><label>${L('offline.status')}</label><div class="small" id="off-status">—</div></div>
        <div class="row"><button class="btn primary" id="off-download">${L('offline.download')}</button><button class="btn" id="off-clear">${L('offline.clear')}</button></div>
      </section>
      <section class="pane" data-pane="saves">
        <div class="field"><label for="sv-name">${L('saves.name')}</label><input id="sv-name" type="text" value="session-1"/></div>
        <div class="row"><button class="btn primary" id="sv-save">${L('saves.save')}</button><button class="btn" id="sv-export">${L('saves.export')}</button></div>
        <div class="field"><label>${L('saves.list')}</label><div class="list" id="sv-list"><div class="muted small">${L('saves.none')}</div></div></div>
      </section>
      <section class="pane" data-pane="diagnostics">
        <div class="note small" id="dev-info">—</div>
        <div class="row"><button class="btn" id="dev-toggle">${L('tab.diagnostics')}</button></div>
      </section>`;
    this.bindPaneEvents();
  }

  private bindPaneEvents() {
    const a = this.a;
    const bindRange = (id: string, fn: (v: number) => void, fmt?: (v: number) => string) => {
      const el = $<HTMLInputElement>(id);
      if (!el) return;
      el.oninput = () => {
        const v = Number(el.value);
        const out = $(id + '-out');
        if (out && fmt) out.textContent = fmt(v);
        fn(v);
      };
    };
    const bindToggle = (id: string, fn: (b: boolean) => void) => {
      const el = $<HTMLInputElement>(id);
      if (el) el.onchange = () => fn(el.checked);
    };
    $<HTMLSelectElement>('q-preset').onchange = (e) => a.onQuality((e.target as HTMLSelectElement).value);
    bindRange('q-fov', (v) => a.onFov(v), (v) => `${v}°`);
    bindRange('q-sens', (v) => a.onSensitivity(v / 100), (v) => (v / 100).toFixed(2));
    bindToggle('q-invert', a.onInvert);
    bindToggle('q-reduce', a.onReduceMotion);
    bindRange('q-ui', (v) => a.onUiScale(v), (v) => v.toFixed(2));
    $<HTMLSelectElement>('tm-mode').onchange = (e) => a.onTimeMode((e.target as HTMLSelectElement).value);
    const applyDate = () => {
      const d = $<HTMLInputElement>('tm-date').value, c = $<HTMLInputElement>('tm-clock').value;
      if (!d || !c) return;
      const [y, mo, dd] = d.split('-').map(Number);
      const [h, mi] = c.split(':').map(Number);
      a.onCustomDate(y, mo - 1, dd, h, mi);
    };
    $<HTMLInputElement>('tm-date').onchange = applyDate;
    $<HTMLInputElement>('tm-clock').onchange = applyDate;
    bindRange('tm-speed', (v) => a.onTimeSpeed(v), (v) => `${v}×`);
    $('tm-reset').onclick = () => a.onResetTime();
    $('wx-live').onclick = () => a.onWeatherLive();
    $<HTMLSelectElement>('wx-preset').onchange = (e) => a.onWeatherPreset((e.target as HTMLSelectElement).value);
    bindRange('wx-cloud', (v) => a.onWeatherParam('cloud', v), (v) => `${Math.round(v * 100)}%`);
    bindRange('wx-rain', (v) => a.onWeatherParam('rain', v), (v) => `${Math.round(v * 100)}%`);
    bindRange('wx-fog', (v) => a.onWeatherParam('fog', v), (v) => `${Math.round(v * 100)}%`);
    bindRange('wx-wind', (v) => a.onWeatherParam('windSpeed', v), (v) => `${v} km/h`);
    bindRange('wx-winddir', (v) => a.onWeatherParam('windDir', v), (v) => `${v}°`);
    bindRange('au-vol', (v) => a.onAudioVolume(v), (v) => `${Math.round(v * 100)}%`);
    bindToggle('au-mute', a.onAudioMute);
    bindRange('sm-traffic', (v) => a.onTraffic(v), (v) => `${Math.round(v * 100)}%`);
    bindRange('sm-peds', (v) => a.onPeds(v), (v) => `${Math.round(v * 100)}%`);
    bindRange('sm-speed', (v) => a.onSimSpeed(v), (v) => `${v}×`);
    bindToggle('sm-freeze', a.onFreeze);
    bindToggle('sm-collide', a.onCollision);
    $('sm-reset').onclick = () => a.onResetWorld();
    $('lang-en').onclick = () => a.setLang('en');
    $('lang-ms').onclick = () => a.setLang('ms');
    $('off-download').onclick = async () => {
      const el = $('off-status');
      el.textContent = '…';
      el.textContent = await a.onOfflineDownload();
    };
    $('off-clear').onclick = async () => {
      const el = $('off-status');
      el.textContent = await a.onOfflineClear();
    };
    $('sv-save').onclick = async () => {
      const name = $<HTMLInputElement>('sv-name').value.trim() || 'session';
      await a.onSave(name);
      this.refreshSessions();
    };
    $('sv-export').onclick = () => a.onExportSave();
    $('dev-toggle').onclick = () => {
      const d = $('diag');
      d.hidden = !d.hidden;
      if (this.state) this.state.diag = !d.hidden;
    };
    this.refreshSessions();
    storageEstimate().then((e) => {
      const el = $('off-status');
      if (el && e) el.textContent = `${e.usageMb} MB / ${e.quotaMb} MB`;
    }).catch(() => undefined);
  }

  private async refreshSessions() {
    const list = $('sv-list');
    if (!list) return;
    const sessions = await listSessions();
    if (!sessions.length) {
      list.innerHTML = `<div class="muted small">${escapeHtml(t('saves.none', this.lang))}</div>`;
      return;
    }
    list.innerHTML = '';
    for (const s of sessions) {
      const row = document.createElement('div');
      row.className = 'list-item';
      const main = document.createElement('div');
      main.className = 'li-main';
      main.innerHTML = `<div>${escapeHtml(s.name)}</div><div class="li-sub">${new Date(s.savedAt).toLocaleString()} · ${escapeHtml(s.mode)}</div>`;
      const load = document.createElement('button');
      load.className = 'btn'; load.textContent = t('saves.load', this.lang);
      load.onclick = () => this.a.onLoad(s);
      const del = document.createElement('button');
      del.className = 'btn danger'; del.textContent = t('saves.delete', this.lang);
      del.onclick = async () => { await deleteSession(s.name); this.refreshSessions(); };
      row.append(main, load, del);
      list.append(row);
    }
  }

  private bindEvents() {
    document.querySelectorAll<HTMLButtonElement>('#modes button').forEach((b) => {
      b.onclick = () => this.a.setMode(b.dataset.mode as ModeName);
    });
    $('btn-settings').onclick = () => {
      const d = $('settings');
      d.hidden = !d.hidden;
      if (!d.hidden) this.refreshSessions();
    };
    document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.close!;
        $(id).hidden = true;
        if (id === 'info') this.a.closeInfo();
      };
    });
    const searchEl = $<HTMLInputElement>('search');
    const results = $('search-results');
    searchEl.oninput = () => {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => {
        const q = searchEl.value.trim();
        if (!q) { results.hidden = true; return; }
        const list = this.a.search(q);
        results.innerHTML = list.length
          ? list.map((it, i) => `<button data-i="${i}"><span class="r-label">${escapeHtml(it.label)}</span><span class="r-sub">${escapeHtml(it.sub)}</span></button>`).join('')
          : `<div class="r-none">${escapeHtml(t('search.empty', this.lang))}</div>`;
        results.hidden = false;
        results.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
          b.onclick = () => {
            const item = list[Number(b.dataset.i)];
            results.hidden = true;
            searchEl.value = item.label;
            this.a.onResult(item);
          };
        });
      }, 120);
    };
    searchEl.onkeydown = (e) => { if (e.key === 'Escape') { results.hidden = true; searchEl.blur(); } };
    document.addEventListener('pointerdown', (e) => {
      if (!(e.target as HTMLElement).closest('.search-wrap')) results.hidden = true;
    });
    $('info-directions').onclick = () => this.a.onDirectionsSelected();
    $('info-teleport').onclick = () => this.a.onTeleportSelected();
    $('info-enter').onclick = () => this.a.onEnterLibrary();
    // creator
    $('cr-add').onclick = () => this.a.onCreator('add');
    $('cr-play').onclick = () => this.a.onCreator('play');
    $('cr-clear').onclick = () => this.a.onCreator('clear');
    $('cr-shot').onclick = () => this.a.onCreator('shot');
    $('cr-export').onclick = () => this.a.onCreator('export');
    $('cr-record').onclick = () => this.a.onCreator('record');
    $('cr-aspect').onchange = (e) => this.a.onCreator('aspect', (e.target as HTMLSelectElement).value);
    $<HTMLInputElement>('cr-fov').oninput = (e) => { const v = Number((e.target as HTMLInputElement).value); $('cr-fov-out').textContent = `${v}°`; this.a.onCreator('fov', v); };
    $<HTMLInputElement>('cr-roll').oninput = (e) => { const v = Number((e.target as HTMLInputElement).value); $('cr-roll-out').textContent = `${v}°`; this.a.onCreator('roll', v); };
    $<HTMLInputElement>('cr-duration').onchange = (e) => this.a.onCreator('duration', Number((e.target as HTMLInputElement).value));
    // zoom buttons for touch earth mode
    $('zoom-in').onclick = () => this.a.onCreator('aspect', '__zoomIn');
    $('zoom-out').onclick = () => this.a.onCreator('aspect', '__zoomOut');
  }

  update(st: UIState) {
    this.state = st;
    const now = performance.now();
    if (now - this.lastStatus > 180) {
      this.lastStatus = now;
      const ll = this.latLon(st.x, st.z);
      $('st-coords').textContent = `${ll.lat.toFixed(5)}° N, ${ll.lon.toFixed(5)}° E`;
      const altTxt = st.indoor ? `${t('status.floor', this.lang)} ${st.floor + 1}` : `${t('status.alt', this.lang)} ${Math.round(st.alt)} m`;
      $('st-alt').textContent = altTxt;
      const hh = String(st.time.getUTCHours()).padStart(2, '0');
      void hh;
      const myt = new Date(st.time.getTime() + 8 * 3600000);
      $('st-time').textContent = `${String(myt.getUTCHours()).padStart(2, '0')}:${String(myt.getUTCMinutes()).padStart(2, '0')}`;
      const w = st.weather;
      const badge = w.source === 'live' ? (w.stale ? t('status.stale', this.lang) : t('status.live', this.lang)) : t('status.custom', this.lang);
      $('st-weather').innerHTML = `${conditionLabel(w.condition, this.lang)} ${Math.round(w.temperature)}°C<span class="badge">${escapeHtml(badge)}</span>`;
      // settings reflections
      const dmode = $<HTMLSelectElement>('tm-mode');
      if (dmode && document.activeElement !== dmode) dmode.value = st.mode && (this.state?.time ? dmode.value : dmode.value);
      const tmInfo = $('tm-info');
      if (tmInfo) {
        const fmt = (d: Date | null) => d ? new Date(d.getTime() + 8 * 3600000).toISOString().slice(11, 16) : '—';
        tmInfo.textContent = `${t('time.sunrise', this.lang)} ${fmt(st.sunrise)} · ${t('time.sunset', this.lang)} ${fmt(st.sunset)} · ${t('time.moon', this.lang)} ${st.moonName} (${Math.round(st.moonFrac * 100)}%)`;
      }
      const wxNote = $('wx-note');
      if (wxNote) wxNote.textContent = st.weatherNote;
      const wxSrc = $('wx-source');
      if (wxSrc) {
        wxSrc.innerHTML = `${escapeHtml(t('weather.source', this.lang))}: ${escapeHtml(st.weatherNote)} · ${escapeHtml(t('weather.temp', this.lang))} ${Math.round(st.weather.temperature)}°C · ${escapeHtml(t('weather.wet', this.lang))} ${Math.round((st.weather.rain > 0.05 ? st.weather.rain : 0) * 100)}%`;
        const temp = $('wx-temp');
        if (temp) temp.textContent = `${Math.round(st.weather.temperature)}°C`;
      }
      const qi = $('q-info');
      if (qi) qi.textContent = `${st.fps} fps · ${st.frameMs} ms (p95 ${st.p95} ms) · ${st.drawCalls} draws · ${(st.triangles / 1000).toFixed(0)}k tris · ${st.resolution} · ${st.gpu}`;
      const dev = $('dev-info');
      if (dev) dev.textContent = `fps ${st.fps}, frame ${st.frameMs} ms, p95 ${st.p95} ms\ncall ${st.drawCalls}, tri ${st.triangles}\nmem ${st.memoryMb ?? 'n/a'} MB, adaptive ${st.adaptive}\nres ${st.resolution}, gpu ${st.gpu}`;
      const diag = $('diag');
      if (!diag.hidden) {
        diag.textContent = `UPSI Open World — diagnostics\nmode ${st.mode}  pos ${st.x.toFixed(1)}, ${st.z.toFixed(1)}  alt ${st.alt.toFixed(1)} m\nfps ${st.fps}  frame ${st.frameMs} ms  p95 ${st.p95} ms\ncalls ${st.drawCalls}  tris ${st.triangles}  res ${st.resolution}\nmem ${st.memoryMb ?? 'n/a'} MB  adaptive ${st.adaptive}\ngpu ${st.gpu}\ntime ${st.time.toISOString().slice(11, 19)}Z  wx ${st.weather.condition} (${st.weather.source}${st.weather.stale ? ', cached' : ''})`;
      }
      const keys = $('cr-keys');
      if (keys) keys.textContent = `${st.keys} ${t('creator.keys', this.lang).toLowerCase()}`;
    }
    if (now - this.lastMap > 90) {
      this.lastMap = now;
      this.drawMinimap(st);
    }
    if (this.selected !== st.selected && st.selected) this.renderInfo(st.selected);
    if (!st.selected && this.selected) this.clearInfo();
  }

  private renderMapBase(): HTMLCanvasElement {
    const S = 768;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d')!;
    const W = 6204.5, D = 7297.9;
    const px = (wx: number) => (wx / W) * S;
    const py = (wz: number) => ((wz + D) / D) * S;
    x.fillStyle = '#1a2320';
    x.fillRect(0, 0, S, S);
    for (const a of this.world.areas) {
      if (a.pts.length < 3) continue;
      x.beginPath();
      x.moveTo(px(a.pts[0][0]), py(a.pts[0][1]));
      for (let i = 1; i < a.pts.length; i++) x.lineTo(px(a.pts[i][0]), py(a.pts[i][1]));
      x.closePath();
      x.fillStyle = a.kind === 'education' ? '#24302b' : a.kind === 'forest' ? '#1b2a1e' : a.kind === 'grass' || a.kind === 'park' ? '#1e2c24' : '#20272a';
      x.fill();
    }
    for (const w of this.world.water) {
      x.beginPath();
      x.moveTo(px(w.pts[0][0]), py(w.pts[0][1]));
      for (let i = 1; i < w.pts.length; i++) x.lineTo(px(w.pts[i][0]), py(w.pts[i][1]));
      x.closePath();
      x.fillStyle = '#18313a';
      x.fill();
    }
    for (const b of this.world.buildings) {
      if (b.footprint.length < 3) continue;
      x.beginPath();
      x.moveTo(px(b.footprint[0][0]), py(b.footprint[0][1]));
      for (let i = 1; i < b.footprint.length; i++) x.lineTo(px(b.footprint[i][0]), py(b.footprint[i][1]));
      x.closePath();
      x.fillStyle = b.name ? '#7d8b90' : '#4c5a5e';
      x.fill();
    }
    const main = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link']);
    const minor = new Set(['residential', 'unclassified', 'service', 'living_street', 'track']);
    for (const pass of [0, 1]) {
      for (const r of this.world.roads) {
        const isMain = main.has(r.cls), isMinor = minor.has(r.cls);
        if (pass === 0 && isMain) {
          x.strokeStyle = '#6f7f84'; x.lineWidth = 1.6 + r.width * 0.06;
        } else if (pass === 1 && isMinor) {
          x.strokeStyle = '#394548'; x.lineWidth = 1.1;
        } else continue;
        x.beginPath();
        x.moveTo(px(r.pts[0][0]), py(r.pts[0][1]));
        for (let i = 1; i < r.pts.length; i++) x.lineTo(px(r.pts[i][0]), py(r.pts[i][1]));
        x.stroke();
      }
    }
    return c;
  }

  private drawMinimap(st: UIState) {
    const cv = document.getElementById('minimap') as HTMLCanvasElement | null;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const W = cv.width, H = cv.height;
    const W_WORLD = 6204.5, D_WORLD = 7297.9;
    const span = st.mode === 'earth' ? 7800 : st.indoor ? 120 : st.mode === 'walk' ? 520 : st.mode === 'drive' ? 760 : 1500;
    const s = W / span; // px per metre
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    // background & base map
    ctx.fillStyle = '#12181a';
    ctx.fillRect(0, 0, W, H);
    const worldScaleX = W_WORLD / 768, worldScaleZ = D_WORLD / 768;
    const ox = W / 2 - (st.x / W_WORLD) * 768 * s * worldScaleX;
    const oy = H / 2 - ((st.z + D_WORLD) / D_WORLD) * 768 * s * worldScaleZ;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.mapBase, ox, oy, 768 * s * worldScaleX, 768 * s * worldScaleZ);
    // route line
    if (st.route && st.route.length > 1) {
      ctx.strokeStyle = '#5cc8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      st.route.forEach(([x, z], i) => {
        const mx = W / 2 + (x - st.x) * s, my = H / 2 + (z - st.z) * s;
        if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }
    // selected building outline
    if (st.selected) {
      ctx.strokeStyle = '#e3b25f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      st.selected.ring.forEach(([x, z], i) => {
        const mx = W / 2 + (x - st.x) * s, my = H / 2 + (z - st.z) * s;
        if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
      });
      ctx.closePath();
      ctx.stroke();
    }
    // players/target marker
    ctx.translate(W / 2, H / 2);
    if (st.mode === 'earth') {
      ctx.strokeStyle = '#5cc8f0';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.stroke();
    } else {
      const ang = -st.yaw;
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = '#e9edf0';
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // view cone
      ctx.fillStyle = 'rgba(92,200,240,0.14)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 46, -Math.PI / 2 - 0.55 - ang * 0, -Math.PI / 2 + 0.55);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // north indicator
    ctx.fillStyle = 'rgba(233,237,240,0.85)';
    ctx.font = '600 11px Inter, sans-serif';
    ctx.fillText('N', 8, 16);
    ctx.strokeStyle = 'rgba(92,200,240,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(14, 24); ctx.lineTo(14, 34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, 22); ctx.lineTo(11, 27); ctx.lineTo(17, 27); ctx.closePath(); ctx.fillStyle = 'rgba(92,200,240,0.9)'; ctx.fill();
    // compass needle
    const needle = document.getElementById('compass-needle');
    if (needle) needle.style.transform = `rotate(${st.mode === 'earth' ? 0 : -((st.yaw * 180) / Math.PI)}deg)`;
    void this.wPts;
  }

  setWeatherUI(w: WeatherState) {
    const set = (id: string, v: number) => {
      const el = $<HTMLInputElement>(id);
      if (el) el.value = String(v);
      const out = $(id + '-out');
      if (out) out.textContent = id === 'wx-wind' ? `${Math.round(v)} km/h` : id === 'wx-winddir' ? `${Math.round(v)}°` : `${Math.round(v * 100)}%`;
    };
    set('wx-cloud', w.cloud); set('wx-rain', w.rain); set('wx-fog', w.fog);
    set('wx-wind', w.windSpeed); set('wx-winddir', w.windDir);
    const sel = $<HTMLSelectElement>('wx-preset');
    if (sel) sel.value = w.condition;
  }

  setTimeUI(mode: string, mytDate: Date, speed: number) {
    const sel = $<HTMLSelectElement>('tm-mode');
    if (sel) sel.value = mode;
    const d = $<HTMLInputElement>('tm-date');
    const c = $<HTMLInputElement>('tm-clock');
    if (d) d.value = `${mytDate.getUTCFullYear()}-${String(mytDate.getUTCMonth() + 1).padStart(2, '0')}-${String(mytDate.getUTCDate()).padStart(2, '0')}`;
    if (c) c.value = `${String(mytDate.getUTCHours()).padStart(2, '0')}:${String(mytDate.getUTCMinutes()).padStart(2, '0')}`;
    const sp = $<HTMLInputElement>('tm-speed');
    if (sp) { sp.value = String(speed); const o = $('tm-speed-out'); if (o) o.textContent = `${speed}×`; }
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}
function escapeAttr(s: string): string { return escapeHtml(s); }
export const _modeLabel = MODE_LABEL;
