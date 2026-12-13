import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { log } from "@/server/log";

// Forecasts from Open-Meteo (https://open-meteo.com). No key is needed on the
// free tier; set OPEN_METEO_API_KEY for the commercial API. OPEN_METEO_URL
// points elsewhere (tests use a local fixture server).
//
// Coordinates are rounded to 2 decimals (~1 km) before they leave the server,
// which keeps guests' positions vague and lets nearby requests share a cache
// entry. Successful forecasts are cached for 30 minutes; failures for one
// minute, so an outage is retried soon but not on every request.

export type Forecast = {
  timezone: string;
  current: {
    time: string;
    temperature: number;
    feelsLike: number;
    code: number;
    isDay: boolean;
    windKmh: number;
    humidity: number;
  };
  /** Next 24 hours, local time. */
  hourly: { time: string; temperature: number; code: number; precipChance: number | null; isDay: boolean }[];
  /** 7 days, starting today (local date). */
  daily: {
    date: string;
    code: number;
    max: number;
    min: number;
    precipChance: number | null;
    sunrise: string;
    sunset: string;
    windMaxKmh: number;
  }[];
};

const num = z.number();
const nums = z.array(z.number().nullable());
const response = z.object({
  timezone: z.string(),
  current: z.object({
    time: z.string(),
    temperature_2m: num,
    apparent_temperature: num,
    weather_code: num,
    is_day: num,
    wind_speed_10m: num,
    relative_humidity_2m: num,
  }),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: nums,
    weather_code: nums,
    precipitation_probability: nums,
    is_day: nums,
  }),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: nums,
    temperature_2m_max: nums,
    temperature_2m_min: nums,
    precipitation_probability_max: nums,
    sunrise: z.array(z.string()),
    sunset: z.array(z.string()),
    wind_speed_10m_max: nums,
  }),
});

export const roundCoord = (n: number) => Math.round(n * 100) / 100;

function forecastUrl(lat: number, lng: number) {
  const key = process.env.OPEN_METEO_API_KEY;
  const base = process.env.OPEN_METEO_URL || (key ? "https://customer-api.open-meteo.com" : "https://api.open-meteo.com");
  const params = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lng.toFixed(2),
    current: "temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m",
    hourly: "temperature_2m,weather_code,precipitation_probability,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,wind_speed_10m_max",
    timezone: "auto",
    forecast_days: "7",
    forecast_hours: "24",
    wind_speed_unit: "kmh",
  });
  if (key) params.set("apikey", key);
  return `${base.replace(/\/$/, "")}/v1/forecast?${params}`;
}

function normalize(raw: z.infer<typeof response>): Forecast {
  const c = raw.current;
  const h = raw.hourly;
  const d = raw.daily;
  const n = (v: number | null | undefined) => v ?? 0;
  return {
    timezone: raw.timezone,
    current: {
      time: c.time,
      temperature: c.temperature_2m,
      feelsLike: c.apparent_temperature,
      code: c.weather_code,
      isDay: c.is_day === 1,
      windKmh: c.wind_speed_10m,
      humidity: c.relative_humidity_2m,
    },
    hourly: h.time.slice(0, 24).map((time, i) => ({
      time,
      temperature: n(h.temperature_2m[i]),
      code: n(h.weather_code[i]),
      precipChance: h.precipitation_probability[i] ?? null,
      isDay: h.is_day[i] === 1,
    })),
    daily: d.time.slice(0, 7).map((date, i) => ({
      date,
      code: n(d.weather_code[i]),
      max: n(d.temperature_2m_max[i]),
      min: n(d.temperature_2m_min[i]),
      precipChance: d.precipitation_probability_max[i] ?? null,
      sunrise: d.sunrise[i] ?? "",
      sunset: d.sunset[i] ?? "",
      windMaxKmh: n(d.wind_speed_10m_max[i]),
    })),
  };
}

type Result = { ok: true; forecast: Forecast } | { ok: false };

async function fetchForecast(lat: number, lng: number): Promise<Result> {
  "use cache";
  cacheTag("weather");
  try {
    const res = await fetch(forecastUrl(lat, lng), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = response.safeParse(await res.json());
    if (!parsed.success) throw new Error("unexpected response shape");
    cacheLife({ stale: 300, revalidate: 1800, expire: 3600 });
    return { ok: true, forecast: normalize(parsed.data) };
  } catch (err) {
    // Log without coordinates: they come from guests' locations.
    log.warn("weather.unavailable", { err: err instanceof Error ? err.message : String(err) });
    cacheLife({ stale: 30, revalidate: 60, expire: 120 });
    return { ok: false };
  }
}

/** The forecast near a point, or null when the weather service is unavailable. */
export async function getForecast(lat: number, lng: number): Promise<Forecast | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const result = await fetchForecast(roundCoord(lat), roundCoord(lng));
  return result.ok ? result.forecast : null;
}
