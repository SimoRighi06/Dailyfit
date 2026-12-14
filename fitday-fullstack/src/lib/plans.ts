/** Limiti e caratteristiche dei piani. Unica fonte di verità, usata da API e UI. */
export type PlanId = "free" | "pro";

export const PLAN_LIMITS: Record<PlanId, { maxGarmentsPerCategory: number; dailyGenerations: number; aiOutfits: boolean }> = {
  free: { maxGarmentsPerCategory: 10, dailyGenerations: 1, aiOutfits: false },
  pro: { maxGarmentsPerCategory: Infinity, dailyGenerations: 50, aiOutfits: true },
};

/** I valori `*Key` sono chiavi di traduzione (vedi lib/i18n). */
export const PRO_PRICES = {
  monthly: { labelKey: "pro.monthly", amount: "3,99 €", periodKey: "pro.perMonth" },
  yearly: { labelKey: "pro.yearly", amount: "29,99 €", periodKey: "pro.perYear", noteKey: "pro.yearlyNote" },
} as const;

export type BillingInterval = keyof typeof PRO_PRICES;

/** Cosa aggiunge Pro rispetto al piano gratuito (la UI premette "Tutto il piano gratuito, più:"). */
export const PRO_FEATURES = ["pro.f.unlimited", "pro.f.ai", "pro.f.regen", "pro.f.photo"] as const;

export const FREE_FEATURES = ["pro.f.tenPerCategory", "pro.f.oneClean", "pro.f.avatarPhotos"] as const;
