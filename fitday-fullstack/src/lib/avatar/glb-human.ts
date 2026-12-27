import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AvatarConfig, AvatarSex } from "@/lib/avatar-config";
import { applyAvatarConfig, GLB_URL, TSHIRT_URL } from "./glb-avatar-morphs";
import { loadGarmentPhoto } from "./garment-photo";
import type { Outfit, WearableGarment, WearSlot } from "./outfit-types";
import { createWarp, findTshirtPoints, type Point } from "./tshirt-warp";

/**
 * Avatar umano basato sui modelli GLB di Blender (uomo e donna, public/avatar/*.glb), in three.js puro.
 *
 * - Corpo: shape key (peso, muscoli, altezza, viso…) guidate da AvatarConfig (vedi glb-avatar-morphs.ts).
 * - Magliette: mesh 3D proprie (slim, regular, oversize) con la foto adattata punto per punto (tshirt-warp.ts).
 * - Altri capi: gusci ricavati dalla pelle stessa (stessi vertici e stesse shape key, gonfiati lungo la normale),
 *   quindi seguono ogni morph. I bordi (orlo, scollo, maniche) sono tagli per-pixel nello shader.
 * - Foto del capo: proiettata sul davanti; fianchi e retro usano il colore medio.
 *   Se la foto manca (o non si carica) il capo è un indumento di base del colore del capo.
 * - Senza capo in una zona: mutande (e top per la donna) di base.
 */

type Spec = {
  slot: WearSlot;
  /** Distanza (m) dalla pelle. */
  offset: number;
  /** Valore con segno (m): ≥ 0 = coperto. `arm` = vertice del braccio. Coordinate del corpo neutro, `H` altezza neutra. */
  cut: (x: number, z: number, arm: boolean, H: number) => number;
  /** Il capo ha una foto da proiettare sul davanti. */
  photo: boolean;
  roughness: number;
  order: number;
};

type Marks = { crotch: number; waist: number; neck: number; knee: number; ankle: number; armX: number; shoulder: [number, number]; sleeveShort: number; sleeveLong: number };
const MARKS: Record<AvatarSex, Marks> = {
  // frazioni dell’altezza; x, spalla [x, altezza] e lunghezza maniche (lungo il braccio) in metri, sul corpo neutro
  male: { crotch: 0.462, waist: 0.595, neck: 0.828, knee: 0.27, ankle: 0.075, armX: 0.235, shoulder: [0.19, 1.42], sleeveShort: 0.24, sleeveLong: 0.4 },
  female: { crotch: 0.409, waist: 0.63, neck: 0.805, knee: 0.27, ankle: 0.07, armX: 0.215, shoulder: [0.17, 1.3], sleeveShort: 0.21, sleeveLong: 0.36 },
};

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

