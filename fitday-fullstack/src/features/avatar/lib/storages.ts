import { DEFAULT_AVATAR, DEFAULT_SCENE, SLOTS } from "./presets";
import type { AvatarConfig, SavedLook, SceneConfig, SlotState } from "./types";

const STATE_KEY = "fitday.avatar.studio.v1";
const LOOKS_KEY = "fitday.avatar.looks.v1";

function mergeSlot(raw: unknown, fallback: SlotState): SlotState {
  const r = (raw ?? {}) as Partial<SlotState>;
  return {
    garment: r.garment ?? null,
    colorOverride: typeof r.colorOverride === "string" ? r.colorOverride : fallback.colorOverride,
    showPrint: typeof r.showPrint === "boolean" ? r.showPrint : true,
  };
}

export function mergeAvatar(raw: unknown): AvatarConfig {
  const r = (raw ?? {}) as Partial<AvatarConfig>;
  return {
    ...DEFAULT_AVATAR,
    ...r,
    slots: {
      top: mergeSlot(r.slots?.top, DEFAULT_AVATAR.slots.top),
      bottom: mergeSlot(r.slots?.bottom, DEFAULT_AVATAR.slots.bottom),
      shoes: mergeSlot(r.slots?.shoes, DEFAULT_AVATAR.slots.shoes),
    },
  };
}

export function loadState(): { avatar: AvatarConfig; scene: SceneConfig } {
  if (typeof window === "undefined") return { avatar: DEFAULT_AVATAR, scene: DEFAULT_SCENE };
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    if (!raw) return { avatar: DEFAULT_AVATAR, scene: DEFAULT_SCENE };
    const parsed = JSON.parse(raw) as { avatar?: unknown; scene?: Partial<SceneConfig> };
    return {
      avatar: mergeAvatar(parsed.avatar),
      scene: { ...DEFAULT_SCENE, ...(parsed.scene ?? {}) },
    };
  } catch {
    return { avatar: DEFAULT_AVATAR, scene: DEFAULT_SCENE };
  }
}

export function saveState(avatar: AvatarConfig, scene: SceneConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify({ avatar, scene }));
  } catch {
    /* quota piena: ignora, l'app resta funzionante */
  }
}

export function loadLooks(): SavedLook[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedLook[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((l) => l && typeof l.id === "string" && l.avatar)
      .map((l) => ({ ...l, avatar: mergeAvatar(l.avatar), scene: { ...DEFAULT_SCENE, ...(l.scene ?? {}) } }));
  } catch {
    return [];
  }
}

export function saveLooks(looks: SavedLook[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOOKS_KEY, JSON.stringify(looks));
  } catch {
    /* ignora */
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export { SLOTS };