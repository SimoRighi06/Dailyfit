import * as THREE from "three";
import type { AvatarConfig, AvatarSex } from "@/lib/avatar-config";

/**
 * Collegamento tra la configurazione dell'avatar (AvatarConfig) e i modelli GLB di Blender
 * (public/avatar/male.glb e female.glb): shape key (morph target) e materiali per nome.
 * Le shape key vanno da 0 a 1; l'altezza di base è quella del modello neutro.
 */

export const GLB_URL = { male: "/avatar/male.glb?v=4", female: "/avatar/female.glb?v=4" } as const;
/** Capi, scarpe e capelli 3D (cartella cad/): un file per variante, con le stesse shape key del corpo. Cambiando i file, alzare la versione. */
export const modelUrl = (name: string, sex: AvatarSex) => `/avatar/${name}-${sex}.glb?v=3`;
export const BASE_HEIGHT_CM = { male: 173, female: 159 } as const;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Valori delle shape key (solo quelle diverse da zero) per una configurazione. */
export function morphWeights(c: AvatarConfig): Record<string, number> {
  const w: Record<string, number> = {};
  const set = (k: string, v: number) => {
    if (v > 0.001) w[k] = clamp01(v);
  };
  const pair = (up: string, down: string, v: number) => {
    set(up, v);
    set(down, -v);
  };

  // statura: ±20 cm rispetto al modello neutro
  const d = c.heightCm - BASE_HEIGHT_CM[c.sex];
  pair("height_up", "height_down", d / 20);

  // peso: l'IMC 22 è il modello neutro
  const bmi = c.weightKg / Math.pow(c.heightCm / 100, 2);
  set("weight_up", (bmi - 22) / 10);
  set("weight_down", (22 - bmi) / 5);

  pair("muscle_up", "muscle_down", (c.muscle - 0.5) * 2);
  if (c.sex === "female") pair("breast_up", "breast_down", (c.bust - 0.5) * 2);

  const shape: Partial<Record<AvatarConfig["faceShape"], string>> = {
    round: "face_round",
    square: "face_square",
    heart: "face_triangle",
    diamond: "face_diamond",
    long: "head_thin",
  };
  const fs = shape[c.faceShape];
  if (fs) set(fs, 0.8);
  else set("face_oval", 0.6);

  pair("chin_wide", "chin_narrow", c.jaw);
  pair("chin_prominent", "chin_recessed", c.chin);
  pair("nose_long", "nose_short", c.nose);
  pair("lip_upper_full", "lip_upper_thin", c.lips);
  pair("lip_lower_full", "lip_lower_thin", c.lips);
  pair("eyes_big", "eyes_small", c.eyes);
  pair("cheek_high", "cheek_low", c.cheekbones);
  return w;
}

/** Applica forme, colori e visibilità a un modello GLB caricato. Modifica `root` sul posto. */
export function applyAvatarConfig(root: THREE.Object3D, c: AvatarConfig) {
  const weights = morphWeights(c);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const dict = mesh.morphTargetDictionary;
    const infl = mesh.morphTargetInfluences;
    if (dict && infl) {
      infl.fill(0);
      for (const [name, v] of Object.entries(weights)) {
        const i = dict[name];
        if (i !== undefined) infl[i] = v;
      }
    }
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const n = (mat?.name ?? "").toLowerCase();
    if (n.endsWith("_skin")) mat.color.set(c.skin);
    else if (n.endsWith("_iris")) mat.color.set(c.eyeColor);
    else if (n.endsWith("_hair")) mat.color.set(c.hairColor);
    // un solo stile di capelli e una sola barba visibili (i nodi si chiamano hair_<stile> e beard_<tipo>)
    const nm = o.name.toLowerCase();
    if (nm.startsWith("hair_")) o.visible = nm === `hair_${c.hairStyle}`;
    else if (nm.startsWith("beard_")) o.visible = nm === `beard_${c.beard}`;
  });
}
