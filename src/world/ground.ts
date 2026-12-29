import * as THREE from 'three';
import { WORLD } from '../geospatial/projection';
import type { WorldData } from './types';

const AREA_COLORS: Record<string, string> = {
  forest: '#475f38', scrub: '#5f7444', grass: '#73854b', park: '#6e8a4a', pitch: '#7c8f55',
  farmland: '#8a9455', residential: '#9c9782', commercial: '#9b968c', industrial: '#8c8c88',
  education: '#8d9273', religious: '#8a927a', cemetery: '#6f7f5a', bare: '#9a927c',
};

/** Paint a world-scale ground map (landuse, water, roads, building pads) used as the terrain texture. */
export function buildGroundTexture(world: WorldData, size = 2048): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!;
  const sx = size / WORLD.width, sz = size / WORLD.depth;
  const px = (wx: number) => (wx - WORLD.minX) * sx;
  const py = (wz: number) => (wz - WORLD.minZ) * sz;
  const poly = (pts: [number, number][], fill: string) => {
    x.beginPath();
    x.moveTo(px(pts[0][0]), py(pts[0][1]));
    for (let i = 1; i < pts.length; i++) x.lineTo(px(pts[i][0]), py(pts[i][1]));
    x.closePath();
    x.fillStyle = fill;
    x.fill();
  };

  // base tropical vegetation cover with soft mottling
  x.fillStyle = '#62783f';
  x.fillRect(0, 0, size, size);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    const r = 10 + rnd() * 60;
    x.globalAlpha = 0.07 + rnd() * 0.08;
    x.fillStyle = rnd() < 0.5 ? '#51693a' : '#74884a';
    x.beginPath(); x.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;

  const order = ['education', 'residential', 'commercial', 'industrial', 'farmland', 'cemetery', 'religious', 'grass', 'park', 'pitch', 'scrub', 'forest', 'bare'];
  for (const kind of order) {
    for (const a of world.areas) {
      if (a.kind !== kind || a.pts.length < 3) continue;
      poly(a.pts, AREA_COLORS[kind] ?? '#6f7f52');
    }
  }
  for (const w of world.water) poly(w.pts, '#3f6d78');
  for (const s of world.busStops) void s;

  // building pads
  for (const b of world.buildings) {
    if (b.footprint.length < 3) continue;
    poly(b.footprint, '#b3ae9f');
  }

  // roads: casing then fill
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
    line(r, Math.max(1.2, r.width * sx) + 1.1, '#4b4d4f');
  }
  for (const r of world.roads) {
    if (!drivable.has(r.cls)) continue;
    const col = r.cls === 'service' || r.cls === 'track' ? '#6c6d6e' : r.cls === 'residential' ? '#75767a' : '#7c7d82';
    line(r, Math.max(1.0, r.width * sx), col);
  }
  for (const r of world.roads) {
    if (!foot.has(r.cls)) continue;
    line(r, 1.0, '#a89e8b');
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}
