import * as THREE from "three";
import { photoUrl } from "@/lib/garment-utils";
import { garmentMask, screenshotCrop } from "./garment-cutout";

/**
 * Trasforma la foto di un capo (di solito su sfondo uniforme) in una texture pronta per l'avatar:
 *  1. toglie le barre degli screenshot e scontorna il capo con un modello AI nel browser (garment-cutout.ts);
 *     se il modello non è disponibile, ripiega sul flood-fill dai bordi (buono solo su sfondo uniforme);
 *  2. ritaglia sul capo;
 *  3. "allarga" i colori del capo dove c'era lo sfondo (push-pull), per non avere aloni sui bordi della mesh;
 *  4. calcola il colore medio, usato per fianchi e retro del capo;
 *  5. salva il risultato accanto alla foto (/api/garments/wear): si fa una volta sola, poi si scarica già pronto.
 */

export type GarmentPhoto = {
  texture: THREE.Texture;
  /** Colore medio del capo (spazio lineare). */
  average: THREE.Color;
  /** Rapporto larghezza/altezza del capo ritagliato. */
  aspect: number;
  /** true se lo sfondo è stato rimosso (foto prodotto); false se la foto è stata usata intera. */
  cutout: boolean;
  /** Sagoma del capo, delle stesse dimensioni della texture (1 = capo). */
  mask: { data: Uint8Array; width: number; height: number };
};

const MAX_SIDE = 768;
const cache = new Map<string, Promise<GarmentPhoto>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Foto del capo non caricata"));
    img.src = url;
  });
}

