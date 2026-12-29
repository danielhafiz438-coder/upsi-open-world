import * as THREE from 'three';
import type { Terrain } from '../geospatial/terrain';
import type { BuildingData, LandmarkSpec } from './types';
import type { FacadeStyle } from './textures';

export interface Collider {
  id: number;
  name: string;
  ring: [number, number][];
  minX: number; maxX: number; minZ: number; maxZ: number;
  top: number;
  interior?: 'library';
}

type Color = [number, number, number];

class Bucket {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  constructor(public material: string) {}
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: Color) {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v); this.col.push(c[0], c[1], c[2]);
    return i;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function hexToRgb(hex: string): Color {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
function tint(c: Color, f: number): Color {
  return [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)];
}
function hash(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

function signedArea(ring: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
}

export function convexHull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

/** Minimum-area oriented bounding rectangle via rotating calipers over hull edges. */
export function orientedRect(ring: [number, number][]): { area: number; cx: number; cz: number; ux: number; uz: number; hu: number; hv: number } {
  const hull = convexHull(ring);
  let best = { area: Infinity, cx: 0, cz: 0, ux: 1, uz: 0, hu: 0, hv: 0 };
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const ux = dx / len, uz = dz / len;
    const vx = -uz, vz = ux;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const q of hull) {
      const pu = q[0] * ux + q[1] * uz, pv = q[0] * vx + q[1] * vz;
      minU = Math.min(minU, pu); maxU = Math.max(maxU, pu);
      minV = Math.min(minV, pv); maxV = Math.max(maxV, pv);
    }
    const hu = (maxU - minU) / 2, hv = (maxV - minV) / 2;
    const area = 4 * hu * hv;
    if (area < best.area) {
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      best = { area, cx: cu * ux + cv * vx, cz: cu * uz + cv * vz, ux, uz, hu, hv };
    }
  }
  if (best.hv > best.hu) {
    // keep u along the long axis
    const ux = -best.uz, uz = best.ux;
    return { ...best, ux, uz, hu: best.hv, hv: best.hu };
  }
  return best;
}

function addQuad(b: Bucket, a: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, e: THREE.Vector3,
  uvs: [number, number][], color: Color, want?: THREE.Vector3) {
  let n = new THREE.Vector3().subVectors(c, a).cross(new THREE.Vector3().subVectors(e, a)).normalize();
  let flip = false;
  if (want && n.dot(want) < 0) { n.negate(); flip = true; }
  const i0 = b.vert(a.x, a.y, a.z, n.x, n.y, n.z, uvs[0][0], uvs[0][1], color);
  const i1 = b.vert(c.x, c.y, c.z, n.x, n.y, n.z, uvs[1][0], uvs[1][1], color);
  const i2 = b.vert(d.x, d.y, d.z, n.x, n.y, n.z, uvs[2][0], uvs[2][1], color);
  const i3 = b.vert(e.x, e.y, e.z, n.x, n.y, n.z, uvs[3][0], uvs[3][1], color);
  if (flip) b.quad(i0, i3, i2, i1); else b.quad(i0, i1, i2, i3);
}

function addTri(b: Bucket, a: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: Color, want?: THREE.Vector3, uvScale = 0.25) {
  let n = new THREE.Vector3().subVectors(c, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
  let flip = false;
  if (want && n.dot(want) < 0) { n.negate(); flip = true; }
  const i0 = b.vert(a.x, a.y, a.z, n.x, n.y, n.z, a.x * uvScale, a.z * uvScale, color);
  const i1 = b.vert(c.x, c.y, c.z, n.x, n.y, n.z, c.x * uvScale, c.z * uvScale, color);
  const i2 = b.vert(d.x, d.y, d.z, n.x, n.y, n.z, d.x * uvScale, d.z * uvScale, color);
  if (flip) b.tri(i0, i2, i1); else b.tri(i0, i1, i2);
}

function appendGeometry(b: Bucket, g: THREE.BufferGeometry, m: THREE.Matrix4, color: Color) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const base = b.pos.length / 3;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m);
    const nv = new THREE.Vector3().fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
    b.vert(v.x, v.y, v.z, nv.x, nv.y, nv.z, i / p.count, 0.5, color);
  }
  const idx = g.getIndex();
  if (idx) for (let i = 0; i < idx.count; i++) b.idx.push(base + idx.getX(i));
  else for (let i = 0; i < p.count; i++) b.idx.push(base + i);
  g.dispose();
}

