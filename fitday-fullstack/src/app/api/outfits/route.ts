import { NextResponse } from "next/server";
import { apiError, requireUser, serverError, UUID_RE, withSignedUrls } from "@/lib/server/api";
import { OUTFIT_SELECT, isIsoDate, mapOutfits } from "@/lib/server/outfits";
import type { Garment } from "@/types/wardrobe";

export async function GET() {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const { data, error } = await supabase.from("outfits").select(OUTFIT_SELECT).eq("user_id", user.id).order("outfit_date", { ascending: false });
    if (error) return serverError("GET outfits", error);
    return NextResponse.json({ outfits: await mapOutfits(supabase, data ?? []) });
  } catch (e) { return serverError("GET outfits", e); }
}

export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return apiError("Data o capi non validi.");
    const date = String(body.date ?? "").slice(0, 10);
    const ids: string[] = Array.isArray(body.garment_ids) ? [...new Set(body.garment_ids.map(String))] : [];
    if (!isIsoDate(date) || ids.length === 0 || ids.length > 10 || !ids.every((id) => UUID_RE.test(id))) return apiError("Data o capi non validi.");

    const { data: garments, error: gErr } = await supabase.from("garments").select("*").eq("user_id", user.id).in("id", ids);
    if (gErr) return serverError("POST outfits garments", gErr);
    if (!garments || garments.length !== ids.length) return apiError("Alcuni capi non esistono più nel guardaroba.");

    const title = String(body.title ?? "").trim().slice(0, 80) || garments.map((g) => g.color).join(" + ");
    const rationale = String(body.rationale ?? "").trim().slice(0, 500) || `Look riproposto: ${garments.map((g) => g.name).join(", ")}.`;
    const occasion = typeof body.occasion === "string" ? body.occasion.slice(0, 60) : "street";
    const { data: outfit, error: oErr } = await supabase.from("outfits")
      .upsert({ user_id: user.id, outfit_date: date, title, rationale, occasion, weather_summary: null }, { onConflict: "user_id,outfit_date" })
      .select().single();
    if (oErr || !outfit) return serverError("POST outfits upsert", oErr);

    const { error: dErr } = await supabase.from("outfit_items").delete().eq("outfit_id", outfit.id);
    if (dErr) return serverError("POST outfits items delete", dErr);
    const { error: iErr } = await supabase.from("outfit_items").insert(ids.map((id) => ({ outfit_id: outfit.id, garment_id: id })));
    if (iErr) return serverError("POST outfits items", iErr);
    return NextResponse.json({ outfit: { ...outfit, items: await withSignedUrls(supabase, garments as Garment[]) } });
  } catch (e) { return serverError("POST outfits", e); }
}
