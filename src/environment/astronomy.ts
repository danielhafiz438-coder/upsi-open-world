/** Solar and lunar position calculations (NOAA solar position equations; low-precision lunar series).
 *  All functions take an absolute UTC Date + geographic coordinates; angles are degrees,
 *  azimuth is clockwise from true north. Tanjong Malim local time is UTC+8 (Asia/Kuala_Lumpur). */

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

export interface SunPos { azimuth: number; elevation: number }
export interface MoonPos { azimuth: number; elevation: number; fraction: number; phase: number; name: string }
export interface SunTimes { sunrise: Date | null; sunset: Date | null; solarNoon: Date }

const norm360 = (d: number) => ((d % 360) + 360) % 360;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function julianDay(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

interface SolarCore { declination: number; eqTime: number; century: number }

/** Solar declination (deg) and equation of time (minutes) for a Julian century T. */
function solarCoreFromT(T: number): SolarCore {
  const L0 = norm360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = norm360(357.52911 + T * (35999.05029 - 0.0001537 * T));
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const Mr = M * RAD;
  const C = Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T))
    + Math.sin(2 * Mr) * (0.019993 - 0.000101 * T)
    + Math.sin(3 * Mr) * 0.000289;
  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const appLong = trueLong - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const e0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const obliq = e0 + 0.00256 * Math.cos(omega * RAD);
  const declination = Math.asin(Math.sin(obliq * RAD) * Math.sin(appLong * RAD)) * DEG;
  const y = Math.tan((obliq * RAD) / 2) ** 2;
  const L0r = L0 * RAD;
  const eqTime = 4 * DEG * (
    y * Math.sin(2 * L0r) - 2 * e * Math.sin(Mr)
    + 4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r)
    - 0.5 * y * y * Math.sin(4 * L0r) - 1.25 * e * e * Math.sin(2 * Mr)
  );
  return { declination, eqTime, century: T };
}

function solarCore(date: Date): SolarCore {
  const T = (julianDay(date) - 2451545.0) / 36525.0;
  return solarCoreFromT(T);
}

/** Atmospheric refraction correction (deg) applied to geometric elevation. */
function refract(elev: number): number {
  if (elev > 85) return 0;
  const te = Math.tan(elev * RAD);
  let corr: number;
  if (elev > 5) corr = 58.1 / te - 0.07 / te ** 3 + 0.000086 / te ** 5;
  else if (elev > -0.575) corr = 1735 + elev * (-518.2 + elev * (103.4 + elev * (-12.79 + elev * 0.711)));
  else corr = -20.772 / te;
  return corr / 3600;
}

export function sunPosition(date: Date, lat: number, lon: number): SunPos {
  const { declination, eqTime } = solarCore(date);
  const minutesUTC = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60 + date.getUTCMilliseconds() / 60000;
  const tst = (((minutesUTC + eqTime + 4 * lon) % 1440) + 1440) % 1440;
  const ha = tst / 4 - 180;
  const latR = lat * RAD, decR = declination * RAD, haR = ha * RAD;
  const cosZ = clamp(Math.sin(latR) * Math.sin(decR) + Math.cos(latR) * Math.cos(decR) * Math.cos(haR), -1, 1);
  let elevation = 90 - Math.acos(cosZ) * DEG;
  elevation += refract(elevation);
  const denom = Math.cos(latR) * Math.cos(Math.asin(cosZ));
  let az: number;
  if (Math.abs(denom) < 1e-9) az = lat > 0 ? 180 : 0;
  else {
    const cosAz = clamp((Math.sin(decR) - Math.sin(latR) * cosZ) / denom, -1, 1);
    az = Math.acos(cosAz) * DEG; // 0..180, east side of the meridian
    if (ha > 0) az = 360 - az;
  }
  // acos formula gives azimuth from north (0=N, 180=S), morning on the east side
  az = norm360(az);
  return { azimuth: az, elevation };
}

const DAY_LABEL = 'Asia/Kuala_Lumpur';