function specFor(g: WearableGarment, sex: AvatarSex): Spec | null {
  const m = MARKS[sex];
  const name = (g.name ?? "").toLowerCase();
  const loose = g.fit === "relaxed" || g.fit === "oversized" || g.fit === "wide" ? 1 : g.fit === "slim" ? -1 : 0;
  const neckLimit = (x: number, z: number, H: number) => m.neck * H + 0.25 * clamp(Math.abs(x) - 0.05, 0, 0.15) - z;

  const top = (hem: number, sleeve: number | null, offset: number, rough: number): Spec => ({
    slot: "top",
    offset: offset + loose * 0.004,
    photo: true,
    roughness: rough,
    order: 4,
    cut: (x, z, arm, H) => {
      const collar = neckLimit(x, z, H);
      if (arm) {
        // distanza dalla spalla lungo l’asse del braccio (A-pose): così il pollice non resta coperto
        const along = (Math.abs(x) - m.shoulder[0]) * 0.61 + (m.shoulder[1] - z) * 0.79;
        return Math.min(collar, sleeve === null ? -1 : sleeve - along);
      }
      return Math.min(collar, z - hem * H);
    },
  });

  switch (g.category) {
    case "tshirt":
      return top(sex === "male" ? 0.535 : 0.56, m.sleeveShort, 0.007, 0.9);
    case "crewneck":
      return top(sex === "male" ? 0.53 : 0.555, m.sleeveLong, 0.01, 0.92);
    case "hoodie":
      return top(sex === "male" ? 0.515 : 0.535, m.sleeveLong, 0.015, 0.95);
    case "tank":
      return top(sex === "male" ? 0.54 : 0.565, null, 0.004, 0.9);
    case "jeans":
    case "trousers": {
      const shorts = /short|bermuda|pantaloncin/.test(name);
      // i pantaloni lunghi scendono dentro la scarpa, così non resta pelle scoperta alla caviglia
      const hem = shorts ? m.knee + 0.03 : m.ankle - 0.022;
      return {
        slot: "bottom",
        offset: (g.category === "jeans" ? 0.006 : 0.008) + loose * 0.004,
        photo: true,
        roughness: g.category === "jeans" ? 0.85 : 0.9,
        order: 2,
        cut: (x, z, arm, H) => (arm ? -1 : Math.min(m.waist * H - z, z - hem * H)),
      };
    }
    case "briefs":
      // boxer per l'uomo, slip sgambato per la donna
      return {
        slot: "bottom",
        offset: 0.004,
        photo: false,
        roughness: 0.8,
        order: 2,
        cut: (x, z, arm, H) => {
          if (arm) return -1;
          const low = sex === "male" ? (m.crotch - 0.07) * H : (m.crotch - 0.005) * H + Math.max(0, Math.abs(x) - 0.02);
          return Math.min((m.waist - 0.035) * H - z, z - low);
        },
      };
    case "bra":
      return {
        slot: "top",
        offset: 0.005,
        photo: false,
        roughness: 0.8,
        order: 4,
        cut: (x, z, arm, H) => {
          if (arm) return -1;
          const band = Math.min(z - 0.71 * H, 0.775 * H - z, 0.15 - Math.abs(x));
          const strap = Math.min(Math.abs(x) - 0.055, 0.095 - Math.abs(x), z - 0.75 * H, neckLimit(x, z, H));
          return Math.max(band, strap);
        },
      };
    case "socks":
      return { slot: "socks", offset: 0.003, photo: false, roughness: 0.95, order: 1, cut: (_x, z, arm, H) => (arm ? -1 : (m.ankle + 0.09) * H - z) };
    default:
      return null;
  }
}

const BASE_LAYER = {
  bra: { id: "base-bra", category: "bra", color: "#4a4a50" },
  shorts: { id: "base-shorts", category: "briefs", color: "#4a4a50" },
} satisfies Record<string, WearableGarment>;

type GarmentMesh = { key: string; garment: WearableGarment; mesh: THREE.Mesh; uniforms: ReturnType<typeof garmentMaterial>["uniforms"] };

const gltfCache = new Map<AvatarSex, Promise<THREE.Object3D>>();
function loadModel(sex: AvatarSex) {
  let p = gltfCache.get(sex);
  if (!p) {
    p = new GLTFLoader().loadAsync(GLB_URL[sex]).then((g) => g.scene);
    p.catch(() => gltfCache.delete(sex));
    gltfCache.set(sex, p);
  }
  return p;
}

const tshirtCache = new Map<AvatarSex, Promise<THREE.Object3D>>();
function loadTshirts(sex: AvatarSex) {
  let p = tshirtCache.get(sex);
  if (!p) {
    p = new GLTFLoader().loadAsync(TSHIRT_URL[sex]).then((g) => g.scene);
    p.catch(() => tshirtCache.delete(sex));
    tshirtCache.set(sex, p);
  }
  return p;
}

const tshirtFit = (fit: string | null | undefined) => (fit === "slim" ? "slim" : fit === "oversized" || fit === "relaxed" || fit === "wide" ? "oversize" : "regular");

