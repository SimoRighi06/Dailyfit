import { NextResponse } from "next/server";
import { generateAiOutfit } from "@/lib/ai-outfit";
import { buildRuleOutfit } from "@/lib/outfit-engine";
import { PLAN_LIMITS } from "@/lib/plans";
import { requireUser, serverError } from "@/lib/server/api";
import { getUserPlan } from "@/lib/server/billing";
import { DAILY_GENERATION_LIMIT, OUTFIT_SELECT, generationsToday, isIsoDate, mapOutfits } from "@/lib/server/outfits";
import { userWeather } from "@/lib/server/weather";
import { garmentsForWeather, weatherText } from "@/lib/weather";
import type { Garment } from "@/types/wardrobe";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;

    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const date = isIsoDate(body.date) ? body.date : new Date().toISOString().slice(0, 10);
    const language = body.language === "en" || body.language === "de" ? body.language : "it";
    const occasion = typeof body.occasion === "string" ? body.occasion.slice(0, 60) : undefined;

    // Piano, contatore di oggi e capi puliti in parallelo: tre letture indipendenti.
    const [{ plan }, usedToday, { data: garments, error: gErr }] = await Promise.all([
      getUserPlan(supabase, user.id),
      generationsToday(supabase, user.id),
      supabase.from("garments").select("*").eq("user_id", user.id).eq("laundry_status", "clean"),
    ]);
    const limits = PLAN_LIMITS[plan];
    const dailyLimit = Math.min(limits.dailyGenerations, DAILY_GENERATION_LIMIT);
    const limitReached = () => {
      const upsell = plan === "free" ? " Passa a FITDAY Pro per generarne fino a 50 al giorno." : " Riprova domani.";
      return NextResponse.json({ error: `Hai usato i ${dailyLimit} look di oggi.${upsell}`, upgrade: plan === "free" }, { status: 429 });
    };
    if (usedToday >= dailyLimit) return limitReached();

    if (gErr) return serverError("generate garments", gErr);
    const clean = (garments ?? []) as Garment[];
    if (clean.length === 0) return NextResponse.json({ outfit: null, missing: ["tutti i capi sono sporchi"], error: "Nessun capo pulito disponibile. Lava qualcosa!" }, { status: 400 });

    // Le categorie mancanti non dipendono dal seme: si risponde subito, senza consumare una generazione.
    const precheck = buildRuleOutfit(clean, 0);
    if (precheck.missing.length) {
      return NextResponse.json({ outfit: null, missing: precheck.missing, error: `Mancano: ${precheck.missing.join(", ")}. Aggiungi capi puliti di quelle categorie.` }, { status: 400 });
    }

    // Prenotazione atomica della generazione: si registra l'evento PRIMA del lavoro (AI compresa)
    // e si controlla la sua posizione nella giornata. Così molte richieste parallele non superano il limite.
    const { data: reserved, error: usageErr } = await supabase.from("usage_events")
      .insert({ user_id: user.id, kind: "outfit_generate", meta: { source: limits.aiOutfits ? "ai" : "rules" } })
      .select("id").single();
    if (usageErr || !reserved) return serverError("generate usage", usageErr);
    if ((await generationsToday(supabase, user.id, reserved.id)) > dailyLimit) return limitReached();

    // Il meteo restringe la scelta ai capi adatti; se non è disponibile si usano tutti quelli puliti.
    const weather = await userWeather(date);
    const suitable = weather ? garmentsForWeather(clean, weather) : clean;

    // AI first (if configured), otherwise the colour-aware rules with a fresh seed so "rigenera" changes the look.
    const ai = limits.aiOutfits ? await generateAiOutfit(suitable, occasion, language, weather) : null;
    const result = ai ?? buildRuleOutfit(suitable, Math.floor(Math.random() * 1e9), weather);
    if (result.missing.length) {
      return NextResponse.json({ outfit: null, missing: result.missing, error: `Mancano: ${result.missing.join(", ")}. Aggiungi capi puliti di quelle categorie.` }, { status: 400 });
    }

    const { data: outfit, error: oErr } = await supabase.from("outfits")
      .upsert({ user_id: user.id, outfit_date: date, title: result.title, rationale: result.rationale, occasion: occasion ?? "street", weather_summary: weather ? weatherText(weather, language) : null }, { onConflict: "user_id,outfit_date" })
      .select("id").single();
    if (oErr || !outfit) return serverError("generate outfit", oErr);

    const { error: delErr } = await supabase.from("outfit_items").delete().eq("outfit_id", outfit.id);
    if (delErr) return serverError("generate items delete", delErr);
    const { error: insErr } = await supabase.from("outfit_items").insert(result.items.map((g) => ({ outfit_id: outfit.id, garment_id: g.id })));
    if (insErr) return serverError("generate items insert", insErr);

    const { data: saved, error: sErr } = await supabase.from("outfits").select(OUTFIT_SELECT).eq("id", outfit.id).single();
    if (sErr || !saved) return serverError("generate reload", sErr);
    const [mapped] = await mapOutfits(supabase, [saved]);
    return NextResponse.json({ outfit: mapped, source: result.source, missing: [] });
  } catch (e) { return serverError("generate", e); }
}
