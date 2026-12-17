export type WearSlot = "top" | "bottom" | "shoes" | "socks" | "hat";

export type WearableGarment = {
  id: string;
  category: string;
  name?: string;
  fit?: string | null;
  /** Colore del capo (hex): usato se manca la foto, o finché non è pronta. */
  color: string;
  photoUrl?: string | null;
};

export type Outfit = Partial<Record<WearSlot, WearableGarment | null>>;
