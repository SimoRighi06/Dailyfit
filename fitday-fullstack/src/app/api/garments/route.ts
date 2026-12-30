import { NextResponse } from "next/server";
import { apiError, requireUser, serverError, withPhotoUrl } from "@/lib/server/api";
import { isOwnPhotoPath, readPayload, uploadPhoto, UUID_RE, validateGarment } from "@/lib/server/garment-input";
import { getUserPlan } from "@/lib/server/billing";
import { PLAN_LIMITS } from "@/lib/plans";
import { GARMENT_BUCKET } from "@/lib/garment-utils";
import { cardPath } from "@/lib/server/photo";
import type { Garment } from "@/types/wardrobe";

export async function GET() {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const { data, error } = await supabase.from("garments").select("*").eq("user_id", user.id).order("created_at", { ascending: false });
    if (error) return serverError("GET garments", error);
    return NextResponse.json({ garments: ((data ?? []) as Garment[]).map(withPhotoUrl) });
  } catch (e) { return serverError("GET garments", e); }
}

export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;

    const { fields, photo } = await readPayload(request);
    const v = validateGarment(fields);
    if ("error" in v) return apiError(v.error!);

    const row: Record<string, unknown> = { ...v.data, user_id: user.id };
    // "Annulla" dopo un'eliminazione rimanda lo stesso id: è un ripristino, non un capo in più.
    const restoreId = typeof fields.id === "string" && UUID_RE.test(fields.id) ? fields.id : null;
    if (restoreId) row.id = restoreId;

    // Il limite vale sempre, anche per i ripristini: si contano gli altri capi della categoria.
    // Ripristinare un capo appena eliminato resta possibile perché l'eliminazione ha liberato il posto.
    let countQuery = supabase.from("garments").select("id", { count: "exact", head: true })
      .eq("user_id", user.id).eq("category", v.data.category as string);
    if (restoreId) countQuery = countQuery.neq("id", restoreId);
    const [{ plan }, { count, error: cErr }] = await Promise.all([getUserPlan(supabase, user.id), countQuery]);
    if (cErr) return serverError("POST garments count", cErr);
    const max = PLAN_LIMITS[plan].maxGarmentsPerCategory;
    if (Number.isFinite(max) && (count ?? 0) >= max) {
      return NextResponse.json({
        error: `Il piano gratuito consente fino a ${max} capi per categoria. Passa a Daily Fit Pro per un guardaroba illimitato.`,
        upgrade: true,
      }, { status: 403 });
    }
    // Solo foto caricate da questo utente con il formato generato dal server (niente percorsi arbitrari).
    if (typeof fields.image_path === "string" && isOwnPhotoPath(fields.image_path, user.id)) row.image_path = fields.image_path;

    let uploaded: string | null = null;
    if (photo) {
      const up = await uploadPhoto(supabase, user.id, photo);
      if ("error" in up) return apiError(up.error!);
      row.image_path = uploaded = up.path!;
    }

    const { data, error } = await supabase.from("garments").upsert(row, { onConflict: "id" }).select().single();
    if (error) {
      // Capo non salvato (per esempio account eliminato da un altro dispositivo): la foto non deve restare nell'archivio.
      if (uploaded) await supabase.storage.from(GARMENT_BUCKET).remove([uploaded, cardPath(uploaded)]);
      return serverError("POST garments", error);
    }
    return NextResponse.json({ garment: withPhotoUrl(data as Garment) });
  } catch (e) { return serverError("POST garments", e); }
}
