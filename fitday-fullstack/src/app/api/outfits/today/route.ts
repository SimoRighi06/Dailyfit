import { NextResponse } from "next/server";
import { buildRuleOutfit, daySeed } from "@/lib/outfit-engine";
import { requireUser, serverError, withSignedUrls } from "@/lib/server/api";
import { OUTFIT_SELECT, isIsoDate, mapOutfits } from "@/lib/server/outfits";
import { userWeather } from "@/lib/server/weather";
import { garmentsForWeather, weatherText } from "@/lib/weather";
import type { Garment } from "@/types/wardrobe";

export async function GET(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;

    const param = new URL(request.url).searchParams.get("date");
    const date = isIsoDate(param) ? param : new Date().toISOString().slice(0, 10);

    const { data: saved, error } = await supabase.from("outfits").select(OUTFIT_SELECT).eq("user_id", user.id).eq("outfit_date", date).maybeSingle();
    if (error) return serverError("GET today", error);
    if (saved) {
      const [outfit] = await mapOutfits(supabase, [saved]);
      return NextResponse.json({ outfit });
    }

    // Nessun look salvato: anteprima stabile per la giornata (non salvata, nessun costo AI).
    const [{ data: garments, error: gErr }, weather] = await Promise.all([
      supabase.from("garments").select("*").eq("user_id", user.id).eq("laundry_status", "clean"),
      userWeather(date),
    ]);
    if (gErr) return serverError("GET today garments", gErr);
    const clean = (garments ?? []) as Garment[];
    const preview = buildRuleOutfit(weather ? garmentsForWeather(clean, weather) : clean, daySeed(date), weather);
    return NextResponse.json({
      outfit: {
        id: `preview-${date}`,
        user_id: user.id,
        outfit_date: date,
        title: preview.title,
        rationale: preview.rationale,
        occasion: "everyday",
        weather_summary: weather ? weatherText(weather, "it") : null,
        created_at: new Date().toISOString(),
        items: await withSignedUrls(supabase, preview.items),
      },
      missing: preview.missing,
    });
  } catch (e) { return serverError("GET today", e); }
}
