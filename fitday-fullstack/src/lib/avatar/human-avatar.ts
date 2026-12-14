import * as THREE from "three";
import type { AvatarConfig, FaceShape } from "@/lib/avatar-config";
import type { HumanData } from "./human-data";
import { loadGarmentPhoto, type GarmentPhoto } from "./garment-photo";
import { fabricNormalMap, hairStrandMap, irisMap } from "./procedural-textures";

/**
 * Avatar umano parametrico in three.js puro (nessuna dipendenza da React).
 *
 * - Corpo: base mesh MakeHuman + morph (sesso, peso, muscoli, altezza, seno, viso), scalato all'altezza reale in cm.
 * - Posa: braccia abbassate rispetto alla A-pose del modello, gomito leggermente piegato.
 * - Capi: gusci ricavati dalla pelle stessa (quindi seguono ogni morph), levigati e "gonfiati" secondo
 *   categoria e vestibilità; la foto del capo (scontornata) è proiettata di fronte, fianchi e retro usano
 *   il colore medio del capo. Le scarpe sono costruite attorno al piede.
 * - La pelle coperta dai capi non viene disegnata (niente compenetrazioni).
 */

export type WearSlot = "top" | "bottom" | "shoes" | "socks" | "hat";

export type WearableGarment = {
  id: string;
  category: string;
  name?: string;
  fit?: string | null;
  /** Colore del capo (hex) usato finché la foto non è pronta, o se manca. */
  color: string;
  photoUrl?: string | null;
};

export type Outfit = Partial<Record<WearSlot, WearableGarment | null>>;

type Region = (i: number, margin: number) => boolean;

type GarmentSpec = {
  slot: WearSlot;
  region: Region;
  /** Spessore (metri) del guscio rispetto alla tuta di riferimento, per vertice. */
  offset: (i: number) => number;
  projection: "front" | "side";
  /** Iterazioni di smoothing del guscio (più alto = tessuto più "pieno", meno anatomia). */
  smoothing: number;
  /** Linee di taglio (orli, colletto, maniche): i vertici di bordo vengono allineati qui per orli dritti. */
  cuts: { hem?: number; collar?: number; sleeve?: number; rise?: number; legHem?: number; from?: number };
  /** Quanto la stampa frontale viene sostituita dal colore medio sul retro (0–1). */
  backMix: number;
  fabric: "knit" | "denim" | "twill" | "leather" | "rib";
  roughness: number;
  renderOrder: number;
  /** Caduta del tessuto sul busto (0–1): sotto le ascelle la maglia scende dritta invece di seguire vita e addominali. */
  drape?: number;
  /** Caduta sulle gambe (0–1) e quanto si stringe verso l'orlo (1 = gamba dritta). */
  legDrape?: { amount: number; keep: number };
};

/* ------------------------------------------------------------------ */
/*  Pesi dei morph (stessa logica dei "macro modificatori" MakeHuman)  */
/* ------------------------------------------------------------------ */

function tri(v: number) {
  // 0 → min, 0.5 → medio, 1 → max
  return v < 0.5 ? { min: 1 - v / 0.5, average: v / 0.5, max: 0 } : { min: 0, average: 1 - (v - 0.5) / 0.5, max: (v - 0.5) / 0.5 };
}

export function weightParam(c: Pick<AvatarConfig, "heightCm" | "weightKg">) {
  const m = c.heightCm / 100;
  const bmi = c.weightKg / (m * m);
  const v = bmi <= 22 ? 0.5 * (bmi - 15) / 7 : 0.5 + 0.5 * (bmi - 22) / 13;
  return Math.min(1, Math.max(0, v));
}

const FACE_TARGET: Record<FaceShape, string> = {
  oval: "head-oval",
  round: "head-round",
  square: "head-square",
  heart: "head-invertedtriangular",
  long: "head-rectangular",
  diamond: "head-diamond",
};

export function morphWeights(c: AvatarConfig): Map<string, number> {
  const w = new Map<string, number>();
  const add = (name: string, v: number) => { if (Math.abs(v) > 1e-4) w.set(name, (w.get(name) ?? 0) + v); };
  const genders = c.sex === "female" ? { female: 1, male: 0 } : { female: 0, male: 1 };
  const muscle = tri(c.muscle);
  const weight = tri(weightParam(c));
  const avg = c.sex === "female" ? 165 : 178;
  const hp = Math.min(1, Math.max(0, 0.5 + (c.heightCm - avg) / 50));
  const height = hp < 0.5 ? { minheight: 1 - hp / 0.5, maxheight: 0 } : { minheight: 0, maxheight: (hp - 0.5) / 0.5 };

  for (const [g, gw] of Object.entries(genders)) {
    if (!gw) continue;
    for (const [mk, mw] of Object.entries(muscle)) {
      for (const [wk, ww] of Object.entries(weight)) add(`u-${g}-${mk}muscle-${wk}weight`, gw * mw * ww);
    }
    for (const [wk, ww] of Object.entries(weight)) {
      for (const [hk, hw] of Object.entries(height)) add(`h-${g}-${wk}weight-${hk}`, gw * ww * hw);
    }
    add(`race-${g}`, gw);
  }
  if (c.sex === "female") {
    if (c.bust < 0.5) add("breast-mincup", 1 - c.bust / 0.5);
    else add("breast-maxcup", (c.bust - 0.5) / 0.5);
  }
  add(FACE_TARGET[c.faceShape], 0.6);
  const signed = (base: string, v: number, k = 1) => add(v >= 0 ? `${base}-incr` : `${base}-decr`, Math.abs(v) * k);
  const fat = weightParam(c) - 0.5;
  signed("head-fat", fat * 1.2);
  signed("chin-width", c.jaw);
  signed("chin-prominent", c.chin);
  signed("nose-scale-horiz", c.nose, 0.8);
  signed("nose-scale-vert", c.nose, 0.6);
  signed("mouth-upperlip-volume", c.lips);
  signed("mouth-lowerlip-volume", c.lips);
  signed("mouth-scale-horiz", c.lips, 0.3);
  signed("l-eye-scale", c.eyes, 0.8);
  signed("r-eye-scale", c.eyes, 0.8);
  signed("l-cheek-bones", c.cheekbones);
  signed("r-cheek-bones", c.cheekbones);
  return w;
}

/* ------------------------------------------------------------------ */
/*  Geometria                                                          */
/* ------------------------------------------------------------------ */

function computeNormals(pos: Float32Array, index: Uint32Array, out: Float32Array, touched?: Uint8Array) {
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    out[a] = out[a + 1] = out[a + 2] = 0;
    out[b] = out[b + 1] = out[b + 2] = 0;
    out[c] = out[c + 1] = out[c + 2] = 0;
  }
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { out[o] += nx; out[o + 1] += ny; out[o + 2] += nz; }
    if (touched) touched[a / 3] = touched[b / 3] = touched[c / 3] = 1;
  }
  for (let t = 0; t < index.length; t++) {
    const o = index[t] * 3;
    const l = Math.hypot(out[o], out[o + 1], out[o + 2]);
    if (l > 0 && l !== 1) { out[o] /= l; out[o + 1] /= l; out[o + 2] /= l; }
  }
}

function filterTriangles(index: Uint32Array, keep: (i: number) => boolean) {
  const out: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (keep(a) && keep(b) && keep(c)) out.push(a, b, c);
  }
  return new Uint32Array(out);
}

/** Vicini di ogni vertice (formato CSR) a partire dai triangoli. */
function adjacency(index: Uint32Array, count: number) {
  const sets: Set<number>[] = [];
  for (let t = 0; t < index.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = index[t + e], b = index[t + ((e + 1) % 3)];
      (sets[a] ??= new Set()).add(b);
      (sets[b] ??= new Set()).add(a);
    }
  }
  const start = new Uint32Array(count + 1);
  for (let i = 0; i < count; i++) start[i + 1] = start[i] + (sets[i]?.size ?? 0);
  const list = new Uint32Array(start[count]);
  for (let i = 0; i < count; i++) {
    let k = start[i];
    if (sets[i]) for (const j of sets[i]) list[k++] = j;
  }
  return { start, list };
}

type Adjacency = ReturnType<typeof adjacency>;

/**
 * Smoothing di Taubin (λ/μ) sui soli vertici marcati: toglie i dettagli anatomici (ombelico, dita dei piedi…)
 * senza "sgonfiare" il guscio. I vertici di bordo restano fermi, così gli orli non si staccano.
 */
function taubin(pos: Float32Array, used: Uint8Array, adj: Adjacency, iterations: number) {
  const tmp = new Float32Array(pos.length);
  const boundary = new Uint8Array(used.length);
  for (let i = 0; i < used.length; i++) {
    if (!used[i]) continue;
    for (let k = adj.start[i]; k < adj.start[i + 1]; k++) if (!used[adj.list[k]]) { boundary[i] = 1; break; }
  }
  for (let it = 0; it < iterations * 2; it++) {
    const f = it % 2 === 0 ? 0.5 : -0.53;
    for (let i = 0; i < used.length; i++) {
      if (!used[i] || boundary[i]) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
        const j = adj.list[k];
        if (!used[j]) continue;
        sx += pos[j * 3]; sy += pos[j * 3 + 1]; sz += pos[j * 3 + 2]; n++;
      }
      const o = i * 3;
      if (!n) { tmp[o] = pos[o]; tmp[o + 1] = pos[o + 1]; tmp[o + 2] = pos[o + 2]; continue; }
      tmp[o] = pos[o] + f * (sx / n - pos[o]);
      tmp[o + 1] = pos[o + 1] + f * (sy / n - pos[o + 1]);
      tmp[o + 2] = pos[o + 2] + f * (sz / n - pos[o + 2]);
    }
    for (let i = 0; i < used.length; i++) {
      if (!used[i] || boundary[i]) continue;
      const o = i * 3;
      pos[o] = tmp[o]; pos[o + 1] = tmp[o + 1]; pos[o + 2] = tmp[o + 2];
    }
  }
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};


/** Colore delle finiture (costine, cinta): appena più scuro del capo, come il tessuto a coste. */
function trimColor(c: THREE.Color) {
  return c.clone().multiplyScalar(0.86);
}

