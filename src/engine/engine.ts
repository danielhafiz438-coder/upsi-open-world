import * as THREE from 'three';
import { getGPUTier } from 'detect-gpu';

export type QualityPreset = 'auto' | 'low' | 'medium' | 'high' | 'ultra';

export interface QualitySettings {
  shadows: boolean;
  shadowMapSize: number;
  maxPixelRatio: number;
  particleDensity: number;
  cloudDetail: number;
  fov: number;
}

const PRESETS: Record<Exclude<QualityPreset, 'auto'>, QualitySettings> = {
  low: { shadows: false, shadowMapSize: 512, maxPixelRatio: 0.8, particleDensity: 0.35, cloudDetail: 0.5, fov: 62 },
  medium: { shadows: true, shadowMapSize: 1024, maxPixelRatio: 1.0, particleDensity: 0.7, cloudDetail: 0.8, fov: 60 },
  high: { shadows: true, shadowMapSize: 2048, maxPixelRatio: 1.5, particleDensity: 1.0, cloudDetail: 1.0, fov: 58 },
  ultra: { shadows: true, shadowMapSize: 2048, maxPixelRatio: 2.0, particleDensity: 1.0, cloudDetail: 1.0, fov: 58 },
};

export interface DiagnosticsState {
  fps: number; frameMs: number; p95Ms: number; drawCalls: number; triangles: number;
  memoryMb: number | null; pixelRatio: number; adaptiveScale: number;
  contextLost: boolean; resolution: string; gpu: string;
}

export class Engine {
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.4, 42000);
  preset: QualityPreset = 'auto';
  quality: QualitySettings = PRESETS.medium;
  adaptiveScale = 1;
  private basePR = 1;
  private frameTimes: number[] = [];
  private emaMs = 16.7;
  private slowFor = 0;
  private fastFor = 0;
  private lastQualityCheck = 0;
  private last = 0;
  running = false;
  contextLost = false;
  gpu = 'unknown';
  gpuTier: number | null = null;
  time = 0;
  resolution = '1x1';
  onFrame: ((dt: number, time: number) => void) | null = null;
  onContextLost: (() => void) | null = null;
  onContextRestored: (() => void) | null = null;
  private resizeObs: ResizeObserver | null = null;
  private raf = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, preserveDrawingBuffer: true, stencil: false });
    this.renderer.setClearColor(0x0a1018, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = true;
    this.camera.layers.enableAll();

    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) this.gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    } catch { /* optional */ }

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.onContextLost?.();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.onContextRestored?.();
    });

    this.preset = 'auto';
    this.quality = this.chooseInitial();
    this.basePR = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio);
    this.renderer.setPixelRatio(this.basePR * this.adaptiveScale);
    if (this.resizeObs) this.resizeObs.disconnect();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(document.documentElement);
    void this.detectGpuTier();
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    window.visualViewport?.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private chooseInitial(): QualitySettings {
    // capability detection beats UA sniffing: WebGL2 + coarse pointer + hardware concurrency
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    const cores = navigator.hardwareConcurrency ?? 4;
    const gpu = this.gpu.toLowerCase();
    const discrete = /nvidia|geforce|rtx|gtx|radeon rx|rx \d|arc a\d/.test(gpu);
    if (coarse || cores <= 4 || mem <= 3) return PRESETS.low;
    if (discrete && cores >= 8) return PRESETS.high;
    return PRESETS.medium;
  }

  /** Refine the "auto" preset with detect-gpu's benchmark tier.
   *  Benchmark JSON files are served from public/detect-gpu/benchmarks so this works offline.
   *  Only a real BENCHMARK result changes the preset; blocklisted/fallback/failed detection keeps
   *  the heuristic from chooseInitial(). */
  private async detectGpuTier() {
    try {
      const benchmarksURL = new URL('./detect-gpu/benchmarks', document.baseURI).href;
      const info = await getGPUTier({
        benchmarksURL,
        glContext: this.renderer.getContext() as WebGL2RenderingContext,
        desktopTiers: [0, 20, 40, 60],
        mobileTiers: [0, 15, 30, 60],
      });
      if (info.type !== 'BENCHMARK') return;
      this.gpuTier = info.tier;
      if (this.preset !== 'auto' || window.matchMedia('(pointer: coarse)').matches) return;
      const next: Exclude<QualityPreset, 'auto'> = info.tier >= 3 ? 'high' : info.tier >= 2 ? 'medium' : 'low';
      this.setPreset(next);
      this.preset = 'auto';
    } catch { /* heuristic preset stays */ }
  }

  setPreset(p: QualityPreset, notify?: () => void) {
    this.preset = p;
    this.quality = p === 'auto' ? this.chooseInitial() : PRESETS[p];
    this.basePR = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio);
    this.adaptiveScale = 1;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.setPixelRatio(this.basePR * this.adaptiveScale);
    this.camera.fov = this.quality.fov;
    this.camera.updateProjectionMatrix();
    this.resize();
    notify?.();
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.resolution = `${this.canvas.width}x${this.canvas.height}`;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (this.contextLost) return;
      const raw = (now - this.last) / 1000;
      this.last = now;
      const dt = Math.min(0.1, Math.max(0.0001, raw));
      this.time += dt;
      this.track(dt, now);
      this.onFrame?.(dt, this.time);
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() { this.running = false; cancelAnimationFrame(this.raf); }

  private track(dt: number, now: number) {
    const ms = dt * 1000;
    this.emaMs = this.emaMs * 0.9 + ms * 0.1;
    this.frameTimes.push(ms);
    if (this.frameTimes.length > 120) this.frameTimes.shift();
    // adaptive internal resolution with hysteresis + cooldown (never below 0.55, never above 1.0)
    if (now - this.lastQualityCheck > 900) {
      if (this.emaMs > 30) this.slowFor++; else this.slowFor = 0;
      if (this.emaMs < 13) this.fastFor++; else this.fastFor = 0;
      if (this.slowFor >= 2 && this.adaptiveScale > 0.56) {
        this.adaptiveScale = Math.max(0.55, this.adaptiveScale - 0.12);
        this.renderer.setPixelRatio(this.basePR * this.adaptiveScale);
        this.resize();
        this.slowFor = 0;
        this.lastQualityCheck = now;
      } else if (this.fastFor >= 6 && this.adaptiveScale < 1) {
        this.adaptiveScale = Math.min(1, this.adaptiveScale + 0.08);
        this.renderer.setPixelRatio(this.basePR * this.adaptiveScale);
        this.resize();
        this.fastFor = 0;
        this.lastQualityCheck = now;
      }
    }
  }

  diagnostics(): DiagnosticsState {
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return {
      fps: this.emaMs > 0 ? Math.round(1000 / this.emaMs) : 0,
      frameMs: Math.round(this.emaMs * 10) / 10,
      p95Ms: Math.round(p95 * 10) / 10,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      memoryMb: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
      pixelRatio: this.renderer.getPixelRatio(),
      adaptiveScale: Math.round(this.adaptiveScale * 100) / 100,
      contextLost: this.contextLost,
      resolution: this.resolution,
      gpu: this.gpu,
    };
  }

  /** Grab the current frame as PNG data URL (render first so preserveDrawingBuffer is unnecessary). */
  screenshot(mime = 'image/png', quality?: number): string {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL(mime, quality);
  }
}
