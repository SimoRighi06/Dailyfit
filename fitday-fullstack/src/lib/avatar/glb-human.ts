import * as THREE from "three";
import { loadGlb } from "./load-glb";
import type { AvatarConfig, AvatarSex } from "@/lib/avatar-config";
import { applyAvatarConfig, GLB_URL, modelUrl } from "./glb-avatar-morphs";
import { loadGarmentPhoto } from "./garment-photo";
import type { Outfit, WearableGarment, WearSlot } from "./outfit-types";
import { findPantsPoints, findSweatPoints, pantsModelPoints } from "./garment-warp";
import { createWarp, findTshirtPoints, type Mask, type Point } from "./tshirt-warp";

/**
 * Avatar umano basato sui modelli GLB di Blender (uomo e donna, public/avatar/*.glb), in three.js puro.
 *
 * - Corpo: shape key (peso, muscoli, altezza, viso…) guidate da AvatarConfig (vedi glb-avatar-morphs.ts).
 * - Magliette, felpe e pantaloni: mesh 3D proprie per ogni vestibilità, con la foto adattata punto per punto
 *   (tshirt-warp.ts, garment-warp.ts). Anche scarpe e capelli sono mesh proprie, scaricate solo quando servono.
 * - Intimo e calze (e i capi finché la mesh si scarica): gusci ricavati dalla pelle stessa (stessi vertici e stesse shape key, gonfiati lungo la normale),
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

type Part = { name: string; object: THREE.Object3D | null; failed: boolean };
/** Oltre questa attesa il capo si mostra comunque, con il solo colore. */
const PHOTO_WAIT_MS = 6000;
/** `fitted` = la mesh 3D del capo ha sostituito il guscio provvisorio. `done` = capo con foto: si risolve quando può essere mostrato. */
type GarmentMesh = { key: string; garment: WearableGarment; fitted?: boolean; done?: Promise<void>; mesh: THREE.Mesh; uniforms: ReturnType<typeof garmentMaterial>["uniforms"] };

const gltfCache = new Map<AvatarSex, Promise<THREE.Object3D>>();
function loadModel(sex: AvatarSex) {
  let p = gltfCache.get(sex);
  if (!p) {
    p = loadGlb(GLB_URL[sex]);
    p.catch(() => gltfCache.delete(sex));
    gltfCache.set(sex, p);
  }
  return p;
}

const partCache = new Map<string, Promise<THREE.Object3D>>();
function loadPart(name: string, sex: AvatarSex) {
  const url = modelUrl(name, sex);
  let p = partCache.get(url);
  if (!p) {
    p = loadGlb(url);
    p.catch(() => partCache.delete(url));
    partCache.set(url, p);
  }
  return p;
}

const isShorts = (g: WearableGarment) => /short|bermuda|pantaloncin/i.test(g.name ?? "");

/** Nome del modello 3D di un capo ("tshirt-slim", "pants-wide"…), o null se il capo non ne ha uno. */
function modelOf(g: WearableGarment): string | null {
  const loose = g.fit === "oversized" || g.fit === "relaxed" || g.fit === "wide";
  const top = g.fit === "slim" ? "slim" : loose ? "oversize" : "regular";
  switch (g.category) {
    case "tshirt": return `tshirt-${top}`;
    case "crewneck": return `crew-${top}`;
    case "hoodie": return `hoodie-${top}`;
    case "jeans":
    case "trousers": return `pants-${isShorts(g) && g.fit === "slim" ? "regular" : g.fit === "slim" ? "slim" : loose ? "wide" : "regular"}`;
    default: return null;
  }
}

function findPoints(g: WearableGarment, mask: Mask) {
  if (g.category === "tshirt") return findTshirtPoints(mask);
  return g.category === "jeans" || g.category === "trousers" ? findPantsPoints(mask) : findSweatPoints(mask, g.category === "hoodie");
}

