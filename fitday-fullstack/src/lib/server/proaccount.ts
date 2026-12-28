import "server-only";
import { createHmac, scrypt, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { apiError } from "@/lib/server/api";
import { getAdminSupabase } from "@/lib/server/billing";

/**
 * Accesso a /proaccount con una sola password. Nel server c'è solo la sua impronta scrypt (PROACCOUNT_PASSWORD_HASH,
 * creata da scripts/proaccount-password.mjs). La sessione è un cookie firmato con quell'impronta: cambiando password
 * scadono tutte le sessioni aperte.
 */

const COOKIE = "fitday_proaccount";
const SESSION_SECONDS = 8 * 60 * 60;
const WINDOW_MINUTES = 15;
const MAX_ATTEMPTS = 5;

function storedHash() {
  const [kind, salt, hash] = (process.env.PROACCOUNT_PASSWORD_HASH ?? "").trim().split(":");
  if (kind !== "scrypt" || !salt || !hash) return null;
  const key = Buffer.from(hash, "base64url");
  return key.length === 32 ? { salt: Buffer.from(salt, "base64url"), key } : null;
}

export function verifyPassword(password: string): Promise<boolean> {
  const stored = storedHash();
  if (!stored) return Promise.resolve(false);
  return new Promise((resolve, reject) => {
    scrypt(password, stored.salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(timingSafeEqual(key, stored.key));
    });
  });
}

const sign = (value: string, key: Buffer) => createHmac("sha256", key).update(`proaccount:${value}`).digest();

export async function openSession() {
  const stored = storedHash();
  if (!stored) return;
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires, stored.key).toString("base64url")}`, {
    httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_SECONDS,
  });
}

export async function closeSession() {
  (await cookies()).delete(COOKIE);
}

export async function hasSession(): Promise<boolean> {
  const stored = storedHash();
  const [expires, signature] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!stored || !expires || !signature || !/^\d+$/.test(expires)) return false;
  const given = Buffer.from(signature, "base64url"), expected = sign(expires, stored.key);
  return given.length === expected.length && timingSafeEqual(given, expected) && Number(expires) > Date.now();
}

/** Client con pieni poteri, o la risposta d'errore se la configurazione del server è incompleta. */
export function proaccountSupabase(): { supabase: SupabaseClient; response?: undefined } | { response: NextResponse; supabase?: undefined } {
  const supabase = getAdminSupabase();
  if (!supabase) return { response: apiError("Manca SUPABASE_SERVICE_ROLE_KEY sul server: aggiungila su Vercel e rifai il deploy.", 503) };
  if (!storedHash()) return { response: apiError("Manca PROACCOUNT_PASSWORD_HASH sul server.", 503) };
  return { supabase };
}

export async function requireProaccount() {
  if (!(await hasSession())) return { response: apiError("Sessione scaduta. Inserisci di nuovo la password.", 401), supabase: undefined };
  return proaccountSupabase();
}

export async function logProaccount(supabase: SupabaseClient, action: string, targetUserId: string | null, details: Record<string, string | null> = {}) {
  const { data, error } = await supabase.from("admin_audit_log")
    .insert({ target_user_id: targetUserId, action, resource: "proaccount", details }).select("id").single();
  if (error) throw error;
  return data.id as number;
}

/**
 * Registra il tentativo PRIMA di controllare la password, così richieste in parallelo non aggirano il limite.
 * Il conteggio sta nel database perché su Vercel la memoria non è condivisa tra le istanze.
 */
export async function registerAttempt(supabase: SupabaseClient, ip: string) {
  const who = createHmac("sha256", storedHash()!.key).update(`ip:${ip}`).digest("base64url").slice(0, 22); // l'IP non si salva in chiaro
  const id = await logProaccount(supabase, "login_failed", null, { who });
  const { count, error } = await supabase.from("admin_audit_log").select("id", { count: "exact", head: true })
    .eq("resource", "proaccount").eq("action", "login_failed").eq("details->>who", who)
    .gte("created_at", new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString());
  if (error || count === null) throw error ?? new Error("conteggio tentativi non disponibile");
  return { id, allowed: count <= MAX_ATTEMPTS };
}

export async function attemptSucceeded(supabase: SupabaseClient, id: number) {
  const { error } = await supabase.from("admin_audit_log").update({ action: "login" }).eq("id", id);
  if (error) throw error;
}
