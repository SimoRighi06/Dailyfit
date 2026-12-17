import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AvatarConfig, AvatarSex } from "@/lib/avatar-config";
import { applyAvatarConfig, GLB_URL } from "./glb-avatar-morphs";
import { loadGarmentPhoto } from "./garment-photo";
import type { Outfit, WearableGarment, WearSlot } from "./outfit-types";

/**
 * Avatar umano basato sui modelli GLB di Blender (uomo e donna, public/avatar/*.glb), in three.js puro.
 *
 * - Corpo: shape key (peso, muscoli, altezza, viso…) guidate da AvatarConfig (vedi glb-avatar-morphs.ts).
 * - Capi: gusci ricavati dalla pelle stessa (stessi vertici e stesse shape key, gonfiati lungo la normale),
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

type Marks = { crotch: number; waist: number; neck: number; knee: number; ankle: number; armX: number; sleeveShort: number; sleeveLong: number };
const MARKS: Record<AvatarSex, Marks> = {
  // frazioni dell'altezza (tranne le x, in metri), misurate sul corpo neutro
  male: { crotch: 0.462, waist: 0.595, neck: 0.828, knee: 0.27, ankle: 0.075, armX: 0.235, sleeveShort: 0.38, sleeveLong: 0.45 },
  female: { crotch: 0.409, waist: 0.63, neck: 0.805, knee: 0.27, ankle: 0.07, armX: 0.215, sleeveShort: 0.33, sleeveLong: 0.39 },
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
      if (arm) return Math.min(collar, sleeve === null ? -1 : sleeve - Math.abs(x));
      return Math.min(collar, z - hem * H);
    },
  });

  switch (g.category) {
    case "tshirt":
      return top(sex === "male" ? 0.505 : 0.53, m.sleeveShort, 0.007, 0.9);
    case "crewneck":
      return top(sex === "male" ? 0.5 : 0.525, m.sleeveLong, 0.01, 0.92);
    case "hoodie":
      return top(sex === "male" ? 0.48 : 0.5, m.sleeveLong, 0.015, 0.95);
    case "tank":
      return top(sex === "male" ? 0.52 : 0.54, null, 0.004, 0.9);
    case "jeans":
    case "trousers":
    case "briefs": {
      const shorts = g.category === "briefs" || /short|bermuda|pantaloncin/.test(name);
      const hem = g.category === "briefs" ? m.crotch - 0.07 : shorts ? m.knee + 0.03 : m.ankle + 0.015;
      return {
        slot: "bottom",
        offset: (g.category === "briefs" ? 0.004 : g.category === "jeans" ? 0.006 : 0.008) + loose * 0.004,
        photo: g.category !== "briefs",
        roughness: g.category === "jeans" ? 0.85 : 0.9,
        order: 2,
        cut: (x, z, arm, H) => (arm ? -1 : Math.min(m.waist * H - z, z - hem * H)),
      };
    }
    case "socks":
      return { slot: "socks", offset: 0.003, photo: false, roughness: 0.95, order: 1, cut: (_x, z, arm, H) => (arm ? -1 : (m.ankle + 0.09) * H - z) };
    case "shoes": {
      const boot = /boot|stival|anfib/.test(name);
      const top = (boot ? m.ankle + 0.12 : m.ankle + 0.03) * 1;
      return { slot: "shoes", offset: 0.011, photo: false, roughness: 0.55, order: 3, cut: (_x, z, arm, H) => (arm ? -1 : top * H - z) };
    }
    default:
      return null;
  }
}

const BASE_LAYER = {
  tank: { id: "base-tank", category: "tank", color: "#d9d4cc" },
  shorts: { id: "base-shorts", category: "briefs", color: "#5d5a56" },
} satisfies Record<string, WearableGarment>;

type GarmentMesh = { key: string; garment: WearableGarment; mesh: THREE.Mesh; uniforms: { uMap: { value: THREE.Texture | null }; uAvg: { value: THREE.Color }; uHasMap: { value: number } } };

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
      const n = o.name.toLowerCase();
      // la biancheria del file è sostituita dagli indumenti di base
      if (n.startsWith("underwear") || n.startsWith("bra")) o.visible = false;
      if ((mesh.material as THREE.Material).name.endsWith("_skin")) this.skin = mesh;
    });
    this.model = model;
    this.sex = sex;
    this.loadingSex = null;
    this.root.add(model);
    if (this.cfg) applyAvatarConfig(model, this.cfg);
    this.rebuildGarments();
    this.onChange?.();
  }

  private clearGarments() {
    for (const gm of this.garments.values()) {
      this.root.remove(gm.mesh);
      gm.mesh.geometry.dispose();
      (gm.mesh.material as THREE.Material).dispose();
    }
    this.garments.clear();
  }

  private rebuildGarments() {
    if (!this.model || !this.skin || !this.cfg) return;
    const sex = this.cfg.sex;
    const wanted = new Map<string, WearableGarment>();
    for (const slot of ["top", "bottom", "shoes", "socks"] as WearSlot[]) {
      const g = this.outfit[slot];
      if (g) wanted.set(slot, g);
    }
    if (!wanted.has("top") && sex === "female") wanted.set("top", BASE_LAYER.tank);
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

    const uniforms = { uMap: { value: null as THREE.Texture | null }, uAvg: { value: new THREE.Color(g.color) }, uHasMap: { value: 0 } };
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(g.color), roughness: spec.roughness, metalness: 0, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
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
    mat.customProgramCacheKey = () => "glb-garment";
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
