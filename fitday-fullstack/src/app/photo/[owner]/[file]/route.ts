import { after } from "next/server";
import { StorageApiError } from "@supabase/supabase-js";
import { GARMENT_BUCKET, PHOTO_SIZES } from "@/lib/garment-utils";
import { requireUser, serverError } from "@/lib/server/api";
import { cardPath, resizePhoto, saveCard } from "@/lib/server/photo";

const FILE_RE = /^[0-9a-f-]{36}(\.wear1\.jpg|\.jpg|\.png|\.webp)$/i;
const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * Foto di un capo, solo per il proprietario, ridotta alla misura richiesta. L'originale nello storage non cambia.
 * Il contenuto di un percorso non cambia mai (ogni foto nuova ha un nome nuovo): il browser può tenerla a lungo.
 */
export async function GET(request: Request, { params }: { params: Promise<{ owner: string; file: string }> }) {
  try {
    const { owner, file } = await params;
    if (!FILE_RE.test(file)) return missing();
    const auth = await requireUser();
    if (auth.response) return auth.response;
    if (owner !== auth.user.id) return missing();

    const { supabase } = auth;
    const path = `${owner}/${file}`;
    const wear = file.endsWith(".wear1.jpg");
    const asked = Number(new URL(request.url).searchParams.get("w"));
    const size = PHOTO_SIZES.find((s) => s === asked) ?? PHOTO_SIZES[0];
    const headers = { "Cache-Control": "private, max-age=31536000, immutable" };
    const bucket = supabase.storage.from(GARMENT_BUCKET);

    // Schede: la versione piccola è già pronta, niente originale da scaricare e ridurre.
    const wantsCard = !wear && size === PHOTO_SIZES[0];
    if (wantsCard) {
      const { data: card } = await bucket.download(cardPath(path));
      if (card) return new Response(card.stream(), { headers: { ...headers, "Content-Type": "image/webp" } });
    }

    let { data, error } = await bucket.download(path);
    // Un intoppo di rete non vuol dire che la foto non esiste: si riprova una volta e, se serve, lo si dice.
    if (error && !(error instanceof StorageApiError)) ({ data, error } = await bucket.download(path));
    if (error && (!(error instanceof StorageApiError) || error.status >= 500)) return serverError("GET photo storage", error);
    if (!data) return missing();
    if (wear) return new Response(data.stream(), { headers: { ...headers, "Content-Type": "image/jpeg" } });

    const small = await resizePhoto(Buffer.from(await data.arrayBuffer()), size);
    // Foto caricate prima di questa versione: la riduzione si salva ora e non si rifà più.
    if (wantsCard) after(() => saveCard(supabase, path, small));
    return new Response(new Uint8Array(small), { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch (error) { return serverError("GET photo", error); }
}
