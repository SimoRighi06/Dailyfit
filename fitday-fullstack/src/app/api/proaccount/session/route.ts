import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, serverError } from "@/lib/server/api";
import { attemptSucceeded, closeSession, openSession, proaccountSupabase, registerAttempt, verifyPassword } from "@/lib/server/proaccount";

const schema = z.object({ password: z.string().min(1).max(200) }).strict();

export async function POST(request: Request) {
  try {
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("Inserisci la password.");
    const { supabase, response } = proaccountSupabase();
    if (response) return response;

    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const attempt = await registerAttempt(supabase, ip);
    if (!attempt.allowed) return apiError("Troppi tentativi. Riprova tra 15 minuti.", 429);
    if (!(await verifyPassword(parsed.data.password))) return apiError("Password sbagliata.", 401);

    await attemptSucceeded(supabase, attempt.id);
    await openSession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError("proaccount login", error);
  }
}

export async function DELETE() {
  await closeSession();
  return NextResponse.json({ ok: true });
}
