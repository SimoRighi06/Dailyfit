/** Configurazione dell'avatar di un utente. Condivisa tra client (editor) e server (validazione). */

export type AvatarSex = "male" | "female";
export type HairStyle = "bald" | "buzz" | "short" | "medium" | "long" | "bun" | "curly";
export type FaceShape = "oval" | "round" | "square" | "heart" | "long" | "diamond";
export type BeardStyle = "none" | "stubble" | "full";

export type AvatarConfig = {
  /** Versione dello schema: 2 = avatar parametrico. */
  v: 2;
  sex: AvatarSex;
  /** Statura reale in centimetri (145–210) e peso in chilogrammi (40–160). */
  heightCm: number;
  weightKg: number;
  /** Tono muscolare 0–1 (0,5 = medio). */
  muscle: number;
  /** Seno 0–1 (solo corpo femminile, 0,5 = medio). */
  bust: number;
  /** Colore della pelle (hex). */
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyeColor: string;
  beard: BeardStyle;
  faceShape: FaceShape;
  /** Tratti del viso, da -1 a 1 (0 = neutro). */
  jaw: number;
  chin: number;
  nose: number;
  lips: number;
  eyes: number;
  cheekbones: number;
  /** Retrocompatibilità con il modello GLB personale (Avaturn): colori originali del file. */
  keepModelColors: boolean;
};

export const SEX_DEFAULTS: Record<AvatarSex, Pick<AvatarConfig, "heightCm" | "weightKg" | "hairStyle" | "beard">> = {
  male: { heightCm: 178, weightKg: 75, hairStyle: "short", beard: "none" },
  female: { heightCm: 165, weightKg: 60, hairStyle: "long", beard: "none" },
};

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  v: 2,
  sex: "male",
  ...SEX_DEFAULTS.male,
  muscle: 0.5,
  bust: 0.5,
  skin: "#d9a882",
  hairColor: "#3b2a20",
  eyeColor: "#5a3b22",
  faceShape: "oval",
  jaw: 0,
  chin: 0,
  nose: 0,
  lips: 0,
  eyes: 0,
  cheekbones: 0,
  keepModelColors: false,
};

export const SKIN_TONES = [
  { name: "Porcellana", value: "#f3d3bd" },
  { name: "Chiaro", value: "#eabd9d" },
  { name: "Medio chiaro", value: "#d9a882" },
  { name: "Medio", value: "#c18a63" },
  { name: "Olivastro", value: "#a8744f" },
  { name: "Ambrato", value: "#8d5a3b" },
  { name: "Scuro", value: "#6b4029" },
  { name: "Molto scuro", value: "#4a2b1d" },
] as const;

export const HAIR_COLORS = [
  { name: "Nero", value: "#141010" },
  { name: "Castano scuro", value: "#2e1f17" },
  { name: "Castano", value: "#4f3423" },
  { name: "Castano chiaro", value: "#7a5636" },
  { name: "Biondo scuro", value: "#9c7a4b" },
  { name: "Biondo", value: "#d4b47a" },
  { name: "Rosso", value: "#8f3b1f" },
  { name: "Grigio", value: "#9b9893" },
  { name: "Bianco", value: "#e4e1da" },
  { name: "Volt", value: "#c6ea00" },
  { name: "Blu", value: "#2f5fd6" },
  { name: "Rosa", value: "#e27aa6" },
] as const;

export const EYE_COLORS = [
  { name: "Marrone scuro", value: "#3b2414" },
  { name: "Marrone", value: "#5a3b22" },
  { name: "Nocciola", value: "#8a6a35" },
  { name: "Verde", value: "#4f7246" },
  { name: "Azzurro", value: "#5d8fc4" },
  { name: "Grigio", value: "#7f8a92" },
] as const;

export const HAIR_STYLES: readonly HairStyle[] = ["bald", "buzz", "short", "medium", "long", "bun", "curly"];
export const FACE_SHAPES: readonly FaceShape[] = ["oval", "round", "square", "heart", "long", "diamond"];
export const BEARD_STYLES: readonly BeardStyle[] = ["none", "stubble", "full"];

export const LIMITS = {
  heightCm: [145, 210],
  weightKg: [40, 160],
} as const;

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (n: unknown, min: number, max: number, fallback: number) => {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, v));
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback;

/**
 * Accetta qualunque input (JSON dal DB o dal client) e restituisce una configurazione valida.
 * Converte anche il vecchio formato (skin/hairColor nullable, hairVisible, height/build come moltiplicatori).
 */
export function sanitizeAvatarConfig(input: unknown): AvatarConfig {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const hex = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fallback);
  const legacy = o.v !== 2;
  const sex = oneOf<AvatarSex>(o.sex, ["male", "female"], DEFAULT_AVATAR_CONFIG.sex);
  const d = { ...DEFAULT_AVATAR_CONFIG, ...SEX_DEFAULTS[sex] };

  let heightCm = clamp(o.heightCm, LIMITS.heightCm[0], LIMITS.heightCm[1], d.heightCm);
  let weightKg = clamp(o.weightKg, LIMITS.weightKg[0], LIMITS.weightKg[1], d.weightKg);
  let hairStyle = oneOf(o.hairStyle, HAIR_STYLES, d.hairStyle);
  if (legacy) {
    // Vecchio schema: height 0.9–1.1 e build 0.9–1.15 erano moltiplicatori.
    if (typeof o.height === "number") heightCm = clamp(Math.round(d.heightCm * o.height), LIMITS.heightCm[0], LIMITS.heightCm[1], d.heightCm);
    if (typeof o.build === "number") {
      // stessa "corporatura" = stesso indice di massa corporea, riportato alla nuova statura
      const bmi = (d.weightKg / (d.heightCm / 100) ** 2) * Math.pow(clamp(o.build, 0.9, 1.15, 1), 1.5);
      weightKg = clamp(Math.round(bmi * (heightCm / 100) ** 2), LIMITS.weightKg[0], LIMITS.weightKg[1], d.weightKg);
    }
    if (o.hairVisible === false) hairStyle = "bald";
  }

  return {
    v: 2,
    sex,
    heightCm: Math.round(heightCm),
    weightKg: Math.round(weightKg),
    muscle: clamp(o.muscle, 0, 1, d.muscle),
    bust: clamp(o.bust, 0, 1, d.bust),
    skin: hex(o.skin, d.skin),
    hairStyle,
    hairColor: hex(o.hairColor, d.hairColor),
    eyeColor: hex(o.eyeColor, d.eyeColor),
    beard: sex === "female" ? "none" : oneOf(o.beard, BEARD_STYLES, d.beard),
    faceShape: oneOf(o.faceShape, FACE_SHAPES, d.faceShape),
    jaw: clamp(o.jaw, -1, 1, 0),
    chin: clamp(o.chin, -1, 1, 0),
    nose: clamp(o.nose, -1, 1, 0),
    lips: clamp(o.lips, -1, 1, 0),
    eyes: clamp(o.eyes, -1, 1, 0),
    cheekbones: clamp(o.cheekbones, -1, 1, 0),
    // Chi aveva il vecchio schema con "Originale" (null) continua a vedere i colori del proprio GLB.
    keepModelColors: legacy ? o.skin == null : o.keepModelColors === true,
  };
}

/** Indice di massa corporea, utile per il pannello (solo informativo). */
export function bmiOf(c: Pick<AvatarConfig, "heightCm" | "weightKg">) {
  const m = c.heightCm / 100;
  return c.weightKg / (m * m);
}
