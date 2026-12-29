/** Procedural Web Audio soundscape: wind, rain, birds, interior hum, footsteps, thunder.
 *  Everything starts only after a user gesture (browser autoplay rules). */

function noiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private indoorGain: GainNode | null = null;
  private birdTimer = 0;
  private chirpTimer = 2;
  enabled = false;
  volume = 0.6;
  muted = false;

  /** Call from a user gesture. */
  init() {
    if (this.ctx) { this.ctx.resume().catch(() => undefined); return; }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(ctx.destination);

      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx, 3);
      src.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass'; windFilter.frequency.value = 320; windFilter.Q.value = 0.6;
      const wg = ctx.createGain(); wg.gain.value = 0.0;
      src.connect(windFilter).connect(wg).connect(this.master);
      src.start();
      this.windGain = wg;

      const src2 = ctx.createBufferSource();
      src2.buffer = noiseBuffer(ctx, 3);
      src2.loop = true;
      const rf = ctx.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 1400;
      const rg = ctx.createGain(); rg.gain.value = 0;
      src2.connect(rf).connect(rg).connect(this.master);
      src2.start(0, 1.1);
      this.rainGain = rg;

      const src3 = ctx.createBufferSource();
      src3.buffer = noiseBuffer(ctx, 2);
      src3.loop = true;
      const lf = ctx.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 180;
      const ig = ctx.createGain(); ig.gain.value = 0;
      src3.connect(lf).connect(ig).connect(this.master);
      src3.start(0, 0.4);
      this.indoorGain = ig;
      this.enabled = true;
    } catch {
      this.enabled = false;
    }
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }
  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }

  update(dt: number, s: { night: number; windSpeed: number; rain: number; indoors: boolean; day: number }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    this.windGain?.gain.setTargetAtTime(0.015 + Math.min(0.25, s.windSpeed / 120), t, 0.6);
    this.rainGain?.gain.setTargetAtTime(s.indoors ? s.rain * 0.05 : s.rain * 0.32, t, 0.4);
    this.indoorGain?.gain.setTargetAtTime(s.indoors ? 0.06 : 0, t, 0.5);
    // daytime birds, throttled
    if (!s.indoors && s.day > 0.4 && s.rain < 0.3 && s.night < 0.4) {
      this.chirpTimer -= dt;
      if (this.chirpTimer <= 0) {
        this.chirpTimer = 3 + Math.random() * 7;
        this.chirp();
      }
    }
    void this.birdTimer;
  }

  private chirp() {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = 2200 + Math.random() * 1800;
    o.type = 'sine';
    o.frequency.setValueAtTime(f, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(f * (0.7 + Math.random() * 0.7), ctx.currentTime + 0.09);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.035, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(ctx.currentTime + 0.2);
  }

  footstep(sprint = false) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.12);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = sprint ? 900 : 600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(sprint ? 0.09 : 0.055, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.11);
    src.connect(f).connect(g).connect(this.master);
    src.start();
    src.stop(ctx.currentTime + 0.13);
  }

  thunder() {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 2.2);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, ctx.currentTime); f.frequency.exponentialRampToValueAtTime(70, ctx.currentTime + 2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2.1);
    src.connect(f).connect(g).connect(this.master);
    src.start();
    src.stop(ctx.currentTime + 2.2);
  }
}
