import * as THREE from 'three';
import { WORLD } from '../geospatial/projection';
import type { Terrain } from '../geospatial/terrain';
import { buildGroundTexture } from './ground';
import { buildRoads } from './roads';
import { buildBuildings, type Collider } from './buildings';
import { buildVegetation } from './vegetation';
import { makeAsphaltTexture, makeFacade, makeRoofTexture, type FacadeSet, type FacadeStyle } from './textures';
import type { BuildingData, LandmarkSpec, WorldData } from './types';

export interface WorldRuntime {
  data: WorldData;
  group: THREE.Group;
  terrainGroup: THREE.Group;
  colliders: Collider[];
  colliderGrid: Map<string, Collider[]>;
  interiorColliders: Collider[];
  specs: Map<number, LandmarkSpec>;
  stats: { triangles: number; drawCalls: number; buildings: number; trees: number; roadTriangles: number };
  facadeMats: Record<string, THREE.MeshStandardMaterial>;
  sampleHeight(x: number, z: number): number;
  /** Push a circle out of building footprints. Returns corrected position. */
  resolveCollision(x: number, z: number, r: number): [number, number];
  buildingAt(x: number, z: number): Collider | null;
  search(q: string): { label: string; sub: string; x: number; z: number; kind: string }[];
  setNight(v: number): void;
}

const CELL = 96;

