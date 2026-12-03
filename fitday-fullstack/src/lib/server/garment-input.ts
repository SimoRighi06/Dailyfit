import type { SupabaseClient } from "@supabase/supabase-js";
import { GARMENT_BUCKET } from "@/lib/garment-utils";
import { GARMENT_CATEGORIES, GARMENT_FITS, LAUNDRY_STATUSES } from "@/types/wardrobe";

const MAX_PHOTO = 5 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const clean = (v: unknown) => String(v ?? "").trim();

export async function readPayload(request: Request) {
  const ct = request.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    const fd = await request.formData();
    const photo = fd.get("photo");
    const fields: Record<string, unknown> = {};
    for (const [k, v] of fd.entries()) if (k !== "photo") fields[k] = v;
    return { fields, photo: photo instanceof File && photo.size > 0 ? photo : null };
  }
  return { fields: (await request.json()) as Record<string, unknown>, photo: null };
}

/** Validates garment fields. With partial=true only the fields present are checked (PATCH). */
export function validateGarment(fields: Record<string, unknown>, partial = false) {
  const out: Record<string, unknown> = {};
  const str = (k: string) => (fields[k] !== undefined ? clean(fields[k]).slice(0, 200) : undefined);
  if (!partial || fields.name !== undefined) { const v = str("name"); if (!v) return { error: "Il nome è obbligatorio." }; out.name = v; }
  if (!partial || fields.category !== undefined) { const v = str("category"); if (!v || !GARMENT_CATEGORIES.includes(v as (typeof GARMENT_CATEGORIES)[number])) return { error: "Categoria non valida." }; out.category = v; }
  if (!partial || fields.color !== undefined) { const v = str("color"); if (!v) return { error: "Il colore è obbligatorio." }; out.color = v; }
  for (const k of ["brand", "color_hex", "notes"] as const) { const v = str(k); if (v !== undefined) out[k] = v === "" ? null : v; }
  if (fields.fit !== undefined) { const v = str("fit"); if (!v || !GARMENT_FITS.includes(v as (typeof GARMENT_FITS)[number])) return { error: "Fit non valido." }; out.fit = v; }
  else if (!partial) out.fit = "regular";
  if (fields.laundry_status !== undefined) { const v = str("laundry_status"); if (!v || !LAUNDRY_STATUSES.includes(v as (typeof LAUNDRY_STATUSES)[number])) return { error: "Stato non valido." }; out.laundry_status = v; }
  else if (!partial) out.laundry_status = "clean";
  return { data: out };
}

export async function uploadPhoto(supabase: SupabaseClient, userId: string, photo: File) {
  if (photo.size > MAX_PHOTO) return { error: "Foto troppo grande (max 5 MB)." };
  const ext = ALLOWED_TYPES[photo.type];
  if (!ext) return { error: "Formato non supportato: usa JPG, PNG o WebP." };
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(GARMENT_BUCKET).upload(path, photo, { contentType: photo.type, upsert: false });
  if (error) { console.error("[garments upload]", error.message); return { error: "Caricamento della foto non riuscito." }; }
  return { path };
}
