import AsyncStorage from '@react-native-async-storage/async-storage';

import { CITY_ALIASES } from './geoCityAliases';

// Open-Meteo weather (no API key, HTTPS, OTA-friendly). Geocoding results are
// cached in their own AsyncStorage key so we resolve a city name to coordinates
// at most once. Every call degrades gracefully: on any network / parse error we
// return null and the UI simply hides the weather strip (same pattern as the
// AI service). fetch + AbortController only — Hermes-safe, no native deps.
//
// Open-Meteo's geocoder is unreliable for Chinese names of foreign cities
// (see geoCityAliases.ts for details), so known destinations are looked up
// via CITY_ALIASES first and queried under the name/country they're actually
// indexed with.

// Bumped from v1 -> v2: earlier cache entries could hold coordinates from a
// mismatched city (e.g. "东京" resolving to a small town in China instead of
// Tokyo). Bumping the key drops that stale/bad data instead of trusting it.
const GEO_CACHE_KEY = 'tripmates:geo-cache:v2';
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

export type GeoPoint = { lat: number; lng: number; name: string };

export type DailyWeather = {
  date: string;
  code: number;
  emoji: string;
  label: string;
  max: number;
  min: number;
};

type GeoCache = Record<string, GeoPoint>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { method: 'GET', signal: controller.signal });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

async function loadGeoCache(): Promise<GeoCache> {
  try {
    const stored = await AsyncStorage.getItem(GEO_CACHE_KEY);

    if (!stored) {
      return {};
    }

    const parsed = JSON.parse(stored) as unknown;

    if (!isRecord(parsed)) {
      return {};
    }

    const cache: GeoCache = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (isRecord(value) && isFiniteNumber(value.lat) && isFiniteNumber(value.lng)) {
        cache[key] = {
          lat: value.lat,
          lng: value.lng,
          name: typeof value.name === 'string' ? value.name : key,
        };
      }
    }

    return cache;
  } catch {
    return {};
  }
}

async function saveGeoPoint(key: string, point: GeoPoint): Promise<void> {
  try {
    const cache = await loadGeoCache();
    cache[key] = point;
    await AsyncStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Caching is best-effort; a failed write just means we geocode again later.
  }
}

function isValidGeoResult(
  value: unknown
): value is { latitude: number; longitude: number; name?: unknown; country_code?: unknown; population?: unknown } {
  return isRecord(value) && isFiniteNumber(value.latitude) && isFiniteNumber(value.longitude);
}

function populationOf(result: { population?: unknown }): number {
  return isFiniteNumber(result.population) ? result.population : 0;
}

// Resolve a city name to coordinates, hitting the local cache first. Returns
// null when the name is empty, the lookup fails, or nothing matches — callers
// treat null as "no weather".
export async function geocodeCity(cityName: string, timeoutMs = 6000): Promise<GeoPoint | null> {
  const key = cityName.trim();

  if (!key) {
    return null;
  }

  const cache = await loadGeoCache();

  if (cache[key]) {
    return cache[key];
  }

  const alias = CITY_ALIASES[key];

  try {
    // Aliased destinations are queried under the name Open-Meteo actually
    // indexes them with, with a wider candidate pool so we can pick the
    // right country instead of trusting whatever ranks first.
    const queryName = alias ? alias.query : key;
    const count = alias ? 8 : 1;
    const url = `${GEOCODE_URL}?name=${encodeURIComponent(queryName)}&count=${count}&language=zh&format=json`;
    const data = await fetchJson(url, timeoutMs);

    if (!isRecord(data) || !Array.isArray(data.results) || data.results.length === 0) {
      return null;
    }

    const candidates = data.results.filter(isValidGeoResult);

    if (candidates.length === 0) {
      return null;
    }

    let best: (typeof candidates)[number] | undefined;

    if (alias) {
      // Require a country match for aliased lookups — a mismatch means the
      // geocoder didn't actually find the place we meant, so we'd rather
      // show nothing than the wrong city's weather.
      const matching = candidates.filter((candidate) => candidate.country_code === alias.country);

      if (matching.length === 0) {
        return null;
      }

      best = matching.reduce((a, b) => (populationOf(b) > populationOf(a) ? b : a));
    } else {
      best = candidates[0];
    }

    const point: GeoPoint = {
      lat: best.latitude,
      lng: best.longitude,
      name: typeof best.name === 'string' ? best.name : key,
    };

    await saveGeoPoint(key, point);

    return point;
  } catch {
    return null;
  }
}

