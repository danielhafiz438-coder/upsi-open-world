import * as THREE from 'three';

/** Procedural, tileable textures: one bay (4 m) wide by one floor (3.4 m) tall per tile.
 *  Albedo is light grey so per-vertex building colour tints it. */
export type FacadeStyle = 'modern' | 'glass' | 'heritage' | 'mosque' | 'industrial' | 'residential' | 'hall';

function canvas(w = 256, h = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    const g = 150 + Math.floor(rnd() * 80);
    ctx.fillStyle = `rgba(${g},${g},${g},${alpha})`;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
  }
}

export interface FacadeSet { map: THREE.CanvasTexture; lit: THREE.CanvasTexture }

export function makeFacade(style: FacadeStyle): FacadeSet {
  const [c, x] = canvas();
  const [cl, xl] = canvas();
  x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, 256, 256);
  noise(x, 256, 256, 0.25, 7);
  xl.fillStyle = '#000'; xl.fillRect(0, 0, 256, 256);

  const win = (wx: number, wy: number, ww: number, wh: number, litChance = 0.55, rnd = Math.random) => {
    const g = x.createLinearGradient(0, wy, 0, wy + wh);
    g.addColorStop(0, '#3a4650'); g.addColorStop(1, '#566470');
    x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
    x.strokeStyle = 'rgba(30,34,38,0.7)'; x.lineWidth = 2; x.strokeRect(wx, wy, ww, wh);
    x.fillStyle = 'rgba(210,215,220,0.35)'; x.fillRect(wx + 2, wy + 2, ww - 4, Math.max(2, wh * 0.12));
    if (rnd() < litChance) {
      xl.fillStyle = rnd() < 0.5 ? '#ffd9a0' : '#ffe9c4';
      xl.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
    }
  };

  if (style === 'modern') {
    for (let i = 0; i < 2; i++) win(20 + i * 118, 52, 96, 132);
    x.fillStyle = 'rgba(60,60,60,0.25)'; x.fillRect(0, 0, 256, 10); x.fillRect(0, 246, 256, 10);
  } else if (style === 'glass') {
    const g = x.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#54687a'); g.addColorStop(0.5, '#7d94a6'); g.addColorStop(1, '#4b5d6e');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = '#c9ced2'; x.lineWidth = 5;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(256, 0); x.moveTo(0, 0); x.lineTo(0, 256); x.stroke();
    x.lineWidth = 2;
    for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, 256); x.stroke(); }
    x.beginPath(); x.moveTo(0, 128); x.lineTo(256, 128); x.stroke();
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) if (Math.random() < 0.5) {
      xl.fillStyle = 'rgba(255,214,150,0.75)'; xl.fillRect(i * 64 + 4, j * 128 + 6, 56, 116);
    }
  } else if (style === 'heritage') {
    x.fillStyle = 'rgba(90,80,60,0.35)'; x.fillRect(0, 0, 256, 12); x.fillRect(0, 244, 256, 12);
    x.fillStyle = '#cfc7b0'; x.fillRect(56, 44, 144, 168);
    x.fillStyle = '#3f4c55'; x.beginPath(); x.moveTo(72, 200); x.lineTo(72, 96); x.quadraticCurveTo(128, 40, 184, 96); x.lineTo(184, 200); x.closePath(); x.fill();
    x.strokeStyle = '#e8e2d0'; x.lineWidth = 3; x.beginPath(); x.moveTo(128, 70); x.lineTo(128, 200); x.moveTo(72, 140); x.lineTo(184, 140); x.stroke();
    if (Math.random() < 0.5) { xl.fillStyle = 'rgba(255,205,130,0.8)'; xl.fillRect(78, 100, 44, 96); }
  } else if (style === 'mosque') {
    x.fillStyle = 'rgba(120,110,90,0.3)'; x.fillRect(0, 0, 256, 14);
    for (let i = 0; i < 3; i++) {
      const cx = 44 + i * 84;
      x.fillStyle = '#46525c'; x.beginPath(); x.moveTo(cx - 26, 210); x.lineTo(cx - 26, 110); x.quadraticCurveTo(cx, 52, cx + 26, 110); x.lineTo(cx + 26, 210); x.closePath(); x.fill();
      xl.fillStyle = 'rgba(255,214,150,0.55)'; xl.beginPath(); x.moveTo(cx - 20, 204); x.lineTo(cx - 20, 112); x.quadraticCurveTo(cx, 60, cx + 20, 112); x.lineTo(cx + 20, 204); x.closePath(); xl.fill();
    }
  } else if (style === 'industrial') {
    for (let i = 0; i < 32; i++) {
      x.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.10)';
      x.fillRect(i * 8, 0, 4, 256);
    }
    win(70, 36, 116, 52, 0.35);
  } else if (style === 'residential') {
    win(24, 56, 90, 120);
    win(142, 56, 90, 120);
    x.fillStyle = 'rgba(70,70,70,0.35)'; x.fillRect(0, 190, 256, 14);
    x.strokeStyle = 'rgba(240,240,240,0.7)'; x.lineWidth = 4;
    for (let i = 0; i < 16; i++) { x.beginPath(); x.moveTo(i * 16 + 4, 166); x.lineTo(i * 16 + 4, 248); x.stroke(); }
    x.beginPath(); x.moveTo(0, 166); x.lineTo(256, 166); x.stroke();
  } else {
    // hall: tall narrow slot windows
    for (let i = 0; i < 4; i++) win(18 + i * 62, 34, 28, 176, 0.3);
  }
  return { map: tex(c), lit: tex(cl) };
}

