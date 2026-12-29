import * as THREE from 'three';
import type { Terrain } from '../geospatial/terrain';
import type { WorldData } from './types';

/** Street lamps along the main campus roads: instanced poles, lamp heads and additive ground glows.
 *  Lit at night (toggled by Environment night factor). */
export function buildStreetLights(world: WorldData, terrain: Terrain): { group: THREE.Group; setNight: (v: number) => void; count: number } {
  const spots: { x: number; z: number; h: number; yaw: number }[] = [];
  const main = new Set(['primary', 'secondary', 'tertiary', 'university']);
  for (const r of world.roads) {
    if (!main.has(r.cls)) continue;
    let acc = 0;
    for (let i = 0; i < r.pts.length - 1 && spots.length < 700; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.01) continue;
      acc += len;
      if (acc < 42) continue;
      acc = 0;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const nx = dz, nz = -dx; // left side of travel direction
      const off = r.width / 2 + 1.6;
      const x = b[0] + nx * off, z = b[1] + nz * off;
      spots.push({ x, z, h: 7.4, yaw: Math.atan2(nx, nz) });
    }
  }
  const n = spots.length;
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 1, 6);
  poleGeo.translate(0, 0.5, 0);
  const armGeo = new THREE.BoxGeometry(1.7, 0.09, 0.11);
  armGeo.translate(0.85, 0, 0);
  const headGeo = new THREE.BoxGeometry(0.62, 0.14, 0.26);
  headGeo.translate(1.55, -0.05, 0);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x63676b, roughness: 0.7, metalness: 0.5 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0, roughness: 0.4 });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, n);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, n);
  const heads = new THREE.InstancedMesh(headGeo, headMat, n);
  poles.name = 'lamp-poles'; arms.name = 'lamp-arms'; heads.name = 'lamp-heads';

  // additive ground glow quads (cheap stand-in for real dynamic lights)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 128;
  const gx = glowCanvas.getContext('2d')!;
  const grad = gx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,214,150,0.55)');
  grad.addColorStop(0.5, 'rgba(255,200,120,0.16)');
  grad.addColorStop(1, 'rgba(255,190,110,0)');
  gx.fillStyle = grad; gx.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  const glowGeo = new THREE.PlaneGeometry(13, 13);
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: true });
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, n);
  glows.name = 'lamp-glows';

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const sp = spots[i];
    const y = terrain.sample(sp.x, sp.z) - 0.2;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.yaw);
    m.compose(p.set(sp.x, y, sp.z), q, s.set(1, sp.h, 1));
    poles.setMatrixAt(i, m);
    m.compose(p.set(sp.x, y + sp.h, sp.z), q, s.set(1, 1, 1));
    arms.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
    // glow on the lit area beside the pole
    const lx = sp.x + Math.sin(sp.yaw) * 1.6, lz = sp.z + Math.cos(sp.yaw) * 1.6;
    m.compose(p.set(lx, terrain.sample(lx, lz) + 0.03, lz), q.identity(), s.set(1, 1, 1));
    glows.setMatrixAt(i, m);
  }
  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  glows.instanceMatrix.needsUpdate = true;
  poles.castShadow = false;
  const group = new THREE.Group();
  group.name = 'streetlights';
  group.add(poles, arms, heads, glows);
  const setNight = (v: number) => {
    headMat.emissiveIntensity = v * 2.4;
    glowMat.opacity = v * 0.9;
    glows.visible = v > 0.02;
  };
  return { group, setNight, count: n };
}
