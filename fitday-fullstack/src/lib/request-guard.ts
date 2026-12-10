import { NextResponse, type NextRequest } from "next/server";

/**
 * Difese leggere per le API, eseguite dal proxy prima delle route:
 * - origine: le scritture devono arrivare da questo sito (difesa CSRF in aggiunta ai cookie SameSite=Lax);
 * - dimensione: corpo dichiarato oltre il massimo previsto per quella route → 413;
 * - frequenza: limite per IP. È in memoria, quindi vale per singola istanza del server:
 *   frena abusi e script, ma per attacchi distribuiti serve il firewall della piattaforma (vedi report).
 */

const GENERIC_ERROR = "Si è verificato un errore. Riprova tra poco.";
const WINDOW_MS = 60_000;
// Margine ampio: dietro scuole, uffici e reti mobili (NAT condiviso) molti utenti hanno lo stesso IP.
const LIMITS = { read: 1200, write: 300 } as const;
const MAX_BODY: { prefix: string; bytes: number }[] = [
  { prefix: "/api/avatar", bytes: 16 * 1024 * 1024 },
  { prefix: "/api/garments", bytes: 6 * 1024 * 1024 },
  { prefix: "/api/billing/webhook", bytes: 1024 * 1024 },
  { prefix: "/api/", bytes: 64 * 1024 },
];

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

function clientIp(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function hit(key: string, limit: number, now: number) {
  if (buckets.size > 10_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    if (buckets.size > 10_000) buckets.clear();
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { ok: true, retryAfter: 0 };
  }
  bucket.count += 1;
  return { ok: bucket.count <= limit, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return true; // richieste non da browser (curl, server): nessun cookie di terzi coinvolto
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try { return new URL(origin).host === host; } catch { return false; }
}

export function guardApiRequest(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  if (!pathname.startsWith("/api/")) return null;
  const write = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  const isWebhook = pathname === "/api/billing/webhook";

  if (write && !isWebhook && !sameOrigin(request)) {
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 403 });
  }

  if (write) {
    const max = MAX_BODY.find((rule) => pathname.startsWith(rule.prefix))?.bytes ?? 64 * 1024;
    const length = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(length) && length > max) {
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 413 });
    }
  }

  if (!isWebhook) {
    const kind = write ? "write" : "read";
    const result = hit(`${kind}:${clientIp(request)}`, LIMITS[kind], Date.now());
    if (!result.ok) {
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 429, headers: { "Retry-After": String(result.retryAfter) } });
    }
  }
  return null;
}
