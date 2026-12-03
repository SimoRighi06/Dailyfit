import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/server/billing";
import { createClient } from "@/lib/supabase/server";

export type AdminContext = { supabase: SupabaseClient; actor: User };

export function isAdminEmail(email: string | undefined) {
  if (!email) return false;
  const allowed = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

export async function requireAdmin(): Promise<AdminContext | { response: NextResponse }> {
  const sessionClient = await createClient();
  const { data: { user }, error } = await sessionClient.auth.getUser();
  if (error || !user) {
    return { response: NextResponse.json({ error: "Accedi per continuare." }, { status: 401 }) };
  }
  if (!user.email_confirmed_at || !isAdminEmail(user.email)) {
    return { response: NextResponse.json({ error: "Accesso amministratore non autorizzato." }, { status: 403 }) };
  }

  const supabase = getAdminSupabase();
  if (!supabase) {
    return { response: NextResponse.json({ error: "Console admin non configurata sul server." }, { status: 503 }) };
  }
  return { supabase, actor: user };
}

export async function writeAdminAudit(
  supabase: SupabaseClient,
  actorId: string,
  targetUserId: string,
  action: string,
  resource: string,
  resourceId?: string,
  details: Record<string, string | number | boolean | null> = {},
) {
  const { error } = await supabase.from("admin_audit_log").insert({
    admin_user_id: actorId,
    target_user_id: targetUserId,
    action,
    resource,
    resource_id: resourceId ?? null,
    details,
  });
  if (error) throw error;
}
