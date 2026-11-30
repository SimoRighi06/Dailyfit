export type HairStyle = "corti" | "lunghi" | "ricci" | "raccolti" | "rasati";
export type Slot = "top" | "bottom" | "shoes";
export type LightPreset = "studio" | "tramonto" | "notte" | "neon";
export type Quality = "alta" | "eco";

export interface GarmentItem {
  id: string;
  name: string;
  category: string;
  slot: Slot | null;
  photo: string | null;
  color: string | null;
}

export interface SlotState {
  garment: GarmentItem | null;
  colorOverride: string | null;
  showPrint: boolean;
}

export interface AvatarConfig {
  height: number;
  build: number;
  fit: number;
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyes: string;
  slots: Record<Slot, SlotState>;
}

export interface SceneConfig {
  bg: string;
  light: number;
  lightPreset: LightPreset;
  autoRotate: boolean;
  speed: number;
  dist: number;
  wireframe: boolean;
  guides: boolean;
  quality: Quality;
}

export interface SavedLook {
  id: string;
  name: string;
  createdAt: number;
  avatar: AvatarConfig;
  scene: SceneConfig;
}

export type WardrobeStatus = "loading" | "live" | "demo";