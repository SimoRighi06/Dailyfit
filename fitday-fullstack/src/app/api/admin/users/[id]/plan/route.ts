import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, writeAdminAudit } from "@/lib/server/admin";
import { apiError, serverError } from "@/lib/server/api";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const grantSchema = z.object({ expiresAt: z.string().datetime({ offset: true }).nullable() }).strict();

export async function PUT(request: Request, { params }: Ctx) {
  try {
    const auth = await requireAdmin();
    if ("response" in auth) return auth.response;
    const { id } = await params;
    if (!UUID.test(id)) return apiError("Utente non valido.", 400);

    const body = await request.json().catch(() => null);
    const parsed = grantSchema.safeParse(body);
    if (!parsed.success) return apiError("Scadenza Pro non valida.");
    if (parsed.data.expiresAt && Date.parse(parsed.data.expiresAt) <= Date.now()) {
      return apiError("La scadenza deve essere nel futuro.");
    }

    const { data: target, error: targetError } = await auth.supabase.auth.admin.getUserById(id);
    if (targetError) return serverError("admin grant target", targetError);
    if (!target.user) return apiError("Utente non trovato.", 404);

    const { error } = await auth.supabase.from("admin_plan_grants").upsert({
      user_id: id,
      granted_by: auth.actor.id,
      expires_at: parsed.data.expiresAt,
    }, { onConflict: "user_id" });
    if (error) return serverError("admin grant pro", error);

    await writeAdminAudit(auth.supabase, auth.actor.id, id, "grant_pro", "plan", undefined, {
      expiresAt: parsed.data.expiresAt,
    });
    return NextResponse.json({ ok: true, expiresAt: parsed.data.expiresAt });
  } catch (error) {
    return serverError("admin grant pro", error);
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const auth = await requireAdmin();
    if ("response" in auth) return auth.response;
    const { id } = await params;
    if (!UUID.test(id)) return apiError("Utente non valido.", 400);

    const { data, error } = await auth.supabase.from("admin_plan_grants").delete()
      .eq("user_id", id).select("user_id").maybeSingle();
    if (error) return serverError("admin revoke pro", error);
    if (!data) return apiError("Nessuna concessione Pro manuale da revocare.", 404);

    await writeAdminAudit(auth.supabase, auth.actor.id, id, "revoke_pro", "plan");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError("admin revoke pro", error);
  }
}
