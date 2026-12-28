import type { NextRequest } from "next/server";
import { guardApiRequest } from "@/lib/request-guard";
import { keepSessionCookies, updateSession } from "@/lib/supabase/proxy";

// Con la cartella src/ Next.js esegue il proxy solo se si trova qui (src/proxy.ts), non nella radice del progetto.
export async function proxy(request: NextRequest) {
  const blocked = guardApiRequest(request);
  if (blocked) return blocked;
  // Le route /api verificano e aggiornano la sessione da sole: niente doppio controllo per ogni chiamata.
  if (request.nextUrl.pathname.startsWith("/api/")) return;
  // Solo la console admin legge la sessione mentre costruisce la pagina. Le altre pagine sono uguali per tutti:
  // il token lo rinnova il browser, con l'IP dell'utente. Dal server i rinnovi di tutti partirebbero dagli stessi
  // pochi IP e supererebbero il limite di Supabase (30 di fila, poi 150 ogni 5 minuti per IP).
  if (/^\/admin(\/|$)/.test(request.nextUrl.pathname)) return updateSession(request);
  return keepSessionCookies(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|glb|dat)$).*)"],
};
