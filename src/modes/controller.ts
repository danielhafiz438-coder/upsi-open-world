import * as THREE from 'three';
import type { Input } from '../input/input';
import type { Terrain } from '../geospatial/terrain';
import type { WorldRuntime } from '../world/world';
import type { Collider } from '../world/buildings';
import type { Engine } from '../engine/engine';
import { CAMPUS, project, unproject } from '../geospatial/projection';
import { distToRing } from '../geospatial/geom';
import { buildLibraryInterior, INTERIOR_ORIGIN, type Aabb, type Interior } from '../world/interior';
import type { AudioEngine } from '../audio/audio';

export type ModeName = 'earth' | 'walk' | 'drive' | 'fly' | 'drone' | 'cinematic';

export interface CinematicKey { pos: [number, number, number]; yaw: number; pitch: number; fov: number; roll: number; t: number }

export interface ControllerHost {
  input: Input;
  terrain: Terrain;
  world: WorldRuntime;
  engine: Engine;
  audio: AudioEngine;
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  onSelect?: (c: Collider | null) => void;
  onModeChange?: (m: ModeName) => void;
  onToast?: (msg: string) => void;
  onInterior?: (inside: boolean) => void;
}

export interface CtrlSettings {
  sensitivity: number;
  invertY: boolean;
  fov: number;
  reduceMotion: boolean;
  collision: boolean;
  thirdPerson: boolean;
}

const EYE = 1.68, CROUCH_EYE = 1.08;

export class Controller {
  mode: ModeName = 'earth';
  pos = new THREE.Vector3();       // feet / vehicle ground contact point
  yaw = 0;
  pitch = 0;
  vel = new THREE.Vector3();
  vy = 0;
  onGround = true;
  crouch = false;
  walkPhase = 0;
  vehicle = { x: 0, z: 0, y: 0, heading: 0, speed: 0, steer: 0, present: false };
  flySpeed = 26;
  droneVel = new THREE.Vector3();
  earth = { target: new THREE.Vector3(), dist: 700, yaw: 0.35, pitch: 0.72 };
  cinematic: { keys: CinematicKey[]; playing: boolean; time: number; duration: number; loop: boolean; roll: number; active: boolean } = { keys: [], playing: false, time: 0, duration: 10, loop: true, roll: 0, active: false };
  interior: Interior | null = null;
  insideLibrary = false;
  interiorFloor = 0;
  interiorLocal = new THREE.Vector2(0, 0);
  selected: Collider | null = null;
  settings: CtrlSettings = { sensitivity: 0.0022, invertY: false, fov: 60, reduceMotion: false, collision: true, thirdPerson: false };
  route: THREE.Line | null = null;
  private host: ControllerHost;
  private avatar: THREE.Group;
  private vehicleMesh: THREE.Group;
  private raycaster = new THREE.Raycaster();
  private stepAcc = 0;
  private spawn = new THREE.Vector2();
  private libraryDoor = new THREE.Vector2();
  private libraryCollider: Collider | null = null;

  constructor(host: ControllerHost) {
    this.host = host;
    this.avatar = makeAvatar();
    this.avatar.visible = false;
    host.scene.add(this.avatar);
    this.vehicleMesh = makeVehicle();
    this.vehicleMesh.visible = false;
    host.scene.add(this.vehicleMesh);

    const [x, z] = project(CAMPUS.ksajs.lat, CAMPUS.ksajs.lon);
    this.spawn.set(x, z);
    this.pos.set(x, 0, z);
    this.pos.y = host.terrain.sample(x, z);
    this.yaw = 0.4;
    this.earth.target.set(x, this.pos.y, z);
    this.earth.dist = 900;
    host.camera.position.set(x + 500, 500, z + 600);
    host.camera.lookAt(this.earth.target);

    const lib = host.world.colliders.find((c) => c.interior === 'library');
    if (lib) {
      this.libraryCollider = lib;
      let best = Infinity;
      for (const p of lib.ring) {
        const d = Math.abs(p[1] - lib.maxZ);
        if (d < best) { best = d; }
      }
      this.libraryDoor.set((lib.minX + lib.maxX) / 2, lib.maxZ + 4);
    }
  }