/** La pelle coperta dai vestiti non si disegna: così non può bucare il tessuto quando il corpo cambia. */
function hideCoveredSkin(material: THREE.Material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aHide;\nvarying float vHide;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHide = aHide;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vHide;")
      .replace("void main() {", "void main() {\n  if (vHide > 0.99) discard;");
  };
  material.customProgramCacheKey = () => "glb-skin";
}

/** Materiale dei capi: colore pieno finché non c'è la foto, poi foto davanti e sui fianchi, colore medio sul retro. */
function garmentMaterial(color: string, roughness: number) {
  const uniforms = { uMap: { value: null as THREE.Texture | null }, uAvg: { value: new THREE.Color(color) }, uHasMap: { value: 0 }, uBack: { value: 0 } };
  const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness, metalness: 0, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aCut;\nattribute vec2 aProj;\nvarying float vCut;\nvarying vec2 vProj;\nvarying float vFront;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCut = aCut;\nvProj = aProj;\nvFront = normal.z;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCut;\nvarying vec2 vProj;\nvarying float vFront;\nuniform sampler2D uMap;\nuniform vec3 uAvg;\nuniform float uHasMap;\nuniform float uBack;")
      .replace("void main() {", "void main() {\n  if (vCut < 0.0) discard;")
      .replace(
        "#include <map_fragment>",
        "#include <map_fragment>\n  if (uHasMap > 0.5) { vec3 tc = texture2D(uMap, vProj).rgb; diffuseColor.rgb = mix(uAvg, tc, smoothstep(-0.3, 0.05, mix(vFront, abs(vFront), uBack))); }",
      );
  };
  material.customProgramCacheKey = () => "glb-garment";
  return { material, uniforms };
}

export class GlbHuman {
  readonly root = new THREE.Group();
  /** Altezza (m) dell'avatar, utile per l'inquadratura. */
  height = 1.75;
  onChange: (() => void) | null = null;
  /** Prepara gli shader di un oggetto prima che entri in scena, per non bloccare la pagina al primo disegno. */
  prepare: ((object: THREE.Object3D) => Promise<void>) | null = null;

