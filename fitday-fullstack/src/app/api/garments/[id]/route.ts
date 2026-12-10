import { NextResponse } from "next/server";
import { apiError, requireUser, serverError, UUID_RE, withSignedUrl } from "@/lib/server/api";
import { getUserPlan } from "@/lib/server/billing";
import { PLAN_LIMITS } from "@/lib/plans";
import { readPayload, uploadPhoto, validateGarment } from "@/lib/server/garment-input";
import type { Garment } from "@/types/wardrobe";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return apiError("Capo non trovato.", 404);
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const { data, error } = await supabase.from("garments").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (error) return serverError("GET garment", error);
    if (!data) return apiError("Capo non trovato.", 404);
    return NextResponse.json({ garment: await withSignedUrl(supabase, data as Garment) });
  } catch (e) { return serverError("GET garment", e); }
}

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return apiError("Capo non trovato.", 404);
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;

    const { fields, photo } = await readPayload(request);
    const v = validateGarment(fields, true);
    if ("error" in v) return apiError(v.error!);
    const patch = v.data!;

    if (patch.category) {
      // Piano e categoria attuale in parallelo: la modifica dal pannello invia sempre la categoria.
      const [{ plan }, { data: current, error: currentError }] = await Promise.all([
        getUserPlan(supabase, user.id),
        supabase.from("garments").select("category").eq("id", id).eq("user_id", user.id).maybeSingle(),
      ]);
      const max = PLAN_LIMITS[plan].maxGarmentsPerCategory;
      if (Number.isFinite(max)) {
        if (currentError) return serverError("PATCH garment category lookup", currentError);
        if (!current) return apiError("Capo non trovato.", 404);

        if (current.category !== patch.category) {
          const { count, error: countError } = await supabase.from("garments")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id).eq("category", patch.category).neq("id", id);
          if (countError) return serverError("PATCH garment category count", countError);
          if ((count ?? 0) >= max) {
            return NextResponse.json({
              error: `Il piano gratuito consente fino a ${max} capi per categoria. Passa a FITDAY Pro per un guardaroba illimitato.`,
              upgrade: true,
            }, { status: 403 });
          }
        }
      }
    }

    if (photo) {
      const up = await uploadPhoto(supabase, user.id, photo);
      if ("error" in up) return apiError(up.error!);
      patch.image_path = up.path; // il file precedente resta in storage (supporta undo)
    }
    if (fields.remove_photo === true || fields.remove_photo === "true") patch.image_path = null;
    if (Object.keys(patch).length === 0) return apiError("Nessun campo da aggiornare.");

    const { data, error } = await supabase.from("garments").update(patch).eq("id", id).eq("user_id", user.id).select().maybeSingle();
    if (error) return serverError("PATCH garment", error);
    if (!data) return apiError("Capo non trovato.", 404);
    return NextResponse.json({ garment: await withSignedUrl(supabase, data as Garment) });
  } catch (e) { return serverError("PATCH garment", e); }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return apiError("Capo non trovato.", 404);
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    // La foto resta in storage per permettere l'annullamento.
    const { error } = await supabase.from("garments").delete().eq("id", id).eq("user_id", user.id);
    if (error) return serverError("DELETE garment", error);
    return NextResponse.json({ ok: true, id });
  } catch (e) { return serverError("DELETE garment", e); }
}
