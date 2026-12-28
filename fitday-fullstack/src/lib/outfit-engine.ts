import { weatherText, type WeatherDay } from "@/lib/weather";
import type { Garment } from "@/types/wardrobe";

export const TOP_CATEGORIES = ["tshirt", "hoodie", "crewneck"];
export const BOTTOM_CATEGORIES = ["jeans", "trousers"];

const NEUTRALS = ["black", "white", "grey", "gray", "navy", "beige", "cream", "denim", "nero", "bianco", "grigio", "blu"];

function pick<T>(items: T[], seed: number): T | undefined {
  if (!items.length) return undefined;
  return items[Math.abs(Math.floor(seed)) % items.length];
}

/** Higher = the two colours go together better. */
function colorScore(a: Garment, b: Garment) {
  const ca = a.color.toLowerCase();
  const cb = b.color.toLowerCase();
  if (ca === cb) return 1; // tono su tono: ok ma non il preferito
  const neutralA = NEUTRALS.some((n) => ca.includes(n));
  const neutralB = NEUTRALS.some((n) => cb.includes(n));
  if (neutralA && neutralB) return 2;
  if (neutralA || neutralB) return 3; // un colore + un neutro: la combinazione più sicura
  return 0;
}

/**
 * Rule-based outfit: one top, one bottom, shoes and (if available) socks, using clean garments only.
 * `seed` makes the choice repeatable for a day; pass a random seed to get a new combination.
 */
export function buildRuleOutfit(garments: Garment[], seed: number, weather?: WeatherDay | null) {
  const available = garments.filter((g) => g.laundry_status === "clean");
  const tops = available.filter((g) => TOP_CATEGORIES.includes(g.category));
  const bottoms = available.filter((g) => BOTTOM_CATEGORIES.includes(g.category));
  const socks = available.filter((g) => g.category === "socks");
  const shoes = available.filter((g) => g.category === "shoes");

  const top = pick(tops, seed * 7);
  // Keep only the best-matching bottoms for the chosen top, then vary among them.
  let bottom: Garment | undefined;
  if (top && bottoms.length) {
    const best = Math.max(...bottoms.map((b) => colorScore(top, b)));
    bottom = pick(bottoms.filter((b) => colorScore(top, b) === best), seed * 11);
  } else bottom = pick(bottoms, seed * 11);
  const sock = pick(socks, seed * 13);
  const shoe = pick(shoes, seed * 17);

  const missing = [!top && "magliette/felpe", !bottom && "pantaloni/jeans", !shoe && "scarpe"].filter((m): m is string => Boolean(m));
  const items = [top, bottom, sock, shoe].filter((g): g is Garment => Boolean(g));
  const title = top && bottom ? `${top.color} + ${bottom.color}` : "Il tuo look di oggi";
  const reason = top && bottom && shoe
    ? `${top.name} con ${bottom.name} e ${shoe.name}: abbinamento scelto tra i capi puliti, privilegiando un colore con un neutro.`
    : "Combinazione costruita usando soltanto i capi segnati come puliti.";
  const rationale = weather ? `${reason} Pensato per il meteo del giorno: ${weatherText(weather, "it")}.` : reason;
  return { items, missing, title, rationale, source: "rules" as const };
}

/** Stable per-day seed (YYYY-MM-DD → number). */
export function daySeed(date: string) {
  return Number(date.replace(/\D/g, "")) || Date.now();
}
