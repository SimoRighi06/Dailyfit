/** Separato dai testi: così il piè di pagina non carica i testi legali su ogni pagina. */
export type LegalDoc = "privacy" | "cookie" | "terms";
export const LEGAL_PATHS: Record<LegalDoc, string> = { privacy: "/privacy", cookie: "/cookie", terms: "/termini" };
