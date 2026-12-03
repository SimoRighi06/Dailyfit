import { NextResponse } from "next/server";
import { z } from "zod";
import { sanitizeAvatarConfig } from "@/lib/avatar-config";
import { requireAdmin, writeAdminAudit } from "@/lib/server/admin";
import { apiError, serverError, withSignedUrls } from "@/lib/server/api";
import { getUserPlan } from "@/lib/server/billing";
import { OUTFIT_SELECT, mapOutfits } from "@/lib/server/outfits";
import { updateGarmentSchema } from "@/lib/validation/garment";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const profileChangesSchema = z.object({
  display_name: z.string().trim().max(80).nullable().optional(),
  style_preferences: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  favorite_colors: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

const garmentChangesSchema = updateGarmentSchema.omit({ image_path: true }).refine((value) => Object.keys(value).length > 0);
const outfitChangesSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  rationale: z.string().trim().max(500).nullable().optional(),
  occasion: z.string().trim().max(60).nullable().optional(),
  garment_ids: z.array(z.string().uuid()).max(10).refine((ids) => new Set(ids).size === ids.length).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

async function targetIdFrom(params: Ctx["params"]) {
  const { id } = await params;
  return UUID.test(id) ? id : null;
}

export async function GET(_request: Request, { params }: Ctx) {
  try {
    const auth = await requireAdmin();
    if ("response" in auth) return auth.response;
    const targetId = await targetIdFrom(params);
    if (!targetId) return apiError("Utente non valido.", 400);

    const [{ data: authResult, error: authError }, profileResult, garmentsResult, outfitsResult, avatarResult, grantResult, planResult] = await Promise.all([
      auth.supabase.auth.admin.getUserById(targetId),
      auth.supabase.from("profiles").select("id, display_name, style_preferences, favorite_colors").eq("id", targetId).maybeSingle(),
      auth.supabase.from("garments").select("*").eq("user_id", targetId).order("created_at", { ascending: false }),
      auth.supabase.from("outfits").select(OUTFIT_SELECT).eq("user_id", targetId).order("outfit_date", { ascending: false }),
      auth.supabase.from("avatar_profiles").select("config, model_path, updated_at").eq("user_id", targetId).maybeSingle(),
      auth.supabase.from("admin_plan_grants").select("expires_at, granted_by, created_at").eq("user_id", targetId).maybeSingle(),
      getUserPlan(auth.supabase, targetId),
    ]);

    if (authError) return serverError("admin get user", authError);
    if (!authResult.user) return apiError("Utente non trovato.", 404);
    if (profileResult.error) return serverError("admin get profile", profileResult.error);
    if (garmentsResult.error) return serverError("admin get garments", garmentsResult.error);
    if (outfitsResult.error) return serverError("admin get outfits", outfitsResult.error);
    if (avatarResult.error) return serverError("admin get avatar", avatarResult.error);
    if (grantResult.error) return serverError("admin get grant", grantResult.error);

    const [garments, outfits] = await Promise.all([
      withSignedUrls(auth.supabase, garmentsResult.data ?? []),
      mapOutfits(auth.supabase, outfitsResult.data ?? []),
    ]);
    await writeAdminAudit(auth.supabase, auth.actor.id, targetId, "view", "user_content");

    return NextResponse.json({
      user: {
        id: authResult.user.id,
        email: authResult.user.email ?? "",
        createdAt: authResult.user.created_at,
        lastSignInAt: authResult.user.last_sign_in_at ?? null,
      },
      profile: profileResult.data,
      garments,
      outfits,
      avatar: avatarResult.data
        ? { config: sanitizeAvatarConfig(avatarResult.data.config), hasCustomModel: Boolean(avatarResult.data.model_path), updatedAt: avatarResult.data.updated_at }
        : { config: sanitizeAvatarConfig(null), hasCustomModel: false, updatedAt: null },
      plan: {
        effectivePlan: planResult.plan,
        stripeStatus: planResult.subscription?.status ?? null,
        renewsAt: planResult.subscription?.current_period_end ?? null,
        manualGrant: grantResult.data
          ? { expiresAt: grantResult.data.expires_at, grantedAt: grantResult.data.created_at }
          : null,
      },
    });
  } catch (error) {
    return serverError("admin get user", error);
  }
}

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const auth = await requireAdmin();
    if ("response" in auth) return auth.response;
    const targetId = await targetIdFrom(params);
    if (!targetId) return apiError("Utente non valido.", 400);
    const { data: target, error: targetError } = await auth.supabase.auth.admin.getUserById(targetId);
    if (targetError) return serverError("admin update target", targetError);
    if (!target.user) return apiError("Utente non trovato.", 404);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return apiError("Richiesta non valida.");
    const input = body as Record<string, unknown>;

    if (input.resource === "profile") {
      const parsed = profileChangesSchema.safeParse(input.changes);
      if (!parsed.success) return apiError("Modifiche profilo non valide.");
      const { error } = await auth.supabase.from("profiles").update(parsed.data).eq("id", targetId);
      if (error) return serverError("admin update profile", error);
      await writeAdminAudit(auth.supabase, auth.actor.id, targetId, "update", "profile", undefined, { fields: Object.keys(parsed.data).join(",") });
      return NextResponse.json({ ok: true });
    }

    if (input.resource === "garment") {
      const garmentId = typeof input.id === "string" && UUID.test(input.id) ? input.id : null;
      const parsed = garmentChangesSchema.safeParse(input.changes);
      if (!garmentId || !parsed.success) return apiError("Modifiche capo non valide.");
      const { data, error } = await auth.supabase.from("garments").update(parsed.data)
        .eq("id", garmentId).eq("user_id", targetId).select("id").maybeSingle();
      if (error) return serverError("admin update garment", error);
      if (!data) return apiError("Capo non trovato.", 404);
      await writeAdminAudit(auth.supabase, auth.actor.id, targetId, "update", "garment", garmentId, { fields: Object.keys(parsed.data).join(",") });
      return NextResponse.json({ ok: true });
    }

    if (input.resource === "outfit") {
      const outfitId = typeof input.id === "string" && UUID.test(input.id) ? input.id : null;
      const parsed = outfitChangesSchema.safeParse(input.changes);
      if (!outfitId || !parsed.success) return apiError("Modifiche look non valide.");
      const { garment_ids: garmentIds, ...changes } = parsed.data;
      const { data: existingOutfit, error: existingOutfitError } = await auth.supabase.from("outfits")
        .select("id").eq("id", outfitId).eq("user_id", targetId).maybeSingle();
      if (existingOutfitError) return serverError("admin find outfit", existingOutfitError);
      if (!existingOutfit) return apiError("Look non trovato.", 404);
      if (garmentIds?.length) {
        const { data: ownedGarments, error: ownedGarmentsError } = await auth.supabase.from("garments")
          .select("id").eq("user_id", targetId).in("id", garmentIds);
        if (ownedGarmentsError) return serverError("admin validate outfit garments", ownedGarmentsError);
        if ((ownedGarments ?? []).length !== garmentIds.length) return apiError("Uno o più capi non appartengono a questo utente.", 400);
      }
      if (Object.keys(changes).length > 0) {
        const { data, error } = await auth.supabase.from("outfits").update(changes)
          .eq("id", outfitId).eq("user_id", targetId).select("id").maybeSingle();
        if (error) return serverError("admin update outfit", error);
        if (!data) return apiError("Look non trovato.", 404);
      }
      if (garmentIds) {
        const { error } = await auth.supabase.rpc("admin_replace_outfit_items", {
          p_outfit_id: outfitId,
          p_user_id: targetId,
          p_garment_ids: garmentIds,
        });
        if (error) return serverError("admin update outfit items", error);
      }
      await writeAdminAudit(auth.supabase, auth.actor.id, targetId, "update", "outfit", outfitId, { fields: Object.keys(parsed.data).join(",") });
      return NextResponse.json({ ok: true });
    }

    if (input.resource === "avatar") {
      if (!input.changes || typeof input.changes !== "object" || !("config" in input.changes)) {
        return apiError("Configurazione avatar non valida.");
      }
      const config = sanitizeAvatarConfig((input.changes as { config: unknown }).config);
      const { error } = await auth.supabase.from("avatar_profiles")
        .upsert({ user_id: targetId, config }, { onConflict: "user_id" });
      if (error) return serverError("admin update avatar", error);
      await writeAdminAudit(auth.supabase, auth.actor.id, targetId, "update", "avatar");
      return NextResponse.json({ ok: true, config });
    }

    return apiError("Risorsa admin non supportata.");
  } catch (error) {
    return serverError("admin update user data", error);
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const auth = await requireAdmin();
    if ("response" in auth) return auth.response;
    const targetId = await targetIdFrom(params);
    if (!targetId) return apiError("Utente non valido.", 400);
    const { data: target, error: targetError } = await auth.supabase.auth.admin.getUserById(targetId);
    if (targetError) return serverError("admin delete target", targetError);
    if (!target.user) return apiError("Utente non trovato.", 404);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return apiError("Richiesta non valida.");
    const input = body as Record<string, unknown>;
    const resourceId = typeof input.id === "string" && UUID.test(input.id) ? input.id : null;

    if (input.resource === "garment" && resourceId) {
      const { data, error } = await auth.supabase.from("garments").delete()
        .eq("id", resourceId).eq("user_id", targetId).select("id").maybeSingle();
      if (error) return serverError("admin delete garment", error);
      if (!data) return apiError("Capo non trovato.", 404);
      await writeAdminAudit(auth.supabase, auth.actor.id, targetId, "delete", "garment", resourceId);
      return NextResponse.json({ ok: true });
    }

    if (input.resource === "outfit" && resourceId) {
      const { data, error } = await auth.supabase.from("outfits").delete()
        .eq("id", resourceId).eq("user_id", targetId).select("id").maybeSingle();
      if (error) return serverError("admin delete outfit", error);
      if (!data) return apiError("Look non trovato.", 404);
      await writeAdminAudit(auth.supabase, auth.actor.id, targetId, "delete", "outfit", resourceId);
      return NextResponse.json({ ok: true });
    }

    if (input.resource === "avatarModel") {
      const { data: avatar, error: avatarError } = await auth.supabase.from("avatar_profiles")
        .select("model_path").eq("user_id", targetId).maybeSingle();
      if (avatarError) return serverError("admin get avatar model", avatarError);
      if (!avatar?.model_path) return apiError("Nessun modello personale da rimuovere.", 404);

      const { error: updateError } = await auth.supabase.from("avatar_profiles")
        .update({ model_path: null }).eq("user_id", targetId);
      if (updateError) return serverError("admin remove avatar reference", updateError);

      const { error: storageError } = await auth.supabase.storage.from("avatars").remove([avatar.model_path]);
      if (storageError) return serverError("admin remove avatar model", storageError);
      await writeAdminAudit(auth.supabase, auth.actor.id, targetId, "delete", "avatar_model");
      return NextResponse.json({ ok: true });
    }

    return apiError("Eliminazione admin non supportata.");
  } catch (error) {
    return serverError("admin delete user data", error);
  }
}
