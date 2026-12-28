import type { Garment } from "@/types/wardrobe";

/** Meteo del giorno e regole per scegliere i capi adatti. Nessuna chiamata di rete: quella sta in server/weather.ts. */

/** `q` è il luogo per WeatherAPI ("id:123" o "46.07,11.12"); `auto` = segue la posizione del dispositivo. */
export type City = { q: string; name: string; region: string; country: string; auto: boolean };
export type Sky = "sun" | "cloud" | "fog" | "rain" | "snow";
/** Temperature in °C; `feels` è la media percepita di giorno; `rain` e `snow` sono probabilità in %. */
export type WeatherDay = { min: number; max: number; feels: number; rain: number; snow: number; sky: Sky };
type Lang = "it" | "de" | "en";

const SNOW_CODES = new Set([1066, 1069, 1114, 1117, 1204, 1207, 1210, 1213, 1216, 1219, 1222, 1225, 1237, 1249, 1252, 1255, 1258, 1261, 1264, 1279, 1282]);

export function skyFromCode(code: number): Sky {
  if (code === 1000 || code === 1003) return "sun";
  if (code === 1006 || code === 1009) return "cloud";
  if (code === 1030 || code === 1135 || code === 1147) return "fog";
  return SNOW_CODES.has(code) ? "snow" : "rain";
}

export const isWet = (w: WeatherDay) => w.rain >= 50 || w.snow >= 40;
export function warmth(w: WeatherDay): "hot" | "mild" | "cool" | "cold" {
  return w.feels >= 25 ? "hot" : w.feels >= 17 ? "mild" : w.feels >= 10 ? "cool" : "cold";
}

const isShorts = (g: Garment) => /short|bermuda|pantaloncin/i.test(g.name);
const isBoot = (g: Garment) => /boot|stival|anfib|stiefel/i.test(g.name);
const isWhite = (g: Garment) => /white|bianc|panna|cream|weiß|weiss/i.test(g.color);

/** Tiene i capi del gruppo che rispettano la prima regola soddisfatta da almeno uno; se nessuna vale, li tiene tutti. */
function prefer(group: Garment[], ...rules: ((g: Garment) => boolean)[]) {
  for (const rule of rules) {
    const kept = group.filter(rule);
    if (kept.length) return kept;
  }
  return group;
}

/** I capi adatti al meteo. Una categoria presente resta sempre presente: meglio un capo non ideale che nessun look. */
export function garmentsForWeather(garments: Garment[], weather: WeatherDay): Garment[] {
  const level = warmth(weather);
  const warm = level === "cool" || level === "cold";
  const of = (...categories: string[]) => garments.filter((g) => categories.includes(g.category));

  const tops = prefer(of("tshirt", "hoodie", "crewneck"), ...(warm
    ? [(g: Garment) => g.category !== "tshirt"]
    : level === "hot" ? [(g: Garment) => g.category === "tshirt"] : [(g: Garment) => g.category !== "hoodie"]));
  const bottoms = prefer(of("jeans", "trousers"), ...(warm ? [(g: Garment) => !isShorts(g)] : level === "hot" ? [isShorts] : []));
  const shoes = prefer(of("shoes"), ...(isWet(weather)
    ? [isBoot, (g: Garment) => !isWhite(g)]
    : level === "hot" ? [(g: Garment) => !isBoot(g)] : []));
  const rest = garments.filter((g) => !["tshirt", "hoodie", "crewneck", "jeans", "trousers", "shoes"].includes(g.category));
  return [...tops, ...bottoms, ...shoes, ...rest];
}

const WORDS = {
  hot: ["giornata calda", "heißer Tag", "hot day"],
  mild: ["giornata mite", "milder Tag", "mild day"],
  cool: ["giornata fresca", "kühler Tag", "cool day"],
  cold: ["giornata fredda", "kalter Tag", "cold day"],
  rain: ["pioggia probabile", "Regen wahrscheinlich", "rain likely"],
  snow: ["neve probabile", "Schnee wahrscheinlich", "snow likely"],
} as const;

/** Descrizione senza numeri: è l'unica cosa che si salva col look (le previsioni si possono conservare solo 24 ore). */
export function weatherText(weather: WeatherDay, language: Lang): string {
  const i = language === "it" ? 0 : language === "de" ? 1 : 2;
  const parts: string[] = [WORDS[warmth(weather)][i]];
  if (weather.snow >= 40) parts.push(WORDS.snow[i]);
  else if (weather.rain >= 50) parts.push(WORDS.rain[i]);
  return parts.join(", ");
}
