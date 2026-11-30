import * as THREE from "three";

export interface GarmentAsset {
  color: string;
  texture: THREE.CanvasTexture | null;
}

const cache = new Map<string, Promise<GarmentAsset>>();
const SIZE = 512;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:/i.test(url)) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Immagine non caricata: ${url}`));
    img.src = url;
  });
}

function toHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

async function process(url: string, fallback: string): Promise<GarmentAsset> {
  const img = await loadImage(url);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { color: fallback, texture: null };

  const scale = Math.min(SIZE / img.width, SIZE / img.height) * 0.94;
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.drawImage(img, (SIZE - w) / 2, (SIZE - h) / 2, w, h);

  let data: ImageData;
  try {
    data = ctx.getImageData(0, 0, SIZE, SIZE);
  } catch {
    return { color: fallback, texture: null };
  }

  const px = data.data;
  const original = new Uint8ClampedArray(px);

  /* colore di sfondo dai bordi */
  const spots = [
    [3, 3], [SIZE - 4, 3], [3, SIZE - 4], [SIZE - 4, SIZE - 4],
    [SIZE >> 1, 3], [SIZE >> 1, SIZE - 4], [3, SIZE >> 1], [SIZE - 4, SIZE >> 1],
  ];
  let br = 0, bg = 0, bb = 0, ba = 0;
  spots.forEach(([x, y]) => {
    const i = (y * SIZE + x) * 4;
    br += px[i]; bg += px[i + 1]; bb += px[i + 2]; ba += px[i + 3];
  });
  br /= spots.length; bg /= spots.length; bb /= spots.length; ba /= spots.length;

  /* rimozione sfondo soft (solo se lo sfondo è opaco) */
  let removed = 0;
  let opaque = 0;
  if (ba > 160) {
    for (let i = 0; i < px.length; i += 4) {
      if (original[i + 3] < 40) continue;
      opaque++;
      const d = Math.max(
        Math.abs(px[i] - br),
        Math.abs(px[i + 1] - bg),
        Math.abs(px[i + 2] - bb),
      );
      const keep = Math.max(0, Math.min(1, (d - 24) / 34));
      px[i + 3] = Math.round(original[i + 3] * keep);
      if (keep < 0.4) removed++;
    }
    /* capo bianco su fondo bianco: non cancellare il capo */
    if (opaque > 0 && removed / opaque > 0.62) {
      px.set(original);
    }
  }

  /* colore dominante (moda quantizzata) */
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 120) continue;
    const key = ((px[i] >> 5) << 10) | ((px[i + 1] >> 5) << 5) | (px[i + 2] >> 5);
    const b = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    b.r += px[i]; b.g += px[i + 1]; b.b += px[i + 2]; b.n++;
    buckets.set(key, b);
  }
  let best: { r: number; g: number; b: number; n: number } | null = null;
  buckets.forEach((b) => {
    if (!best || b.n > best.n) best = b;
  });
  const winner = best as { r: number; g: number; b: number; n: number } | null;
  const color = winner && winner.n > 40 ? toHex(winner.r / winner.n, winner.g / winner.n, winner.b / winner.n) : fallback;

  ctx.putImageData(data, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return { color, texture };
}

export function getGarmentAsset(url: string, fallback: string): Promise<GarmentAsset> {
  let pending = cache.get(url);
  if (!pending) {
    pending = process(url, fallback).catch(() => ({ color: fallback, texture: null }));
    cache.set(url, pending);
  }
  return pending;
}

/* upload → dataURL ridimensionata (persistibile in localStorage) */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 640;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Canvas non disponibile"));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.86));
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("File immagine non valido"));
    };
    img.src = objectUrl;
  });
}