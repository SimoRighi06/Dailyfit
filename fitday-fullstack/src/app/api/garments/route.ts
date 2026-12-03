import { NextResponse } from "next/server";
import { apiError, requireUser, serverError, withSignedUrl, withSignedUrls } from "@/lib/server/api";
import { readPayload, uploadPhoto, validateGarment } from "@/lib/server/garment-input";
import { getUserPlan } from "@/lib/server/billing";
import { PLAN_LIMITS } from "@/lib/plans";
import type { Garment } from "@/types/wardrobe";

export async function GET() {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const { data, error } = await supabase.from("garments").select("*").eq("user_id", user.id).order("created_at", { ascending: false });
    if (error) return serverError("GET garments", error);
    return NextResponse.json({ garments: await withSignedUrls(supabase, (data ?? []) as Garment[]) });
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
    const isRestore = typeof fields.id === "string" && /^[0-9a-f-]{36}$/i.test(fields.id);
    if (isRestore) row.id = fields.id; // restore (undo)

    // Il ripristino di un capo appena eliminato è sempre permesso.
    if (!isRestore) {
      const { plan } = await getUserPlan(supabase, user.id);
      const max = PLAN_LIMITS[plan].maxGarmentsPerCategory;
      if (Number.isFinite(max)) {
        const { count, error: cErr } = await supabase.from("garments").select("id", { count: "exact", head: true })
          .eq("user_id", user.id).eq("category", v.data.category);
        if (cErr) return serverError("POST garments count", cErr);
        if ((count ?? 0) >= max) {
          return NextResponse.json({
            error: `Il piano gratuito consente fino a ${max} capi per categoria. Passa a FITDAY Pro per un guardaroba illimitato.`,
            upgrade: true,
          }, { status: 403 });
        }
      }
    }
    if (typeof fields.image_path === "string" && fields.image_path.startsWith(`${user.id}/`)) row.image_path = fields.image_path;

    if (photo) {
      const up = await uploadPhoto(supabase, user.id, photo);
      if ("error" in up) return apiError(up.error!);
      row.image_path = up.path;
    }

    const { data, error } = await supabase.from("garments").upsert(row, { onConflict: "id" }).select().single();
    if (error) return serverError("POST garments", error);
    return NextResponse.json({ garment: await withSignedUrl(supabase, data as Garment) });
  } catch (e) { return serverError("POST garments", e); }
}
