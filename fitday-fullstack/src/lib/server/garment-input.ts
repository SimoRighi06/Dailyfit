import type { SupabaseClient } from "@supabase/supabase-js";
import { GARMENT_BUCKET } from "@/lib/garment-utils";
import { PayloadError, UUID_RE } from "@/lib/server/api";
import { preparePhoto, saveCard } from "@/lib/server/photo";
import { GARMENT_CATEGORIES, GARMENT_FITS, LAUNDRY_STATUSES } from "@/types/wardrobe";

const MAX_PHOTO = 5 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const clean = (v: unknown) => String(v ?? "").trim();

export { UUID_RE };
const HEX_RE = /^#[0-9a-f]{6}$/i;
const PHOTO_PATH_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i;
/** Limiti di dimensione della richiesta: JSON piccolo, multipart = foto (5 MB) + campi. */
const MAX_JSON_BYTES = 32 * 1024;
const MAX_MULTIPART_BYTES = MAX_PHOTO + 256 * 1024;


/** Capo già scontornato per l'avatar, salvato accanto alla foto: `<uid>/<uuid>.wear1.jpg` (vedi garment-photo.ts). */
export const wearPath = (photoPath: string) => photoPath.replace(/\.(jpg|png|webp)$/i, ".wear1.jpg");

/** Percorso foto generato dal server per questo utente: `<uid>/<uuid>.<ext>`. */
export function isOwnPhotoPath(path: string, userId: string) {
  return PHOTO_PATH_RE.test(path) && path.startsWith(`${userId}/`);
}

function declaredLength(request: Request) {
  const value = Number(request.headers.get("content-length"));
  return Number.isFinite(value) ? value : 0;
}

export async function readPayload(request: Request) {
  const ct = request.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    if (declaredLength(request) > MAX_MULTIPART_BYTES) throw new PayloadError("Foto troppo grande (max 5 MB).", 413);
    const fd = await request.formData().catch(() => { throw new PayloadError("Richiesta non valida."); });
    const photo = fd.get("photo");
    const fields: Record<string, unknown> = {};
    for (const [k, v] of fd.entries()) if (k !== "photo") fields[k] = v;
    return { fields, photo: photo instanceof File && photo.size > 0 ? photo : null };
  }
  if (declaredLength(request) > MAX_JSON_BYTES) throw new PayloadError("Richiesta non valida.", 413);
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) throw new PayloadError("Richiesta non valida.", 413);
  let fields: unknown;
  try { fields = JSON.parse(text); } catch { throw new PayloadError("Richiesta non valida."); }
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw new PayloadError("Richiesta non valida.");
  return { fields: fields as Record<string, unknown>, photo: null };
}

/** Validates garment fields. With partial=true only the fields present are checked (PATCH). */
export function validateGarment(fields: Record<string, unknown>, partial = false) {
  const out: Record<string, unknown> = {};
  const str = (k: string) => (fields[k] !== undefined ? clean(fields[k]).slice(0, 200) : undefined);
  if (!partial || fields.name !== undefined) { const v = str("name"); if (!v) return { error: "Il nome è obbligatorio." }; out.name = v; }
  if (!partial || fields.category !== undefined) { const v = str("category"); if (!v || !GARMENT_CATEGORIES.includes(v as (typeof GARMENT_CATEGORIES)[number])) return { error: "Categoria non valida." }; out.category = v; }
  if (!partial || fields.color !== undefined) { const v = str("color"); if (!v) return { error: "Il colore è obbligatorio." }; out.color = v; }
  for (const k of ["brand", "notes"] as const) { const v = str(k); if (v !== undefined) out[k] = v === "" ? null : v; }
  // Solo colori #rrggbb: il valore finisce negli stili inline, niente CSS arbitrario.
  // Un valore non valido viene ignorato (il colore si ricava dal nome), come prima per i campi vuoti.
  { const v = str("color_hex"); if (v !== undefined) out.color_hex = HEX_RE.test(v) ? v.toLowerCase() : null; }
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
  // Il tipo MIME lo dichiara il browser: si controlla anche la firma reale del file.
  const bytes = Buffer.from(await photo.arrayBuffer());
  if (sniffImage(bytes.subarray(0, 12)) !== ext) return { error: "Formato non supportato: usa JPG, PNG o WebP." };
  // Le misure si preparano qui, una volta sola: poi /photo consegna file già pronti a ogni dispositivo.
  const ready = await preparePhoto(bytes).catch(() => null);
  if (!ready) return { error: "Formato non supportato: usa JPG, PNG o WebP." };
  const path = `${userId}/${crypto.randomUUID()}.webp`;
  const [{ error }] = await Promise.all([
    supabase.storage.from(GARMENT_BUCKET).upload(path, ready.full, { contentType: "image/webp", cacheControl: "31536000", upsert: false }),
    saveCard(supabase, path, ready.card),
  ]);
  if (error) { console.error("[garments upload]", error.message); return { error: "Caricamento della foto non riuscito." }; }
  return { path };
}

export function sniffImage(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}
