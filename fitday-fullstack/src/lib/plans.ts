/** Limiti e caratteristiche dei piani. Unica fonte di verità, usata da API e UI. */
export type PlanId = "free" | "pro";

export const PLAN_LIMITS: Record<PlanId, { maxGarments: number; dailyGenerations: number; aiOutfits: boolean }> = {
  free: { maxGarments: 30, dailyGenerations: 3, aiOutfits: false },
  pro: { maxGarments: Infinity, dailyGenerations: 50, aiOutfits: true },
};

export const PRO_PRICES = {
  monthly: { label: "Mensile", amount: "3,99 €", period: "/mese" },
  yearly: { label: "Annuale", amount: "29,99 €", period: "/anno", note: "2,50 €/mese · risparmi il 37%" },
} as const;

export type BillingInterval = keyof typeof PRO_PRICES;

export const PRO_FEATURES = [
  "Capi illimitati nel guardaroba",
  "Look scelti dall'AI in base all'occasione",
  "Fino a 50 look generati al giorno",
  "Novità in arrivo per prime: foto vere dei capi sull'avatar",
];

export const FREE_FEATURES = [
  "Fino a 30 capi",
  "3 look generati al giorno",
  "Avatar 3D vestito con i colori dei tuoi capi",
];