/** Materiale dei capi: colore pieno finché non c'è la foto, poi foto davanti e colore medio su fianchi e retro. */
function garmentMaterial(color: string, roughness: number) {
  const uniforms = { uMap: { value: null as THREE.Texture | null }, uAvg: { value: new THREE.Color(color) }, uHasMap: { value: 0 } };
  const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness, metalness: 0, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aCut;\nattribute vec2 aProj;\nvarying float vCut;\nvarying vec2 vProj;\nvarying float vFront;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCut = aCut;\nvProj = aProj;\nvFront = normal.z;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCut;\nvarying vec2 vProj;\nvarying float vFront;\nuniform sampler2D uMap;\nuniform vec3 uAvg;\nuniform float uHasMap;")
      .replace("void main() {", "void main() {\n  if (vCut < 0.0) discard;")
      .replace(
        "#include <map_fragment>",
        "#include <map_fragment>\n  if (uHasMap > 0.5) { vec3 tc = texture2D(uMap, vProj).rgb; diffuseColor.rgb = mix(uAvg, tc, smoothstep(0.05, 0.45, vFront)); }",
      );
  };
  material.customProgramCacheKey = () => "glb-garment";
  return { material, uniforms };
}

/**
 * Scarpe un po' più piene di quelle del file: restano sopra al fondo dei pantaloni (che così non le bucano)
 * e sembrano meno "a forma di piede". La geometria è copiata: quella in cache non si tocca.
 */
function inflateShoe(source: THREE.BufferGeometry) {
  const geo = source.clone();
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const nor = geo.getAttribute("normal") as THREE.BufferAttribute;
  const d = 0.007;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * d, Math.max(0, pos.getY(i) + nor.getY(i) * d), pos.getZ(i) + nor.getZ(i) * d);
  }
  return geo;
}

export class GlbHuman {
  readonly root = new THREE.Group();
  /** Altezza (m) dell'avatar, utile per l'inquadratura. */
  height = 1.75;
  onChange: (() => void) | null = null;

  private cfg: AvatarConfig | null = null;
  private outfit: Outfit = {};
  private sex: AvatarSex | null = null;
  private model: THREE.Object3D | null = null;
  private skin: THREE.Mesh | null = null;
  private garments = new Map<string, GarmentMesh>();
  private disposed = false;
  private loadingSex: AvatarSex | null = null;

  setConfig(c: AvatarConfig) {
    this.cfg = c;
    this.height = c.heightCm / 100;
    if (this.sex !== c.sex) {
      void this.swapModel(c.sex);
      return;
    }
    if (this.model) {
      applyAvatarConfig(this.model, c);
      for (const gm of this.garments.values()) this.fitMorphs(gm.mesh);
      this.onChange?.();
    }
  }

  setOutfit(outfit: Outfit) {
    this.outfit = outfit;
    this.rebuildGarments();
  }

  async ready() {
    if (this.model) return;
    await new Promise<void>((resolve) => {
      const t = setInterval(() => {
        if (this.model || this.disposed) {
          clearInterval(t);
          resolve();
        }
      }, 30);
    });
  }

