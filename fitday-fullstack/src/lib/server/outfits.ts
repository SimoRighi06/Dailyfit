import type { SupabaseClient } from "@supabase/supabase-js";
import { withSignedUrls } from "@/lib/server/api";
import type { Garment, Outfit } from "@/types/wardrobe";

export const OUTFIT_SELECT = "*, outfit_items(garment_id, garments(*))";

type OutfitRow = Outfit & { outfit_items?: { garments: Garment | null }[] };

/** Flattens outfit_items → items and signs every photo URL in one storage call. */
export async function mapOutfits(supabase: SupabaseClient, rows: OutfitRow[]): Promise<Outfit[]> {
  const all = rows.flatMap((o) => (o.outfit_items ?? []).map((oi) => oi.garments).filter((g): g is Garment => Boolean(g)));
  const signed = new Map((await withSignedUrls(supabase, all)).map((g) => [g.id, g]));
  return rows.map(({ outfit_items, ...o }) => ({
    ...o,
    items: (outfit_items ?? []).map((oi) => (oi.garments ? signed.get(oi.garments.id) : undefined)).filter((g): g is Garment => Boolean(g)),
  }));
}

/** Data reale nel formato YYYY-MM-DD (rifiuta per esempio 2026-02-31, che farebbe fallire la query). */
export const isIsoDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

/** Tetto assoluto di sicurezza sulle generazioni giornaliere (sopra ai limiti del piano). Override con OUTFIT_DAILY_LIMIT. */
export const DAILY_GENERATION_LIMIT = Number(process.env.OUTFIT_DAILY_LIMIT) || 50;

/** Generazioni di oggi (UTC). Con `upToId` conta solo gli eventi registrati fino a quello indicato. */
export async function generationsToday(supabase: SupabaseClient, userId: string, upToId?: number) {
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  const { count, error } = await supabase
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("kind", "outfit_generate")
    .gte("created_at", since.toISOString())
    .lte("id", upToId ?? Number.MAX_SAFE_INTEGER);
  if (error) throw error;
  return count ?? 0;
}
