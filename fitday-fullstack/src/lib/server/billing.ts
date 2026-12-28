import Stripe from "stripe";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import type { BillingInterval, PlanId } from "@/lib/plans";

let stripeClient: Stripe | null = null;

/** null quando Stripe non è configurato: le route rispondono 503 invece di esplodere. */
export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  stripeClient ??= new Stripe(key);
  return stripeClient;
}

export function priceIdFor(interval: BillingInterval): string | undefined {
  return interval === "yearly" ? process.env.STRIPE_PRICE_PRO_YEARLY : process.env.STRIPE_PRICE_PRO_MONTHLY;
}

/** Client con service role: SOLO lato server per webhook e operazioni amministrative. */
export function getAdminSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createSupabaseClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type SubscriptionRow = {
  plan: PlanId;
  status: string;
  stripe_customer_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
};

let warnedMissingGrants = false;
function warnMissingGrants() {
  if (warnedMissingGrants) return;
  warnedMissingGrants = true;
  console.warn("[billing] tabella public.admin_plan_grants assente: applica la migrazione supabase/migrations/20261203000400_admin_access.sql");
}

/** Errore "tabella inesistente" di PostgREST (schema cache) o di Postgres. */
function isMissingTable(error: { code?: string; message?: string }) {
  return error.code === "PGRST205" || error.code === "42P01" || /could not find the table/i.test(error.message ?? "");
}

/** Abbonamento Stripe che dà diritto al Pro adesso. */
export function isSubscriptionActive(sub: Pick<SubscriptionRow, "plan" | "status" | "current_period_end"> | null | undefined) {
  return sub?.plan === "pro"
    && ["active", "trialing", "past_due"].includes(sub.status) // past_due: periodo di tolleranza mentre Stripe ritenta il pagamento
    && (!sub.current_period_end || new Date(sub.current_period_end).getTime() > Date.now());
}

/** Pro dato a mano, senza scadenza o non ancora scaduto. */
export function isGrantActive(grant: { expires_at: string | null } | null | undefined) {
  return Boolean(grant && (!grant.expires_at || new Date(grant.expires_at).getTime() > Date.now()));
}

/** Piano effettivo dell'utente (legge la propria riga grazie alla RLS). */
export async function getUserPlan(supabase: SupabaseClient, userId: string): Promise<{ plan: PlanId; subscription: SubscriptionRow | null; grant: { expires_at: string | null } | null }> {
  const [{ data: subscriptionData, error: subscriptionError }, { data: grant, error: grantError }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("plan, status, stripe_customer_id, current_period_end, cancel_at_period_end")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("admin_plan_grants")
      .select("expires_at")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  if (subscriptionError) throw subscriptionError;
  // La tabella dei grant amministrativi arriva con una migrazione a parte (20261203000400_admin_access):
  // se nel database non c'è ancora, il piano si calcola solo dall'abbonamento invece di rispondere 500.
  if (grantError && !isMissingTable(grantError)) throw grantError;
  if (grantError) warnMissingGrants();

  const sub = (subscriptionData ?? null) as SubscriptionRow | null;
  return { plan: isSubscriptionActive(sub) || isGrantActive(grant) ? "pro" : "free", subscription: sub, grant: grant ?? null };
}

export function appUrl(request: Request) {
  return process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || new URL(request.url).origin;
}
