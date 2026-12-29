import { describe, expect, it } from 'vitest';
import { project, unproject, WORLD, LAT0, LON0, M_PER_DEG_LAT, M_PER_DEG_LON, CAMPUS } from '../../src/geospatial/projection';
import { pointInRing, pushOutOfRing, ringArea, distToRing } from '../../src/geospatial/geom';
import { wmoToCondition, presetWeather, DEFAULT_WEATHER, readWeatherCache, writeWeatherCache, fetchLiveWeather } from '../../src/environment/weather';

describe('projection', () => {
  it('round-trips lat/lon to local metres', () => {
    for (const [lat, lon] of [[3.6849, 101.5253], [3.72405, 101.52735], [3.67, 101.498], [3.736, 101.552]]) {
      const [x, z] = project(lat, lon);
      const back = unproject(x, z);
      expect(back.lat).toBeCloseTo(lat, 8);
      expect(back.lon).toBeCloseTo(lon, 8);
    }
  });

  it('maps the world bounds to the documented metre box', () => {
    const [x0] = project(LAT0, LON0);
    expect(x0).toBe(0);
    const [x1] = project(LAT0, 101.552);
    expect(x1).toBeCloseTo(0.054 * M_PER_DEG_LON, 3);
    expect(WORLD.width).toBeCloseTo(0.054 * M_PER_DEG_LON, 1);
    expect(WORLD.depth).toBeCloseTo(0.066 * M_PER_DEG_LAT, 1);
    const ksas = project(CAMPUS.ksas.lat, CAMPUS.ksas.lon);
    const ksajs = project(CAMPUS.ksajs.lat, CAMPUS.ksajs.lon);
    // Kampus Sultan Azlan Shah sits roughly 4.6 km north of the main campus
    expect(Math.hypot(ksas[0] - ksajs[0], ksas[1] - ksajs[1])).toBeGreaterThan(4000);
    expect(Math.hypot(ksas[0] - ksajs[0], ksas[1] - ksajs[1])).toBeLessThan(5200);
  });
});

describe('planar geometry helpers', () => {
  const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  it('detects points inside and outside a ring', () => {
    expect(pointInRing(5, 5, square)).toBe(true);
    expect(pointInRing(15, 5, square)).toBe(false);
  });
  it('computes area and distance', () => {
    expect(Math.abs(ringArea(square))).toBe(100);
    expect(distToRing(15, 5, square)).toBeCloseTo(5, 6);
  });
  it('pushes a circle out of a building footprint', () => {
    const inside = pushOutOfRing(5, 5, 1, square)!;
    expect(inside).toBeTruthy();
    const outside = pointInRing(inside[0], inside[1], square);
    expect(outside).toBe(false);
    expect(pushOutOfRing(50, 50, 1, square)).toBeNull();
    const nearEdge = pushOutOfRing(10.5, 5, 1, square)!;
    expect(nearEdge[0]).toBeGreaterThanOrEqual(10.9);
  });
});

describe('weather mapping and cache', () => {
  it('maps WMO codes to conditions and parameters', () => {
    expect(wmoToCondition(0).condition).toBe('clear');
    expect(wmoToCondition(2).condition).toBe('partly');
    expect(wmoToCondition(45).condition).toBe('fog');
    expect(wmoToCondition(63).condition).toBe('rain');
    expect(wmoToCondition(65).rain).toBeGreaterThan(0.9);
    expect(wmoToCondition(95).thunder).toBe(1);
  });
  it('builds weather presets', () => {
    const w = presetWeather('thunder', DEFAULT_WEATHER);
    expect(w.condition).toBe('thunder');
    expect(w.rain).toBeGreaterThan(0.8);
    expect(w.source).toBe('custom');
    const c = presetWeather('clear', DEFAULT_WEATHER);
    expect(c.cloud).toBeLessThan(0.1);
  });
  it('round-trips the weather cache', () => {
    const store: Record<string, string> = {};
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => undefined, key: () => null, length: 0,
    } as Storage;
    const state = { ...DEFAULT_WEATHER, condition: 'rain' as const, rain: 0.7, source: 'live' as const, fetchedAt: 1000 };
    writeWeatherCache(state, 5000);
    const cached = readWeatherCache(9000)!;
    expect(cached.state.condition).toBe('rain');
    expect(cached.ageMs).toBe(4000);
  });
  it('falls back to cached data clearly labelled when the network fails', async () => {
    const failing = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    // cache entry written at t=5000; fetch attempted 1 hour later → must be flagged stale
    const r = await fetchLiveWeather(3.6849, 101.5253, failing, 5000 + 3600_000);
    expect(r.live).toBe(false);
    expect(r.state.stale).toBe(true);
    expect(r.note.toLowerCase()).toContain('cached');
  });
  it('parses a live Open-Meteo payload', async () => {
    const payload = { current: { temperature_2m: 30.2, relative_humidity_2m: 78, precipitation: 0.4, weather_code: 61, cloud_cover: 90, wind_speed_10m: 11, wind_direction_10m: 200 } };
    const fake = (async () => new Response(JSON.stringify(payload), { status: 200 })) as unknown as typeof fetch;
    const store: Record<string, string> = {};
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => undefined, key: () => null, length: 0,
    } as Storage;
    const r = await fetchLiveWeather(3.6849, 101.5253, fake, 30000);
    expect(r.live).toBe(true);
    expect(r.state.condition).toBe('rain');
    expect(r.state.temperature).toBe(30.2);
    expect(r.state.cloud).toBeCloseTo(0.9, 5);
    expect(r.state.stale).toBe(false);
  });
});

describe('world extent constants', () => {
  it('keeps the documented 6.2 x 7.3 km extent', () => {
    expect(WORLD.width).toBeGreaterThan(5900);
    expect(WORLD.width).toBeLessThan(6100);
    expect(WORLD.depth).toBeGreaterThan(7100);
    expect(WORLD.depth).toBeLessThan(7500);
  });
});
