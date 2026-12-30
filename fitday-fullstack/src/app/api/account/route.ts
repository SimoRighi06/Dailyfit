import { createClient as createPlainClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { deleteUserFiles } from "@/lib/server/account";
import { isAdminEmail } from "@/lib/server/admin";
import { apiError, requireUser, serverError } from "@/lib/server/api";
import { getAdminSupabase, isSubscriptionActive } from "@/lib/server/billing";

const schema = z.object({ password: z.string().min(1).max(200) }).strict();
const ACCOUNT_COOKIES = /^(sb-.+-auth-token(\.\d+)?|fitday_city)$/;

/** La password si ricontrolla con un client a parte: la sessione del browser non cambia. */
async function checkPassword(email: string, password: string, userId: string): Promise<"ok" | "wrong" | "busy"> {
  const client = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (!error) return data.user?.id === userId ? "ok" : "wrong";
  if (error.status === 429) return "busy";
  if (error.status === 400) return "wrong";
  throw error;
}

/** Elimina per sempre l'account di chi fa la richiesta, con tutti i dati e i file. Serve la password. */
export async function DELETE(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("Richiesta non valida.");
    const admin = getAdminSupabase();
    if (!admin) return serverError("DELETE account", "SUPABASE_SERVICE_ROLE_KEY mancante");

    const userId = auth.user.id;
    // L'email arriva dal database e non dal token, che potrebbe essere vecchio.
    const { data: found, error: findError } = await admin.auth.admin.getUserById(userId);
    if (findError?.status === 404) return apiError("Non autorizzato. Fai il login.", 401);
    if (findError) throw findError;
    const email = found.user?.email;
    if (!email) return apiError("Richiesta non valida.");

    const check = await checkPassword(email, parsed.data.password, userId);
    if (check === "busy") return apiError("Troppi tentativi. Riprova tra qualche minuto.", 429);
    if (check === "wrong") return apiError("Password non corretta.", 403);
    if (isAdminEmail(email)) return apiError("L'account del proprietario non si può eliminare da qui.", 409);

    // Con un abbonamento pagato attivo Stripe continuerebbe ad addebitare un account che non esiste più.
    const { data: subscription, error: subscriptionError } = await admin.from("subscriptions")
      .select("plan, status, current_period_end").eq("user_id", userId).maybeSingle();
    if (subscriptionError) throw subscriptionError;
    if (isSubscriptionActive(subscription)) return apiError("Hai un abbonamento Pro attivo: scrivici e chiudiamo insieme abbonamento e account.", 409);

    // Prima i file: se qualcosa va storto l'account esiste ancora e si può riprovare.
    await deleteUserFiles(admin, userId);
    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError && deleteError.status !== 404) throw deleteError;
    // Un altro dispositivo potrebbe aver caricato una foto nel frattempo. L'account ormai non c'è più: un errore qui si registra soltanto.
    await deleteUserFiles(admin, userId).catch((error: unknown) => console.error(`[DELETE account] file rimasti per ${userId}:`, error));

    const store = await cookies();
    for (const { name } of store.getAll()) if (ACCOUNT_COOKIES.test(name)) store.delete(name);
    return NextResponse.json({ ok: true });
  } catch (error) { return serverError("DELETE account", error); }
}
