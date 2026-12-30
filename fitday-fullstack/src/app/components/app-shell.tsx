"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, Crown, LayoutGrid, Shirt, UserRound, LogIn, LogOut, ShieldCheck } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { useI18n, LanguageSwitcher } from "@/lib/i18n";
import { loginHref } from "@/lib/safe-next";
import { ThemeToggle } from "@/lib/theme";
import { LegalLinks } from "@/app/components/legal-links";
import { Logo } from "@/app/components/logo";
import { useSessionUser } from "@/lib/use-session";

// Il controllo admin non cambia durante la sessione: una richiesta per utente e caricamento dell'app.
const adminChecks = new Map<string, Promise<boolean>>();
function checkAdmin(userId: string) {
  let check = adminChecks.get(userId);
  if (!check) {
    check = fetch("/api/admin/access", { cache: "no-store" })
      .then((response) => response.ok)
      .catch((error: unknown) => {
        console.warn("Impossibile verificare l'accesso admin.", error);
        adminChecks.delete(userId);
        return false;
      });
    adminChecks.set(userId, check);
  }
  return check;
}

const TICKER = ["ticker.story", "ticker.ready", "ticker.party", "ticker.drop", "ticker.volt"] as const;

export function AppShell({ title, eyebrow, action, children, variant = "default" }: {
  title: string; eyebrow?: string; action?: ReactNode; children: ReactNode; variant?: "default" | "home";
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();

  const { user, ready: authReady } = useSessionUser();
  const [busy, setBusy] = useState(false);
  const [adminState, setAdminState] = useState<{ userId: string; allowed: boolean } | null>(null);
  const words = ["Daily Fit", ...TICKER.map((key) => t(key))];
  const loop = [...words, ...words, ...words, ...words];
  const isAdmin = Boolean(user && adminState?.userId === user.id && adminState.allowed);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void checkAdmin(userId).then((allowed) => {
      if (active) setAdminState({ userId, allowed });
    });
    return () => { active = false; };
  }, [userId]);

  async function logout() {
    setBusy(true);
    try {
      const supabase = createClient() as SupabaseClient;
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.push("/login");
      router.refresh();
    } catch (e) { console.error("💥 [shell] logout:", e); }
    finally { setBusy(false); }
  }

  const displayName = (user?.user_metadata?.full_name as string | undefined) || user?.email?.split("@")[0] || "Utente";
  const initial = displayName.charAt(0).toUpperCase();

  const authButton = !authReady
    ? <span className="btn btn-quiet" style={{ opacity: .5 }}>…</span>
    : user
      ? <button className="btn btn-quiet" onClick={logout} disabled={busy}><LogOut size={13} /> {busy ? "…" : t("nav.signOut")}</button>
      : <Link className="btn btn-primary" href={loginHref(pathname)}><LogIn size={13} /> {t("nav.signIn")}</Link>;

  const NAV = [
    { href: "/", label: t("nav.today"), icon: LayoutGrid },
    { href: "/wardrobe", label: t("nav.wardrobe"), icon: Shirt },
    { href: "/outfits", label: t("nav.outfits"), icon: CalendarDays },
    { href: "/avatar", label: t("nav.avatar"), icon: UserRound },
  ];

  return (
    <div className={`shell ${variant === "home" ? "shell-home" : ""}`}>
      <aside className="sidebar">
        <Link href="/" className="brand"><Logo /></Link>
        <nav className="nav">
          <span className="nav-title">{t("nav.workspace")}</span>
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={`nav-link ${pathname === href ? "active" : ""}`}>
              <Icon size={15} /> {label}
            </Link>
          ))}
          {isAdmin && (
            <Link href="/proaccount" target="_blank" className={`nav-link ${pathname === "/proaccount" ? "active" : ""}`}>
              <ShieldCheck size={15} /> Admin
            </Link>
          )}
          <Link href="/pro" className={`nav-link nav-link-pro ${pathname === "/pro" ? "active" : ""}`}>
            <Crown size={15} /> Daily Fit Pro
          </Link>
        </nav>

        {user && (
          <div className="sidebar-auth">
            <Link className="auth-user" href="/account" prefetch={false} aria-label={t("account.title")}>
              <span className="auth-avatar">{initial}</span>
              <div className="auth-meta">
                <strong>{displayName}</strong>
                <span>{user.email}</span>
              </div>
            </Link>
          </div>
        )}

        <div className="sidebar-foot">
          <div>{t("nav.tagline1")}</div>
          <div>{t("nav.tagline2")}</div>
          <div className="foot-tag">{t("nav.tagline3")}</div>
        </div>
      </aside>

      <div className="content">
        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {loop.map((word, i) => (
              <span className="ticker-item" key={i}>{word} <span className="ticker-star">★</span></span>
            ))}
          </div>
        </div>

        <main className={`main ${variant === "home" ? "main-home" : ""}`}>
          <header className={`page-head ${variant === "home" ? "page-head-home" : ""}`}>
           
            <div className="head-actions">
              <LanguageSwitcher />
              <ThemeToggle />
              {action}
              {pathname !== "/pro" && (
                <Link className="btn btn-quiet" href="/pro" aria-label="Daily Fit Pro"><Crown size={13} /> PRO</Link>
              )}
              {authButton}
            </div>
             <div>
              {eyebrow && <div className="eyebrow">{eyebrow}</div>}
              <h1 className="page-title">{title}</h1>
            </div>
          </header>
          {children}
        </main>
        <footer className="site-foot"><LegalLinks account={Boolean(user)} /></footer>
      </div>
    </div>
  );
}

export function SectionHeader({ title, note, action }: { title: ReactNode; note?: string; action?: ReactNode }) {
  return (
    <div className="section-head">
      <div>
        <h3 className="section-title">{title}</h3>
        {note && <div className="section-note">{note}</div>}
      </div>
      {action}
    </div>
  );
}