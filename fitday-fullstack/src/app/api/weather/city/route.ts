import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireUser, serverError } from "@/lib/server/api";
import { cityAt, citySchema, saveCity, searchCities, weatherConfigured } from "@/lib/server/weather";

const positionSchema = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict();

/** Cerca una città per nome. */
export async function GET(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const query = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase();
    if (query.length < 2 || query.length > 80) return apiError("Richiesta non valida.");
    if (!weatherConfigured()) return NextResponse.json({ cities: [] });
    return NextResponse.json({ cities: await searchCities(query) });
  } catch (error) { return serverError("GET weather city", error); }
}

/** Salva la città scelta, o quella della posizione inviata, in un cookie di questo dispositivo. */
export async function PUT(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const body: unknown = await request.json().catch(() => null);
    const position = positionSchema.safeParse(body);
    const chosen = position.success ? null : citySchema.safeParse(body);
    if (chosen && !chosen.success) return apiError("Richiesta non valida.");
    if (!weatherConfigured()) return apiError("Meteo non configurato.", 503);
    const city = position.success ? await cityAt(position.data.lat, position.data.lon) : { ...chosen!.data!, auto: false };
    await saveCity(city);
    return NextResponse.json({ city });
  } catch (error) { return serverError("PUT weather city", error); }
}
