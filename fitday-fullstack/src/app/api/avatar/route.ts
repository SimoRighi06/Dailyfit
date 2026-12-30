import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_AVATAR_CONFIG, sanitizeAvatarConfig } from "@/lib/avatar-config";
import { apiError, requireUser, serverError } from "@/lib/server/api";

export const runtime = "nodejs";

const BUCKET = "avatars";
const MAX_MODEL = 15 * 1024 * 1024;
const DEFAULT_MODEL = "/model.glb";

type Row = { model_path: string | null; config: unknown; updated_at: string | null } | null;

async function payload(supabase: SupabaseClient, row: Row) {
  return {
    modelUrl: row?.model_path ? await signed(supabase, row.model_path) : DEFAULT_MODEL,
    hasCustomModel: Boolean(row?.model_path),
    config: sanitizeAvatarConfig(row?.config ?? DEFAULT_AVATAR_CONFIG),
    configured: Boolean(row),
  };
}

async function signed(supabase: SupabaseClient, path: string) {
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? DEFAULT_MODEL;
}

/** GET → avatar dell'utente (URL firmato del modello + configurazione). Senza riga: modello predefinito. */
export async function GET() {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const { data, error } = await supabase.from("avatar_profiles").select("model_path, config, updated_at").eq("user_id", user.id).maybeSingle();
    if (error) return serverError("GET avatar", error);
    return NextResponse.json({ avatar: await payload(supabase, data as Row) });
  } catch (e) { return serverError("GET avatar", e); }
}

/** PATCH → salva la configurazione (pelle, capelli, corporatura). */
export async function PATCH(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const body = (await request.json().catch(() => null)) as { config?: unknown } | null;
    if (!body || typeof body.config !== "object") return apiError("Configurazione avatar non valida.", 422);
    const config = sanitizeAvatarConfig(body.config);
    const { data, error } = await supabase.from("avatar_profiles")
      .upsert({ user_id: user.id, config }, { onConflict: "user_id" })
      .select("model_path, config, updated_at").single();
    if (error) return serverError("PATCH avatar", error);
    return NextResponse.json({ avatar: await payload(supabase, data as Row) });
  } catch (e) { return serverError("PATCH avatar", e); }
}

/** POST (multipart, campo "model") → carica un modello GLB personale (es. creato da selfie con Avaturn). */
export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;

    const form = await request.formData().catch(() => null);
    const file = form?.get("model");
    if (!(file instanceof File) || file.size === 0) return apiError("Nessun file ricevuto.");
    if (file.size > MAX_MODEL) return apiError("Il modello è troppo grande (max 15 MB).");
    if (!file.name.toLowerCase().endsWith(".glb")) return apiError("Carica un file .glb.");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const magic = String.fromCharCode(...bytes.slice(0, 4));
    if (magic !== "glTF") return apiError("Il file non è un modello GLB valido.");

    const { data: previous } = await supabase.from("avatar_profiles").select("model_path").eq("user_id", user.id).maybeSingle();
    const path = `${user.id}/${crypto.randomUUID()}.glb`;
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "model/gltf-binary", upsert: false });
    if (upErr) return serverError("POST avatar upload", upErr);

    const { data, error } = await supabase.from("avatar_profiles")
      .upsert({ user_id: user.id, model_path: path }, { onConflict: "user_id" })
      .select("model_path, config, updated_at").single();
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]);
      return serverError("POST avatar row", error);
    }
    if (previous?.model_path) await supabase.storage.from(BUCKET).remove([previous.model_path]);
    return NextResponse.json({ avatar: await payload(supabase, data as Row) });
  } catch (e) { return serverError("POST avatar", e); }
}

/** DELETE → torna al modello predefinito ed elimina il file (dato personale) dallo storage. */
export async function DELETE() {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const { data: row } = await supabase.from("avatar_profiles").select("model_path").eq("user_id", user.id).maybeSingle();
    if (row?.model_path) await supabase.storage.from(BUCKET).remove([row.model_path]);
    const { data, error } = await supabase.from("avatar_profiles")
      .upsert({ user_id: user.id, model_path: null }, { onConflict: "user_id" })
      .select("model_path, config, updated_at").single();
    if (error) return serverError("DELETE avatar", error);
    return NextResponse.json({ avatar: await payload(supabase, data as Row) });
  } catch (e) { return serverError("DELETE avatar", e); }
}