/** Sunrise/sunset for the local solar calendar day containing `date` at `lon`. */
export function sunTimes(date: Date, lat: number, lon: number): SunTimes {
  // calendar day at this longitude (solar local time), expressed as UTC date parts
  const shiftMs = (lon / 15) * 3600000;
  const localSolar = new Date(date.getTime() + shiftMs);
  const y = localSolar.getUTCFullYear(), mo = localSolar.getUTCMonth(), d = localSolar.getUTCDate();
  const dayBase = Date.UTC(y, mo, d);
  let eqTime = 0, declination = 0, noonMs = dayBase;
  for (let i = 0; i < 3; i++) {
    const core = solarCore(new Date(noonMs));
    eqTime = core.eqTime;
    declination = core.declination;
    noonMs = dayBase + (720 - 4 * lon - eqTime) * 60000;
  }
  const solarNoon = new Date(noonMs);
  const latR = lat * RAD, decR = declination * RAD;
  const cosH = (Math.cos(90.833 * RAD) - Math.sin(latR) * Math.sin(decR)) / (Math.cos(latR) * Math.cos(decR));
  if (cosH < -1 || cosH > 1) return { sunrise: null, sunset: null, solarNoon };
  const ha = Math.acos(cosH) * DEG;
  const sunrise = new Date(noonMs - ha * 4 * 60000);
  const sunset = new Date(noonMs + ha * 4 * 60000);
  return { sunrise, sunset, solarNoon };
}

export function solarNoon(date: Date, lat: number, lon: number): Date {
  void lat;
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
  const jd = julianDay(date);
  const T = (jd - 2451545.0) / 36525.0;
  const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
  const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
  const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T);
  const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
  const F = norm360(93.272095 + 483202.0175233 * T - 0.0036539 * T * T);
  const sin = (x: number) => Math.sin(x * RAD);
  const lonM = Lp + 6.289 * sin(Mp) - 1.274 * sin(2 * D - Mp) + 0.658 * sin(2 * D) + 0.214 * sin(2 * Mp)
    - 0.186 * sin(M) - 0.114 * sin(2 * F);
  const latM = 5.128 * sin(F) + 0.280 * sin(Mp + F) + 0.277 * sin(Mp - F) + 0.173 * sin(2 * D - F)
    + 0.055 * sin(2 * D + F - Mp) + 0.046 * sin(2 * D - F - Mp) + 0.033 * sin(2 * D + F);
  const dist = 385000.56 - 20905.355 * Math.cos(Mp * RAD) - 3699.111 * Math.cos((2 * D - Mp) * RAD) - 2955.968 * Math.cos(2 * D * RAD);

  const eps = (23.439291 - 0.0000004 * (jd - 2451545.0)) * RAD;
  const lam = lonM * RAD, bet = latM * RAD;
  const x = Math.cos(bet) * Math.cos(lam);
  const y = Math.cos(bet) * Math.sin(lam) * Math.cos(eps) - Math.sin(bet) * Math.sin(eps);
  const z = Math.cos(bet) * Math.sin(lam) * Math.sin(eps) + Math.sin(bet) * Math.cos(eps);
  const ra = Math.atan2(y, x);
  const dec = Math.asin(clamp(z, -1, 1));

  const gmst = norm360(280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T);
  const lst = norm360(gmst + lon);
  const ha = (lst - ra * DEG) * RAD;
  const latR = lat * RAD;
  const sinAlt = clamp(Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha), -1, 1);
  const elevation = Math.asin(sinAlt) * DEG;
  let az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(latR) - Math.tan(dec) * Math.cos(latR)) * DEG;
  az = norm360(az + 180);

  // illuminated fraction and phase from elongation relative to the sun
  const sun = solarCore(date);
  const sunLon = norm360(sunLonOf(T));
  const elongation = norm360(lonM - sunLon);
  const fraction = (1 - Math.cos(elongation * RAD)) / 2;
  void dist; void DAY_LABEL; void sun;
  const phase = elongation / 360;
  return { azimuth: az, elevation, fraction, phase, name: moonPhaseName(phase) };
}

function sunLonOf(T: number): number {
  const L0 = norm360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = norm360(357.52911 + T * (35999.05029 - 0.0001537 * T));
  const Mr = M * RAD;
  const C = Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T))
    + Math.sin(2 * Mr) * (0.019993 - 0.000101 * T) + Math.sin(3 * Mr) * 0.000289;
  return L0 + C;
}
