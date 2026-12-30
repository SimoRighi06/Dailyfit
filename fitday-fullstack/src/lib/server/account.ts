import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GARMENT_BUCKET } from "@/lib/garment-utils";

/** Archivi con una cartella per utente: `<uid>/<file>`. Le tabelle si svuotano da sole con l'utente, i file no. */
const USER_BUCKETS = [GARMENT_BUCKET, "avatars"];
const PAGE = 1000; // massimo accettato da Storage per elenco ed eliminazione

async function emptyFolder(supabase: SupabaseClient, bucket: string, userId: string) {
  const store = supabase.storage.from(bucket);
  let previous = "";
  for (;;) {
    const { data, error } = await store.list(userId, { limit: PAGE });
    if (error) throw error;
    if (data.length === 0) return;
    // Stesso elenco di prima: Storage non sta eliminando. Meglio un errore che un ciclo infinito.
    if (data[0].name === previous) throw new Error(`file non eliminati in ${bucket}`);
    previous = data[0].name;
    const { error: removeError } = await store.remove(data.map((file) => `${userId}/${file.name}`));
    if (removeError) throw removeError;
  }
}

/** Elimina ogni file dell'utente: foto dei capi (anche eliminati), versioni ridotte, ritagli e modello 3D. */
export async function deleteUserFiles(supabase: SupabaseClient, userId: string) {
  await Promise.all(USER_BUCKETS.map((bucket) => emptyFolder(supabase, bucket, userId)));
}
