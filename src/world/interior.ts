import * as THREE from 'three';

/** Reference-supported provisional interior for Perpustakaan Tuanku Bainun (I2).
 *  Facility list (5 floors, reading areas, discussion rooms, surau, café, lifts) comes from the
 *  official library pages; the room layout here is a schematic interpretation, not a measured plan.
 *  Built at an isolated origin so it streams/disposes independently of the exterior world. */

export const INTERIOR_ORIGIN = new THREE.Vector3(12000, 0, 0);
const W = 56, D = 34, FLOORS = 5, FH = 4.2, T = 0.32;
const ATRIUM = { x0: -9, x1: 9, z0: -5, z1: 5 };

export interface Aabb { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; label?: string }

export interface Interior {
  group: THREE.Group;
  enter: [number, number]; // local x,z of entry point on ground floor
  exit: [number, number];
  stair: { x0: number; x1: number; z0: number; z1: number };
  floorHeight: number;
  floors: number;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  colliders: Aabb[];
  labels: { x: number; z: number; text: string }[];
  lights: THREE.PointLight[];
  dispose(): void;
  floorY(floor: number, x: number, z: number): number;
}

export function buildLibraryInterior(): Interior {
  const g = new THREE.Group();
  g.name = 'library-interior';
  g.position.copy(INTERIOR_ORIGIN);
  const colliders: Aabb[] = [];
  const labels: { x: number; z: number; text: string }[] = [];
  const mats: THREE.Material[] = [];
  const mat = (m: THREE.MeshStandardMaterial) => { mats.push(m); return m; };
  const floorMat = mat(new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.8 }));
  const wallMat = mat(new THREE.MeshStandardMaterial({ color: 0xe8e3d8, roughness: 0.92 }));
  const shelfMat = mat(new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.75 }));
  const bookMat = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, vertexColors: true }));
  const tableMat = mat(new THREE.MeshStandardMaterial({ color: 0xa88d63, roughness: 0.6 }));
  const metalMat = mat(new THREE.MeshStandardMaterial({ color: 0x8d9499, roughness: 0.4, metalness: 0.6 }));
  const glassMat = mat(new THREE.MeshStandardMaterial({ color: 0xa9c2cf, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.55 }));
  const ceilMat = mat(new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9, emissive: 0xfff3dc, emissiveIntensity: 0.25 }));

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, shadow = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  const totalH = FLOORS * FH;
  // slabs & ceilings
  for (let f = 0; f < FLOORS; f++) {
    const y = f * FH;
    // floor slab as 4 boxes around the atrium void on upper floors
    if (f === 0) box(W, T, D, 0, y - T / 2, 0, floorMat, false);
    else {
      const ax0 = ATRIUM.x0, ax1 = ATRIUM.x1, az0 = ATRIUM.z0, az1 = ATRIUM.z1;
      box(W, T, az0 + D / 2, 0, y - T / 2, (-D / 2 + az0) / 2, floorMat, false);
      box(W, T, D / 2 - az1, 0, y - T / 2, (az1 + D / 2) / 2, floorMat, false);
      box(ax0 + W / 2, T, az1 - az0, (-W / 2 + ax0) / 2, y - T / 2, 0, floorMat, false);
      box(W / 2 - ax1, T, az1 - az0, (ax1 + W / 2) / 2, y - T / 2, 0, floorMat, false);
      // glass balustrade around atrium
      const rh = 1.05;
      box(ax1 - ax0, rh, 0.08, 0, y + rh / 2, az0, glassMat, false);
      box(ax1 - ax0, rh, 0.08, 0, y + rh / 2, az1, glassMat, false);
      box(0.08, rh, az1 - az0, ax0, y + rh / 2, 0, glassMat, false);
      box(0.08, rh, az1 - az0, ax1, y + rh / 2, 0, glassMat, false);
      colliders.push({ x0: ax0, x1: ax1, z0: az0 - 0.12, z1: az0 + 0.12, y0: y, y1: y + rh, label: 'atrium railing' });
      colliders.push({ x0: ax0, x1: ax1, z0: az1 - 0.12, z1: az1 + 0.12, y0: y, y1: y + rh, label: 'atrium railing' });
      colliders.push({ x0: ax0 - 0.12, x1: ax0 + 0.12, z0: az0, z1: az1, y0: y, y1: y + rh, label: 'atrium railing' });
      colliders.push({ x0: ax1 - 0.12, x1: ax1 + 0.12, z0: az0, z1: az1, y0: y, y1: y + rh, label: 'atrium railing' });
    }
  }
  // roof slab + skylight over the atrium
  box(W, T, D, 0, totalH + T / 2, 0, ceilMat, true);
  box(ATRIUM.x1 - ATRIUM.x0, 0.12, ATRIUM.z1 - ATRIUM.z0, 0, totalH - 0.05, 0, glassMat, false);
  // ceiling light strips
  const strip = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 1.4 }));
  for (let f = 1; f < FLOORS; f++) {
    for (let k = -2; k <= 2; k++) {
      box(14, 0.08, 0.5, k * 10, f * FH - 0.09, -12, strip, false);
      box(14, 0.08, 0.5, k * 10, f * FH - 0.09, 12, strip, false);
    }
  }

  // perimeter walls with entrance gap on the south side (z = +D/2)
  const wallH = totalH;
  box(W, wallH, 0.5, 0, wallH / 2, -D / 2, wallMat);
  box(0.5, wallH, D, -W / 2, wallH / 2, 0, wallMat);
  box(0.5, wallH, D, W / 2, wallH / 2, 0, wallMat);
  box(W / 2 - 2.5, wallH, 0.5, -(W / 4 + 1.25), wallH / 2, D / 2, wallMat);
  box(W / 2 - 2.5, wallH, 0.5, (W / 4 + 1.25), wallH / 2, D / 2, wallMat);
  box(5, wallH - 3.4, 0.5, 0, 3.4 + (wallH - 3.4) / 2, D / 2, wallMat);
  colliders.push(
    { x0: -W / 2, x1: W / 2, z0: -D / 2 - 0.4, z1: -D / 2 + 0.3, y0: 0, y1: wallH },
    { x0: -W / 2 - 0.4, x1: -W / 2 + 0.25, z0: -D / 2, z1: D / 2, y0: 0, y1: wallH },
    { x0: W / 2 - 0.25, x1: W / 2 + 0.4, z0: -D / 2, z1: D / 2, y0: 0, y1: wallH },
    { x0: -W / 2, x1: -2.5, z0: D / 2 - 0.3, z1: D / 2 + 0.3, y0: 0, y1: wallH },
    { x0: 2.5, x1: W / 2, z0: D / 2 - 0.3, z1: D / 2 + 0.3, y0: 0, y1: wallH },
  );

  // stairwell ramp on the west end (x -26..-20, z 2..6) rising eastward
  const stair = { x0: -26, x1: -20, z0: 2, z1: 6 };
  for (let f = 0; f < FLOORS - 1; f++) {
    const run = stair.x1 - stair.x0;
    const steps = 18;
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const x = stair.x0 + t * run;
      const y = f * FH + t * FH;
      box(run / steps, 0.22, stair.z1 - stair.z0, x, y - 0.11, (stair.z0 + stair.z1) / 2, floorMat, false);
    }
    // side rails
    box(run, 0.06, 0.06, (stair.x0 + stair.x1) / 2, f * FH + FH / 2 + 0.95, stair.z0, metalMat, false);
    box(run, 0.06, 0.06, (stair.x0 + stair.x1) / 2, f * FH + FH / 2 + 0.95, stair.z1, metalMat, false);
  }
  // stair opening guard on floors above: block walking off the east edge of the stairwell except the ramp itself
  for (let f = 1; f < FLOORS; f++) {
    colliders.push({ x0: stair.x1 - 0.15, x1: stair.x1 + 0.15, z0: stair.z0, z1: stair.z1, y0: f * FH + 0.3, y1: f * FH + 1.2, label: 'stair rail' });
  }

  // bookshelves + reading tables per floor (deterministic layout variation by floor)
  const bookColors = [0x8c3b32, 0x2f4f6f, 0x4a6b3a, 0xb08a3c, 0x6b4a78, 0x8a8d90, 0xc2b59a, 0x37566b];
  const shelfBookGeo: number[] = [], shelfBookCol: number[] = [], shelfBookNor: number[] = [], shelfBookIdx: number[] = [];
  let bookSeed = 17;
  const rnd = () => ((bookSeed = (bookSeed * 16807) % 2147483647) / 2147483647);
  for (let f = 0; f < FLOORS; f++) {
    const y = f * FH;
    const rows = f === 0 ? 2 : 3;
    for (let r = 0; r < rows; r++) {
      const z = -12 + r * 6 + (f % 2) * 1.5;
      for (let sx = -21; sx <= 21; sx += 14) {
        if (Math.abs(z) < 6 && sx > -12 && sx < 12) continue;
        // shelf carcass 9m x 0.62m, 2.1m tall
        box(9, 2.1, 0.62, sx, y + 1.05, z, shelfMat);
        colliders.push({ x0: sx - 4.5, x1: sx + 4.5, z0: z - 0.45, z1: z + 0.45, y0: y, y1: y + 2.1, label: 'shelving' });
        // book spines on both faces, vertex-coloured
        for (const side of [-1, 1]) {
          for (let b = 0; b < 44; b++) {
            const bx = sx - 4.3 + b * 0.197;
            const bh = 0.22 + rnd() * 0.12;
            const by = y + 0.35 + Math.floor(b / 15) * 0.48 + bh / 2;
            const bz = z + side * 0.33;
            const c = new THREE.Color(bookColors[Math.floor(rnd() * bookColors.length)]);
            const base = shelfBookGeo.length / 3;
            const hw = 0.075;
            shelfBookGeo.push(bx - hw, by - bh / 2, bz, bx + hw, by - bh / 2, bz, bx + hw, by + bh / 2, bz, bx - hw, by + bh / 2, bz);
            for (let q = 0; q < 4; q++) { shelfBookNor.push(0, 0, side); shelfBookCol.push(c.r, c.g, c.b); }
            shelfBookIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
    // reading tables + chairs
    for (let tx = -16; tx <= 16; tx += 8) {
      const tz = f % 2 ? 12 : -12;
      box(2.4, 0.08, 1.1, tx, y + 0.76, tz, tableMat);
      box(0.12, 0.74, 0.12, tx - 1.05, y + 0.37, tz - 0.42, metalMat, false);
      box(0.12, 0.74, 0.12, tx + 1.05, y + 0.37, tz + 0.42, metalMat, false);
      colliders.push({ x0: tx - 1.2, x1: tx + 1.2, z0: tz - 0.55, z1: tz + 0.55, y0: y, y1: y + 0.8, label: 'reading table' });
      for (const cx of [-0.7, 0.7]) {
        box(0.42, 0.06, 0.42, tx + cx, y + 0.45, tz + 0.85, tableMat, false);
        box(0.42, 0.5, 0.06, tx + cx, y + 0.72, tz + 1.04, tableMat, false);
      }
    }
    // lift core visuals near the east wall
    box(3.2, 2.6, 2.4, 23, y + 1.3, 10, metalMat, false);
    if (f === 0) {
      labels.push({ x: 0, z: -14, text: 'Exhibition & bookshop' });
      labels.push({ x: 14, z: 13, text: 'Café' });
      labels.push({ x: -16, z: 13, text: '24-hour reading room' });
    } else if (f === 1) {
      labels.push({ x: 12, z: -12, text: 'Discussion rooms' });
      labels.push({ x: -12, z: 12, text: 'IT training room' });
    } else if (f === 2) {
      labels.push({ x: 12, z: 12, text: 'Research carrels' });
      labels.push({ x: -12, z: -12, text: 'Surau' });
    } else if (f === 3) {
      labels.push({ x: 0, z: -14, text: 'Reading collection' });
    } else {
      labels.push({ x: 0, z: -14, text: 'Viewing room & archive' });
    }
  }
  // merge book spines into one mesh
  {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(shelfBookGeo, 3));
    bg.setAttribute('normal', new THREE.Float32BufferAttribute(shelfBookNor, 3));
    bg.setAttribute('color', new THREE.Float32BufferAttribute(shelfBookCol, 3));
    bg.setIndex(shelfBookIdx);
    const bm = new THREE.Mesh(bg, bookMat);
    g.add(bm);
    mats.push(bookMat);
  }

  // interior lights (low count, modest range)
  const lights: THREE.PointLight[] = [];
  for (const [lx, lz] of [[-14, 0], [14, 0], [0, -10], [0, 10]] as [number, number][]) {
    const l = new THREE.PointLight(0xfff0d8, 26, 46, 1.5);
    l.position.set(lx, totalH - 0.6, lz);
    g.add(l);
    lights.push(l);
  }

  const interior: Interior = {
    group: g,
    enter: [0, 6],
    exit: [0, 12],
    stair,
    floorHeight: FH,
    floors: FLOORS,
    bounds: { x0: -W / 2 + 0.6, x1: W / 2 - 0.6, z0: -D / 2 + 0.6, z1: D / 2 - 0.6 },
    colliders,
    labels,
    lights,
    floorY(floor, x, z) {
      if (floor < FLOORS - 1 && x >= stair.x0 && x <= stair.x1 && z >= stair.z0 && z <= stair.z1) {
        return floor * FH + ((x - stair.x0) / (stair.x1 - stair.x0)) * FH;
      }
      return floor * FH;
    },
    dispose() {
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
      for (const m of mats) m.dispose();
      g.removeFromParent();
    },
  };
  // entrance opening collider gap: clear the door region so the player can enter/exit
  return interior;
}
