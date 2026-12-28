import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { GARMENT_BUCKET, photoUrl } from "@/lib/garment-utils";
import type { Garment } from "@/types/wardrobe";

/** Signed photo URLs live this long; the client refetches lists well within it. */
const SIGNED_URL_TTL = 60 * 60;

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Richiesta del client da rifiutare con un messaggio già noto all'interfaccia (corpo troppo grande o non valido). */
export class PayloadError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Logs the real cause server-side and returns a generic message, so DB internals never reach the client. */
export function serverError(tag: string, cause: unknown) {
  if (cause instanceof PayloadError) return apiError(cause.message, cause.status);
  const detail = cause instanceof Error ? cause.message : typeof cause === "object" && cause && "message" in cause ? String((cause as { message: unknown }).message) : String(cause);
  console.error(`[${tag}]`, detail);
  return apiError("Si è verificato un errore. Riprova tra poco.", 500);
}

/** Identità verificata dell'utente: bastano id ed email alle route. */
export type SessionUser = Pick<User, "id" | "email">;
type AuthResult = { supabase: SupabaseClient; user: SessionUser; response?: undefined } | { response: NextResponse; supabase?: undefined; user?: undefined };

/**
 * Verifica il token della sessione. getClaims() controlla la firma del JWT in locale
 * (chiavi pubbliche in cache), quindi evita una chiamata di rete a Supabase Auth a ogni richiesta.
 * Con le vecchie chiavi simmetriche Supabase ricade da solo su getUser().
 */
export async function requireUser(): Promise<AuthResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub || claims.role !== "authenticated") {
    return { response: apiError("Non autorizzato. Fai il login.", 401) };
  }
  return { supabase, user: { id: claims.sub, email: typeof claims.email === "string" ? claims.email : undefined } };
}

/**
 * Indirizzo della foto servito da /photo (solo al proprietario). È sempre lo stesso per la stessa foto,
 * quindi il browser la conserva: gli URL firmati cambiano a ogni richiesta e la farebbero riscaricare.
 */
export function withPhotoUrl<T extends Garment>(garment: T): T {
  return { ...garment, image_url: garment.image_path ? photoUrl(garment.image_path) : null };
}

/** Attaches short-lived signed URLs (bucket is private) to garments that have a photo. Serve all'amministratore, che vede foto di altri. */
export async function withSignedUrls<T extends Garment>(supabase: SupabaseClient, garments: T[]): Promise<T[]> {
  const paths = [...new Set(garments.map((g) => g.image_path).filter((p): p is string => Boolean(p)))];
  if (paths.length === 0) return garments.map((g) => ({ ...g, image_url: null }));
  const { data, error } = await supabase.storage.from(GARMENT_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL);
  if (error) console.error("[signed-urls]", error.message);
  const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return garments.map((g) => ({ ...g, image_url: (g.image_path && byPath.get(g.image_path)) || null }));
}
