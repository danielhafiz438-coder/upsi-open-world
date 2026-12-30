import * as THREE from 'three';
import { WORLD } from '../geospatial/projection';
import type { WorldData } from './types';

const AREA_COLORS: Record<string, string> = {
  forest: '#3c6630', scrub: '#567f3c', grass: '#6c9a42', park: '#69983f', pitch: '#7ea84c',
  farmland: '#9bab4d', residential: '#b8ac97', commercial: '#b6b1a6', industrial: '#a09f98',
  education: '#9aa27a', religious: '#98a382', cemetery: '#6b8a52', bare: '#c4b897',
};

/** Paint a world-scale ground map (landuse, water, roads, building pads) used as the terrain texture.
 *  Landuse is painted at 1/4 resolution and upscaled so polygon edges are soft; roads and pads are drawn
 *  at full resolution so they stay crisp on a 4096 map. */
export function buildGroundTexture(world: WorldData, size = 4096): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!;
  const sx = size / WORLD.width, sz = size / WORLD.depth;
  const px = (wx: number) => (wx - WORLD.minX) * sx;
  const py = (wz: number) => (wz - WORLD.minZ) * sz;

  // base tropical vegetation cover with soft mottling
  x.fillStyle = '#56803a';
  x.fillRect(0, 0, size, size);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 700; i++) {
    const r = (0.003 + rnd() * 0.016) * size;
    x.globalAlpha = 0.035 + rnd() * 0.055;
    x.fillStyle = rnd() < 0.5 ? '#47682f' : '#74964b';
    x.beginPath(); x.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;

  // landuse painted at low resolution, upscaled with smoothing → organic soft edges
  const LOW = 1024;
  const off = document.createElement('canvas');
  off.width = off.height = LOW;
  const ox = off.getContext('2d')!;
  const lx = (wx: number) => ((wx - WORLD.minX) / WORLD.width) * LOW;
  const ly = (wz: number) => ((wz - WORLD.minZ) / WORLD.depth) * LOW;
  const lowPoly = (ctx: CanvasRenderingContext2D, pts: [number, number][], fill: string, fx: (n: number) => number, fy: (n: number) => number) => {
    if (pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(fx(pts[0][0]), fy(pts[0][1]));
    for (let i = 1; i < pts.length; i++) ctx.lineTo(fx(pts[i][0]), fy(pts[i][1]));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  off.width = off.height = LOW;
  ox.clearRect(0, 0, LOW, LOW);
  const order = ['education', 'residential', 'commercial', 'industrial', 'farmland', 'cemetery', 'religious', 'grass', 'park', 'pitch', 'scrub', 'forest', 'bare'];
  for (const kind of order) {
    for (const a of world.areas) {
      if (a.kind !== kind) continue;
      lowPoly(ox, a.pts, AREA_COLORS[kind] ?? '#6f8a52', lx, ly);
    }
  }
  for (const w of world.water) lowPoly(ox, w.pts, '#35606e', lx, ly);
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.drawImage(off, 0, 0, size, size);

  // building pads (soft)
  const pad = document.createElement('canvas');
  pad.width = pad.height = LOW;
  const pd = pad.getContext('2d')!;
  for (const b of world.buildings) lowPoly(pd, b.footprint, '#bdb6a4', lx, ly);
  x.globalAlpha = 0.9;
  x.drawImage(pad, 0, 0, size, size);
  x.globalAlpha = 1;

  // roads: casing then fill (full resolution, crisp)
  const line = (r: WorldData['roads'][number], wPx: number, color: string) => {
    x.strokeStyle = color;
    x.lineWidth = wPx;
    x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath();
    x.moveTo(px(r.pts[0][0]), py(r.pts[0][1]));
    for (let i = 1; i < r.pts.length; i++) x.lineTo(px(r.pts[i][0]), py(r.pts[i][1]));
    x.stroke();
  };
  const drivable = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track', 'primary_link', 'secondary_link', 'tertiary_link', 'motorway_link', 'trunk_link']);
  const foot = new Set(['footway', 'path', 'pedestrian', 'steps', 'cycleway', 'bridleway']);
  for (const r of world.roads) {
    if (!drivable.has(r.cls)) continue;
    line(r, Math.max(1.6, r.width * sx) + 1.4, '#3a3c3f');
  }
  for (const r of world.roads) {
    if (!drivable.has(r.cls)) continue;
    const col = r.cls === 'service' || r.cls === 'track' ? '#64666a' : r.cls === 'residential' ? '#72757a' : '#7b7e84';
    line(r, Math.max(1.4, r.width * sx), col);
  }
  for (const r of world.roads) {
    if (!foot.has(r.cls)) continue;
    line(r, 1.3, '#c2b49a');
  }
  // faint speckle so flat colour areas do not read as plastic
  for (let i = 0; i < 26000; i++) {
    const g = rnd() < 0.5 ? 0 : 255;
    x.fillStyle = `rgba(${g},${g},${g},${0.025 + rnd() * 0.035})`;
    x.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2.5, 1 + rnd() * 2.5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}