  // ---------- helpers ----------
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }
  lookDir(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }
  headingDeg(): number { return ((this.yaw * 180) / Math.PI % 360 + 360) % 360; }
  groundAt(x: number, z: number): number { return this.host.terrain.sample(x, z); }
  libraryColliderActive(): boolean { return !!this.libraryCollider; }
  nearLibraryDoor(): boolean {
    if (!this.libraryCollider) return false;
    return Math.hypot(this.pos.x - this.libraryDoor.x, this.pos.z - this.libraryDoor.y) < 16 && distToRing(this.pos.x, this.pos.z, this.libraryCollider.ring) < 7;
  }
  vehicleLights(): THREE.MeshStandardMaterial[] | null {
    return (this.vehicleMesh.userData.lights as THREE.MeshStandardMaterial[]) ?? null;
  }
  resetToSpawn() {
    this.pos.set(this.spawn.x, this.groundAt(this.spawn.x, this.spawn.y), this.spawn.y);
    this.vel.set(0, 0, 0);
    this.yaw = 0.4;
    this.pitch = 0;
    this.setMode('earth');
  }

  setMode(next: ModeName) {
    if (next === this.mode) return;
    const prev = this.mode;
    const h = this.host;
    if (this.insideLibrary && next !== 'walk') this.exitLibrary(true);
    if (prev === 'earth' && next !== 'earth') {
      // land from the Earth view at the ground under the target
      this.pos.set(this.earth.target.x, this.groundAt(this.earth.target.x, this.earth.target.z), this.earth.target.z);
      this.vel.set(0, 0, 0);
    }
    if (next === 'walk') {
      this.pos.y = this.groundAt(this.pos.x, this.pos.z);
      this.onGround = true;
      this.vy = 0;
      h.input.wantLock = true;
    } else if (next === 'drive') {
      if (!this.vehicle.present) this.spawnVehicle();
      h.input.wantLock = true;
    } else if (next === 'fly' || next === 'drone' || next === 'cinematic') {
      if (this.pos.y < this.groundAt(this.pos.x, this.pos.z) + 2) this.pos.y = this.groundAt(this.pos.x, this.pos.z) + (next === 'drone' ? 12 : 30);
      this.vel.set(0, 0, 0);
      this.droneVel.set(0, 0, 0);
      h.input.wantLock = true;
    } else if (next === 'earth') {
      h.input.wantLock = false;
      if (document.pointerLockElement) document.exitPointerLock();
      this.earth.target.set(this.pos.x, this.groundAt(this.pos.x, this.pos.z), this.pos.z);
      this.earth.dist = 700;
      this.earth.pitch = 0.72;
    }
    if (next === 'cinematic') this.cinematic.active = true;
    if (prev === 'cinematic') this.cinematic.active = false;
    this.mode = next;
    h.onModeChange?.(next);
  }

  spawnVehicle() {
    this.vehicle.present = true;
    this.vehicle.x = this.pos.x + Math.sin(this.yaw) * 3;
    this.vehicle.z = this.pos.z - Math.cos(this.yaw) * 3;
    this.vehicle.heading = this.yaw;
    this.vehicle.speed = 0;
    if (this.host.world.buildingAt(this.vehicle.x, this.vehicle.z)) {
      this.vehicle.x = this.pos.x;
      this.vehicle.z = this.pos.z;
    }
  }

  teleport(x: number, z: number, mode?: ModeName) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    this.pos.set(x, this.groundAt(x, z) + 1, z);
    this.vel.set(0, 0, 0);
    this.vy = 0;
    if (mode && mode !== this.mode) this.setMode(mode);
    if (this.mode === 'earth') this.earth.target.copy(this.pos);
    if (this.mode === 'drive' && this.vehicle.present) { this.vehicle.x = x; this.vehicle.z = z; }
  }

  // ---------- interior ----------
  enterLibrary() {
    if (!this.libraryCollider) return;
    if (!this.interior) {
      this.interior = buildLibraryInterior();
      this.host.scene.add(this.interior.group);
    }
    this.interior.group.visible = true;
    this.insideLibrary = true;
    this.interiorFloor = 0;
    this.interiorLocal.set(this.interior.enter[0], this.interior.enter[1]);
    this.pos.set(INTERIOR_ORIGIN.x + this.interiorLocal.x, 0, INTERIOR_ORIGIN.z + this.interiorLocal.y);
    this.yaw = Math.PI; // face north into the building
    this.pitch = 0;
    this.setMode('walk');
    this.pos.y = 0;
    this.host.onInterior?.(true);
  }

  exitLibrary(silent = false) {
    if (!this.insideLibrary) return;
    this.insideLibrary = false;
    this.pos.set(this.libraryDoor.x, this.groundAt(this.libraryDoor.x, this.libraryDoor.y), this.libraryDoor.y);
    this.vy = 0;
    this.yaw = 0;
    this.interiorFloor = 0;
    if (!silent) this.host.onInterior?.(false);
    this.host.onToast?.('Left Perpustakaan Tuanku Bainun');
  }

  private resolveInterior(localX: number, localZ: number, r: number, floor: number): [number, number] {
    const it = this.interior!;
    let x = localX, z = localZ;
    const y = floor * it.floorHeight + 0.9;
    for (let pass = 0; pass < 2; pass++) {
      for (const c of it.colliders) {
        if (y < c.y0 - 0.2 || y > c.y1 + 1.5) continue;
        if (x < c.x0 - r || x > c.x1 + r || z < c.z0 - r || z > c.z1 + r) continue;
        // push out on the shallowest axis
        const dl = x - (c.x0 - r), dr = c.x1 + r - x, dt = z - (c.z0 - r), db = c.z1 + r - z;
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) x = c.x0 - r;
        else if (m === dr) x = c.x1 + r;
        else if (m === dt) z = c.z0 - r;
        else z = c.z1 + r;
      }
    }
    x = Math.min(it.bounds.x1 - r, Math.max(it.bounds.x0 + r, x));
    z = Math.min(it.bounds.z1 - r, Math.max(it.bounds.z0 + r, z));
    return [x, z];
  }

  // ---------- selection / picking ----------
  pickAt(clientX: number, clientY: number): Collider | null {
    const rect = this.host.engine.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.host.camera);
    const bldGroup = this.host.world.group.getObjectByName('buildings');
    if (!bldGroup) return null;
    const hits = this.raycaster.intersectObjects(bldGroup.children, false);
    let hit: Collider | null = null;
    if (hits.length) {
      const p = hits[0].point;
      hit = this.host.world.buildingAt(p.x, p.z);
      if (!hit) {
        // hit a roof overhang: find nearest collider whose top is near the hit height
        let bd = 30;
        for (const c of this.host.world.colliders) {
          const d = Math.hypot((c.minX + c.maxX) / 2 - p.x, (c.minZ + c.maxZ) / 2 - p.z);
          if (d < bd && Math.abs(c.top - p.y) < 25) { bd = d; hit = c; }
        }
      }
    }
    if (!hit) {
      // fall back to ground plane intersection
      const dir = this.raycaster.ray.direction;
      const o = this.raycaster.ray.origin;
      if (Math.abs(dir.y) > 1e-4) {
        const t = (this.groundAt(o.x, o.z) - o.y) / dir.y;
        if (t > 0) {
          const x = o.x + dir.x * t, z = o.z + dir.z * t;
          hit = this.host.world.buildingAt(x, z);
        }
      }
    }
    this.selected = hit;
    this.host.onSelect?.(hit);
    return hit;
  }

  groundPointAt(clientX: number, clientY: number): [number, number] | null {
    const rect = this.host.engine.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.host.camera);
    const o = this.raycaster.ray.origin, d = this.raycaster.ray.direction;
    let t = 0;
    let y = 0;
    for (let i = 0; i < 6; i++) {
      const h = this.groundAt(o.x + d.x * t, o.z + d.z * t);
      const tt = (h - o.y) / d.y;
      if (tt <= 0) return null;
      if (Math.abs(tt - t) < 1) { t = tt; y = h; break; }
      t = tt; y = h;
    }
    void y;
    return [o.x + d.x * t, o.z + d.z * t];
  }

  setRoute(points: [number, number][] | null) {
    if (this.route) {
      this.host.scene.remove(this.route);
      this.route.geometry.dispose();
      this.route = null;
    }
    if (!points || points.length < 2) return;
    const pos: number[] = [];
    for (const [x, z] of points) pos.push(x, this.groundAt(x, z) + 0.35, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x4fc3f7, depthTest: true });
    this.route = new THREE.Line(geo, mat);
    this.route.name = 'route';
    this.host.scene.add(this.route);
  }

  // ---------- cinematic ----------
  addKeyframe() {
    const cam = this.host.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const t = this.cinematic.keys.length ? this.cinematic.keys[this.cinematic.keys.length - 1].t + 2.5 : 0;
    this.cinematic.keys.push({ pos: [cam.position.x, cam.position.y, cam.position.z], yaw: Math.atan2(dir.x, -dir.z), pitch: Math.asin(Math.max(-1, Math.min(1, dir.y))), fov: cam.fov, roll: this.cinematic.roll, t });
    this.host.onToast?.(`Camera keyframe ${this.cinematic.keys.length} added`);
  }
  playCinematic(play: boolean) {
    this.cinematic.playing = play;
    this.cinematic.time = 0;
    if (play && this.cinematic.keys.length >= 2) {
      this.cinematic.duration = Math.max(4, this.cinematic.keys[this.cinematic.keys.length - 1].t);
      this.setMode('cinematic');
    }
  }
  clearKeyframes() { this.cinematic.keys = []; this.cinematic.playing = false; }

  exportCinematicJSON(): string {
    return JSON.stringify({ format: 'upsi-openworld-camera-path', version: 1, units: 'metres', projection: 'local-equirectangular', origin: { lat: 3.67, lon: 101.498 }, keys: this.cinematic.keys }, null, 2);
  }

  // ---------- update ----------
  update(dt: number) {
    const h = this.host;
    const cam = h.camera;
    if (this.mode === 'earth') this.updateEarth(dt);
    else if (this.mode === 'walk') this.updateWalk(dt);
    else if (this.mode === 'fly') this.updateFly(dt, 26, true, false);
    else if (this.mode === 'drone') this.updateFly(dt, 9, true, true);
    else if (this.mode === 'drive') this.updateDrive(dt);
    else if (this.mode === 'cinematic') this.updateCinematic(dt, cam);

    // avatar & vehicle visuals
    const showAvatar = this.mode === 'walk' && this.settings.thirdPerson && !this.insideLibrary;
    this.avatar.visible = showAvatar;
    if (showAvatar) {
      this.avatar.position.copy(this.pos);
      this.avatar.rotation.y = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)) + Math.PI;
      this.avatarPose();
    }
    this.vehicleMesh.visible = this.vehicle.present && !this.insideLibrary;
    if (this.vehicleMesh.visible) {
      this.vehicleMesh.position.set(this.vehicle.x, this.vehicle.y, this.vehicle.z);
      this.vehicleMesh.rotation.set(0, this.vehicle.heading, 0);
    }
    cam.fov = THREE.MathUtils.clamp(this.mode === 'cinematic' ? cam.fov : (this.mode === 'drive' ? this.settings.fov + 4 : this.settings.fov), 25, 100);
    cam.updateProjectionMatrix();
    void dt;
  }

  private avatarPose() {
    const parts = this.avatar.userData as { legL: THREE.Mesh; legR: THREE.Mesh; armL: THREE.Mesh; armR: THREE.Mesh };
    const swing = Math.sin(this.walkPhase) * 0.6;
    parts.legL.rotation.x = swing;
    parts.legR.rotation.x = -swing;
    parts.armL.rotation.x = -swing * 0.7;
    parts.armR.rotation.x = swing * 0.7;
  }

  private updateEarth(dt: number) {
    const { input, camera, terrain } = this.host;
    const e = this.earth;
    const [ldx, ldy] = input.consumeLook();
    const rot = input.dragging && input.dragButton === 0 && !input.pointerLocked;
    const pan = (input.dragging && input.dragButton === 2) || input.down.has('ShiftLeft');
    if (input.mobile.looking) void 0;
    if (pan) {
      const k = e.dist * 0.0016;
      e.target.x -= (ldx * Math.cos(e.yaw) + ldy * Math.sin(e.yaw)) * k * -1;
      e.target.z -= (-ldx * Math.sin(e.yaw) + ldy * Math.cos(e.yaw)) * k * -1;
    } else if (rot || input.mobile.looking || input.dragging) {
      e.yaw -= ldx * 0.005;
      e.pitch = THREE.MathUtils.clamp(e.pitch + ldy * 0.004, 0.12, 1.48);
    }
    const ax = input.axis('fly');
    const fwd = new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    const right = new THREE.Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
    e.target.addScaledVector(fwd, -ax.y * e.dist * dt * 0.5);
    e.target.addScaledVector(right, ax.x * e.dist * dt * 0.5);
    if (input.down.has('KeyQ')) e.yaw += dt * 0.8;
    if (input.down.has('KeyE')) e.yaw -= dt * 0.8;
    const wheel = input.consumeWheel();
    e.dist = THREE.MathUtils.clamp(e.dist * Math.pow(1.16, wheel), 18, 7000);
    // clamp target to world bounds
    const W = this.host.world.data.meta;
    void W;
    e.target.x = THREE.MathUtils.clamp(e.target.x, 20, 6180);
    e.target.z = THREE.MathUtils.clamp(e.target.z, -7280, -20);
    e.target.y = terrain.sample(e.target.x, e.target.z);
    const cp = Math.cos(e.pitch), sp = Math.sin(e.pitch);
    const desired = new THREE.Vector3(
      e.target.x + Math.sin(e.yaw) * cp * e.dist,
      e.target.y + sp * e.dist,
      e.target.z + Math.cos(e.yaw) * cp * e.dist,
    );
    const minY = terrain.sample(desired.x, desired.z) + 4;
    if (desired.y < minY) desired.y = minY;
    camera.position.lerp(desired, this.settings.reduceMotion ? 1 : Math.min(1, dt * 7));
    camera.lookAt(e.target);
    camera.rotation.z = 0;
  }

  private updateWalk(dt: number) {
    const { input, camera, terrain, world } = this.host;
    const [ldx, ldy] = input.consumeLook();
    const sens = this.settings.sensitivity * (this.insideLibrary ? 0.8 : 1);
    this.yaw -= ldx * sens;
    this.pitch -= ldy * sens * (this.settings.invertY ? -1 : 1);
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.45, 1.45);
    const ax = input.axis('ground');
    const sprint = input.isDown('sprint');
    this.crouch = input.isDown('crouch');
    const speed = this.crouch ? 1.5 : sprint ? 5.6 : 3.1;
    const f = this.forward();
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const want = new THREE.Vector3().addScaledVector(f, -ax.y).addScaledVector(r, ax.x);
    if (want.lengthSq() > 1) want.normalize();
    want.multiplyScalar(speed);

    if (this.insideLibrary) {
      // interior movement with simple AABB collision and a ramp stairwell
      const it = this.interior!;
      const nlx = this.interiorLocal.x + want.x * dt;
      const nlz = this.interiorLocal.y + want.z * dt;
      const [rx, rz] = this.resolveInterior(nlx, nlz, 0.4, this.interiorFloor);
      this.interiorLocal.set(rx, rz);
      let y = it.floorY(this.interiorFloor, rx, rz);
      // stair transitions
      const onStair = rx >= it.stair.x0 && rx <= it.stair.x1 && rz >= it.stair.z0 && rz <= it.stair.z1;
      if (onStair) {
        const t = (rx - it.stair.x0) / (it.stair.x1 - it.stair.x0);
        if (t > 0.98 && this.interiorFloor < it.floors - 1) { this.interiorFloor++; y = it.floorY(this.interiorFloor, rx, rz); }
        else if (t < 0.02 && this.interiorFloor > 0) { this.interiorFloor--; y = it.floorY(this.interiorFloor, rx, rz); }
      } else {
        // keep floor height consistent
        y = this.interiorFloor * it.floorHeight;
      }
      this.pos.set(INTERIOR_ORIGIN.x + rx, y, INTERIOR_ORIGIN.z + rz);
      this.walkPhase += Math.hypot(want.x, want.z) * dt * 2.2;
      if (Math.hypot(want.x, want.z) > 0.5) {
        this.stepAcc += Math.hypot(want.x, want.z) * dt;
        if (this.stepAcc > (sprint ? 2.4 : 1.9)) { this.stepAcc = 0; this.host.audio.footstep(sprint); }
      }
      const eye = this.pos.y + (this.crouch ? CROUCH_EYE : EYE);
      this.applyWalkCamera(eye, dt);
      // exit through the south doorway
      if (this.interiorLocal.y > it.bounds.z1 - 1.4 && Math.abs(this.interiorLocal.x) < 2.4) {
        this.exitLibrary();
      }
      return;
    }

    // exterior walking
    const accel = this.onGround ? 14 : 3;
    this.vel.x = THREE.MathUtils.damp(this.vel.x, want.x, accel, dt);
    this.vel.z = THREE.MathUtils.damp(this.vel.z, want.z, accel, dt);
    if (input.consume('jump') && this.onGround && !this.crouch) { this.vy = 4.7; this.onGround = false; }
    this.vy -= 13.5 * dt;
    let nx = this.pos.x + this.vel.x * dt;
    let nz = this.pos.z + this.vel.z * dt;
    if (this.settings.collision) {
      const [cx, cz] = world.resolveCollision(nx, nz, 0.42);
      nx = cx; nz = cz;
      // allow walking through an open library doorway: if inside library footprint, block unless entering via prompt
      if (this.libraryCollider && world.buildingAt(nx, nz)) {
        const [cx2, cz2] = world.resolveCollision(this.pos.x, this.pos.z, 0.42);
        nx = cx2; nz = cz2;
      }
    }
    const W = 6250;
    nx = THREE.MathUtils.clamp(nx, 20, W);
    nz = THREE.MathUtils.clamp(nz, -7290, -25);
    this.pos.x = nx; this.pos.z = nz;
    const ground = terrain.sample(nx, nz);
    this.pos.y += this.vy * dt;
    if (this.pos.y <= ground) { this.pos.y = ground; this.vy = 0; this.onGround = true; }
    else this.onGround = false;
    const moving = Math.hypot(this.vel.x, this.vel.z);
    this.walkPhase += moving * dt * 2.2;
    if (this.onGround && moving > 0.5) {
      this.stepAcc += moving * dt;
      if (this.stepAcc > (sprint ? 2.4 : 1.9)) { this.stepAcc = 0; this.host.audio.footstep(sprint); }
    }
    // interaction: enter library when near its entrance
    if (this.libraryCollider && input.mobile.interact === false) {
      const d = distToRing(this.pos.x, this.pos.z, this.libraryCollider.ring);
      const nearDoor = Math.hypot(this.pos.x - this.libraryDoor.x, this.pos.z - this.libraryDoor.y) < 16;
      if (d < 7 && nearDoor && input.consume('interact')) this.enterLibrary();
    }
    const eye = this.pos.y + (this.crouch ? CROUCH_EYE : EYE);
    this.applyWalkCamera(eye, dt);
  }

  private applyWalkCamera(eye: number, dt: number) {
    const cam = this.host.camera;
    const head = this.settings.reduceMotion ? 0 : 1;
    const bob = this.mode === 'walk' ? Math.sin(this.walkPhase * 2) * 0.025 * head * Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 3) : 0;
    if (this.settings.thirdPerson && !this.insideLibrary) {
      const f = this.forward();
      const target = new THREE.Vector3(this.pos.x, this.pos.y + 1.45, this.pos.z);
      let dist = 4.8;
      const bx = target.x - f.x * dist, bz = target.z - f.z * dist;
      if (this.host.world.buildingAt(bx, bz)) dist = 1.6;
      const desired = new THREE.Vector3(target.x - f.x * dist, Math.max(this.groundAt(bx, bz) + 0.6, target.y + 0.55), target.z - f.z * dist);
      cam.position.lerp(desired, this.settings.reduceMotion ? 1 : Math.min(1, dt * 10));
      cam.lookAt(target);
    } else {
      cam.position.set(this.pos.x, eye + bob, this.pos.z);
      cam.rotation.set(this.pitch, -this.yaw, 0, 'YXZ');
    }
  }

  private updateFly(dt: number, baseSpeed: number, collide: boolean, drone: boolean) {
    const { input, camera, terrain, world } = this.host;
    const [ldx, ldy] = input.consumeLook();
    this.yaw -= ldx * this.settings.sensitivity * (drone ? 0.7 : 1);
    this.pitch -= ldy * this.settings.sensitivity * (this.settings.invertY ? -1 : 1);
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.5, 1.5);
    const look = this.lookDir();
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const ax = input.axis('fly');
    const boost = input.isDown('boost');
    const speed = baseSpeed * (boost ? 3.2 : 1);
    const want = new THREE.Vector3()
      .addScaledVector(look, -ax.y * speed)
      .addScaledVector(right, ax.x * speed);
    if (input.isDown('ascend')) want.y += speed;
    if (input.isDown('descend')) want.y -= speed;
    if (this.mode === 'drone' && drone) {
      this.droneVel.lerp(want, Math.min(1, dt * 2.4));
      this.vel.copy(this.droneVel);
    } else {
      this.vel.lerp(want, Math.min(1, dt * 5));
    }
    const next = this.pos.clone().addScaledVector(this.vel, dt);
    // world bounds
    next.x = THREE.MathUtils.clamp(next.x, 10, 6200);
    next.z = THREE.MathUtils.clamp(next.z, -7295, -10);
    const minY = terrain.sample(next.x, next.z) + 0.8;
    if (next.y < minY) { next.y = minY; this.vel.y = Math.max(0, this.vel.y); }
    if (next.y > 2600) { next.y = 2600; this.vel.y = Math.min(0, this.vel.y); }
    if (collide && this.settings.collision && world.buildingAt(next.x, next.z)) {
      const c = world.buildingAt(next.x, next.z)!;
      if (next.y < c.top + 0.6) {
        const res = world.resolveCollision(next.x, next.z, 0.8);
        next.x = res[0]; next.z = res[1];
        this.vel.multiplyScalar(0.5);
      }
    }
    this.pos.copy(next);
    camera.position.copy(this.pos);
    camera.rotation.set(this.pitch, -this.yaw, 0, 'YXZ');
    if (drone || this.mode === 'fly') camera.rotation.z = THREE.MathUtils.damp(camera.rotation.z, 0, 4, dt);
  }

  private updateDrive(dt: number) {
    const { input, camera, terrain, world } = this.host;
    const v = this.vehicle;
    const ax = input.axis('ground');
    const throttle = -ax.y;
    const steerIn = ax.x;
    const maxF = 21, maxR = 6.5;
    const accel = throttle > 0 ? (v.speed < 0 ? 11 : 5.2) * throttle : throttle < 0 ? (v.speed > 0 ? 8.5 : 3.2) * throttle : 0;
    v.speed += accel * dt;
    // drag + rolling resistance
    v.speed -= v.speed * 0.35 * dt;
    if (Math.abs(throttle) < 0.05) v.speed = Math.abs(v.speed) < 0.15 ? 0 : v.speed * (1 - 0.9 * dt);
    if (input.down.has('Space')) v.speed -= Math.sign(v.speed) * 14 * dt;
    v.speed = THREE.MathUtils.clamp(v.speed, -maxR, maxF);
    // steering (speed sensitive, reduced at standstill)
    const steerRate = 1.9 * Math.min(1, Math.abs(v.speed) / 3.5) * (v.speed >= 0 ? 1 : -1);
    v.steer = THREE.MathUtils.damp(v.steer, steerIn, 6, dt);
    v.heading += v.steer * steerRate * dt * Math.min(1, 3 / (Math.abs(v.speed) + 0.5)) * 2.2;
    const fx = Math.sin(v.heading), fz = -Math.cos(v.heading);
    let nx = v.x + fx * v.speed * dt;
    let nz = v.z + fz * v.speed * dt;
    if (world.buildingAt(nx, nz)) {
      const res = world.resolveCollision(nx, nz, 1.9);
      if (world.buildingAt(res[0], res[1])) { v.speed = -v.speed * 0.15; nx = v.x; nz = v.z; }
      else { nx = res[0]; nz = res[1]; v.speed *= 0.85; }
    }
    nx = THREE.MathUtils.clamp(nx, 20, 6180);
    nz = THREE.MathUtils.clamp(nz, -7280, -20);
    v.x = nx; v.z = nz; v.y = terrain.sample(nx, nz);
    // slope penalty
    const ahead = terrain.sample(nx + fx * 3, nz + fz * 3);
    if (ahead - v.y > 1.6) v.speed *= 1 - Math.min(0.8, dt * 6);

    // exit vehicle
    if (input.consume('interact')) {
      this.pos.set(v.x + Math.cos(v.heading) * 2.4, 0, v.z + Math.sin(v.heading) * 2.4);
      if (world.buildingAt(this.pos.x, this.pos.z)) { this.pos.x = v.x; this.pos.z = v.z; }
      this.pos.y = terrain.sample(this.pos.x, this.pos.z);
      this.yaw = v.heading;
      v.speed = 0;
      this.setMode('walk');
      return;
    }
    // camera
    const chase = !this.settings.thirdPerson ? true : true;
    void chase;
    const camDist = 7.2;
    const cx = v.x - fx * camDist, cz = v.z - fz * camDist;
    const camY = Math.max(terrain.sample(cx, cz) + 1.6, v.y + 3.0);
    camera.position.lerp(new THREE.Vector3(cx, camY, cz), this.settings.reduceMotion ? 1 : Math.min(1, dt * 6));
    camera.lookAt(v.x + fx * 3, v.y + 1.4, v.z + fz * 3);
    if (input.consume('toggleView')) this.settings.thirdPerson = !this.settings.thirdPerson;
  }

  private updateCinematic(dt: number, cam: THREE.PerspectiveCamera) {
    const { input } = this.host;
    const c = this.cinematic;
    if (c.playing && c.keys.length >= 2) {
      c.time += dt;
      if (c.time > c.duration) c.time = c.loop ? 0 : c.duration;
      const keys = c.keys;
      const t = c.time;
      let i = 0;
      while (i < keys.length - 2 && keys[i + 1].t < t) i++;
      const a = keys[i], b = keys[i + 1];
      const span = Math.max(0.001, b.t - a.t);
      const u = THREE.MathUtils.clamp((t - a.t) / span, 0, 1);
      const e = u * u * (3 - 2 * u);
      cam.position.set(a.pos[0] + (b.pos[0] - a.pos[0]) * e, a.pos[1] + (b.pos[1] - a.pos[1]) * e, a.pos[2] + (b.pos[2] - a.pos[2]) * e);
      const yaw = a.yaw + shortestAngle(a.yaw, b.yaw) * e;
      const pitch = a.pitch + (b.pitch - a.pitch) * e;
      cam.rotation.set(pitch, -yaw, (a.roll + (b.roll - a.roll) * e) * Math.PI / 180, 'YXZ');
      cam.fov = a.fov + (b.fov - a.fov) * e;
      return;
    }
    // free camera positioning (like fly, no collision)
    this.updateFly(dt, 18, false, true);
    cam.fov = this.settings.fov;
    void input;
  }
}

