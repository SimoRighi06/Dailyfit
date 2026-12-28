"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { openRecoveryLink } from "@/lib/supabase/recovery";
import { LanguageSwitcher, localizeApiMessage, useI18n } from "@/lib/i18n";
import { ThemeToggle } from "@/lib/theme";
import { useSessionUser } from "@/lib/use-session";

/** Pagina di arrivo del link di recupero: Supabase apre una sessione temporanea e qui si sceglie la nuova password. */
export default function ResetPasswordPage() {
  const { t } = useI18n();
  const { user, ready } = useSessionUser();
  const [link, setLink] = useState<"checking" | "ok" | "failed" | "none">("checking");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { void openRecoveryLink().then(setLink); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const { error: authError } = await createClient().auth.updateUser({ password });
      if (authError) throw authError;
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? localizeApiMessage(e.message, t) : t("login.authError"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-top">
          <Link href="/" className="muted small">{t("login.back")}</Link>
          <div className="auth-tools"><LanguageSwitcher /><ThemeToggle /></div>
        </div>
        <h1>{t("reset.title")}</h1>
        {link === "checking" || (link === "none" && !ready) ? (
          <p className="small" role="status">{t("common.loading")}</p>
        ) : done ? (
          <>
            <div className="notice" role="status">{t("reset.done")}</div>
            <Link className="btn btn-primary" href="/">{t("login.back")}</Link>
          </>
        ) : link === "failed" || (link === "none" && !user) ? (
          <>
            <div className="notice error" role="alert">{t("reset.invalidLink")}</div>
            <Link className="btn btn-primary" href="/login">{t("nav.signIn")}</Link>
          </>
        ) : (
          <form onSubmit={submit} className="login-form">
            <div className="field">
              <label htmlFor="new-password">{t("reset.newPassword")}</label>
              <div className="password-input-control">
                <input className="input" id="new-password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("login.passwordHint")} />
                <button type="button" className="password-visibility-toggle" aria-controls="new-password" aria-pressed={showPassword} aria-label={t(showPassword ? "login.hidePassword" : "login.showPassword")} onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  <span>{t(showPassword ? "login.hidePassword" : "login.showPassword")}</span>
                </button>
              </div>
            </div>
            {error && <div className="notice error" role="alert">{error}</div>}
            <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? t("login.wait") : t("reset.save")}</button>
          </form>
        )}
      </div>
    </div>
  );
}
