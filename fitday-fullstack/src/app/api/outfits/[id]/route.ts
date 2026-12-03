import { NextResponse } from "next/server";
import { requireUser, serverError } from "@/lib/server/api";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const { error } = await supabase.from("outfits").delete().eq("id", id).eq("user_id", user.id);
    if (error) return serverError("DELETE outfit", error);
    return NextResponse.json({ ok: true, id });
  } catch (e) { return serverError("DELETE outfit", e); }
}
