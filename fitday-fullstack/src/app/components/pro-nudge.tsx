"use client";

import Link from "next/link";
import { Crown } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const MESSAGE = {
  looks: "nudge.looks",
  garments: "nudge.garments",
  photo: "nudge.photo",
} as const;

/** Invito a Daily Fit Pro nel momento in cui serve davvero (limite raggiunto o funzione riservata). */
export function ProNudge({ reason, dark = false }: { reason: keyof typeof MESSAGE; dark?: boolean }) {
  const { t } = useI18n();
  return (
    <div className={`pro-nudge${dark ? " pro-nudge-dark" : ""}`} role="note">
      <Crown size={16} aria-hidden="true" />
      <span>{t(MESSAGE[reason])}</span>
      <Link className="btn btn-primary" href="/pro">{t("nudge.cta")}</Link>
    </div>
  );
}
