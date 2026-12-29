import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { sunPosition, moonPosition, sunTimes, type MoonPos, type SunPos } from './astronomy';
import { DEFAULT_WEATHER, presetWeather, type Condition, type WeatherState } from './weather';
import { CAMPUS } from '../geospatial/projection';

export type TimeMode = 'real' | 'custom' | 'accelerated' | 'frozen';

const MYT_OFFSET_MS = 8 * 3600 * 1000;

/** Campus-local wall clock components for an absolute instant (Asia/Kuala_Lumpur, UTC+8). */
export function mytParts(d: Date) {
  const t = new Date(d.getTime() + MYT_OFFSET_MS);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() };
}

export function formatMyt(d: Date): string {
  const p = mytParts(d);
  return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}
export function formatMytDate(d: Date): string {
  const p = mytParts(d);
  return `${p.y}-${String(p.mo + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

export interface EnvOptions {
  lat?: number;
  lon?: number;
  wetMaterials?: THREE.MeshStandardMaterial[];
}

export class Environment {
  scene: THREE.Scene;
  lat: number;
  lon: number;
  timeMode: TimeMode = 'real';
  timeScale = 1;
  customTime = new Date();
  weather: WeatherState = { ...DEFAULT_WEATHER };
  weatherNote = 'Custom weather';
  wetness = 0;

  sun!: THREE.DirectionalLight;
  moon!: THREE.DirectionalLight;
  hemi!: THREE.HemisphereLight;
  ambient!: THREE.AmbientLight;
  sky!: Sky;
  stars: THREE.Points;
  moonMesh: THREE.Mesh;
  cloudMat!: THREE.ShaderMaterial;
  rainLines: THREE.LineSegments;
  rainCount = 3200;
  rainPos!: Float32Array;
  flash: THREE.PointLight;
  flashTime = 0;
  nextLightning = 4;
  sunPos: SunPos = { azimuth: 90, elevation: 30 };
  moonPos: MoonPos = { azimuth: 0, elevation: 0, fraction: 0, phase: 0, name: 'new' };
  dayFactor = 1;
  nightFactor = 0;
  sunrise: Date | null = null;
  sunset: Date | null = null;
  now: Date = new Date();
  quality: { shadows: boolean; particleDensity: number; cloudDetail: number } = { shadows: true, particleDensity: 1, cloudDetail: 1 };
  private wetMaterials: THREE.MeshStandardMaterial[];
  private starsMat: THREE.PointsMaterial;
  private moonLightDir = new THREE.Vector3();

  constructor(scene: THREE.Scene, opts: EnvOptions = {}) {
    this.scene = scene;
    this.lat = opts.lat ?? CAMPUS.ksajs.lat;
    this.lon = opts.lon ?? CAMPUS.ksajs.lon;
    this.wetMaterials = opts.wetMaterials ?? [];

    // sky
    this.sky = new Sky();
    this.sky.scale.setScalar(30000);
    this.sky.frustumCulled = false;
    const u = this.sky.material.uniforms;
    u.rayleigh.value = 1.6;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.82;
    scene.add(this.sky);

    // stars
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(1500 * 3);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 1500; i++) {
      const az = rnd() * Math.PI * 2, el = Math.asin(rnd() * 0.98 + 0.02);
      sp[i * 3] = Math.cos(el) * Math.sin(az) * 16000;
      sp[i * 3 + 1] = Math.sin(el) * 16000;
      sp[i * 3 + 2] = -Math.cos(el) * Math.cos(az) * 16000;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.starsMat = new THREE.PointsMaterial({ color: 0xffffff, size: 26, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(starGeo, this.starsMat);
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // moon disc
    this.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(170, 24, 16), new THREE.MeshBasicMaterial({ color: 0xdde6f5, fog: false, transparent: true, opacity: 0 }));
    this.moonMesh.frustumCulled = false;
    scene.add(this.moonMesh);

    // lights
    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 1600;
    this.sun.shadow.camera.left = -150; this.sun.shadow.camera.right = 150;
    this.sun.shadow.camera.top = 150; this.sun.shadow.camera.bottom = -150;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);

    this.moon = new THREE.DirectionalLight(0x8fa8d8, 0);
    scene.add(this.moon, this.moon.target);

    this.hemi = new THREE.HemisphereLight(0xbcd6ff, 0x4b4536, 0.55);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.12);
    scene.add(this.ambient);

    // clouds: high dome shell with drifting fbm
    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
      uniforms: { uTime: { value: 0 }, uCover: { value: 0.4 }, uOpacity: { value: 0.5 }, uColor: { value: new THREE.Color(1, 1, 1) }, uDark: { value: new THREE.Color(0.35, 0.38, 0.42) }, uWind: { value: new THREE.Vector2(0.004, 0.001) } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 vDir; uniform float uTime, uCover, uOpacity; uniform vec3 uColor, uDark; uniform vec2 uWind;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<5;i++){ s += a*noise(p); p *= 2.03; a *= 0.5; } return s; }
        void main(){
          vec2 uv = vDir.xz / max(0.08, vDir.y) * 1.6 + uWind * uTime;
          float f = fbm(uv * 1.4);
          float cover = mix(0.78, 0.32, clamp(uCover, 0.0, 1.0));
          float c = smoothstep(cover, 1.0, f);
          vec3 col = mix(uColor, uDark, clamp((f - cover) * 1.6, 0.0, 1.0));
          gl_FragColor = vec4(col, c * uOpacity * smoothstep(0.0, 0.12, vDir.y));
        }`,
    });
    const cloudGeo = new THREE.SphereGeometry(9000, 32, 16);
    const clouds = new THREE.Mesh(cloudGeo, this.cloudMat);
    clouds.frustumCulled = false;
    clouds.renderOrder = 1;
    scene.add(clouds);

    // rain streaks
    this.rainPos = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const x = (rnd() - 0.5) * 80, y = rnd() * 40, z = (rnd() - 0.5) * 80;
      this.rainPos.set([x, y, z, x + 0.12, y - 1.6, z], i * 6);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xa8c0d8, transparent: true, opacity: 0.42, depthWrite: false }));
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    scene.add(this.rainLines);

    this.flash = new THREE.PointLight(0xd6e4ff, 0, 600, 1.6);
    scene.add(this.flash);

    scene.fog = new THREE.FogExp2(0xb7c6cf, 0.00012);
    scene.background = new THREE.Color(0x0a1018);
  }

  setWeather(w: WeatherState, note = 'Custom weather') {
    this.weather = { ...w };
    this.weatherNote = note;
  }

  setPreset(c: Condition) {
    this.setWeather(presetWeather(c, this.weather), 'Custom preset: ' + c);
  }

  setTimeMode(mode: TimeMode) { this.timeMode = mode; if (mode === 'custom' || mode === 'frozen') this.customTime = new Date(); }

  /** Set campus-local wall-clock time (Asia/Kuala_Lumpur) as y,mo(0-11),d,h,mi. */
  setLocalTime(y: number, mo: number, d: number, h: number, mi: number) {
    this.customTime = new Date(Date.UTC(y, mo, d, h - 8, mi, 0));
    this.timeMode = 'frozen';
  }

  resetToRealWorld() {
    this.timeMode = 'real';
    this.wetness = 0;
  }

  /** Absolute instant used for astronomy. */
  nowDate(dt: number): Date {
    if (this.timeMode === 'real') return new Date();
    if (this.timeMode === 'custom') return this.customTime;
    if (this.timeMode === 'accelerated') return new Date(this.customTime.getTime() + this.elapsed * 1000 * this.timeScale);
    return this.customTime;
  }
  private elapsed = 0;

  update(dt: number, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer) {
    this.elapsed += dt;
    const now = this.nowDate(dt);
    this.now = now;
    const sp = sunPosition(now, this.lat, this.lon);
    const mp = moonPosition(now, this.lat, this.lon);
    this.sunPos = sp; this.moonPos = mp;
    if (this.elapsed % 30 < dt || !this.sunrise) {
      try {
        const t = sunTimes(now, this.lat, this.lon);
        this.sunrise = t.sunrise; this.sunset = t.sunset;
      } catch { /* astronomy edge cases (polar) return nulls */ }
    }

    const el = sp.elevation;
    this.dayFactor = THREE.MathUtils.clamp((el + 6) / 16, 0, 1);
    this.nightFactor = THREE.MathUtils.clamp((-el - 2) / 10, 0, 1);
    const w = this.weather;

    // incident sun coming through clouds is dimmed
    const cloudDim = 1 - 0.72 * THREE.MathUtils.clamp(w.cloud, 0, 1);
    const sunI = Math.max(0, Math.sin(THREE.MathUtils.degToRad(Math.max(el, 0))));
    const day = this.dayFactor;

    const dirFromAzEl = (az: number, elev: number, out: THREE.Vector3) => {
      const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(elev);
      return out.set(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)).normalize();
    };
    const sunDir = dirFromAzEl(sp.azimuth, Math.max(el, -10), new THREE.Vector3());

    // sky + sun light follow the camera so shadows stay near the viewer
    this.sky.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    this.starsMat.opacity = this.nightFactor * 0.95 * (1 - 0.7 * w.cloud);
    if (this.nightFactor > 0.02) {
      const md = dirFromAzEl(mp.azimuth, mp.elevation, this.moonLightDir);
      this.moonMesh.position.copy(camera.position).addScaledVector(md, 11000);
      (this.moonMesh.material as THREE.MeshBasicMaterial).opacity = this.nightFactor * (1 - 0.6 * w.cloud);
    } else {
      (this.moonMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    const focus = new THREE.Vector3(camera.position.x, 0, camera.position.z);
    const groundY = 0;
    this.sun.position.set(focus.x + sunDir.x * 600, groundY + Math.max(60, sunDir.y * 600), focus.z + sunDir.z * 600);
    this.sun.target.position.set(focus.x, groundY, focus.z);
    this.sun.target.updateMatrixWorld();
    this.sun.intensity = 3.1 * Math.max(0, Math.sin(THREE.MathUtils.degToRad(Math.max(el, 0)))) * cloudDim + 0.0;
    this.sun.color.setRGB(1, THREE.MathUtils.lerp(0.82, 0.96, THREE.MathUtils.smoothstep(el, 0, 25)), THREE.MathUtils.lerp(0.62, 0.9, THREE.MathUtils.smoothstep(el, 0, 25)));
    this.sun.visible = this.sun.intensity > 0.02;
    this.sun.castShadow = this.quality.shadows && this.sun.visible;

    const moonDir = dirFromAzEl(mp.azimuth, mp.elevation, new THREE.Vector3());
    this.moon.position.copy(this.sun.position).addScaledVector(moonDir, 1).copy(focus).addScaledVector(moonDir, 600);
    this.moon.target.position.copy(focus);
    this.moon.target.updateMatrixWorld();
    this.moon.intensity = this.nightFactor * 0.35 * (0.3 + 0.7 * mp.fraction) * (1 - 0.6 * w.cloud);

    this.hemi.intensity = THREE.MathUtils.lerp(0.22, 0.75, day) * (1 - 0.25 * w.cloud);
    this.hemi.color.setHex(day > 0.4 ? 0xbcd6ff : 0x22304a);
    this.hemi.groundColor.setHex(0x4b4536);
    this.ambient.intensity = THREE.MathUtils.lerp(0.06, 0.14, day);

    // sky appearance
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(sunDir);
    // three r188 deprecated `turbidity`: fold the haze factor into mieCoefficient instead
    const haze = 3.5 + w.cloud * 7 + w.fog * 6;
    u.rayleigh.value = 1.4 + (el < 12 ? (12 - Math.max(el, 0)) * 0.12 : 0);
    u.mieCoefficient.value = (0.003 + w.fog * 0.012 + w.cloud * 0.003) * (haze / 2);
    u.mieDirectionalG.value = 0.82;
    this.sky.visible = day > 0.01 || el > -3;

    // clouds
    this.cloudMat.uniforms.uTime.value += dt;
    this.cloudMat.uniforms.uCover.value = w.cloud;
    this.cloudMat.uniforms.uOpacity.value = 0.15 + 0.75 * THREE.MathUtils.smoothstep(w.cloud, 0.05, 0.85);
    const cloudDay = new THREE.Color().setRGB(1, 0.98, 0.95).multiplyScalar(0.25 + 0.75 * day);
    const cloudNight = new THREE.Color(0.06, 0.08, 0.11);
    this.cloudMat.uniforms.uColor.value.copy(cloudNight).lerp(cloudDay, Math.max(0.08, day));
    this.cloudMat.uniforms.uDark.value.setRGB(0.32, 0.35, 0.4).multiplyScalar(0.2 + 0.8 * day);
    const windRad = THREE.MathUtils.degToRad(w.windDir + 180);
    const ws = 0.0015 + w.windSpeed * 0.00012;
    this.cloudMat.uniforms.uWind.value.set(Math.sin(windRad) * ws, Math.cos(windRad) * ws);

    // fog by weather + night
    const fogDensity = 0.00009 + w.fog * 0.0055 + w.rain * 0.0012 + (1 - day) * 0.00004;
    const fogCol = new THREE.Color().setRGB(0.72, 0.78, 0.82).multiplyScalar(0.25 + 0.75 * day).lerp(new THREE.Color(0.03, 0.05, 0.08), this.nightFactor * 0.85);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.density = fogDensity;
    fog.color.copy(fogCol);
    this.scene.background = new THREE.Color().copy(fogCol).multiplyScalar(0.9);

    // rain
    const rainOn = w.rain > 0.02;
    this.rainLines.visible = rainOn;
    if (rainOn) {
      const active = Math.floor(this.rainCount * THREE.MathUtils.clamp(w.rain, 0.1, 1) * this.quality.particleDensity);
      const geo = this.rainLines.geometry;
      geo.setDrawRange(0, active * 2);
      const p = this.rainPos;
      const fall = (22 + w.rain * 16) * dt;
      const wx = Math.sin(windRad) * w.windSpeed * 0.18 * dt, wz = Math.cos(windRad) * w.windSpeed * 0.18 * dt;
      const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
      for (let i = 0; i < active; i++) {
        const k = i * 6;
        p[k + 1] -= fall; p[k + 4] -= fall;
        p[k] += wx; p[k + 3] += wx; p[k + 2] += wz; p[k + 5] += wz;
        if (p[k + 1] < cy - 12) {
          const nx = cx + (Math.random() - 0.5) * 80, nz = cz + (Math.random() - 0.5) * 80;
          const ny = cy + 18 + Math.random() * 14;
          p[k] = nx; p[k + 1] = ny; p[k + 2] = nz;
          p[k + 3] = nx + 0.14; p[k + 4] = ny - 1.7; p[k + 5] = nz;
        }
      }
      geo.attributes.position.needsUpdate = true;
      (this.rainLines.material as THREE.LineBasicMaterial).opacity = 0.25 + 0.3 * w.rain;
    }

    // lightning
    this.flash.intensity = 0;
    if (w.thunder > 0.25) {
      this.nextLightning -= dt * w.thunder;
      if (this.nextLightning <= 0) {
        this.nextLightning = 5 + Math.random() * 9;
        this.flashTime = 0.22;
        this.flash.position.set(camera.position.x + (Math.random() - 0.5) * 300, 160 + Math.random() * 120, camera.position.z + (Math.random() - 0.5) * 300);
      }
    }
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.flash.intensity = this.flashTime > 0 ? 1100 * (0.5 + Math.random() * 0.5) : 0;
    }

    // wet surfaces gradually wet in rain, dry out afterwards
    const targetWet = w.rain > 0.05 ? THREE.MathUtils.clamp(w.rain * 1.3, 0, 1) : 0;
    const rate = targetWet > this.wetness ? 0.06 : 0.012;
    this.wetness += THREE.MathUtils.clamp(targetWet - this.wetness, -rate * dt, rate * dt);
    for (const m of this.wetMaterials) m.roughness = THREE.MathUtils.lerp(0.92, 0.45, this.wetness);

    renderer.toneMappingExposure = THREE.MathUtils.lerp(0.42, 0.95, day) * (1 - 0.12 * w.cloud);
  }
}
