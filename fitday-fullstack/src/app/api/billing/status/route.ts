import { NextResponse } from "next/server";
import { PLAN_LIMITS } from "@/lib/plans";
import { requireUser, serverError } from "@/lib/server/api";
import { getStripe, getUserPlan } from "@/lib/server/billing";
import { generationsToday } from "@/lib/server/outfits";

export async function GET() {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const [{ plan, subscription }, used, garments] = await Promise.all([
      getUserPlan(supabase, user.id),
      generationsToday(supabase, user.id),
      supabase.from("garments").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    ]);
    const limits = PLAN_LIMITS[plan];
    return NextResponse.json({
      plan,
      billingEnabled: Boolean(getStripe()),
      renewsAt: subscription?.current_period_end ?? null,
      cancelAtPeriodEnd: subscription?.cancel_at_period_end ?? false,
      hasCustomer: Boolean(subscription?.stripe_customer_id),
      usage: {
        generationsToday: used,
        dailyGenerations: limits.dailyGenerations,
        garments: garments.count ?? 0,
        maxGarments: Number.isFinite(limits.maxGarments) ? limits.maxGarments : null,
      },
    });
  } catch (e) { return serverError("billing status", e); }
}
