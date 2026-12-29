import { NextResponse } from "next/server";
import { generateText } from "ai";
import { sanitizeAvatarConfig, type AvatarConfig } from "@/lib/avatar-config";
import { GARMENT_BUCKET } from "@/lib/garment-utils";
import { apiError, requireUser, serverError, UUID_RE } from "@/lib/server/api";
import { getUserPlan } from "@/lib/server/billing";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * POST → "foto realistica" del look: l'AI riceve la vista 3D dell'avatar + le foto dei capi
 * e restituisce un'immagine fotografica della stessa persona vestita con quei capi.
 *
 * Riservato a Daily Fit Pro (ogni immagine ha un costo). Opzionale: serve AI_GATEWAY_API_KEY (Vercel AI Gateway). Modello: AI_IMAGE_MODEL
 * (predefinito google/gemini-2.5-flash-image). Limite giornaliero per utente: AVATAR_PHOTO_DAILY_LIMIT (20).
 */

const MAX_RENDER_BYTES = 4 * 1024 * 1024;
const MAX_GARMENT_BYTES = 5 * 1024 * 1024;
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

// In memoria, per istanza: frena l'uso eccessivo (i costi sono per immagine). Per un limite rigoroso serve una tabella.
const usage = new Map<string, { day: string; count: number }>();

function underLimit(userId: string) {
  const limit = Math.max(1, Number(process.env.AVATAR_PHOTO_DAILY_LIMIT ?? 20));
  const day = new Date().toISOString().slice(0, 10);
  const u = usage.get(userId);
  if (!u || u.day !== day) {
    if (usage.size > 5000) usage.clear();
    usage.set(userId, { day, count: 1 });
    return true;
  }
  if (u.count >= limit) return false;
  u.count += 1;
  return true;
}

function describePerson(c: AvatarConfig) {
  const m = c.heightCm / 100;
  const bmi = c.weightKg / (m * m);
  const build = bmi < 18.5 ? "slim" : bmi < 25 ? "average build" : bmi < 30 ? "stocky build" : "heavy build";
  const hair = c.hairStyle === "bald" ? "shaved head" : `${c.hairStyle} hair, colour ${c.hairColor}`;
  const beard = c.sex === "male" && c.beard !== "none" ? `, ${c.beard === "full" ? "full beard" : "light stubble"}` : "";
  return `an adult ${c.sex === "female" ? "woman" : "man"}, ${c.heightCm} cm tall, ${build}, skin tone ${c.skin}, ${hair}, eye colour ${c.eyeColor}${beard}`;
}

export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if (auth.response) return auth.response;
    const { supabase, user } = auth;

    const { plan } = await getUserPlan(supabase, user.id);
    if (plan !== "pro") {
      return NextResponse.json({ error: "Funzione inclusa in Daily Fit Pro.", code: "pro_required", upgrade: true }, { status: 402 });
    }

    if (!process.env.AI_GATEWAY_API_KEY) {
      return NextResponse.json({ error: "Funzione non attiva.", code: "not_configured" }, { status: 503 });
    }

    const body = (await request.json().catch(() => null)) as { image?: unknown; garment_ids?: unknown; config?: unknown } | null;
    const match = typeof body?.image === "string" ? DATA_URL.exec(body.image) : null;
    if (!match) return apiError("Immagine non valida.");
    const render = Buffer.from(match[2], "base64");
    if (render.byteLength === 0 || render.byteLength > MAX_RENDER_BYTES) return apiError("Immagine non valida.");

    const ids = Array.isArray(body?.garment_ids) ? [...new Set(body.garment_ids.map(String))] : [];
    if (ids.length === 0 || ids.length > 5 || !ids.every((id) => UUID_RE.test(id))) return apiError("Capi non validi.");

    const { data: garments, error } = await supabase
      .from("garments")
      .select("id, name, category, brand, color, fit, image_path")
      .eq("user_id", user.id)
      .in("id", ids);
    if (error) return serverError("POST avatar render garments", error);
    if (!garments || garments.length !== ids.length) return apiError("Alcuni capi non esistono più nel guardaroba.");

    if (!underLimit(user.id)) {
      return NextResponse.json({ error: "Limite giornaliero raggiunto.", code: "limit" }, { status: 429 });
    }

    // Foto dei capi: si scaricano lato server dal bucket privato (mai URL esterni forniti dal client).
    const photos: { label: string; bytes: Uint8Array; mediaType: string }[] = [];
    for (const g of garments) {
      if (!g.image_path) continue;
      const { data: blob } = await supabase.storage.from(GARMENT_BUCKET).download(g.image_path);
      if (!blob || blob.size > MAX_GARMENT_BYTES) continue;
      photos.push({
        label: `${g.name} (${g.category}${g.brand ? `, ${g.brand}` : ""}, ${g.color}, fit ${g.fit})`,
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mediaType: blob.type || "image/jpeg",
      });
    }
    const withoutPhoto = garments.filter((g) => !g.image_path).map((g) => `${g.name} (${g.category}, ${g.color})`);
    const config = sanitizeAvatarConfig(body?.config);

    const prompt = [
      "Create one photorealistic full-body fashion photograph.",
      `The first image is a 3D render of the person: ${describePerson(config)}. Keep the same body proportions, skin tone, hair, face shape, pose and camera angle.`,
      photos.length
        ? `Dress the person in exactly these garments, shown in the following product photos in this order: ${photos.map((p, i) => `${i + 1}) ${p.label}`).join("; ")}. Reproduce colours, prints, logos and fit faithfully.`
        : "",
      withoutPhoto.length ? `Also wearing (no photo available): ${withoutPhoto.join("; ")}.` : "",
      "Do not add other garments, bags, jewellery or text. Plain light-grey studio background, soft natural light, 50mm lens, sharp focus, realistic fabric folds.",
    ].filter(Boolean).join("\n");

    const result = await generateText({
      model: process.env.AI_IMAGE_MODEL || "google/gemini-2.5-flash-image",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image", image: new Uint8Array(render), mediaType: `image/${match[1]}` },
            ...photos.map((p) => ({ type: "image" as const, image: p.bytes, mediaType: p.mediaType })),
          ],
        },
      ],
      providerOptions: { google: { responseModalities: ["TEXT", "IMAGE"] } },
      abortSignal: AbortSignal.timeout(55_000),
    });

    const file = result.files.find((f) => f.mediaType.startsWith("image/"));
    if (!file) return NextResponse.json({ error: "Nessuna immagine generata.", code: "failed" }, { status: 502 });
    return NextResponse.json({ image: `data:${file.mediaType};base64,${file.base64}` });
  } catch (e) {
    return serverError("POST avatar render", e);
  }
}
