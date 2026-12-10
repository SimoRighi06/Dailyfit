import type { NextRequest } from "next/server";
import { guardApiRequest } from "@/lib/request-guard";
import { updateSession } from "@/lib/supabase/proxy";

// Copia di src/proxy.ts: con entrambi i file Next.js usa questo. Puoi eliminare questo file e tenere solo src/proxy.ts.
export async function proxy(request: NextRequest) {
  const blocked = guardApiRequest(request);
  if (blocked) return blocked;
  // Le route /api verificano e aggiornano la sessione da sole: niente doppio controllo per ogni chiamata.
  if (request.nextUrl.pathname.startsWith("/api/")) return;
  return updateSession(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|glb)$).*)"],
};
 