"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { AppShell } from "@/app/components/app-shell";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { loginHref, signupHref } from "@/lib/safe-next";
import { useSessionUser } from "@/lib/use-session";

/** Monta la pagina solo con una sessione attiva: chi non è loggato vede un invito chiaro, senza richieste che falliscono. */
export function RequireAuth({ titleKey, descriptionKey, children }: {
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { user, ready } = useSessionUser();

  if (ready && user) return children;

  // Raggiunto solo lato client (ready), quindi la query string è disponibile.
  const next = ready && typeof window !== "undefined" ? pathname + window.location.search : pathname;

  return (
    <AppShell title={t(titleKey)}>
      {!ready ? (
        <div className="loading" role="status">{t("common.loading")}</div>
      ) : (
        <section className="card card-pad auth-gate">
          <div className="empty-icon"><Lock size={20} aria-hidden="true" /></div>
          <h2 className="card-title">{t("gate.title")}</h2>
          <p className="small">{t(descriptionKey)}</p>
          <div className="auth-gate-actions">
            <Link className="btn btn-primary" href={signupHref(next)}>{t("gate.signup")}</Link>
            <Link className="btn btn-quiet" href={loginHref(next)}>{t("gate.signin")}</Link>
          </div>
          <p className="small muted">{t("gate.free")}</p>
        </section>
      )}
    </AppShell>
  );
}
