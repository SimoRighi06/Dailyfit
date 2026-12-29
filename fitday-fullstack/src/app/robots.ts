import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Le pagine private non sono elencate qui: hanno già "noindex", che funziona solo se il motore di ricerca può leggerle.
 * Il file è pubblico, quindi non deve nemmeno rivelare gli indirizzi di gestione.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/photo/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
