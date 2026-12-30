"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { sendRecoveryEmail } from "@/lib/supabase/recovery";
import { safeNext } from "@/lib/safe-next";
import { LanguageSwitcher, localizeApiMessage, useI18n } from "@/lib/i18n";
import { ThemeToggle } from "@/lib/theme";
import { LegalLinks } from "@/app/components/legal-links";
import { Logo } from "@/app/components/logo";
import { LEGAL_PATHS } from "@/lib/legal/paths";

/** true se i posti della beta sono finiti. Se il controllo non riesce si lascia provare: decide comunque il database. */
async function signupsClosed() {
  try {
    const { data, error } = await createClient().rpc("beta_signups_open");
    return !error && data === false;
  } catch {
    return false;
  }
}

export default function LoginPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [betaClosed, setBetaClosed] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const signupClosed = mode === "signup" && betaClosed;

  // "Inizia gratis" porta qui con ?mode=signup: si apre direttamente la registrazione.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "signup") setMode("signup"); // eslint-disable-line react-hooks/set-state-in-effect
    if (params.get("deleted") === "1") setDeleted(true);
  }, []);

  // I posti della beta sono limitati nel database: finiti quelli, al posto del modulo c'è l'avviso.
  useEffect(() => {
    if (mode !== "signup") return;
    let active = true;
    void signupsClosed().then((closed) => { if (active) setBetaClosed(closed); });
    return () => { active = false; };
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setError(""); setMessage("");
    try {
      const supabase = createClient();
      const next = safeNext(new URLSearchParams(window.location.search).get("next"));
      if (mode === "forgot") {
        await sendRecoveryEmail(email);
        setMessage(t("login.resetSent"));
      } else if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: `${window.location.origin}/` } });
        if (authError) {
          // il blocco del database arriva come errore generico: si ricontrolla se i posti sono finiti
          if (await signupsClosed()) { setBetaClosed(true); return; }
          throw authError;
        }
        if (!data.session) setMessage(t("login.confirmEmail"));
        else router.push(next);
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) throw authError;
        router.push(next); router.refresh();
      }
    } catch (e) { setError(e instanceof Error ? localizeApiMessage(e.message, t) : t("login.authError")); }
    finally { setLoading(false); }
  }

  return <div className="login-wrap">
    <div className="login-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 25 }}>
        <Link href="/" className="muted small" style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><ArrowLeft size={13}/> {t("login.back")}</Link>
        <div className="auth-tools"><LanguageSwitcher /><ThemeToggle /></div>
      </div>
      <div className="brand"><Logo /></div>
      <span className="pill pill-green"><Sparkles size={11} style={{ marginRight: 5 }}/> {t("login.eyebrow")}</span>
      <h1 style={{ fontSize: 31, lineHeight: 1.05, letterSpacing: "-.06em", margin: "17px 0 8px" }}>{mode === "signin" ? t("login.welcome") : mode === "forgot" ? t("login.resetTitle") : signupClosed ? t("login.betaClosedTitle") : t("login.signupTitle")}</h1>
      <p className="muted small" style={{ lineHeight: 1.7, marginBottom: 22 }}>{mode === "signin" ? t("login.signInDescription") : mode === "forgot" ? t("login.resetDescription") : signupClosed ? t("login.betaClosedText") : t("login.signupLead")}</p>
      {deleted && <div className="notice" role="status" style={{ marginBottom: 18 }}>{t("account.deleted")}</div>}
      {!signupClosed && <form onSubmit={submit} style={{ display: "grid", gap: 13 }}>
        {mode === "signup" && <div className="field"><label htmlFor="name">{t("login.nameOptional")}</label><input className="input" id="name" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("login.namePlaceholder")}/></div>}
        <div className="field"><label htmlFor="email">{t("login.email")}</label><input className="input" type="email" id="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="email@example.com"/></div>
        {mode !== "forgot" && <div className="field"><label htmlFor="password">{t("login.password")}</label><div className="password-input-control"><input className="input" type={showPassword ? "text" : "password"} id="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required placeholder={t("login.passwordHint")}/><button type="button" className="password-visibility-toggle" aria-controls="password" aria-pressed={showPassword} aria-label={t(showPassword ? "login.hidePassword" : "login.showPassword")} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}<span>{t(showPassword ? "login.hidePassword" : "login.showPassword")}</span></button></div></div>}
        {mode === "signin" && <button type="button" className="link-button small" onClick={() => { setMode("forgot"); setMessage(""); setError(""); }}>{t("login.forgot")}</button>}
        {error && <div className="notice error" role="alert">{error}</div>}{message && <div className="notice">{message}</div>}
        <button className="btn btn-primary" type="submit" disabled={loading} style={{ width: "100%", marginTop: 4 }}>{loading ? t("login.wait") : mode === "signin" ? t("login.signIn") : mode === "forgot" ? t("login.sendReset") : t("login.signUp")}</button>
        {mode === "signup" && <p className="muted small" style={{ textAlign: "center", margin: 0 }}>{t("login.signupTrust")}</p>}
        {mode === "signup" && <p className="muted small legal-consent">{t("legal.signup1")} <Link href={LEGAL_PATHS.terms} target="_blank">{t("legal.signupTerms")}</Link> {t("legal.signup2")} <Link href={LEGAL_PATHS.privacy} target="_blank">{t("legal.signupPrivacy")}</Link>.</p>}
      </form>}
      <p className="muted small" style={{ textAlign: "center", marginTop: 20 }}>{mode === "signin" ? t("login.newHere") : mode === "forgot" ? "" : t("login.haveAccount")} <button onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMessage(""); setError(""); }} className="login-switch">{mode === "signin" ? t("login.createAccount") : mode === "forgot" ? t("login.backToSignIn") : t("login.signIn")}</button></p>
      <LegalLinks />
    </div>
  </div>;
}
