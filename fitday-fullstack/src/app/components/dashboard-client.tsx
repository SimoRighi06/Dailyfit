"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUpRight, Plus, RefreshCw, Shirt, Sparkles, UserRound } from "lucide-react";
import { AppShell } from "@/app/components/app-shell";
import { AvatarViewer } from "@/app/components/avatar-viewer-lazy";
import { FitdayAvatar } from "@/app/components/fitday-avatar-lazy";
import { outfitFromGarments } from "@/lib/avatar/wear";
import { categoryTranslationKey, localizeApiMessage, localizeMissingItems, useI18n } from "@/lib/i18n";
import { useAvatar } from "@/lib/use-avatar";
import { useSessionUser } from "@/lib/use-session";
import { signupHref } from "@/lib/safe-next";
import { Landing, StartButtons } from "@/app/components/landing";
import { WeatherCard } from "@/app/components/weather-card";
import { ProNudge } from "@/app/components/pro-nudge";
import { isOutfitReady, OutfitReadiness } from "@/app/components/outfit-readiness";
import { categoryInitials, colorHex, garmentImageUrl, safeJson } from "@/lib/garment-utils";
import type { Garment, Outfit } from "@/types/wardrobe";

function localDate() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}

export function DashboardClient() {
  const { t, language } = useI18n();
  const avatarCtl = useAvatar();
  const { avatar } = avatarCtl;
  const [garments, setGarments] = useState<Garment[]>([]);
  const [outfit, setOutfit] = useState<Outfit | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState("");
  const [upsell, setUpsell] = useState(false);
  const [garmentsLoaded, setGarmentsLoaded] = useState(false);
  const { user, ready } = useSessionUser();
  const signedOut = ready && !user;
  const userId = user?.id;

  const weekday = useMemo(() => {
    const locale = language === "it" ? "it-IT" : language === "de" ? "de-DE" : "en-GB";
    return new Date().toLocaleDateString(locale, { weekday: "long" });
  }, [language]);

  // I messaggi usano sempre la lingua corrente, ma cambiare lingua non ricarica i dati.
  const tRef = useRef(t);
  useEffect(() => { tRef.current = t; }, [t]);

  const load = useCallback(async () => {
    if (!userId) return;
    const t = tRef.current;
    try {
      const [garmentsResponse, outfitResponse] = await Promise.all([
        fetch("/api/garments", { cache: "no-store" }),
        fetch(`/api/outfits/today?date=${localDate()}`, { cache: "no-store" }),
      ]);
      const garmentsPayload = await safeJson(garmentsResponse);
      const outfitPayload = await safeJson(outfitResponse);
      if (garmentsResponse.ok) { setGarments(garmentsPayload?.garments ?? []); setGarmentsLoaded(true); }
      else if (garmentsResponse.status !== 503) setMessage(t("dashboard.loginMessage"));
      if (outfitResponse.ok) setOutfit(outfitPayload?.outfit ?? null);
      else if (outfitResponse.status === 503) setMessage(t("dashboard.supabaseMessage"));
    } catch {
      setMessage(t("dashboard.backendError"));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // The helper updates React state only after its network requests settle.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>("[data-scroll-reveal]");
    if (!("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        currentObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });

    sections.forEach((section) => {
      section.classList.add("scroll-reveal-ready");
      observer.observe(section);
    });

    return () => observer.disconnect();
  }, []);

  async function generate() {
    setGenerating(true);
    setMessage("");
    setUpsell(false);
    try {
      const response = await fetch("/api/outfits/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: localDate(), language }),
      });
      const payload = await safeJson(response);
      if (!payload) throw new Error(t("dashboard.generateError"));
      if (payload.missing?.length) {
        setMessage(t("dashboard.missing", { items: localizeMissingItems(payload.missing, t) }));
        return;
      }
      if (response.status === 429) {
        setUpsell(payload.upgrade === true);
        throw new Error(t("outfits.limit"));
      }
      if (!response.ok) throw new Error(payload.error ? localizeApiMessage(payload.error, t) : t("dashboard.generateError"));
      setOutfit(payload.outfit ?? null);
      setMessage(`${t("dashboard.updated")} ${payload.source === "ai" ? t("outfits.byAi") : t("outfits.byRules")}`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("dashboard.unexpectedError"));
    } finally {
      setGenerating(false);
    }
  }

  const needsOnboarding = Boolean(user) && garmentsLoaded && !isOutfitReady(garments);
  const pending = !ready || (Boolean(user) && loading);
  const noData = pending || signedOut;
  const cleanCount = garments.filter((garment) => garment.laundry_status === "clean").length;
  const dirtyCount = garments.length - cleanCount;
  const dress = useMemo(() => {
    const worn = outfit?.items ?? [];
    const hex = (g?: Garment) => (g ? colorHex(g.color_hex ?? g.color) : null);
    return {
      top: hex(worn.find((g) => ["tshirt", "hoodie", "crewneck"].includes(g.category))),
      bottom: hex(worn.find((g) => ["jeans", "trousers"].includes(g.category))),
      shoes: hex(worn.find((g) => g.category === "shoes")),
    };
  }, [outfit]);
  const wearToday = useMemo(() => outfitFromGarments(outfit?.items ?? []), [outfit]);

  return (
    <AppShell
      variant="home"
      title={t("dashboard.pageTitle")}
      eyebrow={`${weekday.charAt(0).toUpperCase() + weekday.slice(1)} · ${t("dashboard.eyebrow")}`}
      action={signedOut
        ? <Link className="btn btn-primary" href={signupHref("/wardrobe")}><Sparkles size={14} /> {t("landing.start")}</Link>
        : <Link className="btn btn-primary" href="/wardrobe"><Plus size={14} /> {t("dashboard.addGarment")}</Link>}
    >
      <div className="dashboard-home">
        <section className="dashboard-hero" aria-labelledby="dashboard-hero-title">
          <div className="dashboard-hero-image" aria-hidden="true" />
          <div className="dashboard-hero-content">
            <span className="dashboard-overline"><Sparkles size={13} /> {signedOut ? t("landing.overline") : t("dashboard.lookToday")}</span>
            <h2 id="dashboard-hero-title">
              {t("dashboard.heroTitleFirst")}
              <br />
              {t("dashboard.heroTitleSecond")}
            </h2>
            <p>{signedOut ? t("landing.heroText") : t("dashboard.description")}</p>
            {signedOut ? (
              <div className="lp-hero-ctas"><StartButtons dark /></div>
            ) : (
            <button className="btn btn-primary dashboard-hero-cta" onClick={generate} disabled={generating || !ready || needsOnboarding}>
              {generating ? <RefreshCw size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {generating ? t("dashboard.generating") : t("dashboard.generate")}
            </button>
            )}
            {needsOnboarding && <p className="dashboard-message">{t("dashboard.completeFirst")}</p>}
            {message && <p className="dashboard-message" role="status" aria-live="polite">{message}</p>}
            {upsell && <ProNudge reason="looks" dark />}
          </div>
          <div className="dashboard-scroll-cue" aria-hidden="true">
            <ArrowDown size={16} />
          </div>
        </section>

        {needsOnboarding && <OutfitReadiness garments={garments} />}

        {/* Chi non ha un account vede la presentazione di Daily Fit, non un'app vuota. */}
        {!ready ? null : signedOut ? <Landing /> : <>

        <section id="today" className="dashboard-section dashboard-today" data-scroll-reveal aria-labelledby="dashboard-today-title">
          <div className="dashboard-section-heading">
            <span className="dashboard-section-index">01 · {t("dashboard.lookToday")}</span>
            <h2 id="dashboard-today-title">{t("dashboard.lookToday")}</h2>
          </div>
          <div className="dashboard-today-grid">
            <div className="dashboard-avatar">
              {avatar.hasCustomModel ? (
                <AvatarViewer key={avatar.modelUrl} height={390} modelUrl={avatar.modelUrl} avatar={avatar.config} dress={dress} />
              ) : (
                <FitdayAvatar height={390} config={avatar.config} outfit={pending ? undefined : wearToday} toolbar={false} />
              )}
            </div>
            <div className="dashboard-today-copy">
              <span className="dashboard-overline dashboard-overline-dark"><Sparkles size={13} /> {t("dashboard.lookToday")}</span>
              {user && <WeatherCard date={localDate()} onCityChange={() => void load()} />}
              <h3>{outfit?.title ?? t("dashboard.heroTitleFirst")}</h3>
              <p>{outfit?.rationale ?? t("dashboard.description")}</p>
              <Link className="btn btn-primary" href="/outfits">
                {t("dashboard.details")} <ArrowUpRight size={14} />
              </Link>
              {!avatarCtl.loading && !avatarCtl.signedOut && !avatar.configured && (
                <Link className="btn btn-quiet" style={{ marginLeft: 10 }} href="/avatar">
                  <UserRound size={14} /> {t("dashboard.createAvatar")}
                </Link>
              )}
            </div>
          </div>
        </section>

        <section className="dashboard-section dashboard-wardrobe" data-scroll-reveal aria-labelledby="dashboard-wardrobe-title">
          <div className="dashboard-section-heading dashboard-wardrobe-heading">
            <div>
              <span className="dashboard-section-index">02 · {t("nav.wardrobe")}</span>
              <h2 id="dashboard-wardrobe-title">{t("dashboard.recent")}</h2>
              <p>{t("dashboard.recentNote")}</p>
            </div>
            <div className="dashboard-count">{noData ? "—" : garments.length.toString().padStart(2, "0")}</div>
          </div>

          <div className="dashboard-stat-row">
            <div><span>{t("dashboard.inWardrobe")}</span><strong>{noData ? "—" : garments.length.toString().padStart(2, "0")}</strong></div>
            <div><span>{t("dashboard.clean")}</span><strong>{noData ? "—" : cleanCount.toString().padStart(2, "0")}</strong></div>
            <div><span>{t("dashboard.unavailable")}</span><strong>{noData ? "—" : dirtyCount.toString().padStart(2, "0")}</strong></div>
          </div>

          {pending ? (
            <div className="dashboard-empty">{t("dashboard.loadingWardrobe")}</div>
          ) : signedOut ? (
            <div className="dashboard-empty"><Shirt size={23} /><p>{t("dashboard.loginMessage")}</p></div>
          ) : garments.length === 0 ? (
            <div className="dashboard-empty">
              <Shirt size={23} />
              <p>{t("dashboard.emptyText")}</p>
            </div>
          ) : (
            <div className="dashboard-garments">
              {garments.slice(0, 3).map((garment) => {
                const imageUrl = garmentImageUrl(garment);
                return (
                  <article className="dashboard-garment" key={garment.id}>
                    <div className="dashboard-garment-image" style={{ backgroundColor: `${colorHex(garment.color_hex ?? garment.color)}20` }}>
                      {imageUrl
                        ? <Image src={imageUrl} alt="" fill sizes="(max-width: 640px) 50vw, 33vw" unoptimized />
                        : <span>{categoryInitials(garment.category)}</span>}
                    </div>
                    <div className="dashboard-garment-info">
                      <strong>{garment.name}</strong>
                      <span>{garment.brand || t(categoryTranslationKey(garment.category))} · {garment.color}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <Link className="btn btn-primary dashboard-wardrobe-cta" href="/wardrobe">
            {t("dashboard.seeAll")} <ArrowUpRight size={14} />
          </Link>
        </section>
        </>}
      </div>
    </AppShell>
  );
}
