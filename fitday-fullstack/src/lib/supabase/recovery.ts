import { createClient as createPlainClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

/**
 * Invia l'email di recupero password. Il client normale usa PKCE, che lega il link al browser da cui è partita
 * la richiesta: aperto dall'app della posta o da un altro dispositivo non funzionerebbe. Qui il link porta con sé la sessione.
 */
export async function sendRecoveryEmail(email: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase non configurato: controlla .env.local.");
  const client = createPlainClient(url, key, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "fitday-recovery" },
  });
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
  if (error) throw error;
}

/** Apre la sessione contenuta nel link dell'email: "none" se l'indirizzo non contiene nessun link di recupero. */
export async function openRecoveryLink(): Promise<"ok" | "failed" | "none"> {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  if (!params.has("error") && !(access_token && refresh_token)) return "none";
  // i token non devono restare nell'indirizzo né nella cronologia
  window.history.replaceState(window.history.state, "", window.location.pathname);
  if (!access_token || !refresh_token || params.get("type") !== "recovery") return "failed";
  try {
    const { error } = await createClient().auth.setSession({ access_token, refresh_token });
    return error ? "failed" : "ok";
  } catch {
    return "failed";
  }
}
