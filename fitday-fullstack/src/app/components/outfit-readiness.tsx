"use client";
import Link from "next/link";
import { Check, Plus } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { BOTTOM_CATEGORIES, TOP_CATEGORIES } from "@/lib/outfit-engine";
import type { Garment } from "@/types/wardrobe";

const SLOTS = [
  { key: "slot.top", match: (g: Garment) => TOP_CATEGORIES.includes(g.category) },
  { key: "slot.bottom", match: (g: Garment) => BOTTOM_CATEGORIES.includes(g.category) },
  { key: "slot.shoes", match: (g: Garment) => g.category === "shoes" },
] as const;

export function isOutfitReady(garments: Garment[]) {
  return SLOTS.every(({ match }) => garments.some((g) => match(g) && g.laundry_status === "clean"));
}

/** Checklist per arrivare al primo look: un sopra, un sotto e un paio di scarpe puliti. */
export function OutfitReadiness({ garments }: { garments: Garment[] }) {
  const { t } = useI18n();
  return (
    <section className="card card-pad readiness" aria-labelledby="readiness-title">
      <h2 id="readiness-title" className="card-title">{t("onboarding.title")}</h2>
      <p className="small">{t("onboarding.note")}</p>
      <ul className="readiness-list">
        {SLOTS.map(({ key, match }) => {
          const owned = garments.filter(match);
          const clean = owned.filter((g) => g.laundry_status === "clean").length;
          const state = clean > 0 ? t("onboarding.ready", { count: clean }) : owned.length ? t("onboarding.dirty") : t("onboarding.missing");
          return (
            <li key={key} className={clean > 0 ? "done" : ""}>
              {clean > 0 ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              <strong>{t(key)}</strong>
              <span className="small">{state}</span>
            </li>
          );
        })}
      </ul>
      <Link className="btn btn-primary" href="/wardrobe">{t("onboarding.cta")}</Link>
    </section>
  );
}
