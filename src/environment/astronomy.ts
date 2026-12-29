/** Solar and lunar position calculations.
 *
 *  Runtime algorithm: `suncalc` v2 (https://github.com/mourner/suncalc, BSD-2-Clause) —
 *  the solar/lunar library named in the directive's §25 resource registry. SunCalc v2 reports
 *  angles in degrees with azimuth clockwise from true north (0 = N, 90 = E), refraction-corrected
 *  altitude, ΔT/topocentric Moon corrections — the same conventions this module exposes.
 *
 *  All functions take an absolute UTC Date + geographic coordinates; angles are degrees.
 *  Tanjong Malim local time is UTC+8 (Asia/Kuala_Lumpur). */
import * as SunCalc from 'suncalc';

export interface SunPos { azimuth: number; elevation: number }
export interface MoonPos { azimuth: number; elevation: number; fraction: number; phase: number; name: string }
export interface SunTimes { sunrise: Date | null; sunset: Date | null; solarNoon: Date }

const norm360 = (d: number) => ((d % 360) + 360) % 360;

export function sunPosition(date: Date, lat: number, lon: number): SunPos {
  const p = SunCalc.getPosition(date, lat, lon);
  return { azimuth: norm360(p.azimuth), elevation: p.altitude };
}

/** Sunrise/sunset for the UTC calendar day containing `date` at this position (SunCalc semantics). */
export function sunTimes(date: Date, lat: number, lon: number): SunTimes {
  const t = SunCalc.getTimes(date, lat, lon);
  const valid = (d: Date | null | undefined) => d instanceof Date && !Number.isNaN(d.getTime());
  return {
    sunrise: valid(t.sunrise) ? t.sunrise : null,
    sunset: valid(t.sunset) ? t.sunset : null,
    solarNoon: t.solarNoon,
  };
}

export function solarNoon(date: Date, lat: number, lon: number): Date {
  return sunTimes(date, lat, lon).solarNoon;
}

function moonPhaseName(phase: number): string {
  const p = norm360(phase * 360);
  if (p < 22.5 || p >= 337.5) return 'new';
  if (p < 67.5) return 'waxing crescent';
  if (p < 112.5) return 'first quarter';
  if (p < 157.5) return 'waxing gibbous';
  if (p < 202.5) return 'full';
  if (p < 247.5) return 'waning gibbous';
  if (p < 292.5) return 'last quarter';
  return 'waning crescent';
}

export function moonPosition(date: Date, lat: number, lon: number): MoonPos {
  const p = SunCalc.getMoonPosition(date, lat, lon);
  const illum = SunCalc.getMoonIllumination(date);
  // SunCalc phase: 0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter
  return {
    azimuth: norm360(p.azimuth),
    elevation: p.altitude,
    fraction: illum.fraction,
    phase: illum.phase,
    name: moonPhaseName(illum.phase),
  };
}