const STYLE_WALLS: Record<FacadeStyle, string> = {
  modern: '#d7d3c8', glass: '#cfd6d8', heritage: '#e6dcc2', mosque: '#efe8d6', industrial: '#c2c3c0', residential: '#ddd4c3', hall: '#e4ddcd',
};
const ROOF_COLORS: Record<string, string> = { flat: '#a6a39a', tile: '#8a4a38', metal: '#8b9096', dome: '#3d7c6a' };

export function styleFor(b: BuildingData): FacadeStyle {
  const k = (b.kind || 'yes').toLowerCase();
  const n = (b.name || '').toLowerCase();
  if (k === 'mosque' || n.includes('masjid')) return 'mosque';
  if (n.includes('muzium') || n.includes('suluh') || n.includes('yusuf')) return 'heritage';
  if (k === 'industrial' || k === 'warehouse' || k === 'factory' || k === 'shed' || k === 'garage' || k === 'roof') return 'industrial';
  if (k === 'house' || k === 'terrace' || k === 'residential' || k === 'apartments' || k === 'semi' || k === 'detached' || k === 'bungalow') return 'residential';
  if (k === 'hall' || k === 'stadium' || k === 'sports_hall') return 'hall';
  if (k === 'dormitory' || k === 'hotel') return 'modern';
  if (b.area > 6000) return 'glass';
  return 'modern';
}

export interface BuildingBuildResult {
  group: THREE.Group;
  colliders: Collider[];
  materials: Record<string, THREE.MeshStandardMaterial>;
  stats: { buildings: number; triangles: number };
}

