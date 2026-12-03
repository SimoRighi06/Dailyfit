import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server/admin";
import { serverError } from "@/lib/server/api";

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if ("response" in auth) return auth.response;

    const requestedLimit = Number(new URL(request.url).searchParams.get("limit") ?? "50");
    const limit = Number.isInteger(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    const { data, error } = await auth.supabase.from("admin_audit_log")
      .select("id, admin_user_id, target_user_id, action, resource, resource_id, details, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return serverError("admin audit list", error);
    return NextResponse.json({ events: data ?? [] });
  } catch (error) {
    return serverError("admin audit list", error);
  }
}
