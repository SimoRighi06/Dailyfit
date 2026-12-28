import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { GARMENT_BUCKET, PHOTO_SIZES } from "@/lib/garment-utils";

const [CARD_SIDE, FULL_SIDE] = PHOTO_SIZES;
const LIGHT_ENOUGH = 400 * 1024;

/** Versione piccola per schede ed elenchi, salvata accanto alla foto: `<uid>/<uuid>.card1.webp`. Cambiando misura o qualità, alzare il numero. */
export const cardPath = (photoPath: string) => photoPath.replace(/\.(jpg|png|webp)$/i, ".card1.webp");

/** Raddrizza la foto, la riduce al lato massimo indicato e toglie i metadati (posizione GPS compresa). */
export const resizePhoto = (bytes: Buffer, side: number) =>
  sharp(bytes)
    .rotate() // orientamento della fotocamera
    .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

/** Foto da conservare e versione per le schede. Lancia un errore se il file non è un'immagine leggibile. */
export async function preparePhoto(bytes: Buffer) {
  const { format, width = 0, height = 0, exif } = await sharp(bytes).metadata();
  // Il browser di solito la manda già ridotta: ricomprimerla toglierebbe solo qualità.
  const asIs = format === "webp" && !exif && Math.max(width, height) <= FULL_SIDE && bytes.length <= LIGHT_ENOUGH;
  const [full, card] = await Promise.all([asIs ? bytes : resizePhoto(bytes, FULL_SIDE), resizePhoto(bytes, CARD_SIDE)]);
  return { full, card };
}

/** Salva la versione per le schede. Se fallisce non è grave: /photo la ricrea alla prima richiesta. */
export async function saveCard(supabase: SupabaseClient, photoPath: string, card: Buffer) {
  const { error } = await supabase.storage.from(GARMENT_BUCKET)
    .upload(cardPath(photoPath), card, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
  // Due dispositivi insieme: vince il primo, il risultato è lo stesso.
  if (error && !/exist|duplicate/i.test(error.message)) console.error("[photo card]", error.message);
}
