"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Check, Crown, ShieldCheck } from "lucide-react";
import { AppShell } from "@/app/components/app-shell";
import { FREE_FEATURES, PRO_FEATURES, PRO_PRICES, type BillingInterval } from "@/lib/plans";
import { localizeApiMessage, useI18n } from "@/lib/i18n";
import { loginHref, signupHref } from "@/lib/safe-next";
import { useSessionUser } from "@/lib/use-session";
import "./pro.css";

type Status = {
  plan: "free" | "pro";
  billingEnabled: boolean;
  renewsAt: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
  manualGrant: { expiresAt: string | null } | null;
  usage: { generationsToday: number; dailyGenerations: number; garments: number; maxGarmentsPerCategory: number | null };
};

function ProContent() {
  const { t, language } = useI18n();
  const locale = language === "it" ? "it-IT" : language === "de" ? "de-DE" : "en-GB";
  const params = useSearchParams();
  const checkout = params.get("checkout");
  const [status, setStatus] = useState<Status | null>(null);
  const { user, ready } = useSessionUser();
  const userId = user?.id;
  const [expired, setExpired] = useState(false);
  const signedOut = expired || (ready && !userId);
  const [interval, setInterval] = useState<BillingInterval>("yearly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/billing/status", { cache: "no-store" });
    if (res.status === 401) { setExpired(true); return; }
    if (res.ok) setStatus(await res.json());
  }, []);

  useEffect(() => {
    if (!userId) return; // prima il browser verifica (e se serve rinnova) la sessione
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // Dopo il pagamento il webhook può arrivare con qualche secondo di ritardo.
    if (checkout === "success") {
      const id = window.setTimeout(() => void load(), 4000);
      return () => window.clearTimeout(id);
    }
  }, [load, checkout, userId]);

  async function go(endpoint: "checkout" | "portal") {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/billing/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interval }),
      });
      const p = await res.json().catch(() => null);
      if (!res.ok || !p?.url) throw new Error(p?.error ? localizeApiMessage(p.error, t) : t("pro.error"));
      window.location.href = p.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : t("pro.error"));
      setBusy(false);
    }
  }

  const isPro = status?.plan === "pro";
  const price = PRO_PRICES[interval];

  return (
    <div className="pro-page">
      {checkout === "success" && (
        <div className="notice" role="status">{isPro ? t("pro.welcome") : t("pro.activating")}</div>
      )}
      {checkout === "cancel" && <div className="notice error">{t("pro.cancelled")}</div>}

      {status && (
        <section className="card card-pad pro-usage">
          <div>
            <span className="pro-usage-label">{t("pro.currentPlan")}</span>
            <strong className="pro-usage-plan">{isPro ? "PRO" : t("pro.free")}</strong>
          </div>
          <div>
            <span className="pro-usage-label">{t("pro.generatedToday")}</span>
            <strong>{status.usage.generationsToday} / {status.usage.dailyGenerations}</strong>
          </div>
          <div>
            <span className="pro-usage-label">{t("pro.garments")}</span>
            <strong>{status.usage.garments}</strong>
            {status.usage.maxGarmentsPerCategory !== null && (
              <span className="small">{t("pro.maxPerCategory", { count: status.usage.maxGarmentsPerCategory })}</span>
            )}
          </div>
          {isPro && status.renewsAt && (
            <div>
              <span className="pro-usage-label">{status.cancelAtPeriodEnd ? t("pro.ends") : t("pro.renews")}</span>
              <strong>{new Date(status.renewsAt).toLocaleDateString(locale)}</strong>
            </div>
          )}
          {isPro && status.manualGrant?.expiresAt && (
            <div>
              <span className="pro-usage-label">{t("pro.grantEnds")}</span>
              <strong>{new Date(status.manualGrant.expiresAt).toLocaleDateString(locale)}</strong>
            </div>
          )}
        </section>
      )}

      {!isPro && <p className="pro-lead">{t("pro.lead")}</p>}

      <div className="pro-plans">
        <section className="card card-pad pro-plan">
          <h2>{t("pro.free")}</h2>
          <div className="pro-price">0 €</div>
          <ul>{FREE_FEATURES.map((f) => <li key={f}><Check size={14} /> {t(f)}</li>)}</ul>
        </section>

        <section className="card card-pad pro-plan pro-plan-featured">
          <span className="chip">{t("pro.recommended")}</span>
          <h2><Crown size={20} /> Daily Fit Pro</h2>
          <div className="pro-toggle" role="radiogroup" aria-label={t("pro.billingPeriod")}>
            {(Object.keys(PRO_PRICES) as BillingInterval[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={interval === k} className={interval === k ? "on" : ""} onClick={() => setInterval(k)}>
                {t(PRO_PRICES[k].labelKey)}
              </button>
            ))}
          </div>
          <div className="pro-price">{price.amount}<small>{t(price.periodKey)}</small></div>
          {"noteKey" in price && <div className="pro-note">{t(price.noteKey)}</div>}
          <p className="pro-plus">{t("pro.f.everythingFree")}</p>
          <ul>{PRO_FEATURES.map((f) => <li key={f}><Check size={14} /> {t(f)}</li>)}</ul>

          {signedOut ? (
            <>
              <Link className="btn btn-primary pro-cta" href={signupHref("/pro")}>{t("pro.startFree")}</Link>
              <div className="small pro-fine">{t("pro.startFreeNote")} <Link href={loginHref("/pro")}>{t("pro.haveAccount")}</Link></div>
            </>
          ) : isPro ? (
            status?.hasCustomer ? (
              <button type="button" className="btn btn-primary pro-cta" disabled={busy} onClick={() => go("portal")}>
                {t("pro.manage")}
              </button>
            ) : (
              <div className="small" role="status">{t("pro.adminGrant")}</div>
            )
          ) : (
            <button type="button" className="btn btn-primary pro-cta" disabled={busy || !status || !status.billingEnabled} onClick={() => go("checkout")}>
              {busy ? "…" : status && !status.billingEnabled ? t("pro.soon") : t("pro.upgrade")}
            </button>
          )}
          {error && <div className="small pro-error" role="alert">{error}</div>}
          <ul className="pro-perks">
            {(["pro.perks1", "pro.perks2", "pro.perks3"] as const).map((k) => (
              <li key={k}><ShieldCheck size={13} aria-hidden="true" /> {t(k)}</li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card card-pad pro-faq" aria-labelledby="pro-faq-title">
        <h2 id="pro-faq-title">{t("pro.faqTitle")}</h2>
        {([["pro.q1", "pro.a1"], ["pro.q2", "pro.a2"], ["pro.q3", "pro.a3"]] as const).map(([q, a]) => (
          <details key={q}>
            <summary>{t(q)}</summary>
            <p>{t(a)}</p>
          </details>
        ))}
      </section>
    </div>
  );
}

export default function ProPage() {
  const { t } = useI18n();
  return (
    <AppShell title="Daily Fit Pro" eyebrow={t("pro.eyebrow")}>
      <Suspense fallback={<div className="loading">…</div>}>
        <ProContent />
      </Suspense>
    </AppShell>
  );
}
