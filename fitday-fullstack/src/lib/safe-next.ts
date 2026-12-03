/** Accetta solo percorsi interni, per evitare redirect verso altri siti dopo il login. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  if (/[\u0000-\u001f]/.test(value) || value.startsWith("/login")) return "/";
  return value;
}

export const loginHref = (next: string) => `/login?next=${encodeURIComponent(next)}`;