// WMO weather interpretation codes → a compact emoji + Chinese label.
export function describeWeatherCode(code: number): { emoji: string; label: string } {
  if (code === 0) {
    return { emoji: '☀️', label: '晴' };
  }

  if (code === 1 || code === 2) {
    return { emoji: '⛅', label: '多云' };
  }

  if (code === 3) {
    return { emoji: '☁️', label: '阴' };
  }

  if (code === 45 || code === 48) {
    return { emoji: '🌫️', label: '雾' };
  }

  if (code >= 51 && code <= 57) {
    return { emoji: '🌦️', label: '毛毛雨' };
  }

  if (code >= 61 && code <= 67) {
    return { emoji: '🌧️', label: '雨' };
  }

  if (code >= 71 && code <= 77) {
    return { emoji: '❄️', label: '雪' };
  }

  if (code >= 80 && code <= 82) {
    return { emoji: '🌧️', label: '阵雨' };
  }

  if (code === 85 || code === 86) {
    return { emoji: '🌨️', label: '阵雪' };
  }

  if (code >= 95) {
    return { emoji: '⛈️', label: '雷雨' };
  }

  return { emoji: '🌡️', label: '' };
}

// Fetch a 7-day forecast for a point. Null on any failure.
export async function fetchForecast(point: GeoPoint, timeoutMs = 6000): Promise<DailyWeather[] | null> {
  try {
    const url =
      `${FORECAST_URL}?latitude=${point.lat}&longitude=${point.lng}` +
      '&daily=weathercode,temperature_2m_max,temperature_2m_min&forecast_days=7&timezone=auto';
    const data = await fetchJson(url, timeoutMs);

    if (!isRecord(data) || !isRecord(data.daily)) {
      return null;
    }

    const { daily } = data;
    const time = daily.time;
    const codes = daily.weathercode;
    const highs = daily.temperature_2m_max;
    const lows = daily.temperature_2m_min;

    if (!Array.isArray(time) || !Array.isArray(codes) || !Array.isArray(highs) || !Array.isArray(lows)) {
      return null;
    }

    const result: DailyWeather[] = [];
    for (let index = 0; index < time.length; index += 1) {
      const date = time[index];
      const code = codes[index];
      const max = highs[index];
      const min = lows[index];

      if (typeof date !== 'string' || !isFiniteNumber(code) || !isFiniteNumber(max) || !isFiniteNumber(min)) {
        continue;
      }

      const { emoji, label } = describeWeatherCode(code);
      result.push({ date, code, emoji, label, max: Math.round(max), min: Math.round(min) });
    }

    return result.length > 0 ? result : null;
  } catch {
    return null;
  }
}

// Convenience: name → coordinates → forecast, all failures collapsed to null.
export async function getCityWeather(cityName: string): Promise<DailyWeather[] | null> {
  const point = await geocodeCity(cityName);

  if (!point) {
    return null;
  }

  return fetchForecast(point);
}

// One-line summary usable as extra context for the AI packing prompt.
export function summarizeWeatherForPrompt(daily: DailyWeather[]): string {
  if (daily.length === 0) {
    return '';
  }

  const maxHigh = Math.max(...daily.map((day) => day.max));
  const minLow = Math.min(...daily.map((day) => day.min));
  const conditions = Array.from(new Set(daily.map((day) => day.label).filter((label) => label)));

  return `未来几天气温 ${minLow}~${maxHigh}℃，天气以 ${conditions.join('、') || '多变'} 为主`;
}
