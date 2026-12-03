import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { GARMENT_BUCKET } from "@/lib/garment-utils";
import type { Garment } from "@/types/wardrobe";

/** Signed photo URLs live this long; the client refetches lists well within it. */
const SIGNED_URL_TTL = 60 * 60;

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Logs the real cause server-side and returns a generic message, so DB internals never reach the client. */
export function serverError(tag: string, cause: unknown) {
  const detail = cause instanceof Error ? cause.message : typeof cause === "object" && cause && "message" in cause ? String((cause as { message: unknown }).message) : String(cause);
  console.error(`[${tag}]`, detail);
  return apiError("Si è verificato un errore. Riprova tra poco.", 500);
}

type AuthResult = { supabase: SupabaseClient; user: User; response?: undefined } | { response: NextResponse; supabase?: undefined; user?: undefined };

export async function requireUser(): Promise<AuthResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { response: apiError("Non autorizzato. Fai il login.", 401) };
  return { supabase, user };
}

/** Attaches short-lived signed URLs (bucket is private) to garments that have a photo. */
export async function withSignedUrls<T extends Garment>(supabase: SupabaseClient, garments: T[]): Promise<T[]> {
  const paths = [...new Set(garments.map((g) => g.image_path).filter((p): p is string => Boolean(p)))];
  if (paths.length === 0) return garments.map((g) => ({ ...g, image_url: null }));
  const { data, error } = await supabase.storage.from(GARMENT_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL);
  if (error) console.error("[signed-urls]", error.message);
  const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return garments.map((g) => ({ ...g, image_url: (g.image_path && byPath.get(g.image_path)) || null }));
}

export async function withSignedUrl<T extends Garment>(supabase: SupabaseClient, garment: T): Promise<T> {
  return (await withSignedUrls(supabase, [garment]))[0];
}
