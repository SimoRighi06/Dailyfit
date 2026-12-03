import { NextResponse } from "next/server";
import { requireAdmin, writeAdminAudit } from "@/lib/server/admin";
import { serverError } from "@/lib/server/api";

const PAGE_SIZE = 25;

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if ("response" in auth) return auth.response;

    const requestedPage = Number(new URL(request.url).searchParams.get("page") ?? "1");
    if (!Number.isInteger(requestedPage) || requestedPage < 1 || requestedPage > 10000) {
      return NextResponse.json({ error: "Pagina non valida." }, { status: 400 });
    }

    const { data, error } = await auth.supabase.auth.admin.listUsers({
      page: requestedPage,
      perPage: PAGE_SIZE,
    });
    if (error) return serverError("admin list users", error);

    const ids = data.users.map((user) => user.id);
    const { data: profiles, error: profilesError } = ids.length
      ? await auth.supabase.from("profiles").select("id, display_name").in("id", ids)
      : { data: [], error: null };
    if (profilesError) return serverError("admin list user profiles", profilesError);

    const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));
    await writeAdminAudit(auth.supabase, auth.actor.id, auth.actor.id, "list", "users", undefined, { page: requestedPage });

    return NextResponse.json({
      users: data.users.map((user) => ({
        id: user.id,
        email: user.email ?? "",
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at ?? null,
        displayName: names.get(user.id) ?? "",
      })),
      page: requestedPage,
      hasMore: data.users.length === PAGE_SIZE,
    });
  } catch (error) {
    return serverError("admin list users", error);
  }
}
