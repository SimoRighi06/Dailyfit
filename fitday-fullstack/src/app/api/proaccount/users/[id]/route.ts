import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminEmail } from "@/lib/server/admin";
import { apiError, serverError, UUID_RE } from "@/lib/server/api";
import { logProaccount, requireProaccount } from "@/lib/server/proaccount";

type Ctx = { params: Promise<{ id: string }> };
const schema = z.object({ duration: z.enum(["month", "year", "forever"]) }).strict();
const OWNER_LOCKED = "Questo è l'account del proprietario: il suo Pro è per sempre e non si può togliere.";

/** Concede (o cambia) il Pro manuale. Gli abbonamenti pagati con Stripe non si toccano da qui. */
export async function PUT(request: Request, { params }: Ctx) {
  try {
    const { supabase, response } = await requireProaccount();
    if (response) return response;
    const { id } = await params;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!UUID_RE.test(id) || !parsed.success) return apiError("Richiesta non valida.");

    const { data: target, error: targetError } = await supabase.auth.admin.getUserById(id);
    if (targetError?.status === 404 || (!targetError && !target.user)) return apiError("Utente non trovato.", 404);
    if (targetError) throw targetError;
    const { duration } = parsed.data;
    if (duration !== "forever" && isAdminEmail(target.user?.email)) return apiError(OWNER_LOCKED, 409);

    let expiresAt: string | null = null;
    if (duration !== "forever") {
      const date = new Date();
      if (duration === "month") date.setMonth(date.getMonth() + 1);
      else date.setFullYear(date.getFullYear() + 1);
      expiresAt = date.toISOString();
    }
    const { error } = await supabase.from("admin_plan_grants").upsert({ user_id: id, expires_at: expiresAt }, { onConflict: "user_id" });
    if (error) throw error;
    await logProaccount(supabase, "grant_pro", id, { expiresAt });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError("proaccount grant", error);
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const { supabase, response } = await requireProaccount();
    if (response) return response;
    const { id } = await params;
    if (!UUID_RE.test(id)) return apiError("Richiesta non valida.");

    const { data: target, error: targetError } = await supabase.auth.admin.getUserById(id);
    if (targetError?.status === 404 || (!targetError && !target.user)) return apiError("Utente non trovato.", 404);
    if (targetError) throw targetError;
    if (isAdminEmail(target.user?.email)) return apiError(OWNER_LOCKED, 409);

    const { data, error } = await supabase.from("admin_plan_grants").delete().eq("user_id", id).select("user_id").maybeSingle();
    if (error) throw error;
    if (!data) return apiError("Questo utente non ha un Pro dato a mano.", 404);
    await logProaccount(supabase, "revoke_pro", id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError("proaccount revoke", error);
  }
}
