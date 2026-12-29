/** Open-Meteo live weather with explicit cache/staleness handling.
 *  Never presents cached data as live: `stale` + `fetchedAt` travel with every result. */

export type Condition = 'clear' | 'partly' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'heavy-rain' | 'thunder';

export interface WeatherState {
  temperature: number;
  cloud: number;       // 0..1
  rain: number;        // 0..1 intensity
  fog: number;         // 0..1 density
  windSpeed: number;   // km/h
  windDir: number;     // deg, meteorological (from)
  thunder: number;     // 0..1
  condition: Condition;
  humidity: number;
  precipitation: number; // mm
  fetchedAt: number | null;
  stale: boolean;
  source: 'live' | 'custom';
  place: string;
}

export const DEFAULT_WEATHER: WeatherState = {
  temperature: 27, cloud: 0.35, rain: 0, fog: 0, windSpeed: 8, windDir: 60, thunder: 0,
  condition: 'partly', humidity: 80, precipitation: 0, fetchedAt: null, stale: false, source: 'custom', place: 'Tanjong Malim',
};

const CACHE_KEY = 'upsi-openworld.weather.v1';
const MAX_AGE_MS = 15 * 60 * 1000;

export function wmoToCondition(code: number): { condition: Condition; cloud: number; rain: number; fog: number; thunder: number } {
  if (code === 0) return { condition: 'clear', cloud: 0.08, rain: 0, fog: 0, thunder: 0 };
  if (code === 1) return { condition: 'partly', cloud: 0.3, rain: 0, fog: 0, thunder: 0 };
  if (code === 2) return { condition: 'partly', cloud: 0.55, rain: 0, fog: 0, thunder: 0 };
  if (code === 3) return { condition: 'overcast', cloud: 0.95, rain: 0, fog: 0.05, thunder: 0 };
  if (code === 45 || code === 48) return { condition: 'fog', cloud: 0.8, rain: 0, fog: 0.85, thunder: 0 };
  if (code >= 51 && code <= 57) return { condition: 'drizzle', cloud: 0.85, rain: 0.25, fog: 0.25, thunder: 0 };
  if (code >= 61 && code <= 65) return { condition: code >= 65 ? 'heavy-rain' : 'rain', cloud: 0.95, rain: code === 61 ? 0.45 : code === 63 ? 0.7 : 0.95, fog: 0.35, thunder: 0 };
  if (code === 66 || code === 67) return { condition: 'rain', cloud: 0.95, rain: 0.6, fog: 0.3, thunder: 0 };
  if (code >= 71 && code <= 77) return { condition: 'overcast', cloud: 0.95, rain: 0.15, fog: 0.3, thunder: 0 };
  if (code >= 80 && code <= 82) return { condition: code === 82 ? 'heavy-rain' : 'rain', cloud: 0.95, rain: code === 80 ? 0.55 : code === 81 ? 0.75 : 1, fog: 0.3, thunder: 0 };
  if (code >= 85 && code <= 86) return { condition: 'rain', cloud: 0.95, rain: 0.7, fog: 0.4, thunder: 0 };
  if (code >= 95) return { condition: 'thunder', cloud: 1, rain: code === 95 ? 0.75 : 0.95, fog: 0.35, thunder: 1 };
  return { condition: 'partly', cloud: 0.4, rain: 0, fog: 0, thunder: 0 };
}

export function presetWeather(name: Condition, base: WeatherState): WeatherState {
  const table: Record<Condition, { cloud: number; rain: number; fog: number; thunder: number }> = {
    clear: { cloud: 0.06, rain: 0, fog: 0, thunder: 0 },
    partly: { cloud: 0.45, rain: 0, fog: 0, thunder: 0 },
    overcast: { cloud: 0.95, rain: 0, fog: 0.06, thunder: 0 },
    fog: { cloud: 0.85, rain: 0, fog: 0.85, thunder: 0 },
    drizzle: { cloud: 0.85, rain: 0.25, fog: 0.25, thunder: 0 },
    rain: { cloud: 0.95, rain: 0.6, fog: 0.3, thunder: 0 },
    'heavy-rain': { cloud: 1, rain: 0.95, fog: 0.45, thunder: 0.15 },
    thunder: { cloud: 1, rain: 0.9, fog: 0.35, thunder: 1 },
  };
  return { ...base, ...table[name], condition: name, source: 'custom' };
}

export function readWeatherCache(now = Date.now()): { state: WeatherState; ageMs: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state: WeatherState; savedAt: number };
    if (!parsed?.state || typeof parsed.savedAt !== 'number') return null;
    return { state: parsed.state, ageMs: Math.max(0, now - parsed.savedAt) };
  } catch {
    return null;
  }
}

export function writeWeatherCache(state: WeatherState, now = Date.now()): void {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ state, savedAt: now })); } catch { /* quota / private mode */ }
}

export interface WeatherResult {
  state: WeatherState;
  live: boolean;
  note: string;
}

/** Fetch live conditions for the campus. Falls back to cache, clearly marked stale. */
export async function fetchLiveWeather(lat: number, lon: number, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<WeatherResult> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m' +
    '&timezone=Asia%2FKuala_Lumpur&forecast_days=1';
  try {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const c = j.current;
    if (!c || typeof c.weather_code !== 'number') throw new Error('unexpected Open-Meteo payload');
    const m = wmoToCondition(c.weather_code);
    const state: WeatherState = {
      temperature: Number(c.temperature_2m), cloud: Number(c.cloud_cover) / 100,
      rain: m.rain, fog: m.fog, thunder: m.thunder, condition: m.condition,
      windSpeed: Number(c.wind_speed_10m), windDir: Number(c.wind_direction_10m),
      humidity: Number(c.relative_humidity_2m), precipitation: Number(c.precipitation) || 0,
      fetchedAt: now, stale: false, source: 'live', place: 'Tanjong Malim',
    };
    writeWeatherCache(state, now);
    return { state, live: true, note: 'Open-Meteo (model forecast), updated ' + new Date(now).toLocaleTimeString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit' }) };
  } catch (err) {
    const cache = readWeatherCache(now);
    if (cache) {
      const stale = cache.ageMs > MAX_AGE_MS;
      return { state: { ...cache.state, stale, source: 'live' }, live: false, note: `Offline — cached Open-Meteo data from ${new Date(cache.state.fetchedAt ?? 0).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })}${stale ? ' (stale)' : ''}` };
    }
    return { state: DEFAULT_WEATHER, live: false, note: 'Offline — no cached weather, using a manual preset' };
  }
}
