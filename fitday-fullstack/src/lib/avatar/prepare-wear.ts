import { garmentImageUrl } from "@/lib/garment-utils";
import type { Garment } from "@/types/wardrobe";

const DRESSED = new Set(["tshirt", "hoodie", "crewneck", "jeans", "trousers"]);

/** Subito dopo il caricamento della foto scontorna il capo e lo salva: l'avatar lo troverà già pronto, su ogni dispositivo. */
export function prepareWear(garment: Garment) {
  const url = garmentImageUrl(garment);
  if (!url || !DRESSED.has(garment.category)) return;
  void import("./garment-photo").then((m) => m.loadGarmentPhoto(url)).catch(() => undefined); // altrimenti si farà quando serve
}
