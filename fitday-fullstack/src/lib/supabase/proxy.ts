import { createServerClient, DEFAULT_COOKIE_OPTIONS } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  await supabase.auth.getClaims();
  return response;
}

const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

/**
 * Prolunga i cookie della sessione senza toccarne il contenuto e senza chiamare Supabase.
 * Safari cancella dopo 7 giorni i cookie scritti da JavaScript: riscritti dal server durano come previsto.
 */
export function keepSessionCookies(request: NextRequest) {
  const response = NextResponse.next({ request });
  // Solo all'apertura vera di una pagina, non ai precaricamenti in background: lì il browser potrebbe rinnovare intanto.
  if (request.headers.get("sec-fetch-dest") !== "document") return response;
  for (const { name, value } of request.cookies.getAll()) {
    if (SESSION_COOKIE.test(name)) response.cookies.set(name, value, DEFAULT_COOKIE_OPTIONS);
  }
  return response;
}
