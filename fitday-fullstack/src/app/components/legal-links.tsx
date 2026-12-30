"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { LEGAL_PATHS } from "@/lib/legal/paths";

/** Link a privacy, cookie e termini, e all'account per chi è entrato: in fondo a ogni pagina. */
export function LegalLinks({ account = false }: { account?: boolean }) {
  const { t } = useI18n();
  return (
    <nav className="legal-links" aria-label={t("legal.nav")}>
      <Link href={LEGAL_PATHS.privacy} prefetch={false}>{t("legal.privacy")}</Link>
      <Link href={LEGAL_PATHS.cookie} prefetch={false}>{t("legal.cookie")}</Link>
      <Link href={LEGAL_PATHS.terms} prefetch={false}>{t("legal.terms")}</Link>
      {account && <Link href="/account" prefetch={false}>{t("account.title")}</Link>}
    </nav>
  );
}
