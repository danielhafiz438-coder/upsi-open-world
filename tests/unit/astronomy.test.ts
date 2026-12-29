import { describe, expect, it } from 'vitest';
import { sunPosition, moonPosition, sunTimes, type SunPos } from '../../src/environment/astronomy';

const LAT = 3.6849, LON = 101.5253;
const myt = (d: Date) => new Date(d.getTime() + 8 * 3600000);
const minutesOfDay = (d: Date) => myt(d).getUTCHours() * 60 + myt(d).getUTCMinutes();

describe('solar position (NOAA) at Tanjong Malim', () => {
  const summer = new Date('2026-06-21T04:00:00Z');

  it('places sunrise, solar noon and sunset within expected MYT ranges', () => {
    const t = sunTimes(summer, LAT, LON);
    expect(t.sunrise).toBeTruthy();
    expect(t.sunset).toBeTruthy();
    const sr = minutesOfDay(t.sunrise!), ss = minutesOfDay(t.sunset!), noon = minutesOfDay(t.solarNoon);
    expect(sr).toBeGreaterThanOrEqual(6 * 60 + 50);
    expect(sr).toBeLessThanOrEqual(7 * 60 + 20);
    expect(noon).toBeGreaterThanOrEqual(13 * 60 + 5);
    expect(noon).toBeLessThanOrEqual(13 * 60 + 30);
    expect(ss).toBeGreaterThanOrEqual(19 * 60 + 10);
    expect(ss).toBeLessThanOrEqual(19 * 60 + 40);
  });

  it('is high at 13:00 MYT and deep below the horizon at 02:00 MYT', () => {
    const noonish = sunPosition(new Date('2026-06-21T05:00:00Z'), LAT, LON);
    expect(noonish.elevation).toBeGreaterThan(68);
    const night = sunPosition(new Date('2026-06-21T18:00:00Z'), LAT, LON);
    expect(night.elevation).toBeLessThan(-50);
  });

  it('has an eastern morning sun and a western afternoon sun', () => {
    const morning = sunPosition(new Date('2026-06-21T01:00:00Z'), LAT, LON);
    const evening = sunPosition(new Date('2026-06-21T09:00:00Z'), LAT, LON);
    expect(morning.azimuth).toBeGreaterThan(60);
    expect(morning.azimuth).toBeLessThan(110);
    expect(evening.azimuth).toBeGreaterThan(250);
    expect(evening.azimuth).toBeLessThan(300);
  });

  it('returns sunrise near 06:00 UTC on the equinox at the equator', () => {
    const t = sunTimes(new Date('2026-03-20T12:00:00Z'), 0, 0);
    const sr = t.sunrise!.getUTCHours() * 60 + t.sunrise!.getUTCMinutes();
    const ss = t.sunset!.getUTCHours() * 60 + t.sunset!.getUTCMinutes();
    expect(Math.abs(sr - 360)).toBeLessThanOrEqual(10);
    expect(Math.abs(ss - 1080)).toBeLessThanOrEqual(10);
  });
});

describe('lunar position and phase', () => {
  it('is full on 2026-01-03 and new on 2026-01-18', () => {
    const full = moonPosition(new Date('2026-01-03T12:00:00Z'), LAT, LON);
    expect(full.fraction).toBeGreaterThan(0.9);
    expect(full.name).toBe('full');
    const nw = moonPosition(new Date('2026-01-18T20:00:00Z'), LAT, LON);
    expect(nw.fraction).toBeLessThan(0.07);
    expect(nw.name).toBe('new');
  });

  it('is in a gibbous/crescent range in mid-June 2026', () => {
    const m = moonPosition(new Date('2026-06-21T12:00:00Z'), LAT, LON);
    expect(m.fraction).toBeGreaterThan(0.35);
    expect(m.fraction).toBeLessThan(0.85);
  });

  it('returns finite angles and changes elevation between noon and midnight', () => {
    const a = moonPosition(new Date('2026-06-21T04:00:00Z'), LAT, LON);
    const b = moonPosition(new Date('2026-06-21T16:00:00Z'), LAT, LON);
    for (const m of [a, b]) {
      expect(Number.isFinite(m.azimuth)).toBe(true);
      expect(Number.isFinite(m.elevation)).toBe(true);
      expect(m.azimuth).toBeGreaterThanOrEqual(0);
      expect(m.azimuth).toBeLessThan(360);
      expect(m.elevation).toBeGreaterThanOrEqual(-90);
      expect(m.elevation).toBeLessThanOrEqual(90);
    }
    expect(Math.abs(a.elevation - b.elevation)).toBeGreaterThan(5);
  });

  it('sun azimuth stays in range across the day', () => {
    for (let h = 0; h < 24; h++) {
      const p: SunPos = sunPosition(new Date(Date.UTC(2026, 5, 21, h)), LAT, LON);
      expect(p.azimuth).toBeGreaterThanOrEqual(0);
      expect(p.azimuth).toBeLessThan(360);
    }
  });
});
