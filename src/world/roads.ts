import * as THREE from 'three';
import type { Terrain } from '../geospatial/terrain';
import type { RoadData } from './types';

export interface RoadMeshResult { group: THREE.Group; stats: { segments: number; triangles: number } }

const DRIVABLE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track', 'primary_link', 'secondary_link', 'tertiary_link', 'motorway_link', 'trunk_link']);
const MARKED = new Set(['primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'tertiary_link']);
const FOOT = new Set(['footway', 'path', 'pedestrian', 'steps', 'cycleway', 'bridleway']);

export function roadIsDrivable(cls: string): boolean { return DRIVABLE.has(cls); }
export function roadIsFoot(cls: string): boolean { return FOOT.has(cls); }

export function buildRoads(roads: RoadData[], terrain: Terrain, asphalt: THREE.Texture): RoadMeshResult {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const mpos: number[] = [], mnor: number[] = [], muv: number[] = [], mcol: number[] = [], midx: number[] = [];
  const ppos: number[] = [], pnor: number[] = [], pcol: number[] = [], pidx: number[] = [];
  let tris = 0, segs = 0;

  const pushRoad = (r: RoadData, yLift: number, marking: boolean, pave = false) => {
    const pts = r.pts;
    if (pts.length < 2) return;
    const half = Math.max(1.0, r.width / 2);
    const ptsL: [number, number, number][] = [];
    const ptsR: [number, number, number][] = [];
    let dist = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const nx = dz, nz = -dx;
      if (i > 0) dist += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const lx = p[0] + nx * half, lz = p[1] + nz * half;
      const rx = p[0] - nx * half, rz = p[1] - nz * half;
      const y = Math.max(terrain.sample(p[0], p[1]), terrain.sample(lx, lz), terrain.sample(rx, rz)) + yLift;
      ptsL.push([lx, y, lz]);
      ptsR.push([rx, y, rz]);
    }
    const base = pos.length / 3;
    const shade = r.cls === 'service' || r.cls === 'track' ? 0.86 : r.cls === 'residential' ? 0.93 : 1.0;
    const c = [shade, shade, shade];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const L = ptsL[i], R = ptsR[i];
      // left / right vertices
      pos.push(L[0], L[1], L[2], R[0], R[1], R[2]);
      nor.push(0, 1, 0, 0, 1, 0);
      uv.push(0, i * 0.9, 1, i * 0.9);
      col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
      void p;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = base + i * 2, b = a + 1, d = a + 2, e = a + 3;
      idx.push(a, b, d, b, e, d);
      tris += 2;
    }
    if (pave) {
      // concrete kerb / verge strips either side of the carriageway
      const W = 1.5, lift = yLift - 0.025, pb = ppos.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const x0 = pts[i][0], z0 = pts[i][1];
        const L = ptsL[i], R = ptsR[i];
        const exL = L[0] + (L[0] - x0) * (W / Math.max(1.0, r.width / 2));
        const ezL = L[2] + (L[2] - z0) * (W / Math.max(1.0, r.width / 2));
        const exR = R[0] + (R[0] - x0) * (W / Math.max(1.0, r.width / 2));
        const ezR = R[2] + (R[2] - z0) * (W / Math.max(1.0, r.width / 2));
        const yL = Math.max(terrain.sample(exL, ezL), terrain.sample(L[0], L[2])) + lift;
        const yR = Math.max(terrain.sample(exR, ezR), terrain.sample(R[0], R[2])) + lift;
        ppos.push(exL, yL, ezL, L[0], yL, L[2], R[0], yR, R[2], exR, yR, ezR);
        pnor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        pcol.push(0.78, 0.76, 0.71, 0.78, 0.76, 0.71, 0.78, 0.76, 0.71, 0.78, 0.76, 0.71);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        for (let side = 0; side < 2; side++) {
          const a = pb + i * 4 + side * 2, b = a + 1, d = a + 4, e = a + 5;
          pidx.push(a, b, d, b, e, d);
          tris += 2;
        }
      }
    }
    if (pave && pts.length >= 2) {
      // solid white edge lines just inside the carriageway edge
      const off = half - 0.35, w = 0.07;
      for (const side of [-1, 1]) {
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i], p1 = pts[i + 1];
          const segL = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
          if (segL < 0.05) continue;
          const dx = (p1[0] - p0[0]) / segL, dz = (p1[1] - p0[1]) / segL;
          const nx = dz * side, nz = -dx * side;
          const ax = p0[0] + nx * off, az = p0[1] + nz * off;
          const bx = p1[0] + nx * off, bz = p1[1] + nz * off;
          const ya = terrain.sample(ax, az) + yLift + 0.022, yb = terrain.sample(bx, bz) + yLift + 0.022;
          const vb = mpos.length / 3;
          mpos.push(ax + dz * w, ya, az - dx * w, ax - dz * w, ya, az + dx * w, bx + dz * w, yb, bz - dx * w, bx - dz * w, yb, bz + dx * w);
          mnor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          muv.push(0, 0, 1, 0, 0, 1, 1, 1);
          mcol.push(0.9, 0.9, 0.86, 0.9, 0.9, 0.86, 0.9, 0.9, 0.86, 0.9, 0.9, 0.86);
          midx.push(vb, vb + 1, vb + 2, vb + 1, vb + 3, vb + 2);
          tris += 2;
        }
      }
    }
    segs++;
    if (!marking) return;
    // dashed centre line for main roads
    const mBase = mpos.length / 3;
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const segLen = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (segLen < 0.01) continue;
      const dx = (q[0] - p[0]) / segLen, dz = (q[1] - p[1]) / segLen;
      const nx = dz, nz = -dx;
      const w = 0.09;
      const s0 = acc, s1 = acc + segLen;
      // dash pattern 3 m on, 5 m off
      for (let s = s0; s < s1; s += 8) {
        const t0 = Math.max(0, s), t1 = Math.min(s1, s + 3);
        if (t1 <= t0) continue;
        const ax = p[0] + dx * (t0 - s0), az = p[1] + dz * (t0 - s0);
        const bx = p[0] + dx * (t1 - s0), bz = p[1] + dz * (t1 - s0);
        const ya = terrain.sample(ax, az) + yLift + 0.02, yb = terrain.sample(bx, bz) + yLift + 0.02;
        const vb = mpos.length / 3;
        mpos.push(ax + nx * w, ya, az + nz * w, ax - nx * w, ya, az - nz * w, bx + nx * w, yb, bz + nz * w, bx - nx * w, yb, bz - nz * w);
        mnor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        muv.push(0, 0, 1, 0, 0, 1, 1, 1);
        mcol.push(0.85, 0.82, 0.62, 0.85, 0.82, 0.62, 0.85, 0.82, 0.62, 0.85, 0.82, 0.62);
        midx.push(vb, vb + 1, vb + 2, vb + 1, vb + 3, vb + 2);
        tris += 2;
      }
      acc = s1;
    }
    void mBase;
  };

  for (const r of roads) {
    if (DRIVABLE.has(r.cls)) {
      const pave = MARKED.has(r.cls) || r.cls === 'residential' || r.cls === 'unclassified' || r.cls === 'living_street';
      pushRoad(r, 0.12, MARKED.has(r.cls) && !r.bridge, pave);
    }
    else if (FOOT.has(r.cls)) {
      // footpaths drawn narrower with lighter colour
      pushRoad({ ...r, width: Math.min(r.width, 2.4) }, 0.1, false);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ map: asphalt, vertexColors: true, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.map!.repeat.set(1, 1);
  const roadMesh = new THREE.Mesh(g, mat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'roads';

  const group = new THREE.Group();
  group.name = 'roads';
  group.add(roadMesh);

  if (pidx.length) {
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(ppos, 3));
    pg.setAttribute('normal', new THREE.Float32BufferAttribute(pnor, 3));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(pcol, 3));
    pg.setIndex(pidx);
    pg.computeBoundingSphere();
    const pm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const pavement = new THREE.Mesh(pg, pm);
    pavement.name = 'road-pavement';
    pavement.receiveShadow = true;
    group.add(pavement);
  }

  if (midx.length) {
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(mpos, 3));
    mg.setAttribute('normal', new THREE.Float32BufferAttribute(mnor, 3));
    mg.setAttribute('uv', new THREE.Float32BufferAttribute(muv, 2));
    mg.setAttribute('color', new THREE.Float32BufferAttribute(mcol, 3));
    mg.setIndex(midx);
    mg.computeBoundingSphere();
    const mm = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const marks = new THREE.Mesh(mg, mm);
    marks.name = 'road-markings';
    group.add(marks);
  }
  return { group, stats: { segments: segs, triangles: tris } };
}
