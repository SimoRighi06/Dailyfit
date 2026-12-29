/** Indirizzo pubblico del sito, per sitemap, robots e link canonici. Con un dominio proprio: impostare NEXT_PUBLIC_SITE_URL. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://dailyfit-beta.vercel.app").replace(/\/+$/, "");