/** Bordi aperti di una mesh (colletto, orli, polsini) come anelli ordinati di vertici. */
function boundaryLoops(tris: Uint32Array) {
  // chiave numerica dello spigolo (più veloce delle stringhe)
  const count = new Map<number, number>();
  const K = 1 << 20;
  const key = (a: number, b: number) => (a < b ? a * K + b : b * K + a);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const k1 = key(a, b), k2 = key(b, c), k3 = key(c, a);
    count.set(k1, (count.get(k1) ?? 0) + 1);
    count.set(k2, (count.get(k2) ?? 0) + 1);
    count.set(k3, (count.get(k3) ?? 0) + 1);
  }
  const next = new Map<number, number[]>();
  for (const [k, c] of count) {
    if (c !== 1) continue;
    const a = Math.floor(k / K), b = k % K;
    if (!next.has(a)) next.set(a, []);
    if (!next.has(b)) next.set(b, []);
    next.get(a)!.push(b);
    next.get(b)!.push(a);
  }
  const seen = new Set<number>();
  const loops: { loop: number[]; closed: boolean }[] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [start];
    seen.add(start);
    let prev = -1, cur = start;
    for (;;) {
      const nb = (next.get(cur) ?? []).find((x) => x !== prev && !seen.has(x));
      if (nb === undefined) break;
      loop.push(nb);
      seen.add(nb);
      prev = cur;
      cur = nb;
    }
    if (loop.length >= 12) loops.push({ loop, closed: (next.get(cur) ?? []).includes(start) });
  }
  return loops;
}

/**
 * Raggio massimo del capo attorno a un asse verticale, per angolo e altezza:
 * serve per appoggiare cappuccio e tasca sopra al tessuto senza che lo attraversino.
 */
