import { NextResponse } from "next/server";
import { generateAiOutfit } from "@/lib/ai-outfit";
import { buildRuleOutfit } from "@/lib/outfit-engine";
import { PLAN_LIMITS } from "@/lib/plans";
import { requireUser, serverError } from "@/lib/server/api";
import { getUserPlan } from "@/lib/server/billing";
import { DAILY_GENERATION_LIMIT, OUTFIT_SELECT, generationsToday, isIsoDate, mapOutfits } from "@/lib/server/outfits";
import type { Garment } from "@/types/wardrobe";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const date = isIsoDate(body.date) ? body.date : new Date().toISOString().slice(0, 10);
    const language = body.language === "en" || body.language === "de" ? body.language : "it";
    const occasion = typeof body.occasion === "string" ? body.occasion.slice(0, 60) : undefined;

    const { plan } = await getUserPlan(supabase, user.id);
    const limits = PLAN_LIMITS[plan];
    const dailyLimit = Math.min(limits.dailyGenerations, DAILY_GENERATION_LIMIT);
    if ((await generationsToday(supabase, user.id)) >= dailyLimit) {
      const upsell = plan === "free" ? " Passa a FITDAY Pro per generarne fino a 50 al giorno." : " Riprova domani.";
      return NextResponse.json({ error: `Hai usato i ${dailyLimit} look di oggi.${upsell}`, upgrade: plan === "free" }, { status: 429 });
    }

    const { data: garments, error: gErr } = await supabase.from("garments").select("*").eq("user_id", user.id).eq("laundry_status", "clean");
    if (gErr) return serverError("generate garments", gErr);
    const clean = (garments ?? []) as Garment[];
    if (clean.length === 0) return NextResponse.json({ outfit: null, missing: ["tutti i capi sono sporchi"], error: "Nessun capo pulito disponibile. Lava qualcosa!" }, { status: 400 });

    // AI first (if configured), otherwise the colour-aware rules with a fresh seed so "rigenera" changes the look.
    const ai = limits.aiOutfits ? await generateAiOutfit(clean, occasion, language) : null;
    const result = ai ?? buildRuleOutfit(clean, Math.floor(Math.random() * 1e9));
    if (result.missing.length) {
      return NextResponse.json({ outfit: null, missing: result.missing, error: `Mancano: ${result.missing.join(", ")}. Aggiungi capi puliti di quelle categorie.` }, { status: 400 });
    }

    const { data: outfit, error: oErr } = await supabase.from("outfits")
      .upsert({ user_id: user.id, outfit_date: date, title: result.title, rationale: result.rationale, occasion: occasion ?? "street", weather_summary: null }, { onConflict: "user_id,outfit_date" })
      .select("id").single();
    if (oErr || !outfit) return serverError("generate outfit", oErr);

    const { error: delErr } = await supabase.from("outfit_items").delete().eq("outfit_id", outfit.id);
    if (delErr) return serverError("generate items delete", delErr);
    const { error: insErr } = await supabase.from("outfit_items").insert(result.items.map((g) => ({ outfit_id: outfit.id, garment_id: g.id })));
    if (insErr) return serverError("generate items insert", insErr);

    const { error: usageErr } = await supabase.from("usage_events").insert({ user_id: user.id, kind: "outfit_generate", meta: { source: result.source } });
    if (usageErr) console.error("[generate usage]", usageErr.message);

    const { data: saved, error: sErr } = await supabase.from("outfits").select(OUTFIT_SELECT).eq("id", outfit.id).single();
    if (sErr || !saved) return serverError("generate reload", sErr);
    const [mapped] = await mapOutfits(supabase, [saved]);
    return NextResponse.json({ outfit: mapped, source: result.source, missing: [] });
  } catch (e) { return serverError("generate", e); }
}