function cellKey(x: number, z: number): string {
  return `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
}

async function loadOverrides(base: string): Promise<LandmarkSpec[]> {
  try {
    const r = await fetch(base + 'data/overrides/landmarks.json');
    if (!r.ok) return [];
    return await r.json();
  } catch {
    return [];
  }
}

export async function loadWorldData(base = './'): Promise<WorldData> {
  const r = await fetch(base + 'data/world/world.json');
  if (!r.ok) throw new Error('world data missing: run python scripts/build_world.py');
  return r.json();
}

export function createWorld(data: WorldData, terrain: Terrain, overrides: LandmarkSpec[]): WorldRuntime {
  const group = new THREE.Group();
  group.name = 'world';

  // --- landmark override matching (name contains match, case-insensitive)
  const specs = new Map<number, LandmarkSpec>();
  for (const b of data.buildings) {
    if (!b.name) continue;
    const n = b.name.toLowerCase();
    const spec = overrides.find((o) => n.includes(o.match.toLowerCase()));
    if (spec) specs.set(b.id, spec);
  }

  // --- terrain chunks with distance LOD
  const terrainGroup = new THREE.Group();
  terrainGroup.name = 'terrain';
  const groundTex = buildGroundTexture(data);
  const terrainMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 });
  terrainMat.name = 'terrain';
  const CH = 512;
  const cols = Math.ceil(WORLD.width / CH), rows = Math.ceil(WORLD.depth / CH);
  interface Tile { mesh: THREE.Mesh; hi: THREE.BufferGeometry; mid: THREE.BufferGeometry; lo: THREE.BufferGeometry; cx: number; cz: number; cur: number; hiSeg: number; midSeg: number; loSeg: number; x0: number; z0: number; x1: number; z1: number; }
  const tiles: Tile[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x0 = WORLD.minX + i * CH, z0 = WORLD.minZ + j * CH;
      const x1 = Math.min(x0 + CH, WORLD.width), z1 = Math.min(z0 + CH, 0);
      const hiSeg = 64, midSeg = 24, loSeg = 8;
      const hi = terrain.buildTile(x0, z0, x1, z1, hiSeg);
      const mid = terrain.buildTile(x0, z0, x1, z1, midSeg);
      const lo = terrain.buildTile(x0, z0, x1, z1, loSeg);
      const mesh = new THREE.Mesh(lo, terrainMat);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      terrainGroup.add(mesh);
      tiles.push({ mesh, hi, mid, lo, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, cur: 2, hiSeg, midSeg, loSeg, x0, z0, x1, z1 });
    }
  }

  // --- outer skirt: extends vegetation-covered ground to the horizon so the terrain never ends in a void
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x56803a, roughness: 1, metalness: 0 });
  const skirt = buildOuterSkirt(terrain, skirtMat);
  terrainGroup.add(skirt);

  // --- ground cover, roads, buildings, vegetation
  const facades: Record<string, FacadeSet> = {};
  for (const s of ['modern', 'glass', 'heritage', 'mosque', 'industrial', 'residential', 'hall'] as FacadeStyle[]) facades[s] = makeFacade(s);
  const roofTex = { tile: makeRoofTexture('tile'), metal: makeRoofTexture('metal'), flat: makeRoofTexture('flat') };
  const roadRes = buildRoads(data.roads, terrain, makeAsphaltTexture());
  const bldRes = buildBuildings(data.buildings, specs, terrain, facades, roofTex);
  const vegRes = buildVegetation(data, terrain);
  group.add(roadRes.group, bldRes.group, vegRes.group);

  const colliders = bldRes.colliders;
  const colliderGrid = new Map<string, Collider[]>();
  for (const c of colliders) {
    const gx0 = Math.floor(c.minX / CELL), gx1 = Math.floor(c.maxX / CELL);
    const gz0 = Math.floor(c.minZ / CELL), gz1 = Math.floor(c.maxZ / CELL);
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const k = `${gx}:${gz}`;
      let arr = colliderGrid.get(k);
      if (!arr) { arr = []; colliderGrid.set(k, arr); }
      arr.push(c);
    }
  }
  const interiorColliders = colliders.filter((c) => c.interior === 'library');

  // night window / street light emissive control
  const facadeMats = bldRes.materials;
  const setNight = (v: number) => {
    for (const k of Object.keys(facadeMats)) {
      if (k.startsWith('wall:')) facadeMats[k].emissiveIntensity = 0.9 * v;
    }
  };

  const searchIndex = () => {
    const items: { label: string; sub: string; x: number; z: number; kind: string }[] = [];
    for (const b of data.buildings) {
      if (b.name) items.push({ label: b.name, sub: b.amenity === 'university' ? 'UPSI' : b.kind, x: b.center[0], z: b.center[1], kind: 'building' });
    }
    for (const p of data.pois) items.push({ label: p.name, sub: p.kind, x: p.x, z: p.z, kind: 'poi' });
    for (const s of data.busStops) if (s.name) items.push({ label: s.name, sub: 'bus stop', x: s.x, z: s.z, kind: 'bus' });
    return items;
  };
  const index = searchIndex();

  const runtime: WorldRuntime = {
    data, group, terrainGroup, colliders, colliderGrid, interiorColliders, specs,
    stats: { triangles: bldRes.stats.triangles + roadRes.stats.triangles, drawCalls: 0, buildings: bldRes.stats.buildings, trees: vegRes.count, roadTriangles: roadRes.stats.triangles },
    facadeMats,
    sampleHeight: (x, z) => terrain.sample(x, z),
    resolveCollision(x, z, r) {
      let px = x, pz = z;
      let guard = 0;
      while (guard++ < 3) {
        let moved = false;
        const key = cellKey(px, pz);
        const list = colliderGrid.get(key);
        if (!list) break;
        for (const c of list) {
          if (px < c.minX - r || px > c.maxX + r || pz < c.minZ - r || pz > c.maxZ + r) continue;
          // building colliders are only solid below their roof (walking collisions always apply
          // to exterior walls; interior spaces are handled separately and not blocked at this level)
          const res = pushOut(px, pz, r, c.ring);
          if (res) { px = res[0]; pz = res[1]; moved = true; }
        }
        if (!moved) break;
      }
      return [px, pz];
    },
    buildingAt(x, z) {
      const list = colliderGrid.get(cellKey(x, z));
      if (!list) return null;
      for (const c of list) {
        if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
        if (pointIn(x, z, c.ring)) return c;
      }
      return null;
    },
    search(q) {
      const s = q.trim().toLowerCase();
      if (!s) return [];
      return index.filter((it) => it.label.toLowerCase().includes(s)).slice(0, 8);
    },
    setNight,
  };

  // expose for LOD updates
  (runtime as WorldRuntime & { updateLOD(cam: THREE.Vector3): void }).updateLOD = (cam: THREE.Vector3) => {
    for (const t of tiles) {
      const d = Math.hypot(cam.x - t.cx, cam.z - t.cz);
      const want = d < 420 ? 0 : d < 1300 ? 1 : 2;
      if (want === t.cur) continue;
      t.cur = want;
      t.mesh.geometry = want === 0 ? t.hi : want === 1 ? t.mid : t.lo;
    }
  };
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) runtime.stats.drawCalls++; });
  return runtime;
}

/** Ring of ground outside the DEM bounds, stitched to the terrain edge heights. */
function buildOuterSkirt(terrain: Terrain, mat: THREE.Material): THREE.Mesh {
  const W = WORLD.width, D = WORLD.depth, zNorth = WORLD.minZ, zSouth = 0;
  const step = 160;
  const perim: [number, number][] = [];
  const nx = Math.max(2, Math.round(W / step)), nz = Math.max(2, Math.round(D / step));
  for (let i = 0; i < nx; i++) perim.push([(W * i) / nx, zNorth]);
  for (let j = 0; j < nz; j++) perim.push([W, zNorth + (D * j) / nz]);
  for (let i = nx; i > 0; i--) perim.push([(W * i) / nx, zSouth]);
  for (let j = nz; j > 0; j--) perim.push([0, zNorth + (D * j) / nz]);
  const pos: number[] = [], idx: number[] = [];
  const cx = W / 2, cz = (zNorth + zSouth) / 2, OUT = 9000;
  for (let i = 0; i < perim.length; i++) {
    const [x, z] = perim[i];
    const yIn = terrain.sample(x, z);
    let ox = x - cx, oz = z - cz;
    const l = Math.hypot(ox, oz) || 1;
    ox /= l; oz /= l;
    pos.push(x, yIn, z, x + ox * OUT, yIn - 30, z + oz * OUT);
  }
  for (let i = 0; i < perim.length; i++) {
    const a = i * 2, b = a + 1, c = ((i + 1) % perim.length) * 2, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'terrain-skirt';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

function pointIn(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function pushOut(x: number, z: number, r: number, ring: [number, number][]): [number, number] | null {
  const inside = pointIn(x, z, ring);
  let best = Infinity, bx = 0, bz = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    const px = a[0] + dx * t, pz = a[1] + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bx = px; bz = pz; }
  }
  if (!inside && best >= r) return null;
  let nx = bx - x, nz = bz - z;
  const l = Math.hypot(nx, nz) || 1;
  nx /= l; nz /= l;
  return [bx + nx * r, bz + nz * r];
}

export function loadWorldSpecs(base = './'): Promise<LandmarkSpec[]> {
  return loadOverrides(base);
}

export type { BuildingData };
