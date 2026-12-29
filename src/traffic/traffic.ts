import * as THREE from 'three';
import type { Terrain } from '../geospatial/terrain';
import type { RoadData, WorldData } from '../world/types';
import { roadIsDrivable, roadIsFoot } from '../world/roads';

interface Agent {
  group: THREE.Group;
  path: [number, number][];
  cum: number[];
  total: number;
  s: number;
  speed: number;
  dir: 1 | -1;
  lane: number;
  active: boolean;
}

const DRIVE_CLASSES = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service']);

function cumulative(pts: [number, number][]): { cum: number[]; total: number } {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { cum, total: cum[cum.length - 1] };
}

function sampleAt(path: [number, number][], cum: number[], s: number): { x: number; z: number; dx: number; dz: number } {
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const a = path[i - 1], b = path[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const t = Math.min(1, Math.max(0, (s - cum[i - 1]) / seg));
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / seg, dz: (b[1] - a[1]) / seg };
}

function makeCar(color: number): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c242c, roughness: 0.15, metalness: 0.5 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.62, 4.25), bodyMat);
  body.position.y = 0.62;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 2.1), glass);
  cabin.position.set(0, 1.12, -0.15);
  const wheelGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.22, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.9 });
  const wheels: THREE.Mesh[] = [];
  for (const [wx, wz] of [[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.31, wz);
    wheels.push(w);
    g.add(w);
  }
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: new THREE.Color(0xffe3b0), emissiveIntensity: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7a1414, emissive: new THREE.Color(0xff2a1a), emissiveIntensity: 0.2 });
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), lightMat);
  hl.position.set(-0.6, 0.66, 2.14);
  const hr = hl.clone(); hr.position.x = 0.6;
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), tailMat);
  tl.position.set(-0.6, 0.68, -2.14);
  const tr = tl.clone(); tr.position.x = 0.6;
  body.castShadow = true; cabin.castShadow = true;
  g.add(body, cabin, hl, hr, tl, tr);
  g.userData.lights = [lightMat, tailMat];
  return g;
}

function makePerson(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 1.15, 8), mat);
  body.position.y = 0.78;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), new THREE.MeshStandardMaterial({ color: 0xb08a6a, roughness: 0.8 }));
  head.position.y = 1.52;
  body.castShadow = true;
  g.add(body, head);
  return g;
}

/** Lightweight simulated traffic and pedestrians along real OSM roads near the viewer.
 *  These are simulations, not live vehicle positions. */
export class Traffic {
  group = new THREE.Group();
  vehicles: Agent[] = [];
  peds: Agent[] = [];
  density = 0.6;
  pedDensity = 0.6;
  simSpeed = 1;
  frozen = false;
  private world: WorldData;
  private terrain: Terrain;
  private carRoads: RoadData[] = [];
  private footRoads: RoadData[] = [];
  private cars: THREE.Group[] = [];
  private people: THREE.Group[] = [];
  private retarget = 0;
  activeVehicles = 0;
  activePeds = 0;

  constructor(scene: THREE.Scene, world: WorldData, terrain: Terrain) {
    this.world = world;
    this.terrain = terrain;
    this.group.name = 'traffic';
    this.carRoads = world.roads.filter((r) => DRIVE_CLASSES.has(r.cls) && r.pts.length >= 2 && r.pts.every((p) => Number.isFinite(p[0])));
    this.footRoads = world.roads.filter((r) => (roadIsFoot(r.cls) || r.cls === 'residential') && r.pts.length >= 2);
    if (!this.carRoads.length) this.carRoads = world.roads.filter((r) => roadIsDrivable(r.cls));
    const palette = [0xc9ccd0, 0x2f3237, 0x9aa1a8, 0x7d1f1f, 0x1f3d63, 0xd4d0c4, 0x54595f, 0x27503a];
    for (let i = 0; i < 14; i++) {
      const car = makeCar(palette[i % palette.length]);
      car.visible = false;
      this.group.add(car);
      this.cars.push(car);
      this.vehicles.push({ group: car, path: [], cum: [], total: 0, s: 0, speed: 9, dir: 1, lane: 1.9, active: false });
    }
    const shirt = [0x8d3b3b, 0x2f4f6f, 0x5c6b3c, 0x8a7f5a, 0x50555c, 0x6f4a78, 0xb08050, 0x2c6b66];
    for (let i = 0; i < 26; i++) {
      const p = makePerson(shirt[i % shirt.length]);
      p.visible = false;
      this.group.add(p);
      this.people.push(p);
      this.peds.push({ group: p, path: [], cum: [], total: 0, s: 0, speed: 1.35, dir: 1, lane: 1.4, active: false });
    }
    scene.add(this.group);
  }