  private cfg: AvatarConfig | null = null;
  private outfit: Outfit = {};
  private sex: AvatarSex | null = null;
  private model: THREE.Object3D | null = null;
  private skin: THREE.Mesh | null = null;
  private garments = new Map<string, GarmentMesh>();
  /** Capi che restano addosso finché quello nuovo, con foto, non è pronto: così non si vede mai un capo provvisorio del colore sbagliato. */
  private replaced = new Map<string, GarmentMesh>();
  private parts: Record<"hair" | "shoes", Part | null> = { hair: null, shoes: null };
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
      this.applyConfig();
      this.onChange?.();
    }
  }

  setOutfit(outfit: Outfit) {
    this.outfit = outfit;
    this.rebuildGarments();
  }

  /** Si risolve quando tutti i capi con foto indossati ora sono pronti. */
  async dressed() {
    await Promise.all([...this.garments.values()].map((gm) => gm.done));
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
    this.setPart("hair", null);
    this.setPart("shoes", null);
    if (this.model) this.root.remove(this.model);
    const model = src.clone(true);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false; // l avatar è sempre inquadrato: evita il calcolo degli ingombri con tutte le shape key
      mesh.material = (mesh.material as THREE.Material).clone();
      const matName = (mesh.material as THREE.Material).name;
      if (matName.endsWith("_skin")) {
        this.skin = mesh;
        mesh.geometry = mesh.geometry.clone(); // la geometria in cache non si tocca: qui si aggiunge aHide
        mesh.geometry.setAttribute("aHide", new THREE.BufferAttribute(new Float32Array(mesh.geometry.getAttribute("position").count), 1));
        hideCoveredSkin(mesh.material as THREE.Material);
      }
    });
    this.model = model;
    this.sex = sex;
    this.loadingSex = null;
    this.root.add(model);
    this.applyConfig();
    this.rebuildGarments();
    this.onChange?.();
  }

  private applyConfig() {
    if (!this.model || !this.cfg) return;
    applyAvatarConfig(this.model, this.cfg);
    for (const gm of [...this.garments.values(), ...this.replaced.values()]) this.fitMorphs(gm.mesh);
    for (const part of Object.values(this.parts)) if (part?.object) applyAvatarConfig(part.object, this.cfg);
    const style = this.cfg.hairStyle;
    this.setPart("hair", style === "bald" ? null : `hair-${style}`);
  }

  /** Scarpe e capelli: mesh proprie. Finché si scaricano resta la parte precedente; se falliscono, quella semplice del corpo. */
  private setPart(slot: "hair" | "shoes", name: string | null) {
    const old = this.parts[slot];
    if (old?.name === name) {
      this.showBodyParts();
      return;
    }
    if (name === null || !this.sex) {
      if (old?.object) this.dropPart(old.object);
      this.parts[slot] = null;
      this.showBodyParts();
      return;
    }
    const part: Part = { name, object: old?.object ?? null, failed: false };
    this.parts[slot] = part;
    this.showBodyParts();
    const sex = this.sex;
    loadPart(name, sex)
      .then(async (scene) => {
        const object = scene.clone(true);
        object.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.material = (mesh.material as THREE.Material).clone();
          mesh.frustumCulled = false;
        });
        if (this.cfg) applyAvatarConfig(object, this.cfg);
        await this.prepare?.(object);
        if (this.disposed || this.parts[slot] !== part || this.sex !== sex) { this.dropPart(object); return; }
        if (part.object) this.dropPart(part.object);
        part.object = object;
        this.root.add(object);
        if (this.cfg) applyAvatarConfig(object, this.cfg);
        this.showBodyParts();
        this.onChange?.();
      })
      .catch((e) => {
        console.warn("Modello 3D non disponibile:", name, e);
        if (this.parts[slot] !== part) return;
        part.failed = true;
        this.showBodyParts();
        this.onChange?.();
      });
  }

  private dropPart(object: THREE.Object3D) {
    this.root.remove(object);
    object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) (mesh.material as THREE.Material).dispose(); // la geometria è condivisa con la cache
    });
  }

  /** Capelli e scarpe del file del corpo servono solo se il modello nuovo non si carica. */
  private showBodyParts() {
    const { hair, shoes } = this.parts;
    const boot = shoes?.name === "boot";
    this.model?.traverse((o) => {
      if (o.name.startsWith("hair_")) o.visible = !!hair?.failed && o.name === `hair_${this.cfg?.hairStyle}`;
      else if (o.name === "shoes_low" || o.name === "shoes_boot") o.visible = !!shoes?.failed && boot === (o.name === "shoes_boot");
    });
    // la suola sta sotto al piede: con le scarpe l'avatar sale di quel tanto
    this.root.position.y = shoes?.object && !shoes.failed ? (boot ? 0.03 : 0.024) : 0;
    const g = this.outfit.shoes;
    if (!shoes || !g) return;
    const light = new THREE.Color(g.color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6;
    for (const holder of [shoes.object, this.model]) {
      holder?.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        const n = mat?.name ?? "";
        if (!mat) return;
        if (n.endsWith("_shoe")) mat.color.set(g.color);
        else if (n.endsWith("_outsole")) mat.color.set(boot ? "#1d1916" : "#b9b4a8");
        else if (n.endsWith("_sole")) mat.color.set(boot ? "#2b2420" : "#efece5");
        else if (n.endsWith("_lace")) mat.color.set(boot ? "#3a322b" : light ? "#cfccc4" : "#f1efe9");
        else return;
        mat.roughness = n.endsWith("_shoe") ? 0.6 : 0.8;
        mat.metalness = 0;
      });
    }
  }

  /** I capi 3D hanno shape key proprie (stessi nomi del corpo); i gusci condividono quelle della pelle. */
  private fitMorphs(mesh: THREE.Mesh) {
    if (this.cfg && mesh.morphTargetInfluences !== this.skin?.morphTargetInfluences) applyAvatarConfig(mesh, this.cfg);
  }

  private clearGarments() {
    for (const gm of [...this.garments.values(), ...this.replaced.values()]) this.dropGarment(gm);
    this.garments.clear();
    this.replaced.clear();
  }

  private dropGarment(gm: GarmentMesh) {
    this.root.remove(gm.mesh);
    gm.mesh.geometry.dispose();
    (gm.mesh.material as THREE.Material).dispose();
  }

  /** Mostra il capo nuovo e toglie quello che copriva l'attesa. */
  private reveal(key: string, gm: GarmentMesh) {
    if (this.disposed || this.garments.get(key) !== gm || gm.mesh.visible) return;
    gm.mesh.visible = true;
    const old = this.replaced.get(key);
    if (old) this.dropGarment(old);
    this.replaced.delete(key);
    this.updateSkin();
    this.onChange?.();
  }

  private updateShoes() {
    const g = this.outfit.shoes;
    this.setPart("shoes", g ? (/boot|stival|anfib/i.test(g.name ?? "") ? "boot" : "sneaker") : null);
  }

  /** Segna i vertici di pelle ben dentro ai capi 3D già indossati (con un margine dai bordi). */
  private updateSkin() {
    if (!this.skin || !this.cfg) return;
    const sex = this.cfg.sex, H = sexHeight(sex), m = MARKS[sex];
    const pos = this.skin.geometry.getAttribute("position"), hide = this.skin.geometry.getAttribute("aHide") as THREE.BufferAttribute;
    const cuts = [...this.garments.values(), ...this.replaced.values()].filter((gm) => gm.fitted && gm.mesh.visible).map((gm) => specFor(gm.garment, sex)?.cut);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const arm = Math.abs(x) > m.armX && y > (m.crotch + 0.05) * H;
      hide.setX(i, cuts.some((cut) => cut && cut(x, y, arm, H) > 0.05) ? 1 : 0);
    }
    hide.needsUpdate = true;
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

    const firstLook = this.garments.size === 0; // corpo appena caricato: qualcosa addosso serve subito
    for (const [key, gm] of this.garments) {
      const w = wanted.get(key);
      if (!w || w.id !== gm.garment.id || w.color !== gm.garment.color || w.fit !== gm.garment.fit || w.photoUrl?.split("?")[0] !== gm.garment.photoUrl?.split("?")[0]) {
        this.garments.delete(key);
        if (w && gm.mesh.visible && this.waitsForPhoto(w, sex)) this.replaced.set(key, gm);
        else this.dropGarment(gm);
        const old = this.replaced.get(key);
        if (old && old !== gm && !(w && this.waitsForPhoto(w, sex))) {
          this.dropGarment(old);
          this.replaced.delete(key);
        }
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
      const model = modelOf(g);
      const waits = this.waitsForPhoto(g, sex);
      gm.mesh.visible = !waits || firstLook;
      const show = () => this.reveal(key, gm);
      if (waits) setTimeout(show, PHOTO_WAIT_MS);
      if (model) {
        const work = this.dressModel(key, gm, model, sex).then(show);
        if (waits) gm.done = work;
        continue;
      }
      if (spec.photo && g.photoUrl) {
        const url = g.photoUrl;
        gm.done = loadGarmentPhoto(url)
          .then((photo) => {
            if (this.disposed || this.garments.get(key) !== gm) return;
            gm.uniforms.uMap.value = photo.texture;
            gm.uniforms.uAvg.value.copy(photo.average);
            gm.uniforms.uHasMap.value = 1;
            this.onChange?.();
          })
          .catch(() => {
            /* senza foto resta l'indumento di base del colore del capo */
          })
          .then(show);
      }
    }
    this.updateSkin();
    this.onChange?.();
  }

  private waitsForPhoto(g: WearableGarment, sex: AvatarSex) {
    return Boolean(g.photoUrl && specFor(g, sex)?.photo);
  }

  /**
   * Sostituisce il guscio con il capo 3D della vestibilità giusta e vi adatta la foto.
   * Se il modello non si carica resta il guscio, con il colore del capo.
   */
  private async dressModel(key: string, gm: GarmentMesh, model: string, sex: AvatarSex) {
    const current = () => !this.disposed && this.sex === sex && this.garments.get(key) === gm;
    // Foto e modello insieme, non uno dopo l'altro.
    const photoReady = gm.garment.photoUrl ? loadGarmentPhoto(gm.garment.photoUrl) : null;
    photoReady?.catch(() => undefined); // l'errore si gestisce più sotto, quando serve la foto
    try {
      const scene = await loadPart(model, sex);
      if (!current()) return;
      const source = scene.getObjectByName(model.replace("-", "_")) as THREE.Mesh | undefined;
      if (!source) return;
      const geo = source.geometry.clone();
      const n = geo.getAttribute("position").count;
      const pants = gm.key === "bottom";
      const pos = geo.getAttribute("position") as THREE.BufferAttribute;
      const cut = new Float32Array(n).fill(1);
      // pantaloncini: lo stesso modello, tagliato sopra al ginocchio
      const hem = pants && isShorts(gm.garment) ? (MARKS[sex].knee + 0.05) * sexHeight(sex) : 0;
      if (hem) for (let i = 0; i < n; i++) cut[i] = pos.getY(i) - hem;
      geo.setAttribute("aCut", new THREE.BufferAttribute(cut, 1));
      geo.setAttribute("aProj", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      const mesh = new THREE.Mesh(geo, gm.mesh.material);
      mesh.morphTargetDictionary = source.morphTargetDictionary;
      mesh.morphTargetInfluences = source.morphTargetInfluences?.slice();
      mesh.renderOrder = gm.mesh.renderOrder;
      mesh.frustumCulled = false;
      this.fitMorphs(mesh);
      await this.prepare?.(mesh);
      if (!current()) { geo.dispose(); return; }
      this.fitMorphs(mesh);
      mesh.visible = gm.mesh.visible;
      this.root.remove(gm.mesh);
      gm.mesh.geometry.dispose();
      gm.mesh = mesh;
      gm.fitted = true;
      this.updateSkin();
      this.root.add(mesh);
      this.onChange?.();

      const flat = source.userData.landmarks as number[] | undefined;
      if (!photoReady || (!flat && !pants)) return;
      const photo = await photoReady;
      if (!current()) return;
      const points = findPoints(gm.garment, photo.mask);
      const onModel = flat ? points.map((_, i): Point => [flat[i * 2], flat[i * 2 + 1]]) : pantsModelPoints(pos.array, hem);
      const warp = createWarp(onModel, points);
      const proj = geo.getAttribute("aProj") as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) {
        const [px, py] = warp(pos.getX(i), pos.getY(i));
        proj.setXY(i, px / photo.mask.width, 1 - py / photo.mask.height);
      }
      proj.needsUpdate = true;
      gm.uniforms.uMap.value = photo.texture;
      gm.uniforms.uAvg.value.copy(photo.average);
      gm.uniforms.uHasMap.value = 1;
      gm.uniforms.uBack.value = pants ? 1 : 0; // dietro i pantaloni si somigliano: meglio la foto del colore piatto
      this.onChange?.();
    } catch (e) {
      console.warn("Capo 3D non disponibile:", model, e);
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
    geo.boundingSphere = src.boundingSphere?.clone() ?? null; // come il corpo: evita il ricalcolo con tutte le shape key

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
    this.setPart("hair", null);
    this.setPart("shoes", null);
    this.root.clear();
  }
}

function sexHeight(sex: AvatarSex) {
  return sex === "male" ? 1.73 : 1.59;
}
