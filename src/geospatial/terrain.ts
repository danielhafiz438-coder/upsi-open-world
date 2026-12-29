import * as THREE from 'three';
import { WORLD } from './projection';

export interface HeightGridMeta {
  source: string;
  license: string;
  zoom: number;
  width: number;
  height: number;
  north: number;
  south: number;
  west: number;
  east: number;
  encoding: string;
  min: number;
  max: number;
  accuracy_note: string;
}

function mercY(lat: number): number {
  const r = (lat * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + r / 2));
}

/** Real elevation grid (Terrarium DEM) with bilinear sampling in local metres. */
export class Terrain {
  meta: HeightGridMeta;
  data: Float32Array;
  constructor(meta: HeightGridMeta, data: Float32Array) {
    this.meta = meta;
    this.data = data;
  }

  static async load(base = './data/terrain/'): Promise<Terrain> {
    const meta: HeightGridMeta = await (await fetch(base + 'heightgrid.json')).json();
    if (meta.width * meta.height > 4_000_000 || meta.width <= 0 || meta.height <= 0) throw new Error('terrain grid metadata invalid');
    const buf = await (await fetch(base + 'heightgrid.f32')).arrayBuffer();
    if (buf.byteLength !== meta.width * meta.height * 4) throw new Error('terrain grid size mismatch');
    return new Terrain(meta, new Float32Array(buf));
  }

  /** Convert local metres (x east, z south) to fractional grid pixels. */
  private uv(x: number, z: number): [number, number] {
    // local metres -> lat/lon using the shared projection constants
    const lat = 3.67 - z / 110574;
    const lon = 101.498 + x / (111320 * Math.cos((3.67 * Math.PI) / 180));
    const m = this.meta;
    const my = mercY(lat), mN = mercY(m.north), mS = mercY(m.south);
    const gy = ((mN - my) / (mN - mS)) * (m.height - 1);
    const gx = ((lon - m.west) / (m.east - m.west)) * (m.width - 1);
    return [gx, gy];
  }

  /** Elevation in metres at local world x,z. Clamps outside the grid. */
  sample(x: number, z: number): number {
    const m = this.meta;
    let [gx, gy] = this.uv(x, z);
    gx = Math.min(m.width - 1.001, Math.max(0, gx));
    gy = Math.min(m.height - 1.001, Math.max(0, gy));
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const w = m.width;
    const d = this.data;
    const a = d[y0 * w + x0], b = d[y0 * w + x0 + 1];
    const c = d[(y0 + 1) * w + x0], e = d[(y0 + 1) * w + x0 + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + e) * fx * fy;
  }

  normal(x: number, z: number, eps = 8): THREE.Vector3 {
    const hL = this.sample(x - eps, z), hR = this.sample(x + eps, z);
    const hU = this.sample(x, z - eps), hD = this.sample(x, z + eps);
    return new THREE.Vector3(hL - hR, 2 * eps, hU - hD).normalize();
  }

  /** Build one terrain tile mesh spanning [x0,x1] x [z0,z1] with `seg` quads per side. */
  buildTile(x0: number, z0: number, x1: number, z1: number, seg: number): THREE.BufferGeometry {
    const n = seg + 1;
    const pos = new Float32Array(n * n * 3);
    const uv = new Float32Array(n * n * 2);
    const idx: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = x0 + ((x1 - x0) * i) / seg;
        const z = z0 + ((z1 - z0) * j) / seg;
        const k = j * n + i;
        pos[k * 3] = x;
        pos[k * 3 + 1] = this.sample(x, z);
        pos[k * 3 + 2] = z;
        // normalised world UV so one groundmap texture drapes the whole world
        uv[k * 2] = (x - WORLD.minX) / WORLD.width;
        uv[k * 2 + 1] = (z - WORLD.minZ) / WORLD.depth;
      }
    }
    for (let j = 0; j < seg; j++) {
      for (let i = 0; i < seg; i++) {
        const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
}
