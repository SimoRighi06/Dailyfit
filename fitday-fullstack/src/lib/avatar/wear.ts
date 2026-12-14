import { colorHex, garmentImageUrl } from "@/lib/garment-utils";
import type { Garment } from "@/types/wardrobe";
import type { Outfit, WearableGarment, WearSlot } from "./human-avatar";

const SLOT_OF: Record<string, WearSlot> = {
  tshirt: "top",
  hoodie: "top",
  crewneck: "top",
  jeans: "bottom",
  trousers: "bottom",
  shoes: "shoes",
  socks: "socks",
};

export function toWearable(g: Garment): WearableGarment {
  return {
    id: g.id,
    category: g.category,
    name: g.name,
    fit: g.fit,
    color: colorHex(g.color_hex ?? g.color),
    photoUrl: garmentImageUrl(g),
  };
}

/** Dai capi di un look (in qualunque ordine) all'outfit da far indossare all'avatar: un capo per zona. */
export function outfitFromGarments(items: (Garment | null | undefined)[]): Outfit {
  const out: Outfit = {};
  for (const g of items) {
    if (!g) continue;
    const slot = SLOT_OF[g.category];
    if (slot && !out[slot]) out[slot] = toWearable(g);
  }
  return out;
}
