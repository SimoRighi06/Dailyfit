import { NextResponse } from "next/server";
import { GARMENT_BUCKET } from "@/lib/garment-utils";
import { apiError, requireUser, serverError } from "@/lib/server/api";
import { isOwnPhotoPath, sniffImage, wearPath } from "@/lib/server/garment-input";

const MAX_BYTES = 1024 * 1024;

/** Salva il capo scontornato dal browser: gli altri dispositivi e le visite successive non rifanno il lavoro. */
export async function PUT(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;
    const path = new URL(request.url).searchParams.get("photo") ?? "";
    if (!isOwnPhotoPath(path, user.id)) return apiError("Richiesta non valida.");
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return apiError("Richiesta non valida.", 413);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_BYTES || sniffImage(bytes) !== "jpg") return apiError("Richiesta non valida.");

    const { data: garment, error } = await supabase.from("garments").select("id").eq("user_id", user.id).eq("image_path", path).limit(1).maybeSingle();
    if (error) return serverError("PUT wear garment", error);
    if (!garment) return apiError("Capo non trovato.", 404);

    const { error: uploadError } = await supabase.storage.from(GARMENT_BUCKET)
      .upload(wearPath(path), bytes, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
    // Due dispositivi insieme: vince il primo, il risultato è lo stesso.
    if (uploadError && !/exist|duplicate/i.test(uploadError.message)) return serverError("PUT wear upload", uploadError);
    return NextResponse.json({ ok: true });
  } catch (error) { return serverError("PUT wear", error); }
}
