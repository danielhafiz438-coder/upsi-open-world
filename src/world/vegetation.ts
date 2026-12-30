import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Terrain } from '../geospatial/terrain';
import { pointInRing } from '../geospatial/geom';
import type { WorldData } from './types';

const DENSITY: Record<string, number> = { forest: 0.008, scrub: 0.003, park: 0.0026, grass: 0.0012, education: 0.0009, farmland: 0.00014, pitch: 0 };
const MAX_TREES = 4200;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** A lumpy multi-lobe canopy instead of one ball: five overlapping puffs merged into one geometry. */
function canopyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lobes: [number, number, number, number][] = [
    [0, 0, 0, 1],
    [0.58, 0.16, 0.3, 0.7],
    [-0.5, 0.1, -0.32, 0.66],
    [0.05, 0.46, -0.38, 0.6],
  ];
  for (const [x, y, z, r] of lobes) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, 0.86, 1);
    g.translate(x, y, z);
    parts.push(g);
  }
  const merged = mergeGeometries(parts) ?? parts[0];
  merged.computeVertexNormals();
  return merged;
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
    const target = Math.min(260, Math.floor(a.area * d));
    let placed = 0, tries = 0;
    while (placed < target && tries < target * 8 && pts.length < MAX_TREES) {
      tries++;
      const x = minX + rnd() * (maxX - minX), z = minZ + rnd() * (maxZ - minZ);
      if (!pointInRing(x, z, a.pts)) continue;
      pts.push([x, z, 0.75 + rnd() * 0.75]);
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
      if (acc < 22) continue;
      acc = 0;
      const dx = (b[0] - a[0]) / (len || 1), dz = (b[1] - a[1]) / (len || 1);
      const side = rnd() < 0.5 ? 1 : -1;
      const off = r.width / 2 + 2.2;
      if (rnd() < 0.55) continue;
      pts.push([a[0] + dz * off * side, a[1] - dx * off * side, 0.55 + rnd() * 0.35]);
    }
  }

  const n = pts.length;
  const trunkGeo = new THREE.CylinderGeometry(0.15, 0.3, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const canopyGeo = canopyGeometry();
  canopyGeo.translate(0, 0.25, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 1 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, n);
  trunks.name = 'tree-trunks'; canopies.name = 'tree-canopies';
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const rnd2 = rng(99);
  for (let i = 0; i < n; i++) {
    const [x, z, s] = pts[i];
    const y = terrain.sample(x, z) - 0.1;
    const h = (3.6 + rnd2() * 4.0) * s;
    const cr = (2.2 + rnd2() * 1.7) * s;
    const rot = rnd2() * Math.PI * 2;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s * 0.95, h, s * 0.95));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, y + h * 0.74, z), q, new THREE.Vector3(cr, cr * (0.95 + rnd2() * 0.35), cr));
    canopies.setMatrixAt(i, m);
    // deeper tropical greens with hue/lightness variation, slightly darker crowns
    c.setHSL(0.26 + rnd2() * 0.075, 0.36 + rnd2() * 0.22, 0.19 + rnd2() * 0.13);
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
