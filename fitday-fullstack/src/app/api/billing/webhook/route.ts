import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getAdminSupabase, getStripe } from "@/lib/server/billing";

export const runtime = "nodejs";

const PRO_STATUSES = new Set(["active", "trialing", "past_due"]);

/**
 * Riceve gli eventi Stripe (firmati) e aggiorna public.subscriptions con la service role.
 * Eventi da abilitare nella dashboard Stripe:
 *   checkout.session.completed, customer.subscription.created,
 *   customer.subscription.updated, customer.subscription.deleted
 */
export async function POST(request: Request) {
  const stripe = getStripe();
  const admin = getAdminSupabase();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !admin || !secret) return NextResponse.json({ error: "Billing non configurato" }, { status: 503 });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Firma mancante" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), signature, secret);
  } catch (e) {
    console.error("[stripe webhook] firma non valida", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Firma non valida" }, { status: 400 });
  }

  async function sync(sub: Stripe.Subscription, fallbackUserId?: string | null) {
    const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    let userId = sub.metadata?.user_id || fallbackUserId || null;
    if (!userId) {
      const { data } = await admin!.from("subscriptions").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
      userId = data?.user_id ?? null;
    }
    if (!userId) { console.error("[stripe webhook] utente non trovato per", sub.id); return; }

    const item = sub.items.data[0];
    const periodEnd = item?.current_period_end;
    const { error } = await admin!.from("subscriptions").upsert({
      user_id: userId,
      plan: PRO_STATUSES.has(sub.status) ? "pro" : "free",
      status: sub.status,
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      price_id: item?.price.id ?? null,
      current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: sub.cancel_at_period_end,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) throw error;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode === "subscription" && session.subscription) {
          const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
          await sync(await stripe.subscriptions.retrieve(subId), session.client_reference_id);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await sync(event.data.object);
        break;
    }
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("[stripe webhook]", event.type, e instanceof Error ? e.message : e);
    // 500 → Stripe ritenta l'invio.
    return NextResponse.json({ error: "Errore interno" }, { status: 500 });
  }
}
