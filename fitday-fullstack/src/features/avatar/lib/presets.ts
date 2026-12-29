import type { AvatarConfig, GarmentItem, LightPreset, SceneConfig, Slot } from "./types";

export const SKIN_TONES = [
  { v: "#f3cfae", l: "Chiara" },
  { v: "#e0ac86", l: "Dorata" },
  { v: "#c99372", l: "Media" },
  { v: "#9b6548", l: "Olivastra" },
  { v: "#7a4b33", l: "Ambrata" },
  { v: "#57352a", l: "Scura" },
];

export const HAIR_COLORS = [
  { v: "#1d1712", l: "Nero" },
  { v: "#3a2d24", l: "Castano" },
  { v: "#6b4a2f", l: "Castano chiaro" },
  { v: "#b88145", l: "Biondo" },
  { v: "#b94f3b", l: "Rame" },
  { v: "#8f8f96", l: "Argento" },
];

export const EYE_COLORS = [
  { v: "#5b4632", l: "Castani" },
  { v: "#3f6f8f", l: "Blu" },
  { v: "#4f7a4a", l: "Verdi" },
  { v: "#6b6f76", l: "Grigi" },
];

export const HAIR_STYLES: { v: AvatarConfig["hairStyle"]; l: string }[] = [
  { v: "corti", l: "Corti" },
  { v: "lunghi", l: "Lunghi" },
  { v: "ricci", l: "Ricci" },
  { v: "raccolti", l: "Raccolti" },
  { v: "rasati", l: "Rasati" },
];

export const BGS = [
  { v: "#141419", l: "Studio" },
  { v: "#f2f2ee", l: "Paper" },
  { v: "#0b0b0b", l: "Ink" },
  { v: "#1c2333", l: "Notte" },
  { v: "#d8ff00", l: "Volt" },
];

export const LIGHTS: Record<
  LightPreset,
  { label: string; key: string; rim: string; fill: string; amb: number; env: "studio" | "sunset" | "night" | "city" }
> = {
  studio: { label: "Studio", key: "#ffffff", rim: "#b4c6e7", fill: "#fff5e6", amb: 0.7, env: "studio" },
  tramonto: { label: "Tramonto", key: "#ffb36b", rim: "#ff5e3a", fill: "#ffd9b0", amb: 0.5, env: "sunset" },
  notte: { label: "Notte", key: "#8fb7ff", rim: "#d8ff00", fill: "#3a4a7a", amb: 0.38, env: "night" },
  neon: { label: "Neon", key: "#ff4fa3", rim: "#22d3ee", fill: "#7c5cff", amb: 0.45, env: "city" },
};

export const SLOT_META: Record<Slot, { label: string; short: string; defaultColor: string }> = {
  top: { label: "Top · maglie e giacche", short: "TOP", defaultColor: "#e9e5dc" },
  bottom: { label: "Bottom · pantaloni", short: "BOTTOM", defaultColor: "#3c4a63" },
  shoes: { label: "Scarpe", short: "SCARPE", defaultColor: "#d8ff00" },
};

export const SLOTS: Slot[] = ["top", "bottom", "shoes"];

const emptySlot = (color: string) => ({ garment: null, colorOverride: color, showPrint: true });

export const DEFAULT_AVATAR: AvatarConfig = {
  height: 1,
  build: 1,
  fit: 1,
  skin: "#c99372",
  hairStyle: "corti",
  hairColor: "#3a2d24",
  eyes: "#5b4632",
  slots: {
    top: emptySlot(SLOT_META.top.defaultColor),
    bottom: emptySlot(SLOT_META.bottom.defaultColor),
    shoes: emptySlot(SLOT_META.shoes.defaultColor),
  },
};

export const DEFAULT_SCENE: SceneConfig = {
  bg: "#141419",
  light: 2.2,
  lightPreset: "studio",
  autoRotate: true,
  speed: 0.9,
  dist: 4.2,
  wireframe: false,
  guides: false,
  quality: "alta",
};

/* ---------------- demo wardrobe (self-contained, no network) ---------------- */

