/**
 * Scontorno dei capi nel browser (la foto non lascia il dispositivo):
 *  - ritaglio delle barre nere degli screenshot del telefono;
 *  - maschera capo/sfondo con un modello AI (cutout.worker.ts), tenuta in cache sul dispositivo.
 */
import { CUTOUT_CACHE } from "@/lib/avatar/cutout-cache";

const SIZE = 320; // lato di ingresso del modello (uguale a CUTOUT_SIZE nel worker)
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const TIMEOUT_MS = 60_000;

/**
 * Se la foto è uno screenshot (fasce nere sopra e sotto), restituisce le righe della foto vera.
 * Uno sfondo interamente scuro non viene toccato: non ha un blocco chiaro tra due fasce.
 */
export function screenshotCrop(data: Uint8ClampedArray, W: number, H: number): { top: number; height: number } {
  const full = { top: 0, height: H };
  if (W < 64 || H < 64) return full;
  const columns = [2, 6, 12, 20, W - 21, W - 13, W - 7, W - 3];
  const lit = (y: number) => {
    let n = 0;
    for (const x of columns) {
      const o = (y * W + x) * 4;
      if (data[o] + data[o + 1] + data[o + 2] > 60) n++;
    }
    return n >= 3;
  };
  if (lit(0) || lit(H - 1)) return full;
  let start = -1, from = 0, to = 0;
  for (let y = 0; y <= H; y++) {
    const on = y < H && lit(y);
    if (on && start < 0) start = y;
    if (!on && start >= 0) {
      if (y - start > to - from) { from = start; to = y; }
      start = -1;
    }
  }
  const height = to - from;
  if (height < H * 0.3 || height > H * 0.92) return full;
  const inset = Math.ceil(H * 0.002); // via le righe sfumate sul confine
  return { top: from + inset, height: height - inset * 2 };
}

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (mask: Uint8Array) => void; reject: (e: Error) => void }>();

function stopWorker(reason: string) {
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.reject(new Error(reason));
  pending.clear();
}

function infer(input: Float32Array): Promise<Uint8Array> {
  if (!worker) {
    worker = new Worker(new URL("./cutout.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ id: number; mask?: Uint8Array; error?: string }>) => {
      const { id, mask, error } = event.data;
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (mask) p.resolve(mask);
      else p.reject(new Error(error ?? "Scontorno fallito"));
    };
    worker.onerror = () => stopWorker("Worker dello scontorno non avviato");
  }
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => stopWorker("Scontorno troppo lento"), TIMEOUT_MS);
    pending.set(id, {
      resolve: (m) => { clearTimeout(timer); resolve(m); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
    worker!.postMessage({ id, input }, [input.buffer]);
  });
}

/** Maschera 320×320 della foto, adattata al lato lungo e allineata in alto a sinistra. */
async function computeMask(photo: HTMLCanvasElement, w: number, h: number): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas non disponibile");
  ctx.drawImage(photo, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const input = new Float32Array(3 * SIZE * SIZE);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) input[c * SIZE * SIZE + y * SIZE + x] = (d[(y * w + x) * 4 + c] / 255 - MEAN[c]) / STD[c];
    }
  }
  return infer(input);
}

/** Opacità del capo (0–255) per ogni pixel di `photo`. `key` identifica la foto per la cache locale. */
export async function garmentMask(photo: HTMLCanvasElement, key: string): Promise<Uint8ClampedArray> {
  const W = photo.width, H = photo.height;
  const scale = SIZE / Math.max(W, H);
  const w = Math.max(1, Math.round(W * scale));
  const h = Math.max(1, Math.round(H * scale));

  const url = `/cutout-mask?photo=${encodeURIComponent(key)}&size=${w}x${h}`;
  const cache = await globalThis.caches?.open(CUTOUT_CACHE).catch(() => undefined);
  const hit = await cache?.match(url);
  const stored = hit ? new Uint8Array(await hit.arrayBuffer()) : null;
  const mask = stored && stored.length === SIZE * SIZE ? stored : await computeMask(photo, w, h);
  if (mask !== stored) await cache?.put(url, new Response(new Uint8Array(mask))).catch(() => undefined); // quota piena: si ricalcola

  // riporta la maschera alle dimensioni della foto (l'interpolazione del canvas ammorbidisce il bordo)
  const small = document.createElement("canvas");
  small.width = w;
  small.height = h;
  const sctx = small.getContext("2d");
  const big = document.createElement("canvas");
  big.width = W;
  big.height = H;
  const bctx = big.getContext("2d", { willReadFrequently: true });
  if (!sctx || !bctx) throw new Error("Canvas non disponibile");
  const image = sctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      image.data[o] = mask[y * SIZE + x];
      image.data[o + 3] = 255;
    }
  }
  sctx.putImageData(image, 0, 0);
  bctx.drawImage(small, 0, 0, W, H);
  const d = bctx.getImageData(0, 0, W, H).data;
  const out = new Uint8ClampedArray(W * H);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
  return out;
}