export function buildBuildings(
  buildings: BuildingData[],
  specs: Map<number, LandmarkSpec>,
  terrain: Terrain,
  facades: Record<string, { map: THREE.Texture; lit: THREE.Texture }>,
  roofTex: Record<string, THREE.Texture>,
): BuildingBuildResult {
  const buckets = new Map<string, Bucket>();
  const B = (name: string) => {
    let b = buckets.get(name);
    if (!b) { b = new Bucket(name); buckets.set(name, b); }
    return b;
  };
  const colliders: Collider[] = [];

  for (const bld of buildings) {
    const spec = specs.get(bld.id);
    const style: FacadeStyle = spec?.style ?? styleFor(bld);
    const levels = spec?.levels ?? Math.max(1, Math.round(bld.levels));
    const height = spec?.height ?? levels * 3.4;
    const ring = bld.footprint;
    const area = bld.area;
    if (ring.length < 3 || area < 4) continue;
    const h1 = hash(bld.id);
    const wallColor = tint(hexToRgb(spec?.walls ?? STYLE_WALLS[style]), 0.93 + h1 * 0.12);
    const roofKind = spec?.roof ?? (style === 'heritage' || style === 'residential' ? 'gable' : style === 'mosque' ? 'flat' : 'flat');
    const roofColor = tint(hexToRgb(spec?.roofColor ?? (style === 'heritage' || style === 'residential' ? ROOF_COLORS.tile : style === 'hall' ? ROOF_COLORS.metal : ROOF_COLORS.flat)), 0.92 + hash(bld.id + 7) * 0.12);

    let base = Infinity;
    for (const [x, z] of ring) base = Math.min(base, terrain.sample(x, z));
    base -= 0.35;
    const top = base + 0.35 + height;

    // occupancy test: petrol station canopies / open roofs are slabs on columns
    const openCanopy = bld.kind === 'roof' && (bld.name || '').toLowerCase().match(/petron|shell|petronas|stesen|roof/);
    const wallBucket = B('wall:' + style);
    if (!openCanopy) {
      // walls
      let u = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length];
        const dx = c[0] - a[0], dz = c[1] - a[1];
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const midx = (a[0] + c[0]) / 2, midz = (a[1] + c[1]) / 2;
        const want = new THREE.Vector3(dz, 0, -dx).normalize();
        const toC = new THREE.Vector3(bld.center[0] - midx, 0, bld.center[1] - midz);
        if (want.dot(toC) > 0) want.negate();
        const bay = style === 'glass' ? 3.2 : 4.0;
        const u0 = u / bay, u1 = (u + len) / bay;
        const floorH = height / levels;
        addQuad(wallBucket,
          new THREE.Vector3(a[0], base, a[1]), new THREE.Vector3(c[0], base, c[1]),
          new THREE.Vector3(c[0], top, c[1]), new THREE.Vector3(a[0], top, a[1]),
          [[u0, 0], [u1, 0], [u1, levels], [u0, levels]], wallColor, want);
        void floorH;
        u += len;
      }
    } else {
      // canopy slab + columns
      const slabBucket = B('roof:flat');
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length];
        const want = new THREE.Vector3(0, 1, 0);
        void want;
        addTri(slabBucket, new THREE.Vector3(a[0], top, a[1]), new THREE.Vector3(c[0], top, c[1]), new THREE.Vector3(bld.center[0], top, bld.center[1]), roofColor, new THREE.Vector3(0, 1, 0), 0.15);
      }
    }

    // roof
    const rect = orientedRect(ring);
    const rectFill = rect.area > 0 ? area / rect.area : 0;
    const canPitch = rectFill > 0.72 && rect.hv > 2.5;
    let roofUsed = roofKind;
    if ((roofKind === 'gable' || roofKind === 'hip') && !canPitch) roofUsed = 'flat';
    if (roofUsed === 'flat') {
      const rb = B('roof:flat');
      const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
      const faces = THREE.ShapeUtils.triangulateShape(contour, []);
      for (const f of faces) {
        const p = f.map((i) => new THREE.Vector3(ring[i][0], top, ring[i][1]));
        addTri(rb, p[0], p[1], p[2], roofColor, new THREE.Vector3(0, 1, 0), 0.15);
      }
      if (!openCanopy && (spec?.features?.includes('parapet') || area > 150)) {
        // parapet rim
        const n = (spec?.features?.includes('parapet') && style !== 'heritage') ? 1.0 : (style === 'heritage' ? 0.35 : 0.7);
        const pb = B('detail');
        const pc = tint(wallColor, 0.95);
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], c = ring[(i + 1) % ring.length];
          const dx = c[0] - a[0], dz = c[1] - a[1];
          const len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const nx = dz / len, nz = -dx / len;
          const midx = (a[0] + c[0]) / 2, midz = (a[1] + c[1]) / 2;
          let ox = nx, oz = nz;
          if (ox * (midx - bld.center[0]) + oz * (midz - bld.center[1]) < 0) { ox = -ox; oz = -oz; }
          const A = new THREE.Vector3(a[0] + ox * 0.2, top, a[1] + oz * 0.2);
          const C = new THREE.Vector3(c[0] + ox * 0.2, top, c[1] + oz * 0.2);
          const D = new THREE.Vector3(c[0] + ox * 0.2, top + n, c[1] + oz * 0.2);
          const E = new THREE.Vector3(a[0] + ox * 0.2, top + n, a[1] + oz * 0.2);
          addQuad(pb, A, C, D, E, [[0, 0], [len / 4, 0], [len / 4, 0.25], [0, 0.25]], pc, new THREE.Vector3(ox, 0, oz));
        }
      }
    } else if (roofUsed === 'gable' || roofUsed === 'hip') {
      const rb = B(roofUsed === 'gable' ? 'roof:tile' : 'roof:tile');
      const u = new THREE.Vector3(rect.ux, 0, rect.uz), v = new THREE.Vector3(-rect.uz, 0, rect.ux);
      const hx = rect.hu, hz = rect.hv;
      const over = 0.55;
      const ridgeH = roofUsed === 'gable' ? Math.min(3.2, hz * 0.55) : Math.min(3.0, hz * 0.6);
      const e = 0.05;
      const corner = (su: number, sv: number, y: number) => new THREE.Vector3(
        rect.cx + u.x * su * (hx + over) + v.x * sv * (hz + over), y,
        rect.cz + u.z * su * (hx + over) + v.z * sv * (hz + over));
      const ridgeLen = roofUsed === 'gable' ? hx + over : Math.max(0, hx - hz);
      const r1 = new THREE.Vector3(rect.cx - u.x * ridgeLen, top + ridgeH, rect.cz - u.z * ridgeLen);
      const r2 = new THREE.Vector3(rect.cx + u.x * ridgeLen, top + ridgeH, rect.cz + u.z * ridgeLen);
      const c1 = corner(-1, 1, top - e), c2 = corner(1, 1, top - e), c3 = corner(1, -1, top - e), c4 = corner(-1, -1, top - e);
      // long slopes
      addQuad(rb, c1, c2, r2.clone(), r1.clone(), [[0, 0], [hx, 0], [hx, ridgeH], [0, ridgeH]], roofColor, new THREE.Vector3().copy(v).add(new THREE.Vector3(0, 1, 0)));
      addQuad(rb, c4, r1.clone(), r2.clone(), c3, [[0, 0], [0, ridgeH], [hx, ridgeH], [hx, 0]], roofColor, new THREE.Vector3().copy(v).multiplyScalar(-1).add(new THREE.Vector3(0, 1, 0)));
      // end faces
      addTri(rb, c2, c3, r2, roofColor, new THREE.Vector3().copy(u).add(new THREE.Vector3(0, 0.5, 0)));
      addTri(rb, c4, c1, r1, roofColor, new THREE.Vector3().copy(u).multiplyScalar(-1).add(new THREE.Vector3(0, 0.5, 0)));
      if (roofUsed === 'gable') {
        // gable end triangles (walls)
        const wb = B('wall:' + style);
        const t1 = new THREE.Vector3(rect.cx + u.x * hx + v.x * hz, top, rect.cz + u.z * hx + v.z * hz);
        const t2 = new THREE.Vector3(rect.cx + u.x * hx - v.x * hz, top, rect.cz + u.z * hx - v.z * hz);
        const tr = new THREE.Vector3(rect.cx + u.x * hx, top + ridgeH * (hx / (hx + over)), rect.cz + u.z * hx);
        addTri(wb, t1, t2, tr, wallColor, new THREE.Vector3(u.x, 0, u.z), 0.25);
        const s1 = new THREE.Vector3(rect.cx - u.x * hx + v.x * hz, top, rect.cz - u.z * hx + v.z * hz);
        const s2 = new THREE.Vector3(rect.cx - u.x * hx - v.x * hz, top, rect.cz - u.z * hx - v.z * hz);
        const tr2 = new THREE.Vector3(rect.cx - u.x * hx, top + ridgeH * (hx / (hx + over)), rect.cz - u.z * hx);
        addTri(wb, s1, s2, tr2, wallColor, new THREE.Vector3(-u.x, 0, -u.z), 0.25);
      }
    } else if (roofUsed === 'dome') {
      // flat roof base + drum + hemisphere
      const rb = B('roof:flat');
      const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
      const faces = THREE.ShapeUtils.triangulateShape(contour, []);
      for (const f of faces) {
        const p = f.map((i) => new THREE.Vector3(ring[i][0], top, ring[i][1]));
        addTri(rb, p[0], p[1], p[2], roofColor, new THREE.Vector3(0, 1, 0), 0.15);
      }
      const dom = B('detail');
      const r = Math.max(3, Math.min(rect.hu, rect.hv) * 0.62);
      const drumH = 2.2;
      const drum = new THREE.CylinderGeometry(r, r, drumH, 20, 1, true);
      appendGeometry(dom, drum, new THREE.Matrix4().makeTranslation(rect.cx, top + drumH / 2, rect.cz), tint(hexToRgb(STYLE_WALLS.mosque), 0.98));
      const dome = new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      appendGeometry(dom, dome, new THREE.Matrix4().makeTranslation(rect.cx, top + drumH, rect.cz), hexToRgb(spec?.roofColor ?? ROOF_COLORS.dome));
      const fin = new THREE.ConeGeometry(0.28, 2.2, 8);
      appendGeometry(dom, fin, new THREE.Matrix4().makeTranslation(rect.cx, top + drumH + r + 1.1, rect.cz), [0.85, 0.72, 0.35]);
    }
    if (spec?.features?.includes('minaret') && rect.hv > 4) {
      const u = new THREE.Vector3(rect.ux, 0, rect.uz), v = new THREE.Vector3(-rect.uz, 0, rect.ux);
      const mx = rect.cx + u.x * rect.hu * 0.78 + v.x * rect.hv * 0.95;
      const mz = rect.cz + u.z * rect.hu * 0.78 + v.z * rect.hv * 0.95;
      const mh = 21;
      const db = B('detail');
      const mc = tint(hexToRgb(STYLE_WALLS.mosque), 0.98);
      appendGeometry(db, new THREE.CylinderGeometry(1.5, 1.8, mh, 14), new THREE.Matrix4().makeTranslation(mx, base + mh / 2, mz), mc);
      appendGeometry(db, new THREE.CylinderGeometry(2.2, 2.0, 0.6, 14), new THREE.Matrix4().makeTranslation(mx, base + mh * 0.72, mz), mc);
      appendGeometry(db, new THREE.ConeGeometry(1.6, 4.2, 14), new THREE.Matrix4().makeTranslation(mx, base + mh + 2.1, mz), hexToRgb(spec?.roofColor ?? ROOF_COLORS.dome));
    }

    // front features (canopy + columns) on substantial buildings
    const feats = spec?.features ?? [];
    if ((feats.includes('canopy') || feats.includes('columns')) && area > 250 && !openCanopy) {
      // front = longest edge
      let bi = 0, bl = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length];
        const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (l > bl) { bl = l; bi = i; }
      }
      const a = ring[bi], c = ring[(bi + 1) % ring.length];
      const dx = c[0] - a[0], dz = c[1] - a[1];
      const len = Math.hypot(dx, dz);
      let ox = dz / len, oz = -dx / len;
      const midx = (a[0] + c[0]) / 2, midz = (a[1] + c[1]) / 2;
      if (ox * (midx - bld.center[0]) + oz * (midz - bld.center[1]) < 0) { ox = -ox; oz = -oz; }
      const db = B('detail');
      const depth = 4.2, ch = Math.min(4.6, height - 1.2);
      const A = new THREE.Vector3(a[0], base + ch, a[1]), C = new THREE.Vector3(c[0], base + ch, c[1]);
      const D2 = new THREE.Vector3(c[0] + ox * depth, base + ch, c[1] + oz * depth);
      const E2 = new THREE.Vector3(a[0] + ox * depth, base + ch, a[1] + oz * depth);
      const slabC = tint(wallColor, 0.92);
      addQuad(db, A, C, D2, E2, [[0, 0], [len / 4, 0], [len / 4, 1], [0, 1]], slabC, new THREE.Vector3(0, 1, 0));
      addQuad(db, A.clone().setY(base + ch - 0.28), C.clone().setY(base + ch - 0.28), C, A, [[0, 0], [len / 4, 0], [len / 4, 0.1], [0, 0.1]], slabC, new THREE.Vector3(ox, 0, oz));
      const nCols = Math.max(2, Math.round(len / 5));
      for (let i = 0; i <= nCols; i++) {
        const t = i / nCols;
        const px = a[0] + dx * t + ox * (depth - 0.7), pz = a[1] + dz * t + oz * (depth - 0.7);
        const gh = terrain.sample(px, pz);
        const colH = base + ch - 0.28 - gh + 0.3;
        appendGeometry(db, new THREE.CylinderGeometry(0.24, 0.28, colH, 10), new THREE.Matrix4().makeTranslation(px, gh - 0.3 + colH / 2, pz), tint(wallColor, 0.97));
      }
    }

    if (style === 'residential' && levels >= 2 && area > 80) {
      const db = B('detail');
      const cc = tint(wallColor, 0.9);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length];
        const dx = c[0] - a[0], dz = c[1] - a[1];
        const len = Math.hypot(dx, dz);
        if (len < 6) continue;
        const midx = (a[0] + c[0]) / 2, midz = (a[1] + c[1]) / 2;
        let ox = dz / len, oz = -dx / len;
        if (ox * (midx - bld.center[0]) + oz * (midz - bld.center[1]) < 0) { ox = -ox; oz = -oz; }
        for (let f = 1; f < levels; f++) {
          const y = base + f * (height / levels) - 0.25;
          const A = new THREE.Vector3(a[0], y, a[1]), C = new THREE.Vector3(c[0], y, c[1]);
          const D = new THREE.Vector3(c[0] + ox * 1.1, y, c[1] + oz * 1.1), E = new THREE.Vector3(a[0] + ox * 1.1, y, a[1] + oz * 1.1);
          addQuad(db, A, C, D, E, [[0, 0], [len / 2, 0], [len / 2, 0.2], [0, 0.2]], cc, new THREE.Vector3(0, 1, 0));
        }
        break;
      }
    }

    colliders.push({
      id: bld.id, name: bld.name ?? '', ring,
      minX: Math.min(...ring.map((p) => p[0])), maxX: Math.max(...ring.map((p) => p[0])),
      minZ: Math.min(...ring.map((p) => p[1])), maxZ: Math.max(...ring.map((p) => p[1])),
      top, interior: spec?.interior ?? undefined,
    });
  }

  // choose PBR material per bucket
  const materials: Record<string, THREE.MeshStandardMaterial> = {};
  const group = new THREE.Group();
  group.name = 'buildings';
  const facadeMat = (style: string) => {
    const key = 'wall:' + style;
    if (materials[key]) return materials[key];
    const f = facades[style] ?? facades.modern;
    const m = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.lit, emissive: new THREE.Color(0xffc880), emissiveIntensity: 0, vertexColors: true, roughness: style === 'glass' ? 0.35 : 0.86, metalness: style === 'glass' ? 0.25 : 0.02 });
    materials[key] = m;
    return m;
  };
  const roofMat = (key: string): THREE.MeshStandardMaterial => {
    if (materials[key]) return materials[key];
    const isTile = key === 'roof:tile';
    const t = isTile ? roofTex.tile : roofTex.flat;
    const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: isTile ? 0.8 : 0.9, metalness: isTile ? 0.05 : 0.1 });
    materials[key] = m;
    return m;
  };
  const detailMat = () => {
    if (materials.detail) return materials.detail;
    materials.detail = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
    return materials.detail;
  };

  let tris = 0;
  for (const [key, bucket] of buckets) {
    if (bucket.idx.length === 0) continue;
    const mat = key.startsWith('wall:') ? facadeMat(key.slice(5)) : key.startsWith('roof:') ? roofMat(key) : detailMat();
    const mesh = new THREE.Mesh(bucket.geometry(), mat);
    mesh.name = key;
    mesh.castShadow = key.startsWith('wall:') || key.startsWith('roof:') || key === 'detail';
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    tris += bucket.idx.length / 3;
  }
  return { group, colliders, materials, stats: { buildings: colliders.length, triangles: Math.round(tris) } };
}