function svgUrl(body: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function teeSvg(color: string, accent: string, label: string): string {
  return svgUrl(`
    <path d="M150 96 L216 70 Q256 96 296 70 L362 96 L432 176 L376 224 L352 196 L352 428 Q256 448 160 428 L160 196 L136 224 L80 176 Z"
      fill="${color}" stroke="#00000022" stroke-width="6"/>
    <path d="M216 70 Q256 110 296 70 L282 62 Q256 84 230 62 Z" fill="${accent}"/>
    <rect x="196" y="236" width="120" height="34" rx="6" fill="${accent}" opacity="0.9"/>
    <text x="256" y="260" font-family="monospace" font-size="20" fill="#101014" text-anchor="middle" font-weight="bold">${label}</text>
  `);
}

function pantsSvg(color: string, accent: string): string {
  return svgUrl(`
    <path d="M176 64 L336 64 L352 200 L332 448 L272 448 L258 236 L254 236 L240 448 L180 448 L160 200 Z"
      fill="${color}" stroke="#00000022" stroke-width="6"/>
    <rect x="176" y="64" width="160" height="26" fill="${accent}"/>
    <path d="M256 96 L256 200" stroke="#00000033" stroke-width="5"/>
    <rect x="196" y="120" width="34" height="40" rx="6" fill="#00000022"/>
    <rect x="282" y="120" width="34" height="40" rx="6" fill="#00000022"/>
  `);
}

function shoeSvg(color: string, accent: string): string {
  return svgUrl(`
    <path d="M84 328 Q84 268 148 258 L232 244 Q272 238 300 262 L360 306 Q428 322 428 356 L428 372 L84 372 Z"
      fill="${color}" stroke="#00000022" stroke-width="6"/>
    <rect x="76" y="366" width="360" height="34" rx="16" fill="#f2efe7"/>
    <rect x="76" y="392" width="360" height="14" rx="7" fill="#26262b"/>
    <path d="M196 268 L232 300 M226 258 L262 292 M256 250 L292 284" stroke="${accent}" stroke-width="10" stroke-linecap="round"/>
    <path d="M148 258 Q160 300 148 330" stroke="#00000026" stroke-width="6" fill="none"/>
  `);
}

export const DEMO_GARMENTS: GarmentItem[] = [
  { id: "demo-tee-carhartt", name: "T-shirt Carhartt", category: "T-shirt", slot: "top", color: "#b9935f", photo: teeSvg("#b9935f", "#8a6a3e", "CARHARTT") },
  { id: "demo-hoodie-ink", name: "Felpa Essential", category: "Felpa", slot: "top", color: "#23232b", photo: teeSvg("#23232b", "#d8ff00", "DAILY FIT") },
  { id: "demo-tee-volt", name: "Tee Studio Volt", category: "T-shirt", slot: "top", color: "#d8ff00", photo: teeSvg("#d8ff00", "#101014", "VOLT") },
  { id: "demo-jeans", name: "Jeans slim blu", category: "Jeans", slot: "bottom", color: "#3c4a63", photo: pantsSvg("#3c4a63", "#2c3850") },
  { id: "demo-chino", name: "Chino sabbia", category: "Chino", slot: "bottom", color: "#c9b490", photo: pantsSvg("#c9b490", "#a8946e") },
  { id: "demo-cargo", name: "Cargo oliva", category: "Cargo", slot: "bottom", color: "#5c6247", photo: pantsSvg("#5c6247", "#454a34") },
  { id: "demo-sneaker-volt", name: "Sneaker Volt", category: "Sneaker", slot: "shoes", color: "#d8ff00", photo: shoeSvg("#d8ff00", "#101014") },
  { id: "demo-runner-white", name: "Runner bianca", category: "Sneaker", slot: "shoes", color: "#eceae2", photo: shoeSvg("#eceae2", "#4f7cff") },
  { id: "demo-boot-brown", name: "Boot cuoio", category: "Stivale", slot: "shoes", color: "#6e4a2f", photo: shoeSvg("#6e4a2f", "#3c2818") },
];

/* ---------------- normalizzazione API (schema-agnostic) ---------------- */

const TOP_WORDS = ["t-shirt", "tshirt", "tee", "magli", "top", "felpa", "hoodie", "sweater", "pullover", "camicia", "shirt", "giacca", "jacket", "coat", "giubb", "blusa", "cardigan", "polo"];
const BOTTOM_WORDS = ["pant", "jeans", "denim", "chino", "cargo", "short", "bermuda", "gonna", "skirt", "trouser", "legging", "jogger"];
const SHOE_WORDS = ["scarpa", "shoe", "sneaker", "stival", "boot", "sandal", "mocass", "loafer", "runner", "ciabatt"];

export function inferSlot(category: string): Slot | null {
  const c = category.toLowerCase();
  if (SHOE_WORDS.some((w) => c.includes(w))) return "shoes";
  if (BOTTOM_WORDS.some((w) => c.includes(w))) return "bottom";
  if (TOP_WORDS.some((w) => c.includes(w))) return "top";
  return null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function normalizeGarments(payload: unknown): GarmentItem[] {
  const root = payload as Record<string, unknown> | unknown[];
  const list: unknown[] = Array.isArray(root)
    ? root
    : Array.isArray((root as Record<string, unknown>)?.data)
      ? ((root as Record<string, unknown>).data as unknown[])
      : Array.isArray((root as Record<string, unknown>)?.garments)
        ? ((root as Record<string, unknown>).garments as unknown[])
        : Array.isArray((root as Record<string, unknown>)?.items)
          ? ((root as Record<string, unknown>).items as unknown[])
          : [];

  return list
    .map((raw, index): GarmentItem | null => {
      if (!raw || typeof raw !== "object") return null;
      const r = raw as Record<string, unknown>;
      const category = str(r.category) ?? str(r.type) ?? str(r.kind) ?? "";
      const photo = str(r.photo_url) ?? str(r.photoUrl) ?? str(r.image_url) ?? str(r.imageUrl) ?? str(r.photo) ?? str(r.image);
      const color = str(r.color) ?? str(r.hex);
      return {
        id: String(r.id ?? r.uuid ?? `garment-${index}`),
        name: str(r.name) ?? str(r.title) ?? str(r.label) ?? `Capo ${index + 1}`,
        category,
        slot: inferSlot(`${category} ${str(r.name) ?? ""}`),
        photo,
        color: color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : null,
      };
    })
    .filter((g): g is GarmentItem => g !== null);
}