import sharp from "sharp";
import { GARMENT_BUCKET, PHOTO_SIZES } from "@/lib/garment-utils";
import { requireUser, serverError } from "@/lib/server/api";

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

    const { data, error } = await auth.supabase.storage.from(GARMENT_BUCKET).download(`${owner}/${file}`);
    if (error || !data) return missing();
    const headers = { "Cache-Control": "private, max-age=31536000, immutable" };
    if (file.endsWith(".wear1.jpg")) return new Response(data.stream(), { headers: { ...headers, "Content-Type": "image/jpeg" } });

    const asked = Number(new URL(request.url).searchParams.get("w"));
    const size = PHOTO_SIZES.find((s) => s === asked) ?? PHOTO_SIZES[0];
    const small = await sharp(Buffer.from(await data.arrayBuffer()))
      .rotate() // orientamento della fotocamera
      .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    return new Response(new Uint8Array(small), { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch (error) { return serverError("GET photo", error); }
}
