import type { Garment, LaundryStatus, Outfit } from "@/types/wardrobe";

export const GARMENT_BUCKET = "garments";

/** Lato massimo delle versioni ridotte servite da /photo: schede e scontorno. */
export const PHOTO_SIZES = [800, 1600] as const;
export const photoUrl = (path: string, size: (typeof PHOTO_SIZES)[number] = 800) => `/photo/${path}?w=${size}`;

/** The bucket is private: photos are only reachable by their owner, through the URL the API attaches as image_url. */
export function garmentImageUrl(g?: Pick<Garment, "image_url"> | null): string | null {
  return g?.image_url ?? null;
}

export function colorHex(color?: string | null): string {
  if (!color) return "#8f8f8f";
  // Solo esadecimali validi finiscono negli stili inline; il resto passa dalla tabella dei nomi.
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) return color;
  const map: Record<string, string> = {
    black: "#101010", white: "#f4f4f2", grey: "#8a8a8a", gray: "#8a8a8a",
    navy: "#1e2a44", blue: "#4a6fa5", beige: "#c9b896", cream: "#e8e0cc",
    brown: "#6b4a33", green: "#4d5f4b", olive: "#55603f", volt: "#d8ff00",
    burgundy: "#5e2b3a", red: "#a33b34",
  };
  return map[color.toLowerCase()] ?? "#8f8f8f";
}

export function categoryInitials(cat: string): string {
  const map: Record<string, string> = { tshirt: "TS", hoodie: "HD", crewneck: "CR", jeans: "JN", trousers: "TR", socks: "SK", shoes: "SH", other: "OT" };
  return map[cat] ?? cat.slice(0, 2).toUpperCase();
}

export const LAUNDRY_META: Record<LaundryStatus, { it: string; en: string; pill: string }> = {
  clean:   { it: "PRONTO",        en: "READY",   pill: "pill-green" },
  dirty:   { it: "DA LAVARE",     en: "DIRTY",   pill: "pill-red" },
  washing: { it: "IN LAVATRICE",  en: "WASHING", pill: "pill-blue" },
  drying:  { it: "IN ASCIUGATURA",en: "DRYING",  pill: "pill-amber" },
};

export type ApiJsonPayload = {
  garment?: Garment;
  garments?: Garment[];
  outfit?: Outfit;
  outfits?: Outfit[];
  error?: string;
  missing?: string[];
  source?: "ai" | "rules";
  /** true quando il limite raggiunto si supera passando a Pro. */
  upgrade?: boolean;
};

export async function safeJson(res: Response): Promise<ApiJsonPayload | null> {
  const text = await res.text();
  try { return JSON.parse(text) as ApiJsonPayload; }
  catch { console.error("⚠️ Risposta non-JSON →", res.status, text.slice(0, 300)); return null; }
}