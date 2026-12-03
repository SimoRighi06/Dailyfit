import { NextResponse } from "next/server";
import { apiError, requireUser, serverError } from "@/lib/server/api";
import { appUrl, getStripe, getUserPlan } from "@/lib/server/billing";

export const runtime = "nodejs";

/** Portale clienti Stripe: cambio carta, fatture, disdetta. */
export async function POST(request: Request) {
  try {
    const stripe = getStripe();
    if (!stripe) return apiError("I pagamenti non sono ancora attivi.", 503);
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { subscription } = await getUserPlan(auth.supabase, auth.user.id);
    if (!subscription?.stripe_customer_id) return apiError("Nessun abbonamento da gestire.", 404);
    const session = await stripe.billingPortal.sessions.create({
      customer: subscription.stripe_customer_id,
      return_url: `${appUrl(request)}/pro`,
    });
    return NextResponse.json({ url: session.url });
  } catch (e) { return serverError("portal", e); }
}
