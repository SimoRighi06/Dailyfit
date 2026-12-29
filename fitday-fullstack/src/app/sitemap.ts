import type { MetadataRoute } from "next";
import { LEGAL_UPDATED } from "@/lib/legal/owner";
import { LEGAL_PATHS } from "@/lib/legal/paths";
import { SITE_URL } from "@/lib/site";

/** Solo le pagine pubbliche utili nei motori di ricerca: il resto richiede l'accesso. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, priority: 1 },
    { url: `${SITE_URL}/pro`, priority: 0.8 },
    ...Object.values(LEGAL_PATHS).map((path) => ({ url: `${SITE_URL}${path}`, lastModified: LEGAL_UPDATED, priority: 0.3 })),
  ];
}
