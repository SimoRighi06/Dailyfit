"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Check, Crown } from "lucide-react";
import { AppShell } from "@/app/components/app-shell";
import { FREE_FEATURES, PRO_FEATURES, PRO_PRICES, type BillingInterval } from "@/lib/plans";
import "./pro.css";

type Status = {
  plan: "free" | "pro";
  billingEnabled: boolean;
  renewsAt: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
  usage: { generationsToday: number; dailyGenerations: number; garments: number; maxGarments: number | null };
};

function ProContent() {
  const params = useSearchParams();
  const checkout = params.get("checkout");
  const [status, setStatus] = useState<Status | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [interval, setInterval] = useState<BillingInterval>("yearly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/billing/status", { cache: "no-store" });
    if (res.status === 401) { setSignedOut(true); return; }
    if (res.ok) setStatus(await res.json());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // Dopo il pagamento il webhook può arrivare con qualche secondo di ritardo.
    if (checkout === "success") {
      const id = window.setTimeout(() => void load(), 4000);
      return () => window.clearTimeout(id);
    }
  }, [load, checkout]);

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
      if (!res.ok || !p?.url) throw new Error(p?.error ?? "Qualcosa è andato storto.");
      window.location.href = p.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Qualcosa è andato storto.");
      setBusy(false);
    }
  }

  const isPro = status?.plan === "pro";
  const price = PRO_PRICES[interval];

  return (
    <div className="pro-page">
      {checkout === "success" && (
        <div className="notice" role="status">{isPro ? "Benvenuto in FITDAY Pro!" : "Pagamento ricevuto: sto attivando Pro…"}</div>
      )}
      {checkout === "cancel" && <div className="notice error">Pagamento annullato. Nessun addebito.</div>}

      {status && (
        <section className="card card-pad pro-usage">
          <div>
            <span className="pro-usage-label">Piano attuale</span>
            <strong className="pro-usage-plan">{isPro ? "PRO" : "GRATIS"}</strong>
          </div>
          <div>
            <span className="pro-usage-label">Look generati oggi</span>
            <strong>{status.usage.generationsToday} / {status.usage.dailyGenerations}</strong>
          </div>
          <div>
            <span className="pro-usage-label">Capi</span>
            <strong>{status.usage.garments}{status.usage.maxGarments ? ` / ${status.usage.maxGarments}` : ""}</strong>
          </div>
          {isPro && status.renewsAt && (
            <div>
              <span className="pro-usage-label">{status.cancelAtPeriodEnd ? "Termina il" : "Rinnovo il"}</span>
              <strong>{new Date(status.renewsAt).toLocaleDateString("it-IT")}</strong>
            </div>
          )}
        </section>
      )}

      <div className="pro-plans">
        <section className="card card-pad pro-plan">
          <h2>Gratis</h2>
          <div className="pro-price">0 €</div>
          <ul>{FREE_FEATURES.map((f) => <li key={f}><Check size={14} /> {f}</li>)}</ul>
        </section>

        <section className="card card-pad pro-plan pro-plan-featured">
          <span className="chip">CONSIGLIATO</span>
          <h2><Crown size={20} /> FITDAY Pro</h2>
          <div className="pro-toggle" role="radiogroup" aria-label="Periodo di fatturazione">
            {(Object.keys(PRO_PRICES) as BillingInterval[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={interval === k} className={interval === k ? "on" : ""} onClick={() => setInterval(k)}>
                {PRO_PRICES[k].label}
              </button>
            ))}
          </div>
          <div className="pro-price">{price.amount}<small>{price.period}</small></div>
          {"note" in price && <div className="pro-note">{price.note}</div>}
          <ul>{PRO_FEATURES.map((f) => <li key={f}><Check size={14} /> {f}</li>)}</ul>

          {signedOut ? (
            <Link className="btn btn-primary pro-cta" href="/login">ACCEDI PER ABBONARTI</Link>
          ) : isPro ? (
            <button type="button" className="btn btn-primary pro-cta" disabled={busy || !status?.hasCustomer} onClick={() => go("portal")}>
              GESTISCI ABBONAMENTO
            </button>
          ) : (
            <button type="button" className="btn btn-primary pro-cta" disabled={busy || !status || !status.billingEnabled} onClick={() => go("checkout")}>
              {busy ? "…" : status && !status.billingEnabled ? "IN ARRIVO" : "PASSA A PRO"}
            </button>
          )}
          {error && <div className="small pro-error" role="alert">{error}</div>}
          <div className="small pro-fine">Pagamento sicuro con Stripe · disdici quando vuoi dal portale clienti.</div>
        </section>
      </div>
    </div>
  );
}

export default function ProPage() {
  return (
    <AppShell title="FITDAY Pro" eyebrow="Più look, più stile, zero limiti">
      <Suspense fallback={<div className="loading">…</div>}>
        <ProContent />
      </Suspense>
    </AppShell>
  );
}