function median(values: number[]) {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

/** Push-pull: riempie i pixel con peso 0 con la media pesata dei vicini a scale crescenti. */
function pushPull(rgb: Float32Array, w: Float32Array, width: number, height: number) {
  const levels: { c: Float32Array; w: Float32Array; W: number; H: number }[] = [{ c: rgb, w, W: width, H: height }];
  while (levels[levels.length - 1].W > 1 || levels[levels.length - 1].H > 1) {
    const p = levels[levels.length - 1];
    const W = Math.max(1, Math.ceil(p.W / 2));
    const H = Math.max(1, Math.ceil(p.H / 2));
    const c = new Float32Array(W * H * 3);
    const ww = new Float32Array(W * H);
    for (let y = 0; y < p.H; y++) {
      for (let x = 0; x < p.W; x++) {
        const i = y * p.W + x;
        const j = (y >> 1) * W + (x >> 1);
        ww[j] += p.w[i];
        c[j * 3] += p.c[i * 3];
        c[j * 3 + 1] += p.c[i * 3 + 1];
        c[j * 3 + 2] += p.c[i * 3 + 2];
      }
    }
    for (let j = 0; j < W * H; j++) {
      if (ww[j] > 1) {
        c[j * 3] /= ww[j];
        c[j * 3 + 1] /= ww[j];
        c[j * 3 + 2] /= ww[j];
        ww[j] = 1;
      }
    }
    levels.push({ c, w: ww, W, H });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const p = levels[l];
    const q = levels[l + 1];
    for (let y = 0; y < p.H; y++) {
      for (let x = 0; x < p.W; x++) {
        const i = y * p.W + x;
        const a = 1 - Math.min(1, p.w[i]);
        if (a <= 0) continue;
        const j = (y >> 1) * q.W + (x >> 1);
        p.c[i * 3] += a * q.c[j * 3];
        p.c[i * 3 + 1] += a * q.c[j * 3 + 1];
        p.c[i * 3 + 2] += a * q.c[j * 3 + 2];
        p.w[i] = 1;
      }
    }
  }
}

/** Scontorno di riserva: flood-fill dello sfondo dai bordi. Restituisce 1 dove il pixel è sfondo. */
function floodFillBackground(d: Uint8ClampedArray, W: number, H: number): Uint8Array {
  // colore dello sfondo: mediana dei bordi (2 px)
  const br: number[] = [], bg: number[] = [], bb: number[] = [];
  const sample = (x: number, y: number) => {
    const o = (y * W + x) * 4;
    br.push(d[o]); bg.push(d[o + 1]); bb.push(d[o + 2]);
  };
  for (let x = 0; x < W; x++) for (const y of [0, 1, H - 2, H - 1]) sample(x, y);
  for (let y = 2; y < H - 2; y++) for (const x of [0, 1, W - 2, W - 1]) sample(x, y);
  const back = [median(br), median(bg), median(bb)];
  const dist = (o: number) => Math.hypot(d[o] - back[0], d[o + 1] - back[1], d[o + 2] - back[2]);
  const borderDist: number[] = [];
  for (let i = 0; i < br.length; i++) borderDist.push(Math.hypot(br[i] - back[0], bg[i] - back[1], bb[i] - back[2]));
  borderDist.sort((a, b) => a - b);
  const tol = Math.max(18, borderDist[Math.floor(borderDist.length * 0.9)] * 1.6 + 10);

  // 2. flood-fill dello sfondo partendo dai bordi. Un pixel è sfondo se è vicino al colore dello sfondo
  //    oppure (sfumature, ombre morbide, vignettatura) se è quasi uguale al pixel di sfondo accanto.
  const isBack = new Uint8Array(W * H);
  const stack: number[] = [];
  const far = Math.max(tol * 2.2, 60);
  const step = (a: number, b: number) => Math.hypot(d[a] - d[b], d[a + 1] - d[b + 1], d[a + 2] - d[b + 2]);
  const push = (x: number, y: number, from: number) => {
    const i = y * W + x;
    if (isBack[i]) return;
    const dd = dist(i * 4);
    if (dd > far || (dd > tol && (from < 0 || step(i * 4, from * 4) > 9))) return;
    isBack[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < W; x++) { push(x, 0, -1); push(x, H - 1, -1); }
  for (let y = 0; y < H; y++) { push(0, y, -1); push(W - 1, y, -1); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % W, y = (i / W) | 0;
    if (x > 0) push(x - 1, y, i);
    if (x < W - 1) push(x + 1, y, i);
    if (y > 0) push(x, y - 1, i);
    if (y < H - 1) push(x, y + 1, i);
  }
  // erosione di 1 px: via l'alone antialiasing tra capo e sfondo
  const eroded = isBack.slice();
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!isBack[i] && (isBack[i - 1] || isBack[i + 1] || isBack[i - W] || isBack[i + W])) eroded[i] = 1;
    }
  }
  isBack.set(eroded);
  // "buchi" chiusi del colore dello sfondo (es. dentro la gruccia o tra le maniche): sfondo anche loro,
  // purché piccoli rispetto al capo (una t-shirt bianca su fondo bianco non deve sparire)
  {
    let garmentCount = 0;
    for (let i = 0; i < W * H; i++) if (!isBack[i]) garmentCount++;
    const seen = new Uint8Array(W * H);
    for (let s0 = 0; s0 < W * H; s0++) {
      if (isBack[s0] || seen[s0] || dist(s0 * 4) > tol) continue;
      const region: number[] = [];
      const q = [s0];
      seen[s0] = 1;
      while (q.length) {
        const i = q.pop()!;
        region.push(i);
        const x = i % W, y = (i / W) | 0;
        const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
        for (const j of nb) if (j >= 0 && !isBack[j] && !seen[j] && dist(j * 4) <= tol) { seen[j] = 1; q.push(j); }
      }
      if (region.length > 20 && region.length < garmentCount * 0.15) for (const i of region) isBack[i] = 1;
    }
  }
  return isBack;
}

