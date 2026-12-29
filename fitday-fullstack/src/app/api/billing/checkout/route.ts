import { NextResponse } from "next/server";
import { apiError, requireUser, serverError } from "@/lib/server/api";
import { appUrl, getStripe, getUserPlan, priceIdFor } from "@/lib/server/billing";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const stripe = getStripe();
    if (!stripe) return apiError("I pagamenti non sono ancora attivi.", 503);

    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;

    const body = (await request.json().catch(() => ({}))) as { interval?: string };
    const interval = body.interval === "yearly" ? "yearly" : "monthly";
    const price = priceIdFor(interval);
    if (!price) return apiError("Prezzo non configurato.", 503);

    const { plan, subscription } = await getUserPlan(supabase, user.id);
    if (plan === "pro") return apiError("Sei già su Daily Fit Pro.", 409);

    const base = appUrl(request);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      client_reference_id: user.id,
      ...(subscription?.stripe_customer_id ? { customer: subscription.stripe_customer_id } : { customer_email: user.email }),
      metadata: { user_id: user.id },
      subscription_data: { metadata: { user_id: user.id } },
      allow_promotion_codes: true,
      success_url: `${base}/pro?checkout=success`,
      cancel_url: `${base}/pro?checkout=cancel`,
    });
    if (!session.url) return serverError("checkout", "Stripe non ha restituito l'URL di pagamento");
    return NextResponse.json({ url: session.url });
  } catch (e) { return serverError("checkout", e); }
}
