import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { skyFromCode, type City, type WeatherDay } from "@/lib/weather";

/**
 * WeatherAPI.com (piano gratuito: 100.000 chiamate al mese, va citata la fonte, previsioni conservabili al massimo 24 ore).
 * La chiave resta sul server. Ogni errore diventa `null`: il meteo è un aiuto, non deve mai bloccare un look.
 */

const API = "https://api.weatherapi.com/v1";
const CITY_COOKIE = "fitday_city";
const TIMEOUT_MS = 4000;

export const citySchema = z.object({
  q: z.string().regex(/^(id:\d{1,12}|-?\d{1,2}(\.\d{1,2})?,-?\d{1,3}(\.\d{1,2})?)$/),
  name: z.string().min(1).max(120),
  region: z.string().max(120),
  country: z.string().max(120),
  auto: z.boolean(),
});

const placeSchema = z.object({ name: z.string(), region: z.string(), country: z.string() });

const forecastSchema = z.object({
  forecast: z.object({
    forecastday: z.array(z.object({
      date: z.string(),
      day: z.object({
        mintemp_c: z.number(), maxtemp_c: z.number(), avgtemp_c: z.number(),
        daily_chance_of_rain: z.coerce.number(), daily_chance_of_snow: z.coerce.number(),
        condition: z.object({ code: z.number() }),
      }),
      hour: z.array(z.object({
        time: z.string(), feelslike_c: z.number(), chance_of_rain: z.coerce.number(), chance_of_snow: z.coerce.number(),
      })),
    })),
  }),
});

export const weatherConfigured = () => Boolean(process.env.WEATHER_API_KEY);

async function request(path: string, params: Record<string, string>, revalidate: number, day = "") {
  const query = new URLSearchParams({ key: process.env.WEATHER_API_KEY ?? "", ...params });
  const response = await fetch(`${API}/${path}?${query}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "x-fitday-day": day }, // entra nella chiave della cache: la previsione di ieri non viene mai riusata oggi
    next: { revalidate },
  });
  if (!response.ok) throw new Error(`WeatherAPI ha risposto ${response.status}`);
  return response.json() as Promise<unknown>;
}

export async function searchCities(query: string): Promise<City[]> {
  const found = z.array(placeSchema.extend({ id: z.number().int() })).parse(await request("search.json", { q: query }, 86_400));
  // chi scrive "trento" vuole Trento, non Trenton: i nomi identici vanno in cima
  const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const exact = (place: { name: string }) => Number(plain(place.name) === plain(query));
  return found.sort((a, b) => exact(b) - exact(a)).slice(0, 6).map(({ id, name, region, country }) => ({ q: `id:${id}`, name, region, country, auto: false }));
}

/** Il luogo più vicino alla posizione. Due decimali bastano per il meteo (circa 1 km) e non rivelano l'indirizzo. */
export async function cityAt(lat: number, lon: number): Promise<City> {
  const q = `${Number(lat.toFixed(2))},${Number(lon.toFixed(2))}`;
  const { location } = z.object({ location: placeSchema }).parse(await request("timezone.json", { q }, 86_400));
  return { q, name: location.name, region: location.region, country: location.country, auto: true };
}

export async function savedCity(): Promise<City | null> {
  const raw = (await cookies()).get(CITY_COOKIE)?.value;
  if (!raw) return null;
  try { return citySchema.parse(JSON.parse(raw)); } catch { return null; }
}

export async function saveCity(city: City) {
  (await cookies()).set(CITY_COOKIE, JSON.stringify(city), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365,
  });
}

/** Previsione per il giorno indicato (YYYY-MM-DD), o null se manca o il servizio non risponde. */
export async function cityWeather(city: City, date: string): Promise<WeatherDay | null> {
  if (!weatherConfigured()) return null;
  try {
    const data = forecastSchema.parse(await request("forecast.json", { q: city.q, days: "3", aqi: "no", alerts: "no" }, 3600, date));
    const found = data.forecast.forecastday.find((d) => d.date === date);
    if (!found) return null;
    // contano le ore in cui si esce, non la notte
    const hours = found.hour.filter((h) => { const n = Number(h.time.slice(11, 13)); return n >= 8 && n <= 21; });
    const highest = (key: "chance_of_rain" | "chance_of_snow", fallback: number) => (hours.length ? Math.max(...hours.map((h) => h[key])) : fallback);
    const rain = highest("chance_of_rain", found.day.daily_chance_of_rain), snow = highest("chance_of_snow", found.day.daily_chance_of_snow);
    const sky = skyFromCode(found.day.condition.code);
    return {
      min: Math.round(found.day.mintemp_c),
      max: Math.round(found.day.maxtemp_c),
      feels: Math.round(hours.length ? hours.reduce((sum, h) => sum + h.feelslike_c, 0) / hours.length : found.day.avgtemp_c),
      rain,
      snow,
      // WeatherAPI segna pioggia o neve anche per due gocce di notte: l'icona segue le probabilità del giorno
      sky: (sky === "rain" || sky === "snow") && Math.max(rain, snow) < 30 ? "cloud" : sky,
    };
  } catch (error) {
    console.error("[weather]", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Meteo della città scelta dall'utente. */
export async function userWeather(date: string): Promise<WeatherDay | null> {
  if (!weatherConfigured()) return null;
  const city = await savedCity();
  return city ? cityWeather(city, date) : null;
}
