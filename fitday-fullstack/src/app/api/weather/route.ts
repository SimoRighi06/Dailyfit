import { NextResponse } from "next/server";
import { requireUser, serverError } from "@/lib/server/api";
import { isIsoDate } from "@/lib/server/outfits";
import { cityWeather, savedCity, weatherConfigured } from "@/lib/server/weather";

/** Città scelta e meteo del giorno. `configured: false` = manca WEATHER_API_KEY e l'interfaccia non mostra nulla. */
export async function GET(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    if (!weatherConfigured()) return NextResponse.json({ configured: false, city: null, weather: null });
    const param = new URL(request.url).searchParams.get("date");
    const city = await savedCity();
    const weather = city ? await cityWeather(city, isIsoDate(param) ? param : new Date().toISOString().slice(0, 10)) : null;
    return NextResponse.json({ configured: true, city, weather });
  } catch (error) { return serverError("GET weather", error); }
}