  private async swapModel(sex: AvatarSex) {
    if (this.loadingSex === sex) return;
    this.loadingSex = sex;
    const src = await loadModel(sex);
    if (this.disposed || this.cfg?.sex !== sex) return;
    this.clearGarments();
    if (this.model) this.root.remove(this.model);
    const model = src.clone(true);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = (mesh.material as THREE.Material).clone();
      const matName = (mesh.material as THREE.Material).name;
      if (matName.endsWith("_skin")) this.skin = mesh;
      if (matName.endsWith("_shoe") || matName.endsWith("_sole")) mesh.geometry = inflateShoe(mesh.geometry);
    });
    this.model = model;
    this.sex = sex;
    this.loadingSex = null;
    this.root.add(model);
    if (this.cfg) applyAvatarConfig(model, this.cfg);
    this.rebuildGarments();
    this.onChange?.();
  }

  /** Le magliette hanno shape key proprie (stessi nomi del corpo); i gusci condividono quelle della pelle. */
  private fitMorphs(mesh: THREE.Mesh) {
    if (this.cfg && mesh.morphTargetInfluences !== this.skin?.morphTargetInfluences) applyAvatarConfig(mesh, this.cfg);
  }

  private clearGarments() {
    for (const gm of this.garments.values()) {
      this.root.remove(gm.mesh);
      gm.mesh.geometry.dispose();
      (gm.mesh.material as THREE.Material).dispose();
    }
    this.garments.clear();
  }

  /** Scarpe e stivali sono mesh del modello (shoes_low / shoes_boot): si mostrano e si colorano. */
  private updateShoes() {
    const g = this.outfit.shoes;
    const boot = !!g && /boot|stival|anfib/i.test(g.name ?? "");
    for (const kind of ["shoes_low", "shoes_boot"] as const) {
      const node = this.model?.getObjectByName(kind);
      if (!node) continue;
      node.visible = !!g && boot === (kind === "shoes_boot");
      if (!node.visible || !g) continue;
      node.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat.name.endsWith("_shoe")) mat.color.set(g.color);
        else if (mat.name.endsWith("_sole")) mat.color.set(boot ? "#2b2420" : "#e9e6df");
      });
    }
  }

  private rebuildGarments() {
    if (!this.model || !this.skin || !this.cfg) return;
    this.updateShoes();
    const sex = this.cfg.sex;
    const wanted = new Map<string, WearableGarment>();
    for (const slot of ["top", "bottom", "socks"] as WearSlot[]) {
      const g = this.outfit[slot];
      if (g) wanted.set(slot, g);
    }
    if (!wanted.has("top") && sex === "female") wanted.set("top", BASE_LAYER.bra);
    if (!wanted.has("bottom")) wanted.set("bottom", BASE_LAYER.shorts);

    for (const [key, gm] of this.garments) {
      const w = wanted.get(key);
      if (!w || w.id !== gm.garment.id || w.color !== gm.garment.color || w.fit !== gm.garment.fit || w.photoUrl?.split("?")[0] !== gm.garment.photoUrl?.split("?")[0]) {
        this.root.remove(gm.mesh);
        gm.mesh.geometry.dispose();
        (gm.mesh.material as THREE.Material).dispose();
        this.garments.delete(key);
      }
    }
    for (const [key, g] of wanted) {
      if (this.garments.has(key)) continue;
      const spec = specFor(g, sex);
      if (!spec) continue;
      const gm = this.buildGarment(key, g, spec);
      if (!gm) continue;
      this.garments.set(key, gm);
      this.root.add(gm.mesh);
      if (g.category === "tshirt") {
        void this.dressTshirt(key, gm, sex);
        continue;
      }
      if (spec.photo && g.photoUrl) {
        const url = g.photoUrl;
        loadGarmentPhoto(url)
          .then((photo) => {
            if (this.disposed || this.garments.get(key) !== gm) return;
            gm.uniforms.uMap.value = photo.texture;
            gm.uniforms.uAvg.value.copy(photo.average);
            gm.uniforms.uHasMap.value = 1;
            this.onChange?.();
          })
          .catch(() => {
            /* senza foto resta l'indumento di base del colore del capo */
          });
      }
    }
    this.onChange?.();
  }

  /**
   * Sostituisce il guscio con la maglietta 3D della vestibilità giusta e vi adatta la foto.
   * Se il modello non si carica resta il guscio, con il colore del capo.
   */
  private async dressTshirt(key: string, gm: GarmentMesh, sex: AvatarSex) {
    const current = () => !this.disposed && this.sex === sex && this.garments.get(key) === gm;
    try {
      const scene = await loadTshirts(sex);
      if (!current()) return;
      const source = scene.getObjectByName(`tshirt_${tshirtFit(gm.garment.fit)}`) as THREE.Mesh | undefined;
      if (!source) return;
      const geo = source.geometry.clone();
      const n = geo.getAttribute("position").count;
      geo.setAttribute("aCut", new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
      geo.setAttribute("aProj", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      const mesh = new THREE.Mesh(geo, gm.mesh.material);
      mesh.morphTargetDictionary = source.morphTargetDictionary;
      mesh.morphTargetInfluences = source.morphTargetInfluences?.slice();
      mesh.renderOrder = gm.mesh.renderOrder;
      mesh.frustumCulled = false;
      this.fitMorphs(mesh);
      this.root.remove(gm.mesh);
      gm.mesh.geometry.dispose();
      gm.mesh = mesh;
      this.root.add(mesh);
      this.onChange?.();

      const url = gm.garment.photoUrl;
      const flat = source.userData.landmarks as number[] | undefined;
      if (!url || !flat) return;
      const photo = await loadGarmentPhoto(url);
      if (!current()) return;
      const points = findTshirtPoints(photo.mask);
      const warp = createWarp(points.map((_, i): Point => [flat[i * 2], flat[i * 2 + 1]]), points);
      const pos = geo.getAttribute("position") as THREE.BufferAttribute;
      const proj = geo.getAttribute("aProj") as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) {
        const [px, py] = warp(pos.getX(i), pos.getY(i));
        proj.setXY(i, px / photo.mask.width, 1 - py / photo.mask.height);
      }
      proj.needsUpdate = true;
      gm.uniforms.uMap.value = photo.texture;
      gm.uniforms.uAvg.value.copy(photo.average);
      gm.uniforms.uHasMap.value = 1;
      this.onChange?.();
    } catch (e) {
      console.warn("Maglietta 3D non disponibile:", e);
    }
  }

  private buildGarment(key: string, g: WearableGarment, spec: Spec): GarmentMesh | null {
    const skin = this.skin;
    if (!skin) return null;
    const src = skin.geometry as THREE.BufferGeometry;
    const pos = src.getAttribute("position") as THREE.BufferAttribute;
    const nor = src.getAttribute("normal") as THREE.BufferAttribute;
    const n = pos.count;
    const H = sexHeight(this.cfg!.sex);

    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3);
    const cut = new Float32Array(n);
    const proj = new Float32Array(n * 2);
    const armX = MARKS[this.cfg!.sex].armX;
    const crotchZ = MARKS[this.cfg!.sex].crotch * H;
    let xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      // glTF: Y su, davanti +Z. `y` è l'altezza.
      const arm = Math.abs(x) > armX && y > crotchZ + 0.05 * H;
      const c = spec.cut(x, y, arm, H);
      cut[i] = c;
      p[i * 3] = x + nor.getX(i) * spec.offset;
      p[i * 3 + 1] = y + nor.getY(i) * spec.offset;
      p[i * 3 + 2] = z + nor.getZ(i) * spec.offset;
      if (c >= 0) {
        xmin = Math.min(xmin, x); xmax = Math.max(xmax, x);
        zmin = Math.min(zmin, y); zmax = Math.max(zmax, y);
      }
    }
    if (!isFinite(xmin)) return null;
    for (let i = 0; i < n; i++) {
      proj[i * 2] = (pos.getX(i) - xmin) / Math.max(1e-4, xmax - xmin);
      proj[i * 2 + 1] = (pos.getY(i) - zmin) / Math.max(1e-4, zmax - zmin);
    }
    geo.setAttribute("position", new THREE.BufferAttribute(p, 3));
    geo.setAttribute("normal", nor);
    geo.setAttribute("aCut", new THREE.BufferAttribute(cut, 1));
    geo.setAttribute("aProj", new THREE.BufferAttribute(proj, 2));
    if (src.index) geo.setIndex(src.index);
    // stesse shape key del corpo: il capo segue ogni morph
    geo.morphAttributes = src.morphAttributes;
    geo.morphTargetsRelative = src.morphTargetsRelative;

    const { material: mat, uniforms } = garmentMaterial(g.color, spec.roughness);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = spec.order;
    mesh.frustumCulled = false;
    // le influenze dei morph sono quelle del corpo: stessa array, aggiornata a ogni frame
    mesh.morphTargetDictionary = skin.morphTargetDictionary;
    mesh.morphTargetInfluences = skin.morphTargetInfluences;
    return { key, garment: g, mesh, uniforms };
  }


  dispose() {
    this.disposed = true;
    this.clearGarments();
    this.root.clear();
  }
}

function sexHeight(sex: AvatarSex) {
  return sex === "male" ? 1.73 : 1.59;
}
