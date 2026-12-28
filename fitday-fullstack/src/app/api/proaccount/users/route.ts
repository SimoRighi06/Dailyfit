import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isAdminEmail } from "@/lib/server/admin";
import { serverError } from "@/lib/server/api";
import { isGrantActive, isSubscriptionActive } from "@/lib/server/billing";
import { requireProaccount } from "@/lib/server/proaccount";

const PER_PAGE = 1000;

export async function GET() {
  try {
    const { supabase, response } = await requireProaccount();
    if (response) return response;

    const users: User[] = [];
    for (let page = 1; ; page++) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PER_PAGE });
      if (error) throw error;
      users.push(...data.users);
      if (data.users.length < PER_PAGE) break;
    }
    const [subs, grants] = await Promise.all([
      supabase.from("subscriptions").select("user_id, plan, status, current_period_end, cancel_at_period_end"),
      supabase.from("admin_plan_grants").select("user_id, expires_at"),
    ]);
    if (subs.error) throw subs.error;
    if (grants.error) throw grants.error;
    const subOf = new Map(subs.data.map((s) => [s.user_id, s]));
    const grantOf = new Map(grants.data.map((g) => [g.user_id, g]));

    return NextResponse.json({
      users: users
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((user) => {
          const sub = subOf.get(user.id), grant = grantOf.get(user.id);
          const paying = isSubscriptionActive(sub), gifted = isGrantActive(grant);
          return {
            id: user.id,
            email: user.email ?? "",
            name: typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "",
            createdAt: user.created_at,
            lastSignInAt: user.last_sign_in_at ?? null,
            pro: paying || gifted,
            stripe: paying && sub ? { renewsAt: sub.current_period_end, cancelling: sub.cancel_at_period_end } : null,
            grant: gifted && grant ? { expiresAt: grant.expires_at } : null,
            owner: isAdminEmail(user.email),
          };
        }),
    });
  } catch (error) {
    return serverError("proaccount users", error);
  }
}