export function makeRoofTexture(kind: 'tile' | 'metal' | 'flat'): THREE.CanvasTexture {
  const [c, x] = canvas(256, 256);
  if (kind === 'tile') {
    x.fillStyle = '#cfcfcf'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(40,30,25,0.55)'; x.lineWidth = 3;
    for (let r = 0; r < 8; r++) {
      x.beginPath(); x.moveTo(0, r * 32); x.lineTo(256, r * 32); x.stroke();
      for (let k = 0; k < 8; k++) {
        x.beginPath(); x.moveTo(k * 32 + (r % 2) * 16, r * 32); x.lineTo(k * 32 + (r % 2) * 16, r * 32 + 32); x.stroke();
      }
    }
  } else if (kind === 'metal') {
    x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 64; i++) {
      x.fillStyle = i % 2 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.10)';
      x.fillRect(i * 4, 0, 2, 256);
    }
  } else {
    x.fillStyle = '#bdbdbd'; x.fillRect(0, 0, 256, 256);
    noise(x, 256, 256, 0.35, 3);
    x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 2;
    for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(0, i * 64); x.lineTo(256, i * 64); x.stroke(); }
  }
  return tex(c);
}

/** Fine speckled asphalt / concrete detail repeated over road ribbons. */
export function makeAsphaltTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(256, 256);
  x.fillStyle = '#5f6165'; x.fillRect(0, 0, 256, 256);
  let s = 31;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 5200; i++) {
    const g = 70 + Math.floor(rnd() * 90);
    x.fillStyle = `rgba(${g},${g},${g + 3},${0.25 + rnd() * 0.4})`;
    x.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // faint tyre-wear bands along the carriageway direction (texture v axis)
  x.fillStyle = 'rgba(255,255,255,0.04)';
  x.fillRect(52, 0, 34, 256); x.fillRect(170, 0, 34, 256);
  const t = tex(c);
  t.anisotropy = 8;
  return t;
}

export function makeGrassDetail(): THREE.CanvasTexture {
  const [c, x] = canvas(256, 256);
  x.fillStyle = '#9aa38f'; x.fillRect(0, 0, 256, 256);
  noise(x, 256, 256, 0.35, 5);
  x.globalAlpha = 0.12;
  for (let i = 0; i < 40; i++) {
    x.fillStyle = i % 2 ? '#6e7a5d' : '#b6bd9d';
    const r = 20 + Math.random() * 60;
    x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2); x.fill();
  }
  return tex(c);
}