async function process(url: string): Promise<Processed> {
  const img = await loadImage(url);
  // foto originale senza le eventuali barre nere di uno screenshot
  const original = document.createElement("canvas");
  original.width = img.naturalWidth;
  original.height = img.naturalHeight;
  const originalCtx = original.getContext("2d", { willReadFrequently: true });
  if (!originalCtx) throw new Error("Canvas non disponibile");
  originalCtx.drawImage(img, 0, 0);
  const crop = screenshotCrop(originalCtx.getImageData(0, 0, original.width, original.height).data, original.width, original.height);
  const k = Math.min(1, MAX_SIDE / Math.max(original.width, crop.height));
  const W = Math.max(8, Math.round(original.width * k));
  const H = Math.max(8, Math.round(crop.height * k));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas non disponibile");
  ctx.drawImage(original, 0, crop.top, original.width, crop.height, 0, 0, W, H);
  const src = ctx.getImageData(0, 0, W, H);
  const d = src.data;

  // 1. maschera capo/sfondo
  let isBack: Uint8Array;
  let ai = true;
  try {
    const alpha = await garmentMask(canvas, url.split("?")[0]);
    isBack = new Uint8Array(W * H);
    let kept = 0;
    for (let i = 0; i < W * H; i++) {
      if (alpha[i] < 128) isBack[i] = 1;
      else kept++;
    }
    if (kept < W * H * 0.04) throw new Error("Nessun capo riconosciuto");
  } catch (e) {
    console.warn("Scontorno AI non riuscito, uso quello semplice:", e);
    isBack = floodFillBackground(d, W, H);
    ai = false;
  }
  // isole minuscole (rumore JPEG, granelli nello sfondo): diventano sfondo; resta solo ciò che è "grande"
  const label = new Int32Array(W * H).fill(-1);
  const sizes: number[] = [];
  for (let s0 = 0; s0 < W * H; s0++) {
    if (isBack[s0] || label[s0] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    const q = [s0];
    label[s0] = id;
    while (q.length) {
      const i = q.pop()!;
      size++;
      const x = i % W, y = (i / W) | 0;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
      for (const j of nb) if (j >= 0 && !isBack[j] && label[j] < 0) { label[j] = id; q.push(j); }
    }
    sizes.push(size);
  }
  const biggest = Math.max(0, ...sizes);
  for (let i = 0; i < W * H; i++) if (label[i] >= 0 && sizes[label[i]] < biggest * 0.02) isBack[i] = 1;
  let count = 0;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (isBack[y * W + x]) continue;
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const coverage = count / (W * H);
  const cutout = coverage > 0.04 && coverage < 0.985;
  if (!cutout) {
    isBack.fill(0);
    x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1;
  }

  // 3. colore medio del capo + riempimento dei pixel di sfondo
  // fascia di 3 px vicino allo sfondo: non è affidabile (aloni, contorni), viene ricostruita dall'interno
  const band = new Uint8Array(W * H);
  {
    let frontier = isBack.slice();
    for (let it = 0; it < 3; it++) {
      const next = frontier.slice();
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (frontier[i]) continue;
          if ((x > 0 && frontier[i - 1]) || (x < W - 1 && frontier[i + 1]) || (y > 0 && frontier[i - W]) || (y < H - 1 && frontier[i + W])) { next[i] = 1; band[i] = 1; }
        }
      }
      frontier = next;
    }
  }
  const rgb = new Float32Array(W * H * 3);
  const w = new Float32Array(W * H);
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < W * H; i++) {
    if (isBack[i]) continue;
    // Il bordo del capo spesso è sporcato dallo sfondo: peso ridotto ai pixel di confine.
    const edge = band[i] === 1;
    const o = i * 4;
    w[i] = edge ? 0 : 1;
    rgb[i * 3] = d[o] * w[i];
    rgb[i * 3 + 1] = d[o + 1] * w[i];
    rgb[i * 3 + 2] = d[o + 2] * w[i];
    if (!edge) { sr += d[o]; sg += d[o + 1]; sb += d[o + 2]; n++; }
  }
  if (cutout) pushPull(rgb, w, W, H);
  else for (let i = 0; i < W * H; i++) { const o = i * 4; rgb[i * 3] = d[o]; rgb[i * 3 + 1] = d[o + 1]; rgb[i * 3 + 2] = d[o + 2]; }

  const pad = cutout ? 1 : 0;
  const cx0 = Math.max(0, x0 - pad), cy0 = Math.max(0, y0 - pad);
  const cw = Math.min(W, x1 + pad + 1) - cx0, ch = Math.min(H, y1 + pad + 1) - cy0;
  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  const octx = out.getContext("2d");
  if (!octx) throw new Error("Canvas non disponibile");
  const outData = octx.createImageData(cw, ch);
  const silhouette = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (y + cy0) * W + (x + cx0);
      const o = (y * cw + x) * 4;
      outData.data[o] = rgb[i * 3];
      outData.data[o + 1] = rgb[i * 3 + 1];
      outData.data[o + 2] = rgb[i * 3 + 2];
      outData.data[o + 3] = 255;
      silhouette[y * cw + x] = isBack[i] ? 0 : 1;
    }
  }
  octx.putImageData(outData, 0, 0);

  const average = new THREE.Color().setRGB(n ? sr / n / 255 : 0.5, n ? sg / n / 255 : 0.5, n ? sb / n / 255 : 0.5, THREE.SRGBColorSpace);
  const mask = { data: silhouette, width: cw, height: ch };
  return { photo: { texture: garmentTexture(out), average, aspect: cw / ch, cutout, mask }, canvas: out, ai };
}

