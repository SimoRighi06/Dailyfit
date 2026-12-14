import * as THREE from "three";

/** Texture generate al volo (nessun file da scaricare): trama dei tessuti, ciocche dei capelli, iride. */

type Fabric = "knit" | "denim" | "twill" | "leather" | "rib";
const normalCache = new Map<Fabric, THREE.Texture>();
let strandCache: THREE.Texture | null = null;

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas non disponibile");
  return { c, ctx };
}

/** Altezza → normal map (differenze finite, bordi che si ripetono). */
function heightToNormal(h: Float32Array, size: number, strength: number) {
  const { c, ctx } = canvas(size);
  const img = ctx.createImageData(size, size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      img.data[o] = ((-dx / l) * 0.5 + 0.5) * 255;
      img.data[o + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      img.data[o + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

function rand(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function fabricNormalMap(kind: Fabric): THREE.Texture {
  const hit = normalCache.get(kind);
  if (hit) return hit;
  const size = 128;
  const h = new Float32Array(size * size);
  const r = rand(kind.length * 977);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let val = 0;
      switch (kind) {
        case "knit": // maglia jersey: piccole "V" in colonne
          val = Math.abs(Math.sin(u * Math.PI * 32)) * 0.6 + Math.abs(Math.sin((v * 48 + Math.abs(Math.sin(u * Math.PI * 32)) * 0.5) * Math.PI)) * 0.4;
          break;
        case "rib": // costine verticali (felpe, calze)
          val = Math.pow(Math.abs(Math.sin(u * Math.PI * 20)), 0.6) + Math.sin(v * Math.PI * 64) * 0.1;
          break;
        case "denim": // diagonale 3/1
          val = Math.pow(0.5 + 0.5 * Math.sin((u * 40 + v * 40) * Math.PI), 2) + Math.sin(v * Math.PI * 128) * 0.15;
          break;
        case "twill":
          val = 0.5 + 0.5 * Math.sin((u * 28 + v * 28) * Math.PI);
          break;
        case "leather":
          val = 0;
          break;
      }
      h[y * size + x] = val + (r() - 0.5) * (kind === "leather" ? 0.5 : 0.25);
    }
  }
  const t = heightToNormal(h, size, kind === "leather" ? 0.8 : 1.6);
  normalCache.set(kind, t);
  return t;
}

/** Ciocche: righe verticali chiaro/scuro (usata come map in scala di grigi e come bump). */
export function hairStrandMap(): THREE.Texture {
  if (strandCache) return strandCache;
  const size = 256;
  const { c, ctx } = canvas(size);
  const img = ctx.createImageData(size, size);
  const r = rand(42);
  const cols = new Float32Array(size);
  for (let x = 0; x < size; x++) cols[x] = 0.62 + r() * 0.38;
  // leggera sfocatura orizzontale delle ciocche
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave = Math.sin((y / size) * Math.PI * 2 + x * 0.05) * 1.5;
      const xi = (x + Math.round(wave) + size) % size;
      const v = (cols[xi] * 0.7 + cols[(xi + 1) % size] * 0.3) * (0.92 + r() * 0.08);
      const o = (y * size + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.min(255, v * 255);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  strandCache = t;
  return t;
}

/**
 * Texture equirettangolare per la sfera dell'occhio: sclera, iride radiale, pupilla.
 * In SphereGeometry l'asse +z corrisponde a u = 0.25, v = 0.5.
 */
export function irisMap(hex: string): THREE.Texture {
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas non disponibile");
  ctx.fillStyle = "#ece6df";
  ctx.fillRect(0, 0, W, H);
  // venature leggere della sclera
  ctx.strokeStyle = "rgba(190,90,90,0.12)";
  ctx.lineWidth = 1;
  const r = rand(7);
  for (let k = 0; k < 18; k++) {
    ctx.beginPath();
    let x = r() * W, y = r() * H;
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 20; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const cx = W * 0.25, cy = H * 0.5;
  const rx = W * 0.062, ry = H * 0.124; // ≈ 22° di raggio angolare
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const base = new THREE.Color(hex);
  const css = (k: number) => `#${base.clone().multiplyScalar(k).getHexString()}`;
  const g = ctx.createRadialGradient(0, 0, 0.25, 0, 0, 1);
  g.addColorStop(0, css(0.55));
  g.addColorStop(0.45, css(1.15));
  g.addColorStop(0.85, css(0.85));
  g.addColorStop(1, css(0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  // fibre radiali dell'iride
  for (let k = 0; k < 90; k++) {
    const a = (k / 90) * Math.PI * 2;
    ctx.strokeStyle = r() > 0.5 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.14)";
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 0.3, Math.sin(a) * 0.3);
    ctx.lineTo(Math.cos(a) * 0.95, Math.sin(a) * 0.95);
    ctx.stroke();
  }
  ctx.fillStyle = "#0a0807";
  ctx.beginPath();
  ctx.arc(0, 0, 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
