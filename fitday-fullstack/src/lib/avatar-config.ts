/** Configurazione dell'avatar di un utente. Condivisa tra client (editor) e server (validazione). */
export type AvatarConfig = {
  /** Colore della pelle (hex). null = quello originale del modello. */
  skin: string | null;
  /** Colore dei capelli (hex). null = originale. */
  hairColor: string | null;
  hairVisible: boolean;
  /** Moltiplicatori di scala 0.9–1.1 (altezza) e 0.9–1.15 (corporatura). */
  height: number;
  build: number;
};

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = { skin: null, hairColor: null, hairVisible: true, height: 1, build: 1 };

export const SKIN_TONES = [
  { name: "Originale", value: null },
  { name: "Chiaro", value: "#f1c9a5" },
  { name: "Medio chiaro", value: "#e0ac84" },
  { name: "Medio", value: "#c68a62" },
  { name: "Olivastro", value: "#a8744f" },
  { name: "Scuro", value: "#7a4b32" },
  { name: "Molto scuro", value: "#4f2f21" },
] as const;

export const HAIR_COLORS = [
  { name: "Originale", value: null },
  { name: "Nero", value: "#17120f" },
  { name: "Castano", value: "#4a3021" },
  { name: "Biondo scuro", value: "#8a6a3b" },
  { name: "Biondo", value: "#d2b06b" },
  { name: "Rosso", value: "#9a3f22" },
  { name: "Grigio", value: "#9a9a9a" },
  { name: "Volt", value: "#d8ff00" },
  { name: "Blu", value: "#2f6bff" },
] as const;

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (n: unknown, min: number, max: number, fallback: number) => {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, v));
};

/** Accetta qualunque input (JSON dal DB o dal client) e restituisce una configurazione valida. */
export function sanitizeAvatarConfig(input: unknown): AvatarConfig {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const hex = (v: unknown) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : null);
  return {
    skin: hex(o.skin),
    hairColor: hex(o.hairColor),
    hairVisible: o.hairVisible === false ? false : true,
    height: clamp(o.height, 0.9, 1.1, 1),
    build: clamp(o.build, 0.9, 1.15, 1),
  };
}