type Processed = { photo: GarmentPhoto; canvas: HTMLCanvasElement; /** false = scontorno di riserva: non si salva */ ai: boolean };

function garmentTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/* Capo già pronto: un solo JPEG con i colori sopra e la sagoma sotto, separati da una fascia vuota
   (così la compressione non mescola le due parti). Cambiando il formato, alzare la versione "wear1" anche sul server. */
const GAP = 16;
const PHOTO_RE = /^\/photo\/([0-9a-f-]{36}\/[0-9a-f-]{36})\.(jpg|png|webp)(?:\?|$)/i;

async function loadSaved(url: string): Promise<GarmentPhoto | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  const image = await createImageBitmap(await response.blob());
  const width = image.width, height = (image.height - GAP) / 2;
  if (!Number.isInteger(height) || height < 8) return null;
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = image.height;
  const context = sheet.getContext("2d", { willReadFrequently: true });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const target = canvas.getContext("2d");
  if (!context || !target) return null;
  context.drawImage(image, 0, 0);
  target.drawImage(image, 0, 0);
  image.close();
  const colors = context.getImageData(0, 0, width, height).data;
  const shape = context.getImageData(0, height + GAP, width, height).data;
  const data = new Uint8Array(width * height);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i++) {
    if (shape[i * 4] < 128) continue;
    data[i] = 1;
    r += colors[i * 4]; g += colors[i * 4 + 1]; b += colors[i * 4 + 2]; n++;
  }
  if (!n) return null;
  const average = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
  return { texture: garmentTexture(canvas), average, aspect: width / height, cutout: n < data.length, mask: { data, width, height } };
}

async function save(path: string, { photo, canvas }: Processed) {
  const { data, width, height } = photo.mask;
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = height * 2 + GAP;
  const context = sheet.getContext("2d");
  if (!context) return;
  context.drawImage(canvas, 0, 0);
  const shape = context.createImageData(width, height);
  for (let i = 0; i < data.length; i++) {
    shape.data[i * 4] = shape.data[i * 4 + 1] = shape.data[i * 4 + 2] = data[i] ? 255 : 0;
    shape.data[i * 4 + 3] = 255;
  }
  context.putImageData(shape, 0, height + GAP);
  const blob = await new Promise<Blob | null>((resolve) => sheet.toBlob(resolve, "image/jpeg", 0.9));
  if (blob) await fetch(`/api/garments/wear?photo=${encodeURIComponent(path)}`, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob });
}

async function load(url: string): Promise<GarmentPhoto> {
  const own = url.match(PHOTO_RE);
  if (!own) return (await process(url)).photo;
  const saved = await loadSaved(`/photo/${own[1]}.wear1.jpg`).catch(() => null);
  if (saved) return saved;
  const path = `${own[1]}.${own[2]}`;
  const result = await process(photoUrl(path, 1600));
  if (result.ai) void save(path, result).catch(() => undefined); // si riproverà alla prossima visita
  return result.photo;
}

/** Elabora (una sola volta per URL) la foto di un capo. */
export function loadGarmentPhoto(url: string): Promise<GarmentPhoto> {
  // La stessa foto può avere misure diverse (?w=): la cache usa il percorso senza query string.
  const key = url.split("?")[0];
  let p = cache.get(key);
  if (!p) {
    p = load(url).catch((e) => {
      cache.delete(key);
      throw e;
    });
    cache.set(key, p);
  }
  return p;
}