  private assign(agent: Agent, pool: RoadData[], px: number, pz: number, radius: number): void {
    for (let tries = 0; tries < 12; tries++) {
      const r = pool[Math.floor(Math.random() * pool.length)];
      if (!r) return;
      const mid = r.pts[Math.floor(r.pts.length / 2)];
      if (Math.hypot(mid[0] - px, mid[1] - pz) > radius) continue;
      const { cum, total } = cumulative(r.pts);
      if (total < 35) continue;
      agent.path = r.pts;
      agent.cum = cum;
      agent.total = total;
      agent.s = Math.random() * total;
      agent.dir = Math.random() < 0.5 ? 1 : -1;
      return;
    }
  }

  setCounts(timeOfDay: number) {
    // commuter peaks around 08:00 and 17:00 local, quiet at night
    const hour = ((timeOfDay % 24) + 24) % 24;
    const peak = Math.exp(-((hour - 8) ** 2) / 6) + Math.exp(-((hour - 17) ** 2) / 8);
    const tod = 0.28 + 0.72 * Math.min(1, peak);
    this.activeVehicles = Math.round(14 * this.density * tod);
    this.activePeds = Math.round(26 * this.pedDensity * tod);
  }

  update(dt: number, player: THREE.Vector3, night: number) {
    const px = player.x, pz = player.z;
    this.retarget -= dt;
    const doRetarget = this.retarget <= 0;
    if (doRetarget) this.retarget = 3;
    const step = this.frozen ? 0 : dt * this.simSpeed;
    const t = this.terrain;
    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      const on = i < this.activeVehicles;
      if (!on) { if (a.group.visible) a.group.visible = false; continue; }
      if (!a.path.length || (doRetarget && Math.hypot(a.path[0][0] - px, a.path[0][1] - pz) > 700)) {
        this.assign(a, this.carRoads, px, pz, 450);
        if (!a.path.length) { a.group.visible = false; continue; }
      }
      a.group.visible = true;
      a.s += a.dir * a.speed * step;
      if (a.s > a.total) { a.s = a.total; a.dir = -1; }
      if (a.s < 0) { a.s = 0; a.dir = 1; }
      const p = sampleAt(a.path, a.cum, a.s);
      const dx = p.dx * a.dir, dz = p.dz * a.dir;
      // left-hand traffic: offset to the left of travel direction
      const lx = dz * a.lane, lz = -dx * a.lane;
      const x = p.x + lx, z = p.z + lz;
      const g = a.group;
      g.position.set(x, t.sample(x, z) + 0.02, z);
      g.rotation.y = Math.atan2(dx, dz);
      const mats = g.userData.lights as THREE.MeshStandardMaterial[];
      if (mats) {
        mats[0].emissiveIntensity = 0.15 + night * 2.2;
        mats[1].emissiveIntensity = 0.1 + night * 1.4;
      }
    }
    for (let i = 0; i < this.peds.length; i++) {
      const a = this.peds[i];
      const on = i < this.activePeds;
      if (!on) { if (a.group.visible) a.group.visible = false; continue; }
      if (!a.path.length || (doRetarget && Math.hypot(a.path[0][0] - px, a.path[0][1] - pz) > 600)) {
        this.assign(a, this.footRoads.length ? this.footRoads : this.carRoads, px, pz, 380);
        if (!a.path.length) { a.group.visible = false; continue; }
      }
      a.group.visible = true;
      a.s += a.dir * a.speed * step;
      if (a.s > a.total) { a.s = a.total; a.dir = -1; }
      if (a.s < 0) { a.s = 0; a.dir = 1; }
      const p = sampleAt(a.path, a.cum, a.s);
      const dx = p.dx * a.dir, dz = p.dz * a.dir;
      const lx = dz * a.lane, lz = -dx * a.lane;
      const x = p.x + lx, z = p.z + lz;
      const g = a.group;
      const bob = Math.abs(Math.sin((a.s + i) * 2.4)) * 0.05;
      g.position.set(x, t.sample(x, z) + bob, z);
      g.rotation.y = Math.atan2(dx, dz);
    }
  }
}