function shortestAngle(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function makeAvatar(): THREE.Group {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xb98d68, roughness: 0.75 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0x2c4a63, roughness: 0.8 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2a2d32, roughness: 0.85 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.42, 4, 10), shirt);
  torso.position.y = 1.15;
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), skin);
  head.position.y = 1.62;
  head.castShadow = true;
  const limb = (mat: THREE.Material, len: number) => {
    const geo = new THREE.CapsuleGeometry(0.075, len, 3, 8);
    geo.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  };
  const legL = limb(pants, 0.72); legL.position.set(-0.11, 0.86, 0);
  const legR = limb(pants, 0.72); legR.position.set(0.11, 0.86, 0);
  const armL = limb(shirt, 0.56); armL.position.set(-0.3, 1.4, 0);
  const armR = limb(shirt, 0.56); armR.position.set(0.3, 1.4, 0);
  g.add(torso, head, legL, legR, armL, armR);
  g.userData = { legL, legR, armL, armR };
  return g;
}

function makeVehicle(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.3, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x151d24, roughness: 0.12, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.66, 4.3), bodyMat);
  body.position.y = 0.68;
  body.castShadow = true;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.58, 2.15), glass);
  cabin.position.set(0, 1.22, -0.12);
  cabin.castShadow = true;
  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.9 });
  for (const [wx, wz] of [[-0.84, 1.38], [0.84, 1.38], [-0.84, -1.38], [0.84, -1.38]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.33, wz);
    g.add(w);
  }
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: new THREE.Color(0xffe2ad), emissiveIntensity: 0.3 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7a1414, emissive: new THREE.Color(0xff2a1a), emissiveIntensity: 0.25 });
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.06), headMat); hl.position.set(-0.6, 0.72, 2.16);
  const hr = hl.clone(); hr.position.x = 0.6;
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.06), tailMat); tl.position.set(-0.6, 0.74, -2.16);
  const tr = tl.clone(); tr.position.x = 0.6;
  g.add(body, cabin, hl, hr, tl, tr);
  g.userData.lights = [headMat, tailMat];
  return g;
}
