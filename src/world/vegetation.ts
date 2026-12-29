import * as THREE from 'three';
import type { Terrain } from '../geospatial/terrain';
import { pointInRing } from '../geospatial/geom';
import type { WorldData } from './types';

const DENSITY: Record<string, number> = { forest: 0.0045, scrub: 0.0018, park: 0.0016, grass: 0.0007, education: 0.0005, farmland: 0.00008, pitch: 0 };
const MAX_TREES = 3400;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Instanced tropical trees: scattered inside vegetated OSM areas plus street trees along roads. */
export function buildVegetation(world: WorldData, terrain: Terrain): { group: THREE.Group; count: number } {
  const rnd = rng(world.buildings.length * 7919 + 13);
  const pts: [number, number, number][] = []; // x, z, scale

  for (const a of world.areas) {
    const d = DENSITY[a.kind] ?? 0;
    if (d <= 0 || a.area < 150) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of a.pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const target = Math.min(160, Math.floor(a.area * d));
    let placed = 0, tries = 0;
    while (placed < target && tries < target * 8 && pts.length < MAX_TREES) {
      tries++;
      const x = minX + rnd() * (maxX - minX), z = minZ + rnd() * (maxZ - minZ);
      if (!pointInRing(x, z, a.pts)) continue;
      pts.push([x, z, 0.75 + rnd() * 0.7]);
      placed++;
    }
  }
  // street trees along main roads, set back from the carriageway
  for (const r of world.roads) {
    if (!['primary', 'secondary', 'tertiary', 'residential'].includes(r.cls) || pts.length >= MAX_TREES) continue;
    let acc = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      acc += len;
      if (acc < 26) continue;
      acc = 0;
      if (rnd() < 0.45) continue;
      const dx = (b[0] - a[0]) / (len || 1), dz = (b[1] - a[1]) / (len || 1);
      const side = rnd() < 0.5 ? 1 : -1;
      const off = r.width / 2 + 2.2;
      pts.push([a[0] + dz * off * side, a[1] - dx * off * side, 0.55 + rnd() * 0.35]);
    }
  }

  const n = pts.length;
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
  canopyGeo.scale(1, 0.82, 1);
  canopyGeo.translate(0, 0.2, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3a2a, roughness: 1 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, n);
  trunks.name = 'tree-trunks'; canopies.name = 'tree-canopies';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  const rnd2 = rng(99);
  for (let i = 0; i < n; i++) {
    const [x, z, s] = pts[i];
    const y = terrain.sample(x, z) - 0.1;
    const h = (4.2 + rnd2() * 4.5) * s;
    const cr = (2.1 + rnd2() * 1.6) * s;
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, h, 1));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, y + h * 0.92, z), q, new THREE.Vector3(cr, cr * (0.9 + rnd2() * 0.5), cr));
    canopies.setMatrixAt(i, m);
    const g = 0.28 + rnd2() * 0.2;
    c.setRGB(0.14 + rnd2() * 0.1, g + 0.12, 0.1 + rnd2() * 0.08);
    canopies.setColorAt(i, c);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.castShadow = false; canopies.castShadow = true; canopies.receiveShadow = true;
  const group = new THREE.Group();
  group.name = 'vegetation';
  group.add(trunks, canopies);
  return { group, count: n };
}
