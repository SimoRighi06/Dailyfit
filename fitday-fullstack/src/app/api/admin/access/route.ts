import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server/admin";

export async function GET() {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  return NextResponse.json({ isAdmin: true });
}