function radialHull(v: Float32Array, ids: number[], cx: number, cz: number) {
  const A = 64, H = 48;
  let y0 = Infinity, y1 = -Infinity;
  for (const i of ids) { const y = v[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const span = Math.max(1e-3, y1 - y0);
  const grid = new Float32Array(A * H);
  const hb = (y: number) => Math.min(H - 1, Math.max(0, Math.floor(((y - y0) / span) * H)));
  const ab = (a: number) => ((Math.floor((a / (Math.PI * 2) + 1) * A) % A) + A) % A;
  for (const i of ids) {
    const o = i * 3, x = v[o] - cx, z = v[o + 2] - cz;
    const k = hb(v[o + 1]) * A + ab(Math.atan2(z, x));
    grid[k] = Math.max(grid[k], Math.hypot(x, z));
  }
  // riempie i buchi con i vicini (stessa altezza, poi altezze adiacenti)
  for (let h = 0; h < H; h++) {
    for (let a = 0; a < A; a++) {
      if (grid[h * A + a] > 0) continue;
      let best = 0;
      for (let d = 1; d < A / 2 && !best; d++) best = Math.max(grid[h * A + ((a + d) % A)], grid[h * A + ((a - d + A) % A)]);
      grid[h * A + a] = best;
    }
  }
  return (angle: number, y: number) => {
    if (y < y0 - 0.02 || y > y1 + 0.02) return 0;
    const h = hb(y), a = ab(angle);
    let r = grid[h * A + a];
    if (h > 0) r = Math.max(r, grid[(h - 1) * A + a]);
    if (h < H - 1) r = Math.max(r, grid[(h + 1) * A + a]);
    return r;
  };
}

/* ------------------------------------------------------------------ */
/*  Materiali                                                          */
/* ------------------------------------------------------------------ */

function garmentMaterial(spec: GarmentSpec) {
  const uniforms = {
    uAverage: { value: new THREE.Color(0.5, 0.5, 0.5) },
    uBackMix: { value: spec.backMix },
    uHasMap: { value: 0 },
  };
  const mat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: spec.roughness,
    metalness: 0,
    sheen: spec.fabric === "leather" ? 0.1 : 0.6,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(0.5, 0.5, 0.5),
    clearcoat: spec.fabric === "leather" ? 0.35 : 0,
    clearcoatRoughness: 0.4,
    normalMap: fabricNormalMap(spec.fabric),
    normalScale: new THREE.Vector2(0.45, 0.45),
    side: THREE.DoubleSide,
  });
  mat.normalMap!.channel = 1;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aFront;\nvarying float vFront;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFront = aFront;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFront;\nuniform vec3 uAverage;\nuniform float uBackMix;\nuniform float uHasMap;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  // Fronte: foto. Fianchi: colore medio con le variazioni di luminosità della foto. Retro: foto attenuata.
  float lumA = max(dot(uAverage, vec3(0.2126, 0.7152, 0.0722)), 0.02);
  float lumT = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 tone = uAverage * clamp(lumT / lumA, 0.75, 1.25);
  float front = smoothstep(-0.05, 0.45, vFront);
  float back = smoothstep(0.05, -0.45, vFront);
  float side = 1.0 - max(front, back);
  float k = uHasMap * clamp(side * 0.9 + back * uBackMix, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, tone, k);
}`,
      );
  };
  mat.customProgramCacheKey = () => "fitday-garment";
  return { mat, uniforms };
}

/* ------------------------------------------------------------------ */
/*  Avatar                                                             */
/* ------------------------------------------------------------------ */

type GarmentKey = WearSlot | "base-top" | "base-bottom";

type GarmentMesh = {
  key: GarmentKey;
  spec: GarmentSpec;
  garment: WearableGarment;
  mesh: THREE.Mesh;
  uniforms: ReturnType<typeof garmentMaterial>["uniforms"];
  photo: GarmentPhoto | null;
  /** Finiture: costine (colletto, orlo, polsini), cinta, cappuccio e tasca della felpa. */
  trim: THREE.Mesh | null;
};

const BASE_LAYER = {
  tank: { id: "base-tank", category: "tank", color: "#d9d4cc" },
  shorts: { id: "base-shorts", category: "briefs", color: "#5d5a56" },
} satisfies Record<string, WearableGarment>;

export class HumanAvatar {
  readonly root = new THREE.Group();
  /** Altezza (m) dell'avatar con le scarpe, utile per l'inquadratura. */
  height = 1.78;

  private d: HumanData;
  private cfg: AvatarConfig | null = null;
  private outfit: Outfit = {};
  private rest: Float32Array; // posizioni morph (dm, senza posa)
  private pos: Float32Array; // posizioni finali (m)
  private restM: Float32Array; // posizioni morph in metri (senza posa), per le proiezioni delle foto
  private bodyRestN: Float32Array;
  private isBody: Uint8Array;
  private adj: Adjacency;
  private positionAttr: THREE.BufferAttribute;
  private bodyNormal: THREE.BufferAttribute;
  private bodyColor: THREE.BufferAttribute;
  private body: THREE.Mesh;
  private lashes: THREE.Mesh;
  private eyes: THREE.Mesh[] = [];
  private hair: THREE.Mesh | null = null;
  private beard: THREE.Mesh | null = null;
  private garments = new Map<WearSlot | "base-top" | "base-bottom", GarmentMesh>();
  private skinMat: THREE.MeshPhysicalMaterial;
  private hairMat: THREE.MeshPhysicalMaterial;
  private irisMat: THREE.MeshPhysicalMaterial;
  private sole = 0;
  private J: Record<string, THREE.Vector3> = {};
  private torsoLen = 0.6;
  private disposed = false;
  private photoVersion = 0;
  onChange?: () => void;

  constructor(data: HumanData) {
    this.d = data;
    const n = data.count;
    this.rest = new Float32Array(n * 3);
    this.pos = new Float32Array(n * 3);
    this.restM = new Float32Array(n * 3);
    this.bodyRestN = new Float32Array(n * 3);
    this.adj = adjacency(data.parts.body, n);
    this.isBody = new Uint8Array(n);
    for (const i of data.parts.body) this.isBody[i] = 1;
    this.positionAttr = new THREE.BufferAttribute(this.pos, 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    this.bodyNormal = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.bodyColor = new THREE.BufferAttribute(new Float32Array(n * 3), 3);

    this.skinMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.5,
      sheen: 0.35,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color("#ffd6c4"),
      clearcoat: 0.06,
      clearcoatRoughness: 0.55,
    });
    const bodyGeo = new THREE.BufferGeometry();
    bodyGeo.setAttribute("position", this.positionAttr);
    bodyGeo.setAttribute("normal", this.bodyNormal);
    bodyGeo.setAttribute("color", this.bodyColor);
    bodyGeo.setIndex(new THREE.BufferAttribute(data.parts.body, 1));
    this.body = new THREE.Mesh(bodyGeo, this.skinMat);
    this.body.name = "fitday-body";

    const lashGeo = new THREE.BufferGeometry();
    lashGeo.setAttribute("position", this.positionAttr);
    lashGeo.setIndex(new THREE.BufferAttribute(data.parts.lashes, 1));
    this.lashes = new THREE.Mesh(lashGeo, new THREE.MeshStandardMaterial({ color: "#2b1d16", roughness: 0.9, side: THREE.DoubleSide, alphaHash: true, opacity: 0.55 }));

    this.hairMat = new THREE.MeshPhysicalMaterial({
      color: "#3b2a20",
      roughness: 0.5,
      sheen: 1,
      sheenRoughness: 0.35,
      map: hairStrandMap(),
      bumpMap: hairStrandMap(),
      bumpScale: 1.5,
      side: THREE.DoubleSide,
      alphaHash: true,
    });
    this.hairMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aFade;\nvarying float vFade;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFade = aFade;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vFade;")
        .replace("#include <alphahash_fragment>", "diffuseColor.a *= vFade;\n#include <alphahash_fragment>");
    };
    this.hairMat.customProgramCacheKey = () => "fitday-hair";
    this.irisMat = new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 });
    for (let k = 0; k < 2; k++) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), this.irisMat);
      this.eyes.push(eye);
      this.root.add(eye);
    }
    for (const m of [this.body, this.lashes]) m.frustumCulled = false;
    // Le ciglia della mesh MakeHuman sono nastri spessi: a questa distanza sembrano eyeliner, meglio senza.
    this.lashes.visible = false;
    this.root.add(this.body, this.lashes);
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
    });
  }

  /* ----------------------------- configurazione ----------------------------- */

  setConfig(c: AvatarConfig) {
    const prev = this.cfg;
    this.cfg = c;
    this.computeShape(c);
    if (!prev || prev.skin !== c.skin || prev.hairColor !== c.hairColor || prev.beard !== c.beard || prev.sex !== c.sex) this.paintSkin(c);
    if (!prev || prev.eyeColor !== c.eyeColor) {
      this.irisMat.map?.dispose();
      this.irisMat.map = irisMap(c.eyeColor);
      this.irisMat.needsUpdate = true;
    }
    this.hairMat.color.set(c.hairColor);
    this.hairMat.sheenColor.set(c.hairColor).lerp(new THREE.Color("#ffffff"), 0.35);
    this.buildHair(c);
    this.buildBeard(c);
    this.rebuildGarments();
  }

  setOutfit(outfit: Outfit) {
    this.outfit = { ...outfit };
    if (this.cfg) this.rebuildGarments();
  }

  private computeShape(c: AvatarConfig) {
    const d = this.d;
    const r = this.rest;
    r.set(d.base);
    for (const [name, weight] of morphWeights(c)) {
      const m = d.morphs.get(name);
      if (!m) continue;
      const s = m.scale * weight;
      const { index, delta } = m;
      for (let k = 0; k < index.length; k++) {
        const o = index[k] * 3;
        r[o] += delta[k * 3] * s;
        r[o + 1] += delta[k * 3 + 1] * s;
        r[o + 2] += delta[k * 3 + 2] * s;
      }
    }

    // Altezza reale: dalla pianta dei piedi alla sommità del capo.
    const body = d.parts.body;
    let minY = Infinity, maxY = -Infinity;
    for (let t = 0; t < body.length; t++) {
      const y = r[body[t] * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const k = c.heightCm / 100 / (maxY - minY); // dm → m alla statura richiesta
    const pelvis = this.joint(r, "pelvis");
    const cx = pelvis.x, cz = pelvis.z;
    for (let i = 0; i < d.count; i++) {
      const o = i * 3;
      this.restM[o] = (r[o] - cx) * k;
      this.restM[o + 1] = (r[o + 1] - minY) * k;
      this.restM[o + 2] = (r[o + 2] - cz) * k;
    }
    this.height = c.heightCm / 100;

    // Posa: gomito leggermente piegato, poi braccio abbassato attorno alla spalla.
    const p = this.pos;
    p.set(this.restM);
    const wp = weightParam(c);
    for (const side of ["l", "r"] as const) {
      const S = this.joint(this.restM, `${side}-shoulder`);
      const E = this.joint(this.restM, `${side}-elbow`);
      const sign = side === "l" ? 1 : -1;
      const current = Math.atan2(Math.abs(E.x - S.x), S.y - E.y);
      // Corpi più robusti tengono le braccia un po' più larghe, per non attraversare i fianchi.
      const target = 0.16 + Math.max(0, wp - 0.45) * 0.42 + Math.max(0, c.muscle - 0.5) * 0.12;
      const a = -sign * Math.max(0, current - target);
      const ca = Math.cos(a), sa = Math.sin(a);
      // Nella posa del modello l'avambraccio punta molto in avanti: lo riportiamo a ~13° dalla verticale.
      const H = this.joint(this.restM, `${side}-hand`);
      const phi = Math.atan2(H.z - E.z, Math.max(1e-4, E.y - H.y));
      const bend = phi - 0.22;
      const cb = Math.cos(bend), sb = Math.sin(bend);
      const kindArm = side === "l" ? 1 : 2;
      for (let i = 0; i < d.count; i++) {
        const w = d.armW[i];
        if (!w || (d.kind[i] !== kindArm && d.kind[i] !== 0)) continue;
        if (Math.sign(this.restM[i * 3]) !== sign) continue;
        const o = i * 3;
        let x = p[o], y = p[o + 1], z = p[o + 2];
        const f = d.foreW[i];
        if (f) {
          const ry = y - E.y, rz = z - E.z;
          const ny = E.y + ry * cb - rz * sb;
          const nz = E.z + ry * sb + rz * cb;
          y += (ny - y) * f;
          z += (nz - z) * f;
        }
        const rx = x - S.x, ry = y - S.y;
        const nx = S.x + rx * ca - ry * sa;
        const ny = S.y + rx * sa + ry * ca;
        x += (nx - x) * w;
        y += (ny - y) * w;
        p[o] = x; p[o + 1] = y; p[o + 2] = z;
      }
    }

    for (const name of ["pelvis", "neck", "l-shoulder", "l-elbow", "l-hand", "r-shoulder", "r-elbow", "r-hand", "l-upper-leg", "l-knee", "l-ankle", "l-foot-1", "r-upper-leg", "r-knee", "r-ankle", "r-foot-1"]) {
      this.J[name] = this.joint(p, name);
    }
    // stessa definizione del preprocessing: cavallo = bacino - 0,8 dm (in scala)
    this.torsoLen = this.J.neck.y - (this.J.pelvis.y - 0.08 * (c.heightCm / 178));

    computeNormals(p, d.parts.body, this.bodyNormal.array as Float32Array);
    computeNormals(this.restM, d.parts.body, this.bodyRestN);
    this.positionAttr.needsUpdate = true;
    this.bodyNormal.needsUpdate = true;
    this.body.geometry.computeBoundingSphere();

    // Occhi: sfere al posto dei bulbi a bassa risoluzione del modello.
    (["eyeL", "eyeR"] as const).forEach((part, k) => {
      const idx = d.parts[part];
      const c3 = new THREE.Vector3();
      const seen = new Set<number>();
      for (const i of idx) if (!seen.has(i)) { seen.add(i); c3.x += p[i * 3]; c3.y += p[i * 3 + 1]; c3.z += p[i * 3 + 2]; }
      c3.divideScalar(seen.size);
      let rad = 0;
      for (const i of seen) rad += Math.hypot(p[i * 3] - c3.x, p[i * 3 + 1] - c3.y, p[i * 3 + 2] - c3.z);
      rad /= seen.size;
      const eye = this.eyes[k];
      eye.position.copy(c3);
      eye.scale.setScalar(rad * 0.98);
      // Il centro dell'iride della texture è a u = 0.25 (asse +z della sfera): leggermente convergente.
      eye.rotation.set(0, k === 0 ? -0.06 : 0.06, 0);
    });
  }

  private joint(arr: Float32Array, name: string) {
    const v = new THREE.Vector3();
    const list = this.d.joints[name];
    for (const i of list) { v.x += arr[i * 3]; v.y += arr[i * 3 + 1]; v.z += arr[i * 3 + 2]; }
    return v.divideScalar(list.length);
  }

  /** Colori per vertice della pelle: tono scelto + labbra, sopracciglia e barba corta. */
  private paintSkin(c: AvatarConfig) {
    const d = this.d;
    const col = this.bodyColor.array as Float32Array;
    const skin = new THREE.Color(c.skin);
    const lip = skin.clone().multiply(new THREE.Color(c.sex === "female" ? 0.78 : 0.86, c.sex === "female" ? 0.48 : 0.6, c.sex === "female" ? 0.5 : 0.58));
    const brow = new THREE.Color(c.hairColor).multiplyScalar(0.55);
    // sopracciglia mai più chiare di un castano medio, anche con capelli colorati o bianchi
    const browLum = brow.r * 0.21 + brow.g * 0.72 + brow.b * 0.07;
    if (browLum > 0.08) brow.multiplyScalar(0.08 / browLum);
    const stubble = new THREE.Color(c.hairColor).multiplyScalar(0.5).lerp(skin, 0.35);
    const beardK = c.beard === "stubble" ? 0.55 : c.beard === "full" ? 0.7 : 0;
    // sopracciglia femminili più sottili (esponente alto = solo il centro dell'arco) e meno scure
    const browMax = c.sex === "female" ? 0.78 : 0.9;
    const browPow = c.sex === "female" ? 1.6 : 0.8;
    const tmp = new THREE.Color();
    for (let i = 0; i < d.count; i++) {
      tmp.copy(skin);
      const l = d.lips[i] / 255;
      if (l) tmp.lerp(lip, Math.min(1, l * 1.6));
      const b = d.brows[i] / 255;
      if (b) tmp.lerp(brow, Math.min(browMax, Math.pow(b, browPow) * 1.05));
      const bd = d.beard[i] / 255;
      if (bd && beardK) tmp.lerp(stubble, bd * beardK);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    this.bodyColor.needsUpdate = true;
    this.skinMat.sheenColor.copy(skin).lerp(new THREE.Color("#ffffff"), 0.5);
  }

  /* --------------------------------- capelli --------------------------------- */

  private buildHair(c: AvatarConfig) {
    const d = this.d;
    if (this.hair) { this.root.remove(this.hair); this.hair.geometry.dispose(); this.hair = null; }
    if (c.hairStyle === "bald") return;
    const p = this.pos;
    const n = this.bodyNormal.array as Float32Array;
    const head = this.joint(p, "head");
    const eyeL = this.joint(p, "l-eye"), eyeR = this.joint(p, "r-eye");
    const eyeY = (eyeL.y + eyeR.y) / 2;
    const neckY = this.joint(p, "neck").y;
    const s = c.heightCm / 178;
    const hx = (eyeL.x + eyeR.x) / 2;
    const hz = head.z;
    const style = c.hairStyle;
    const long = style === "long" || style === "medium";
    // attaccatura: alta sulla fronte, più bassa ai lati e sulla nuca
    // a: 0 fronte → 0,5 lato (orecchio) → 1 nuca
    const hairline = (a: number) =>
      eyeY + s * (0.068 - 0.03 * smooth(0.1, 0.27, a) - 0.026 * smooth(0.3, 0.42, a) - (long ? 0 : 0.035 * smooth(0.6, 0.75, a) + 0.025 * smooth(0.78, 0.95, a)));
    const count = p.length / 3;
    const used = new Uint8Array(count);
    const fade = new Float32Array(count);
    const scalp = (i: number) => {
      if (d.kind[i] !== 5) return false;
      const o = i * 3;
      const x = p[o] - hx, y = p[o + 1], z = p[o + 2] - hz;
      const a = Math.abs(Math.atan2(x, z)) / Math.PI;
      const line = hairline(a);
      if (y < line) return false;
      // orecchie scoperte
      if (d.ear[i]) return false;
      fade[i] = a < 0.3 ? Math.min(1, 0.55 + (y - line) / (0.012 * s)) : 1;
      return true;
    };
    const tris = filterTriangles(d.parts.body, scalp);
    for (let t = 0; t < tris.length; t++) used[tris[t]] = 1;
    // attaccatura pulita: i vertici di bordo scendono sulla curva (tranne attorno alle orecchie)
    const snapY = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      let edge = false, nearEar = false;
      for (let q = this.adj.start[i]; q < this.adj.start[i + 1]; q++) {
        const j = this.adj.list[q];
        if (!used[j]) edge = true;
        if (d.ear[j]) nearEar = true;
      }
      if (!edge || nearEar) continue;
      const o = i * 3;
      const a = Math.abs(Math.atan2(p[o] - hx, p[o + 2] - hz)) / Math.PI;
      snapY[i] = Math.min(0, hairline(a) - p[o + 1]);
    }
    const thick = { buzz: 0.0012, short: 0.006, medium: 0.009, long: 0.01, bun: 0.005, curly: 0.016 }[style];
    const crown = { buzz: 0, short: 0.008, medium: 0.008, long: 0.006, bun: 0.003, curly: 0.012 }[style];
    const verts = new Float32Array(p.length);
    const uvs = new Float32Array(count * 2);
    const topY = eyeY + 0.12 * s;
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      const o = i * 3;
      const y = p[o + 1];
      const curl = style === "curly" ? Math.sin(p[o] * 260) * Math.cos(y * 230 + p[o + 2] * 170) * 0.004 : 0;
      const th = (thick + crown * smooth(eyeY + 0.03 * s, topY, y) + curl) * s * (0.35 + 0.65 * fade[i]);
      verts[o] = p[o] + n[o] * th;
      verts[o + 1] = p[o + 1] + n[o + 1] * th + snapY[i];
      verts[o + 2] = p[o + 2] + n[o + 2] * th;
      uvs[i * 2] = Math.atan2(p[o] - hx, p[o + 2] - hz) / (Math.PI * 2) + 0.5;
      uvs[i * 2 + 1] = (y - eyeY) * 6;
    }
    taubin(verts, used, this.adj, style === "buzz" ? 1 : 5);
    const parts: THREE.BufferGeometry[] = [];
    const scalpGeo = new THREE.BufferGeometry();
    scalpGeo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    scalpGeo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    scalpGeo.setAttribute("aFade", new THREE.BufferAttribute(fade, 1));
    scalpGeo.setIndex(new THREE.BufferAttribute(tris, 1));
    parts.push(scalpGeo);

    if (long) parts.push(this.hairCurtain(style === "long", { hx, hz, eyeY, neckY, s }));
    if (style === "bun") {
      const bun = new THREE.SphereGeometry(0.042 * s, 28, 20);
      bun.scale(1, 0.9, 0.85);
      bun.translate(hx, eyeY + 0.1 * s, hz - 0.09 * s);
      bun.setAttribute("aFade", new THREE.BufferAttribute(new Float32Array(bun.getAttribute("position").count).fill(1), 1));
      parts.push(bun);
    }
    const merged = mergeIndexed(parts);
    parts.forEach((g) => g.dispose());
    merged.computeVertexNormals();
    this.hair = new THREE.Mesh(merged, this.hairMat);
    this.hair.castShadow = true;
    this.hair.frustumCulled = false;
    this.root.add(this.hair);
  }

  /**
   * Capelli lunghi/medi: un "telo" che parte dalla nuca e dai lati della testa e scende verticale,
   * appoggiandosi a collo, spalle e schiena (raggio ricavato dalla superficie del corpo).
   */
  private hairCurtain(long: boolean, h: { hx: number; hz: number; eyeY: number; neckY: number; s: number }) {
    const d = this.d;
    const p = this.pos;
    const { hx, hz, eyeY, neckY, s } = h;
    const top = eyeY + 0.06 * s;
    const bottom = long ? neckY - 0.24 * s : neckY - 0.035 * s;
    const TH = 40, YN = 56;
    const thMax = Math.PI * 0.56; // da dietro (0) fino a ±100°: copre nuca, orecchie e lati del viso
    const bodyR = new Float32Array(TH * YN);
    // raggio massimo del corpo (tronco, collo e testa: niente braccia) per settore angolare e quota
    for (let i = 0; i < d.count; i++) {
      if (!this.isBody[i] || (d.kind[i] !== 0 && d.kind[i] !== 5)) continue;
      const o = i * 3;
      const y = p[o + 1];
      if (y > top || y < bottom - 0.02) continue;
      const dx = p[o] - hx, dz = p[o + 2] - hz;
      const th = Math.atan2(dx, -dz);
      if (Math.abs(th) > thMax + 0.15) continue;
      const ti = Math.round(((th + thMax) / (2 * thMax)) * (TH - 1));
      const yi = Math.round(((top - y) / (top - bottom)) * (YN - 1));
      if (ti < 0 || ti >= TH || yi < 0 || yi >= YN) continue;
      const r = Math.hypot(dx, dz);
      if (r > bodyR[yi * TH + ti]) bodyR[yi * TH + ti] = r;
    }
    // buchi della griglia: valore dal vicino in alto o laterale
    for (let yi = 0; yi < YN; yi++) {
      for (let ti = 0; ti < TH; ti++) {
        const k = yi * TH + ti;
        if (bodyR[k] > 0) continue;
        bodyR[k] = (yi > 0 ? bodyR[k - TH] : 0) || (ti > 0 ? bodyR[k - 1] : 0) || 0.08 * s;
      }
    }
    // levigatura della griglia (via i "denti" dovuti alla campionatura dei vertici)
    for (let pass = 0; pass < 3; pass++) {
      const src = bodyR.slice();
      for (let yi = 0; yi < YN; yi++) {
        for (let ti = 0; ti < TH; ti++) {
          let sum = 0, n = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dt = -1; dt <= 1; dt++) {
            const y2 = yi + dy, t2 = ti + dt;
            if (y2 < 0 || y2 >= YN || t2 < 0 || t2 >= TH) continue;
            sum += src[y2 * TH + t2]; n++;
          }
          bodyR[yi * TH + ti] = Math.max(src[yi * TH + ti], sum / n);
        }
      }
    }
    const pos = new Float32Array(TH * YN * 3);
    const uv = new Float32Array(TH * YN * 2);
    const fade = new Float32Array(TH * YN);
    for (let ti = 0; ti < TH; ti++) {
      const th0 = -thMax + (2 * thMax * ti) / (TH - 1);
      let prev = 0;
      for (let yi = 0; yi < YN; yi++) {
        const y = top - ((top - bottom) * yi) / (YN - 1);
        const k = yi * TH + ti;
        // sotto il collo i capelli ricadono sulla schiena, non sulle spalle: il telo si stringe
        const lim = thMax - (thMax - Math.PI * 0.3) * smooth(neckY + 0.04 * s, neckY - 0.035 * s, y);
        const th = Math.max(-lim, Math.min(lim, th0 * (lim / thMax)));
        const tiS = Math.round(((th + thMax) / (2 * thMax)) * (TH - 1));
        const kS = yi * TH + Math.min(TH - 1, Math.max(0, tiS));
        // sotto la calotta (in alto) resta nascosto; sotto il collo passa sopra ai vestiti
        const gap = (y > eyeY - 0.03 * s ? 0.0095 : y > neckY ? 0.012 : 0.03) * s;
        // i capelli cadono dritti dal punto più largo della testa, poi si posano su spalle e schiena
        let r = bodyR[kS] + gap;
        if (yi > 0) r = Math.max(r, prev - 0.0012 * s);
        prev = r;
        const x = hx + Math.sin(th) * r;
        const z = hz - Math.cos(th) * r;
        pos.set([x, y, z], k * 3);
        uv[k * 2] = ti / (TH - 1) * 2;
        uv[k * 2 + 1] = (y - eyeY) * 6;
        const edge = Math.min(1, (thMax - Math.abs(th)) / 0.25);
        const tip = Math.min(1, (y - bottom) / (0.07 * s));
        // sopra la nuca il telo è sotto la calotta: lo si nasconde per non creare doppi bordi
        fade[k] = Math.min(edge * 0.7 + 0.3, tip);
      }
    }
    const index: number[] = [];
    for (let yi = 0; yi < YN - 1; yi++) {
      for (let ti = 0; ti < TH - 1; ti++) {
        const a = yi * TH + ti, b = a + 1, c = a + TH, e = c + 1;
        index.push(a, c, b, b, c, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("aFade", new THREE.BufferAttribute(fade, 1));
    g.setIndex(index);
    return g;
  }

  private buildBeard(c: AvatarConfig) {
    if (this.beard) { this.root.remove(this.beard); this.beard.geometry.dispose(); this.beard = null; }
    if (c.beard !== "full") return;
    const d = this.d;
    const p = this.pos;
    const n = this.bodyNormal.array as Float32Array;
    const tris = filterTriangles(d.parts.body, (i) => d.beard[i] > 60);
    const verts = new Float32Array(p.length);
    const alpha = new Float32Array(p.length);
    const uvs = new Float32Array((p.length / 3) * 2);
    for (let t = 0; t < tris.length; t++) {
      const i = tris[t], o = i * 3;
      const th = 0.004 * (d.beard[i] / 255);
      verts[o] = p[o] + n[o] * th;
      verts[o + 1] = p[o + 1] + n[o + 1] * th;
      verts[o + 2] = p[o + 2] + n[o + 2] * th;
      const a = Math.min(1, (d.beard[i] - 60) / 120);
      alpha[o] = alpha[o + 1] = alpha[o + 2] = a;
      uvs[i * 2] = p[o] * 30;
      uvs[i * 2 + 1] = p[o + 1] * 30;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(alpha, 3));
    geo.setIndex(new THREE.BufferAttribute(tris, 1));
    geo.computeVertexNormals();
    const mat = this.hairMat.clone();
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "diffuseColor.a *= vColor.r * 0.85;");
    };
    mat.vertexColors = true;
    mat.customProgramCacheKey = () => "fitday-beard";
    this.beard = new THREE.Mesh(geo, mat);
    this.beard.frustumCulled = false;
    this.root.add(this.beard);
  }

  /* ---------------------------------- capi ---------------------------------- */

  private specFor(slot: WearSlot | "base-top" | "base-bottom", g: WearableGarment): GarmentSpec | null {
    const d = this.d;
    const fit = (g.fit ?? "regular").toLowerCase();
    const loose = fit === "oversized" || fit === "wide" || fit === "relaxed" ? 1 : fit === "slim" ? -1 : 0;
    const name = (g.name ?? "").toLowerCase();
    const k = d.kind, t = d.limbT, tt = d.torsoT;
    const isArm = (i: number) => k[i] === 1 || k[i] === 2;
    const isLeg = (i: number) => k[i] === 3 || k[i] === 4;
    const shoes = this.outfit.shoes;
    const bootsOn = Boolean(shoes && /boot|stival|anfib/.test((shoes.name ?? "").toLowerCase()));

    const top = (hem: number, sleeve: number, collar: number, base: number, flare: number, order: number, fabric: GarmentSpec["fabric"]): GarmentSpec => ({
      slot: "top",
      region: (i, m) =>
        (k[i] === 0 && tt[i] >= hem + m) ||
        // collo: sotto il colletto, oppure abbastanza lontano dall'asse del collo (spalle, trapezi)
        (k[i] === 5 && (tt[i] <= collar - m || (d.neckR[i] >= 0.72 + m * 2 && tt[i] <= 1.02))) ||
        (isArm(i) && t[i] <= sleeve - m * 2),
      offset: (i) => {
        let o = base + (loose > 0 ? 0.01 : loose < 0 ? -0.003 : 0);
        if (k[i] === 0) o += flare * smooth(hem + 0.2, hem, tt[i]);
        if (isArm(i)) o += (loose > 0 ? 0.006 : 0.002) * smooth(0.1, 0.4, t[i]);
        return o;
      },
      projection: "front",
      backMix: 0.6,
      // sul corpo femminile il tessuto non segue il seno nel dettaglio: più levigatura
      smoothing: (this.cfg?.sex === "female" ? 18 : 12) + (fabric === "rib" ? 7 : 3) + (loose > 0 ? 4 : 0),
      cuts: { hem, collar, sleeve },
      fabric,
      roughness: 0.9,
      renderOrder: order,
      drape: loose > 0 ? 0.95 : loose < 0 ? 0.45 : 0.8,
    });

    switch (g.category) {
      case "tshirt":
        return top(0.15 - loose * 0.02, 0.42 + loose * 0.12, 0.972, 0.008, 0.008 + loose * 0.012, 4, "knit");
      case "crewneck":
        return top(0.17, 1.86, 0.975, 0.012, 0.006 + loose * 0.01, 5, "rib");
      case "hoodie":
        return top(0.15, 1.86, 0.99, 0.017, 0.006 + loose * 0.012, 6, "rib");
      case "tank":
        return { ...top(0.3, -1, 0.86, 0.003, 0, 4, "knit"), region: (i, m) => k[i] === 0 && tt[i] >= 0.3 + m && tt[i] <= 0.86 - m, backMix: 0, cuts: { hem: 0.3, collar: 0.86 } };
      case "jeans":
      case "trousers":
      case "briefs": {
        const shorts = g.category === "briefs" || /short|bermuda|pantaloncin/.test(name);
        const hemLeg = g.category === "briefs" ? 0.12 : shorts ? 0.62 : 1.97;
        const rise = g.category === "briefs" ? 0.21 : 0.255;
        const base = g.category === "briefs" ? 0.002 : g.category === "jeans" ? 0.006 : 0.008;
        return {
          slot: "bottom",
          region: (i, m) => (k[i] === 0 && tt[i] <= rise - m) || (isLeg(i) && t[i] <= hemLeg - m * 2),
          offset: (i) => {
            let o = base + (loose < 0 ? -0.002 : 0);
            if (isLeg(i)) o += (loose > 0 ? 0.03 : 0.008) * smooth(0.2, 1.9, t[i]) + (loose > 0 ? 0.008 : 0);
            // con gli stivali il fondo dei pantaloni scende sopra al gambale
            if (isLeg(i) && bootsOn) o += 0.02 * smooth(1.45, 1.8, t[i]);
            return o;
          },
          projection: "front",
          backMix: 0.3,
          smoothing: 8,
          cuts: { rise, legHem: hemLeg },
          legDrape: g.category === "briefs" ? undefined : { amount: loose > 0 ? 0.95 : loose < 0 ? 0.35 : 0.75, keep: loose > 0 ? 0.96 : loose < 0 ? 0.6 : 0.74 },
          fabric: g.category === "jeans" ? "denim" : "twill",
          roughness: g.category === "jeans" ? 0.85 : 0.9,
          renderOrder: 2,
        };
      }
      case "socks":
        return {
          slot: "socks",
          region: (i, m) => isLeg(i) && t[i] >= 1.62 + m,
          offset: () => 0.002,
          projection: "front",
          backMix: 0.2,
          smoothing: 4,
          cuts: { from: 1.62 },
          fabric: "rib",
          roughness: 0.95,
          renderOrder: 1,
        };
      case "shoes": {
        const boot = /boot|stival|anfib/.test(name);
        const from = boot ? 1.72 : 1.9;
        return {
          slot: "shoes",
          region: (i, m) => isLeg(i) && t[i] >= from + m,
          offset: (i) => 0.011 + 0.006 * smooth(from, 2.3, t[i]),
          projection: "side",
          backMix: 0,
          smoothing: 30,
          cuts: { from },
          fabric: "leather",
          roughness: 0.55,
          renderOrder: 3,
        };
      }
      default:
        return null;
    }
  }

  private rebuildGarments() {
    const c = this.cfg;
    if (!c || this.disposed) return;
    const wanted = new Map<WearSlot | "base-top" | "base-bottom", WearableGarment>();
    for (const slot of ["top", "bottom", "shoes", "socks"] as WearSlot[]) {
      const g = this.outfit[slot];
      if (g) wanted.set(slot, g);
    }
    if (!wanted.has("top") && c.sex === "female") wanted.set("base-top", BASE_LAYER.tank);
    if (!wanted.has("bottom")) wanted.set("base-bottom", BASE_LAYER.shorts);

    // rimuove ciò che non serve più
    for (const [key, gm] of this.garments) {
      const w = wanted.get(key);
      if (!w || w.id !== gm.garment.id || w.photoUrl?.split("?")[0] !== gm.garment.photoUrl?.split("?")[0] || w.fit !== gm.garment.fit) {
        this.root.remove(gm.mesh);
        gm.mesh.geometry.dispose();
        if (gm.trim) {
          this.root.remove(gm.trim);
          gm.trim.geometry.dispose();
          (gm.trim.material as THREE.Material).dispose();
        }
        (gm.mesh.material as THREE.Material).dispose();
        this.garments.delete(key);
      }
    }

    const regions: Region[] = [];
    let shoesOn = false;
    for (const [key, g] of wanted) {
      const spec = this.specFor(key, g);
      if (!spec) continue;
      regions.push(spec.region);
      if (spec.slot === "shoes") shoesOn = true;
      let gm = this.garments.get(key);
      if (!gm) {
        const { mat, uniforms } = garmentMaterial(spec);
        mat.color.set(g.color);
        uniforms.uAverage.value.set(g.color);
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = spec.renderOrder;
        gm = { key, spec, garment: g, mesh, uniforms, photo: null, trim: null };
        this.garments.set(key, gm);
        this.root.add(mesh);
        if (g.photoUrl) this.attachPhoto(gm, g.photoUrl);
      } else {
        gm.spec = spec;
      }
      this.buildGarmentGeometry(gm);
    }

    // Suola: con le scarpe l'avatar si alza di qualche millimetro.
    this.sole = shoesOn ? 0.018 : 0;
    this.root.position.y = this.sole;

    // pelle nascosta sotto ai capi (margine verso l'interno per non creare buchi ai bordi)
    const d = this.d;
    const covered = new Uint8Array(d.count);
    for (let i = 0; i < d.count; i++) if (regions.some((r) => r(i, 0.035))) covered[i] = 1;
    const src = d.parts.body;
    const kept: number[] = [];
    for (let t = 0; t < src.length; t += 3) {
      // si nasconde un triangolo solo se tutti e tre i vertici sono sotto un capo
      if (!(covered[src[t]] && covered[src[t + 1]] && covered[src[t + 2]])) kept.push(src[t], src[t + 1], src[t + 2]);
    }
    const idx = new Uint32Array(kept);
    this.body.geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    this.onChange?.();
  }

  /** Scarpa "costruita": loft di sezioni arrotondate attorno al piede, suola piatta, foto proiettata di lato. */
  private buildShoeGeometry(gm: GarmentMesh) {
    const d = this.d;
    const p = this.pos;
    const boot = (gm.spec.cuts.from ?? 1.9) < 1.8;
    const sole = 0.018;
    const S = 28; // sezioni lungo il piede
    const M = 28; // punti per sezione
    const pos: number[] = [], uvs: number[] = [], uv1: number[] = [], front: number[] = [], index: number[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (const side of ["l", "r"] as const) {
      const kind = side === "l" ? 3 : 4;
      const A = this.J[`${side}-ankle`];
      const T = this.J[`${side}-foot-1`];
      const f = new THREE.Vector3(T.x - A.x, 0, T.z - A.z).normalize();
      const lat = new THREE.Vector3().crossVectors(up, f).normalize();
      // misure del piede (sezioni lungo f)
      let s0 = Infinity, s1 = -Infinity;
      const pts: [number, number, number][] = [];
      for (let i = 0; i < d.count; i++) {
        if (!this.isBody[i] || d.kind[i] !== kind || d.limbT[i] < 1.97) continue;
        const o = i * 3;
        const dx = p[o] - A.x, dz = p[o + 2] - A.z;
        const sv = dx * f.x + dz * f.z;
        const wv = dx * lat.x + dz * lat.z;
        pts.push([sv, wv, p[o + 1]]);
        if (sv < s0) s0 = sv;
        if (sv > s1) s1 = sv;
      }
      if (!pts.length) continue;
      s0 -= 0.008;
      s1 += 0.012;
      const bins = 12;
      const wMin = new Array(bins).fill(Infinity), wMax = new Array(bins).fill(-Infinity), yMax = new Array(bins).fill(0);
      for (const [sv, wv, y] of pts) {
        const b = Math.min(bins - 1, Math.max(0, Math.floor(((sv - s0) / (s1 - s0)) * bins)));
        wMin[b] = Math.min(wMin[b], wv);
        wMax[b] = Math.max(wMax[b], wv);
        yMax[b] = Math.max(yMax[b], y);
      }
      for (let b = 0; b < bins; b++) {
        // bin vuoti: copia dal vicino
        if (!Number.isFinite(wMin[b])) { const nb = b > 0 ? b - 1 : b + 1; wMin[b] = wMin[nb]; wMax[b] = wMax[nb]; yMax[b] = yMax[nb]; }
      }
      const sample = (arr: number[], u: number) => {
        const x = Math.min(bins - 1, Math.max(0, u * bins - 0.5));
        const a = Math.floor(x), b = Math.min(bins - 1, a + 1), t = x - a;
        return arr[a] * (1 - t) + arr[b] * t;
      };
      const collar = A.y + (boot ? 0.11 : 0.012);
      const sAnkle = (0 - s0) / (s1 - s0);
      const yb = -sole;
      const topAll = Math.max(collar, ...yMax) + 0.01;
      const base = pos.length / 3;
      for (let j = 0; j <= S; j++) {
        const u = j / S;
        const sv = s0 + u * (s1 - s0);
        const lo = sample(wMin, u) - 0.007, hi = sample(wMax, u) + 0.007;
        const wc = (lo + hi) / 2;
        let hw = (hi - lo) / 2;
        let yt = Math.max(sample(yMax, u) + 0.009, 0.045);
        // tallone e collo del piede: la tomaia sale fino alla caviglia (o più su per gli stivali)
        yt = Math.max(yt, collar * (1 - smooth(sAnkle + 0.05, sAnkle + 0.28, u)) + yt * smooth(sAnkle + 0.05, sAnkle + 0.28, u));
        // punta e tallone arrotondati
        // punta arrotondata ma non a spillo (da davanti non deve sembrare un tacco)
        const tip = Math.sqrt(Math.max(0.0025, 1 - Math.pow(Math.max(0, (u - 0.72) / 0.28), 2)));
        // ultimo 8%: chiusura arrotondata del puntale (larghezza e altezza insieme)
        const nose = Math.sqrt(Math.max(0.0025, 1 - Math.pow(Math.max(0, (u - 0.92) / 0.08), 2)));
        const tipW = Math.max(0.42, tip) * nose;
        const heel = Math.sqrt(Math.max(0.0025, 1 - Math.pow(Math.max(0, (0.14 - u) / 0.14), 2)));
        hw *= tipW * heel;
        const toeDrop = (1 - tip) * (yt - yb) * 0.35;
        const ytop = yt - toeDrop;
        const mid = (ytop + yb) / 2, hh = ((ytop - yb) / 2) * (0.35 + 0.65 * nose);
        for (let m = 0; m < M; m++) {
          const th = (m / M) * Math.PI * 2;
          const c = Math.cos(th), sn = Math.sin(th);
          const ex = sn < 0 ? 0.18 : 0.6; // fondo quasi piatto, tomaia arrotondata
          const x = hw * Math.sign(c) * Math.pow(Math.abs(c), 0.55) * (sn < 0 ? 1.04 : 1);
          const y = mid + hh * Math.sign(sn) * Math.pow(Math.abs(sn), ex);
          const wx = wc + x;
          const X = A.x + f.x * sv + lat.x * wx;
          const Z = A.z + f.z * sv + lat.z * wx;
          pos.push(X, y, Z);
          uvs.push(u, (y - yb) / (topAll - yb));
          uv1.push((X + Z) * 40, y * 40);
          front.push(Math.abs(c) * 1.2 - 0.2);
        }
      }
      for (let j = 0; j < S; j++) {
        for (let m = 0; m < M; m++) {
          const a = base + j * M + m, b = base + j * M + ((m + 1) % M);
          const c2 = a + M, d2 = b + M;
          index.push(a, c2, b, b, c2, d2);
        }
      }
      // tappi
      for (const [j, flip] of [[0, true], [S, false]] as const) {
        const center = pos.length / 3;
        let cx = 0, cy = 0, cz = 0;
        for (let m = 0; m < M; m++) { const o = (base + j * M + m) * 3; cx += pos[o]; cy += pos[o + 1]; cz += pos[o + 2]; }
        pos.push(cx / M, cy / M, cz / M);
        uvs.push(j / S, 0.5);
        uv1.push(0, 0);
        front.push(0);
        for (let m = 0; m < M; m++) {
          const a = base + j * M + m, b = base + j * M + ((m + 1) % M);
          if (flip) index.push(center, a, b); else index.push(center, b, a);
        }
      }
    }
    const geo = gm.mesh.geometry;
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute("uv1", new THREE.Float32BufferAttribute(uv1, 2));
    geo.setAttribute("aFront", new THREE.Float32BufferAttribute(front, 1));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  private buildGarmentGeometry(gm: GarmentMesh) {
    if (gm.spec.slot === "shoes") return this.buildShoeGeometry(gm);
    const d = this.d;
    const spec = gm.spec;
    const tris = filterTriangles(d.parts.body, (i) => spec.region(i, 0));
    const p = this.pos;
    const n = this.bodyNormal.array as Float32Array;
    const rn = this.bodyRestN;
    const r = this.restM;
    const count = p.length / 3;
    const verts = new Float32Array(p.length);
    const uv = new Float32Array(count * 2);
    const uv1 = new Float32Array(count * 2);
    const front = new Float32Array(count);
    const used = new Uint8Array(count);
    for (let t = 0; t < tris.length; t++) used[tris[t]] = 1;

    // limiti della proiezione (posizioni a riposo, come la foto stesa)
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    const side = spec.projection === "side";
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      const a = side ? r[i * 3 + 2] : r[i * 3];
      const b = r[i * 3 + 1];
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < b0) b0 = b;
      // per le maglie il bordo alto della foto corrisponde alle spalle, non al colletto sul retro del collo
      if (b > b1 && !(spec.slot === "top" && d.kind[i] === 5)) b1 = b;
    }
    // vertici di bordo → spostati sulla linea di taglio (orli e colletti dritti invece che "a zig-zag")
    const snap = new Float32Array(count * 3);
    const adj = this.adj;
    const J = this.J;
    const cuts = spec.cuts;
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      let edge = false;
      for (let q = adj.start[i]; q < adj.start[i + 1]; q++) if (!used[adj.list[q]]) { edge = true; break; }
      if (!edge) continue;
      const kk = d.kind[i], t = d.limbT[i], tt = d.torsoT[i];
      let v: THREE.Vector3 | null = null;
      if (kk === 0 || kk === 5) {
        const options = [cuts.hem, cuts.collar, cuts.rise].filter((x): x is number => x !== undefined);
        let best: number | null = null;
        for (const x of options) if (best === null || Math.abs(x - tt) < Math.abs(best - tt)) best = x;
        const nearNeck = kk === 5 && d.neckR[i] < 0.75;
        if (best === cuts.collar && !nearNeck) best = null;
        if (best !== null && Math.abs(best - tt) < 0.09) v = new THREE.Vector3(0, (best - tt) * this.torsoLen, 0);
      } else if (kk === 1 || kk === 2) {
        const sd = kk === 1 ? "l" : "r";
        if (cuts.sleeve !== undefined && cuts.sleeve > 0 && Math.abs(cuts.sleeve - t) < 0.2) {
          const seg = t < 1 ? J[`${sd}-elbow`].clone().sub(J[`${sd}-shoulder`]) : J[`${sd}-hand`].clone().sub(J[`${sd}-elbow`]);
          v = seg.multiplyScalar(cuts.sleeve - t);
        }
      } else if (kk === 3 || kk === 4) {
        const sd = kk === 3 ? "l" : "r";
        const target = cuts.legHem ?? cuts.from;
        if (target !== undefined && Math.abs(target - t) < 0.2 && t <= 2) {
          const seg = t < 1 ? J[`${sd}-knee`].clone().sub(J[`${sd}-upper-leg`]) : J[`${sd}-ankle`].clone().sub(J[`${sd}-knee`]);
          v = seg.multiplyScalar(target - t);
        }
      }
      if (v) { snap[i * 3] = v.x; snap[i * 3 + 1] = v.y; snap[i * 3 + 2] = v.z; }
    }
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      const o = i * 3;
      verts[o] = p[o] + snap[o] + n[o] * 0.002;
      verts[o + 1] = p[o + 1] + snap[o + 1] + n[o + 1] * 0.002;
      verts[o + 2] = p[o + 2] + snap[o + 2] + n[o + 2] * 0.002;
    }
    // prima si leviga la superficie (via capezzoli, ombelico, scapole), poi la si "gonfia" lungo le normali levigate
    taubin(verts, used, this.adj, spec.smoothing);
    const sn = new Float32Array(p.length);
    computeNormals(verts, tris, sn);
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      const o = i * 3;
      const off = spec.offset(i);
      verts[o] += sn[o] * off;
      verts[o + 1] += sn[o + 1] * off;
      verts[o + 2] += sn[o + 2] * off;
    }
    if (spec.drape) this.drapeTorso(verts, used, spec.drape);
    if (spec.legDrape) this.drapeLegs(verts, used, spec.legDrape.amount, spec.legDrape.keep);
    taubin(verts, used, this.adj, spec.drape || spec.legDrape ? 3 : 2);
    const sole = spec.slot === "shoes" ? 0.018 : 0;
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      const o = i * 3;
      if (sole && r[o + 1] < 0.035) {
        // suola: la parte bassa della scarpa scende fino a terra e si allarga
        const k = 1 - r[o + 1] / 0.035;
        verts[o + 1] -= sole * k;
        verts[o] += n[o] * 0.005 * k;
        verts[o + 2] += n[o + 2] * 0.006 * k;
      }
      const a = side ? r[o + 2] : r[o];
      uv[i * 2] = (a - a0) / Math.max(1e-6, a1 - a0);
      uv[i * 2 + 1] = Math.min(1, (r[o + 1] - b0) / Math.max(1e-6, b1 - b0));
      // seconda UV in scala reale per la trama del tessuto (≈ 2,5 cm per ripetizione)
      uv1[i * 2] = (p[o] + p[o + 2] * 0.7) * 40;
      uv1[i * 2 + 1] = p[o + 1] * 40;
      front[i] = side ? Math.abs(rn[o]) * 1.2 - 0.2 : rn[o + 2];
    }
    const geo = gm.mesh.geometry;
    geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("uv1", new THREE.BufferAttribute(uv1, 2));
    geo.setAttribute("aFront", new THREE.BufferAttribute(front, 1));
    geo.setIndex(new THREE.BufferAttribute(tris, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    this.buildTrims(gm, verts, tris, geo.getAttribute("normal").array as Float32Array);
  }

  /**
   * Finiture del capo, costruite sui bordi veri della mesh: costine a colletto, orlo e polsini,
   * cinta e orli dei pantaloni, cappuccio e tasca a marsupio delle felpe.
   * Coprono anche il bordo "a gradini" della mesh, che da vicino si notava.
   */
  private buildTrims(gm: GarmentMesh, v: Float32Array, tris: Uint32Array, nrm: Float32Array) {
    const spec = gm.spec;
    const cat = gm.garment.category;
    if (gm.key.startsWith("base-") || spec.slot === "socks" || spec.slot === "shoes" || cat === "tank") return;
    const d = this.d, J = this.J;
    const scale = this.torsoLen / 0.6;
    const heavy = cat === "hoodie" || cat === "crewneck";
    const pos: number[] = [], uv: number[] = [], uv1: number[] = [], index: number[] = [];

    // centro del capo, per orientare le fasce verso il tessuto
    let gx = 0, gy = 0, gz = 0, gn = 0;
    for (let t = 0; t < tris.length; t++) { const o = tris[t] * 3; gx += v[o]; gy += v[o + 1]; gz += v[o + 2]; gn++; }
    const gc = new THREE.Vector3(gx / gn, gy / gn, gz / gn);

    // solo i bordi veri del capo: i piccoli buchi della mesh non diventano costine
    const perim = (loop: number[]) => {
      let L = 0;
      for (let k = 0; k < loop.length; k++) {
        const a = loop[k] * 3, b = loop[(k + 1) % loop.length] * 3;
        L += Math.hypot(v[a] - v[b], v[a + 1] - v[b + 1], v[a + 2] - v[b + 2]);
      }
      return L;
    };
    const loops = boundaryLoops(tris)
      .map((x) => ({ ...x, L: perim(x.loop) }))
      .filter((x) => x.L > 0.14 * scale)
      .sort((x, y) => y.L - x.L)
      .slice(0, 6);
    let collar: THREE.Vector3[] | null = null;
    let hemY = Infinity;
    for (const { loop, closed } of loops) {
      const n = loop.length;
      const at = (k: number) => (closed ? (k + n) % n : Math.min(n - 1, Math.max(0, k)));
      // posizioni levigate lungo l'anello (il bordo della mesh è a gradini)
      let P = loop.map((i) => new THREE.Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]));
      const N0 = loop.map((i) => new THREE.Vector3(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]));
      for (let it = 0; it < 10; it++) P = P.map((p, k) => (!closed && (k === 0 || k === n - 1) ? p : p.clone().multiplyScalar(0.5).addScaledVector(P[at(k - 1)].clone().add(P[at(k + 1)]), 0.25)));
      const c = P.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / n);
      let arms = 0, legs = 0;
      for (const i of loop) { const k = d.kind[i]; if (k === 1 || k === 2) arms++; if (k === 3 || k === 4) legs++; }
      let type: "collar" | "hem" | "cuff" | "waist" | "legHem";
      if (spec.slot === "bottom") type = legs > n / 2 ? "legHem" : "waist";
      else type = arms > n / 2 ? "cuff" : c.y > Math.min(J["l-shoulder"].y, J["r-shoulder"].y) - 0.06 * scale ? "collar" : "hem";
      // la cinta resta sotto alla maglia: si disegna solo se sopra non c'è niente (o una canotta)
      const topCat = this.outfit.top?.category;
      if (type === "waist" && topCat && topCat !== "tank") continue;
      if (type === "hem") hemY = Math.min(hemY, c.y);
      if (type === "collar" && closed) collar = P;
      const [rN, rB] =
        type === "collar" ? (heavy ? [0.005, 0.01] : [0.0035, 0.007]) :
        type === "hem" ? (heavy ? [0.006, 0.024] : [0.003, 0.006]) :
        type === "cuff" ? (heavy ? [0.006, 0.022] : [0.003, 0.006]) :
        type === "waist" ? [0.005, 0.02] : [0.004, 0.007];
      const toGarment = gc.clone().sub(c);
      const M = 10;
      const base = pos.length / 3;
      let arc = 0;
      const steps = closed ? n : n - 1;
      for (let k = 0; k <= steps; k++) {
        const p = P[k % n];
        if (k > 0) arc += p.distanceTo(P[(k - 1) % n]);
        const T = P[at(k + 1)].clone().sub(P[at(k - 1)]).normalize();
        // verso l'esterno dell'anello (le normali della mesh sul bordo sono poco affidabili)
        const N = p.clone().sub(c);
        N.addScaledVector(T, -N.dot(T));
        if (N.lengthSq() < 1e-10) N.copy(N0[k % n]);
        N.normalize();
        const B = new THREE.Vector3().crossVectors(T, N).normalize();
        if (B.dot(toGarment) < 0) B.negate();
        // colletto: la costina scende sul tessuto; orli e polsini: la fascia continua il capo oltre il bordo
        const center = type === "collar"
          ? p.clone().addScaledVector(B, rB * 0.65).addScaledVector(N, rN * 0.7)
          : p.clone().addScaledVector(B, -rB * 0.6).addScaledVector(N, rN * 0.15);
        for (let j = 0; j <= M; j++) {
          const th = (j / M) * Math.PI * 2;
          const q = center.clone().addScaledVector(N, Math.cos(th) * rN).addScaledVector(B, Math.sin(th) * rB);
          pos.push(q.x, q.y, q.z);
          uv.push(arc * 10, j / M);
          uv1.push(arc * 10, (j / M) * 0.4);
        }
      }
      for (let k = 0; k < steps; k++) {
        for (let j = 0; j < M; j++) {
          const a = base + k * (M + 1) + j, b = a + 1, c2 = a + M + 1, d2 = c2 + 1;
          index.push(a, c2, b, b, c2, d2);
        }
      }
    }

    if (cat === "hoodie") {
      // superficie del busto (tessuto), per appoggiarci sopra cappuccio e tasca
      const ids: number[] = [];
      for (let t = 0; t < tris.length; t++) { const i = tris[t]; if (d.kind[i] === 0 || d.kind[i] === 5) ids.push(i); }
      const cx = (J.pelvis.x + J.neck.x) / 2;
      let cz = 0;
      for (const i of ids) cz += v[i * 3 + 2];
      cz /= Math.max(1, ids.length);
      const hull = radialHull(v, ids, cx, cz);
      const place = (x: number, y: number, z: number, gap: number) => {
        const a = Math.atan2(z - cz, x - cx), r = Math.hypot(x - cx, z - cz);
        const rh = hull(a, y);
        if (rh > 0 && r < rh + gap) {
          const f = (rh + gap) / Math.max(r, 1e-4);
          return [cx + (x - cx) * f, y, cz + (z - cz) * f];
        }
        return [x, y, z];
      };
      /** Punto sul davanti del capo a distanza dx dal centro: raggio contro i soli triangoli del davanti, in basso. */
      const frontTris: number[] = [];
      if (Number.isFinite(hemY)) {
        for (let t = 0; t < tris.length; t += 3) {
          const i0 = tris[t], i1 = tris[t + 1], i2 = tris[t + 2];
          const y = (v[i0 * 3 + 1] + v[i1 * 3 + 1] + v[i2 * 3 + 1]) / 3;
          const z = (v[i0 * 3 + 2] + v[i1 * 3 + 2] + v[i2 * 3 + 2]) / 3;
          if (y > hemY - 0.02 && y < hemY + 0.25 * scale && z > cz) frontTris.push(i0, i1, i2);
        }
      }
      const frontGeo = new THREE.BufferGeometry();
      frontGeo.setAttribute("position", new THREE.BufferAttribute(v, 3));
      frontGeo.setIndex(frontTris);
      const frontMesh = new THREE.Mesh(frontGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const ray = new THREE.Raycaster();
      const frontPoint = (dx: number, y: number) => {
        ray.set(new THREE.Vector3(cx + dx, y, cz + 1), new THREE.Vector3(0, 0, -1));
        const hit = ray.intersectObject(frontMesh, false)[0];
        const z = hit ? hit.point.z : cz + (hull(Math.PI / 2, y) || 0.13);
        return [cx + dx, y, z + 0.005];
      };

      if (collar) {
        // cappuccio abbassato: un "rotolo" che parte dal colletto e ricade sulla schiena
        const P = collar as THREE.Vector3[];
        const n = P.length;
        const nc = P.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / n);
        const V = 16;
        const base = pos.length / 3;
        for (let k = 0; k <= n; k++) {
          const p = P[k % n];
          const H = new THREE.Vector3(p.x - nc.x, 0, p.z - nc.z);
          const len = H.length();
          if (len > 1e-5) H.multiplyScalar(1 / len);
          const backness = Math.max(0, -H.z);
          const w = smooth(0.15, 0.7, -H.z);
          for (let j = 0; j <= V; j++) {
            const t = j / V;
            const out = (0.035 * Math.sin(Math.PI * t) + 0.015 * t) * (0.35 + 0.65 * backness) * w * scale;
            const up = (0.02 * Math.sin(Math.PI * t * 0.8) - (0.03 + 0.15 * backness) * Math.pow(t, 1.5)) * w * scale;
            const q = place(p.x + H.x * out, p.y + up, p.z + H.z * out, (0.004 + 0.01 * Math.sin(Math.PI * t)) * w);
            pos.push(q[0], q[1], q[2]);
            uv.push(k / n, t);
            uv1.push((k / n) * 12, t * 4);
          }
        }
        for (let k = 0; k < n; k++) {
          for (let j = 0; j < V; j++) {
            const a = base + k * (V + 1) + j, b = a + 1, c2 = a + V + 1, d2 = c2 + 1;
            index.push(a, c2, b, b, c2, d2);
          }
        }
      }

      const pocketEdge: THREE.Vector3[] = [];
      if (Number.isFinite(hemY)) {
        // tasca a marsupio sul davanti, sopra l'orlo
        const X = 12, Y = 7;
        const grid: [number, number, number[]][] = [];
        const y0 = hemY + 0.035 * scale, y1 = hemY + 0.17 * scale;
        const base = pos.length / 3;
        for (let j = 0; j <= Y; j++) {
          const t = j / Y;
          const y = y0 + (y1 - y0) * t;
          const half = (0.115 - 0.03 * t) * scale;
          for (let i = 0; i <= X; i++) {
            const q = frontPoint((i / X - 0.5) * 2 * half, y);
            pos.push(q[0], q[1], q[2]);
            if (i === 0 || i === X || j === Y) grid.push([i, j, q]);
            uv.push(i / X, t);
            uv1.push((i / X) * 3, t * 1.5);
          }
        }
        for (let j = 0; j < Y; j++) {
          for (let i = 0; i < X; i++) {
            const a = base + j * (X + 1) + i, b = a + 1, c2 = a + X + 1, d2 = c2 + 1;
            index.push(a, b, c2, b, d2, c2);
          }
        }
        // contorno: lato sinistro dal basso, bordo alto, lato destro verso il basso
        const get = (i: number, j: number) => grid.find((g) => g[0] === i && g[1] === j)![2];
        for (let j = 0; j <= Y; j++) pocketEdge.push(new THREE.Vector3(...get(0, j)));
        for (let i = 1; i <= X; i++) pocketEdge.push(new THREE.Vector3(...get(i, Y)));
        for (let j = Y - 1; j >= 0; j--) pocketEdge.push(new THREE.Vector3(...get(X, j)));
      }
      if (pocketEdge.length > 2) {
        // bordino della tasca (lati e bordo alto), come una cucitura in rilievo
        const M = 6, r = 0.0035;
        const base = pos.length / 3;
        for (let k = 0; k < pocketEdge.length; k++) {
          const p = pocketEdge[k];
          const T = pocketEdge[Math.min(pocketEdge.length - 1, k + 1)].clone().sub(pocketEdge[Math.max(0, k - 1)]).normalize();
          const N = new THREE.Vector3(p.x - cx, 0, p.z - cz).normalize();
          N.addScaledVector(T, -N.dot(T)).normalize();
          const B = new THREE.Vector3().crossVectors(T, N).normalize();
          for (let j = 0; j <= M; j++) {
            const th = (j / M) * Math.PI * 2;
            const q = p.clone().addScaledVector(N, Math.cos(th) * r + 0.001).addScaledVector(B, Math.sin(th) * r);
            pos.push(q.x, q.y, q.z);
            uv.push(k / pocketEdge.length, j / M);
            uv1.push(k * 0.3, (j / M) * 0.2);
          }
        }
        for (let k = 0; k < pocketEdge.length - 1; k++) {
          for (let j = 0; j < M; j++) {
            const a = base + k * (M + 1) + j, b = a + 1, c2 = a + M + 1, d2 = c2 + 1;
            index.push(a, c2, b, b, c2, d2);
          }
        }
      }
      frontGeo.dispose();
      (frontMesh.material as THREE.Material).dispose();
    }

    if (!pos.length) return;
    if (!gm.trim) {
      const base = gm.photo?.average ?? new THREE.Color(gm.garment.color);
      const mat = new THREE.MeshPhysicalMaterial({
        color: trimColor(base),
        roughness: 0.92,
        metalness: 0,
        sheen: 0.5,
        sheenRoughness: 0.8,
        normalMap: fabricNormalMap(spec.slot === "bottom" ? spec.fabric : "rib"),
        normalScale: new THREE.Vector2(0.6, 0.6),
        side: THREE.DoubleSide,
      });
      mat.normalMap!.channel = 1;
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = spec.renderOrder + 1;
      gm.trim = mesh;
      this.root.add(mesh);
    }
    const geo = gm.trim.geometry;
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("uv1", new THREE.Float32BufferAttribute(uv1, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  /**
   * Caduta sul busto: per ogni direzione attorno al busto si prende il raggio massimo dalle ascelle in giù
   * (petto, scapole, pancia) e i punti più interni (vita, addominali, schiena) vengono spinti fino lì.
   * Il tessuto "cade" dal punto più sporgente invece di aderire al corpo.
   */
  private drapeTorso(v: Float32Array, used: Uint8Array, amount: number) {
    const d = this.d, J = this.J;
    const scale = this.torsoLen / 0.6;
    const yTop = Math.min(J["l-shoulder"].y, J["r-shoulder"].y) - 0.075 * scale;
    const cx = (J.pelvis.x + J.neck.x) / 2;
    const ids: number[] = [];
    let zs = 0, yMin = Infinity;
    for (let i = 0; i < d.count; i++) {
      if (!used[i] || d.kind[i] !== 0) continue;
      const y = v[i * 3 + 1];
      if (y > yTop + 0.03 * scale) continue;
      ids.push(i);
      zs += v[i * 3 + 2];
      if (y < yMin) yMin = y;
    }
    if (ids.length < 50) return;
    const cz = zs / ids.length;
    const A = 72, H = 36;
    const span = Math.max(1e-3, yTop + 0.03 * scale - yMin);
    const hb = (y: number) => Math.min(H - 1, Math.max(0, Math.floor(((y - yMin) / span) * H)));
    const ab = (x: number, z: number) => (Math.atan2(z - cz, x - cx) / (Math.PI * 2) + 1) * A;
    const binMax = new Float32Array(A * H);
    for (const i of ids) {
      const o = i * 3, x = v[o] - cx, z = v[o + 2] - cz;
      const k = hb(v[o + 1]) * A + (Math.floor(ab(v[o], v[o + 2])) % A);
      binMax[k] = Math.max(binMax[k], Math.hypot(x, z));
    }
    // dall'alto verso il basso: il raggio "trattenuto" è il massimo incontrato finora
    const target = new Float32Array(A * H);
    const run = new Float32Array(A);
    for (let h = H - 1; h >= 0; h--) {
      for (let a = 0; a < A; a++) {
        const m = binMax[h * A + a];
        if (m > 0) run[a] = Math.max(run[a] * 0.997, m);
        target[h * A + a] = run[a];
      }
    }
    // levigatura circolare per non creare spigoli
    const tmp = new Float32Array(A);
    for (let h = 0; h < H; h++) {
      for (let pass = 0; pass < 3; pass++) {
        for (let a = 0; a < A; a++) tmp[a] = 0.25 * target[h * A + ((a + A - 1) % A)] + 0.5 * target[h * A + a] + 0.25 * target[h * A + ((a + 1) % A)];
        target.set(tmp, h * A);
      }
    }
    for (const i of ids) {
      const o = i * 3, x = v[o] - cx, z = v[o + 2] - cz;
      const r = Math.hypot(x, z);
      if (r < 1e-4) continue;
      const af = ab(v[o], v[o + 2]);
      const a0 = Math.floor(af) % A, a1 = (a0 + 1) % A, w = af - Math.floor(af);
      const h = hb(v[o + 1]);
      const rt = target[h * A + a0] * (1 - w) + target[h * A + a1] * w;
      if (rt <= r) continue;
      const k = amount * smooth(yTop + 0.03 * scale, yTop - 0.05 * scale, v[o + 1]);
      const f = (r + (rt - r) * k) / r;
      v[o] = cx + x * f;
      v[o + 2] = cz + z * f;
    }
  }

  /** Caduta sulle gambe: dalla coscia in giù la gamba del pantalone scende quasi dritta (keep = quanto si stringe). */
  private drapeLegs(v: Float32Array, used: Uint8Array, amount: number, keep: number) {
    const d = this.d, J = this.J;
    const A = 48, T = 32, t0 = 0.35, t1 = 2.0;
    for (const sd of ["l", "r"] as const) {
      const kind = sd === "l" ? 3 : 4;
      const H = J[`${sd}-upper-leg`], K = J[`${sd}-knee`], N = J[`${sd}-ankle`];
      const ax = { x: 0, z: 0 };
      const axis = (t: number) => {
        if (t < 1) { ax.x = H.x + (K.x - H.x) * t; ax.z = H.z + (K.z - H.z) * t; }
        else { const u = Math.min(1, t - 1); ax.x = K.x + (N.x - K.x) * u; ax.z = K.z + (N.z - K.z) * u; }
        return ax;
      };
      const ids: number[] = [];
      for (let i = 0; i < d.count; i++) if (used[i] && d.kind[i] === kind && d.limbT[i] >= t0 - 0.1) ids.push(i);
      if (ids.length < 30) continue;
      const tb = (t: number) => Math.min(T - 1, Math.max(0, Math.floor(((t - t0) / (t1 - t0)) * T)));
      const binMax = new Float32Array(A * T);
      const polar = (i: number) => {
        const c = axis(d.limbT[i]);
        const x = v[i * 3] - c.x, z = v[i * 3 + 2] - c.z;
        return { c: { x: c.x, z: c.z }, x, z, r: Math.sqrt(x * x + z * z), a: (Math.atan2(z, x) / (Math.PI * 2) + 1) * A };
      };
      for (const i of ids) {
        if (d.limbT[i] < t0) continue;
        const p = polar(i);
        const k = tb(d.limbT[i]) * A + (Math.floor(p.a) % A);
        binMax[k] = Math.max(binMax[k], p.r);
      }
      const decay = Math.pow(keep, 1 / T);
      const target = new Float32Array(A * T);
      const run = new Float32Array(A);
      for (let h = 0; h < T; h++) {
        for (let a = 0; a < A; a++) {
          const m = binMax[h * A + a];
          run[a] = Math.max(run[a] * decay, m);
          target[h * A + a] = run[a];
        }
      }
      const tmp = new Float32Array(A);
      for (let h = 0; h < T; h++) {
        for (let pass = 0; pass < 4; pass++) {
          for (let a = 0; a < A; a++) tmp[a] = 0.25 * target[h * A + ((a + A - 1) % A)] + 0.5 * target[h * A + a] + 0.25 * target[h * A + ((a + 1) % A)];
          target.set(tmp, h * A);
        }
      }
      for (const i of ids) {
        const t = d.limbT[i];
        if (t < t0) continue;
        const p = polar(i);
        if (p.r < 1e-4) continue;
        const a0 = Math.floor(p.a) % A, a1 = (a0 + 1) % A, w = p.a - Math.floor(p.a);
        const h = tb(t);
        const rt = target[h * A + a0] * (1 - w) + target[h * A + a1] * w;
        if (rt <= p.r) continue;
        const k = amount * smooth(t0, t0 + 0.25, t);
        const f = (p.r + (rt - p.r) * k) / p.r;
        v[i * 3] = p.c.x + p.x * f;
        v[i * 3 + 2] = p.c.z + p.z * f;
      }
    }
  }

  private attachPhoto(gm: GarmentMesh, url: string) {
    const version = ++this.photoVersion;
    loadGarmentPhoto(url)
      .then((photo) => {
        if (this.disposed || this.garments.get(gm.key) !== gm) return;
        gm.photo = photo;
        const mat = gm.mesh.material as THREE.MeshPhysicalMaterial;
        mat.map = photo.texture;
        mat.color.set("#ffffff");
        gm.uniforms.uAverage.value.copy(photo.average);
        gm.uniforms.uHasMap.value = 1;
        mat.sheenColor.copy(photo.average).lerp(new THREE.Color("#ffffff"), 0.3);
        mat.needsUpdate = true;
        if (gm.trim) (gm.trim.material as THREE.MeshPhysicalMaterial).color.copy(trimColor(photo.average));
        this.onChange?.();
      })
      .catch((e) => {
        if (version === this.photoVersion) console.warn("[avatar] foto del capo non utilizzabile, uso il colore:", e);
      });
  }

  /** Promessa che si risolve quando tutte le foto dei capi indossati sono pronte (o fallite). */
  async ready() {
    const urls = [...this.garments.values()].map((g) => g.garment.photoUrl).filter((u): u is string => Boolean(u));
    await Promise.allSettled(urls.map((u) => loadGarmentPhoto(u)));
  }

  dispose() {
    this.disposed = true;
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.geometry !== this.body.geometry) m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => mat.dispose());
    });
    this.body.geometry.dispose();
    this.irisMat.map?.dispose();
  }
}

function mergeIndexed(geos: THREE.BufferGeometry[]) {
  // fusione minimale di geometrie indicizzate con position + uv
  let vCount = 0, iCount = 0;
  for (const g of geos) { vCount += g.getAttribute("position").count; iCount += g.getIndex()!.count; }
  const pos = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const fade = new Float32Array(vCount);
  const idx = new Uint32Array(iCount);
  let vo = 0, io = 0;
  for (const g of geos) {
    const p = g.getAttribute("position");
    const u = g.getAttribute("uv");
    pos.set(p.array as Float32Array, vo * 3);
    if (u) uv.set(u.array as Float32Array, vo * 2);
    const f = g.getAttribute("aFade");
    if (f) fade.set(f.array as Float32Array, vo);
    const ix = g.getIndex()!;
    for (let k = 0; k < ix.count; k++) idx[io + k] = ix.getX(k) + vo;
    vo += p.count;
    io += ix.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.setAttribute("aFade", new THREE.BufferAttribute(fade, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
