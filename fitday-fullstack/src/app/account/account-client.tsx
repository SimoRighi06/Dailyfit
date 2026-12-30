"use client";
import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { AppShell } from "@/app/components/app-shell";
import { CUTOUT_CACHE } from "@/lib/avatar/cutout-cache";
import { safeJson } from "@/lib/garment-utils";
import { localizeApiMessage, useI18n } from "@/lib/i18n";
import { OWNER } from "@/lib/legal/owner";
import { sendRecoveryEmail } from "@/lib/supabase/recovery";
import { useSessionUser } from "@/lib/use-session";

/** Toglie da questo dispositivo ciò che riguarda l'account. Lingua e tema restano: non dicono nulla della persona. */
async function forgetDevice() {
  try {
    localStorage.removeItem("fitday.wardrobe.view");
    localStorage.removeItem("fitday-located-at");
    await caches.delete(CUTOUT_CACHE);
  } catch { /* memoria del browser bloccata: non c'è nulla da togliere */ }
}

export function AccountClient() {
  const { t } = useI18n();
  const { user } = useSessionUser();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const name = user?.user_metadata?.full_name as string | undefined;

  function close() { setOpen(false); setPassword(""); setError(""); setMessage(""); }

  async function remove(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (!response.ok) {
        const payload = await safeJson(response);
        setError(payload?.error ? localizeApiMessage(payload.error, t) : t("api.serverError"));
        setBusy(false);
        return;
      }
      await forgetDevice();
      // Caricamento completo: in memoria non resta niente dell'account.
      window.location.replace("/login?deleted=1");
    } catch {
      setError(t("outfits.networkError"));
      setBusy(false);
    }
  }

  async function forgot() {
    setError(""); setMessage("");
    try {
      await sendRecoveryEmail(user?.email ?? "");
      setMessage(t("login.resetSent"));
    } catch (e) { setError(e instanceof Error ? localizeApiMessage(e.message, t) : t("login.authError")); }
  }

  return (
    <AppShell title={t("account.title")}>
      <div className="account">
        <section className="card card-pad">
          <h2>{t("account.data")}</h2>
          <dl className="account-data">
            {name && <div><dt>{t("account.name")}</dt><dd>{name}</dd></div>}
            <div><dt>{t("login.email")}</dt><dd>{user?.email}</dd></div>
          </dl>
        </section>

        <section className="card card-pad" aria-labelledby="account-delete">
          <h2 id="account-delete">{t("account.delete")}</h2>
          <p>{t("account.deleteText")}</p>
          <p>{t("account.deleteFinal")}</p>
          <p className="muted small">{t("account.copy")} <a href={`mailto:${OWNER.email}`}>{OWNER.email}</a>.</p>
          {!open ? (
            <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}><Trash2 size={13} aria-hidden="true" /> {t("account.delete")}</button>
          ) : (
            <form className="login-form" onSubmit={remove}>
              <input type="email" name="email" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
              <div className="field">
                <label htmlFor="account-password">{t("account.password")}</label>
                <input className="input" id="account-password" type="password" autoComplete="current-password" autoFocus required maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <button type="button" className="link-button small" onClick={forgot} disabled={busy}>{t("login.forgot")}</button>
              {error && <div className="notice error" role="alert">{error}</div>}
              {message && <div className="notice" role="status">{message}</div>}
              <div className="account-actions">
                <button type="submit" className="btn btn-danger confirm" disabled={busy || !password}>{busy ? t("account.deleting") : t("account.confirm")}</button>
                <button type="button" className="btn" onClick={close} disabled={busy}>{t("common.cancel")}</button>
              </div>
            </form>
          )}
        </section>
      </div>
    </AppShell>
  );
}
