"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Camera, Lock, MonitorSmartphone, Shirt, Sparkles, UserRound, WashingMachine } from "lucide-react";
import { FitdayAvatar } from "@/app/components/fitday-avatar-lazy";
import { DEFAULT_AVATAR_CONFIG, SEX_DEFAULTS, type AvatarSex } from "@/lib/avatar-config";
import type { Outfit } from "@/lib/avatar/outfit-types";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { loginHref, signupHref } from "@/lib/safe-next";
import "./landing.css";

/** Look dimostrativo (solo colori: chi visita non ha ancora foto). */
const DEMO_OUTFIT: Outfit = {
  top: { id: "demo-top", category: "tshirt", name: "T-shirt", fit: "regular", color: "#c8ef00" },
  bottom: { id: "demo-bottom", category: "jeans", name: "Jeans", fit: "regular", color: "#2f4166" },
  shoes: { id: "demo-shoes", category: "shoes", name: "Sneakers", color: "#f2f2ee" },
};

const STEPS: { icon: typeof Camera; title: TranslationKey; text: TranslationKey }[] = [
  { icon: Camera, title: "landing.step1Title", text: "landing.step1Text" },
  { icon: UserRound, title: "landing.step2Title", text: "landing.step2Text" },
  { icon: Sparkles, title: "landing.step3Title", text: "landing.step3Text" },
];

const WHY: { icon: typeof Shirt; title: TranslationKey; text: TranslationKey }[] = [
  { icon: Shirt, title: "landing.why1Title", text: "landing.why1Text" },
  { icon: WashingMachine, title: "landing.why2Title", text: "landing.why2Text" },
  { icon: MonitorSmartphone, title: "landing.why3Title", text: "landing.why3Text" },
  { icon: Lock, title: "landing.why4Title", text: "landing.why4Text" },
];

const FAQ: [TranslationKey, TranslationKey][] = [
  ["landing.q1", "landing.a1"],
  ["landing.q2", "landing.a2"],
  ["landing.q3", "landing.a3"],
  ["landing.q4", "landing.a4"],
];

/** Pulsanti principali per chi non ha un account: registrazione gratuita in primo piano. */
export function StartButtons({ next = "/wardrobe", dark = false }: { next?: string; dark?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="lp-ctas">
      <Link className="btn btn-primary lp-cta-main" href={signupHref(next)}>
        <Sparkles size={15} /> {t("landing.start")}
      </Link>
      <Link className={`btn ${dark ? "lp-cta-ghost-dark" : "lp-cta-ghost"}`} href={loginHref("/")}>
        {t("landing.haveAccount")}
      </Link>
      <p className={`lp-trust ${dark ? "lp-trust-dark" : ""}`}>{t("landing.trust")}</p>
    </div>
  );
}

/** Pagina di presentazione mostrata in home a chi non ha fatto l'accesso. */
export function Landing() {
  const { t } = useI18n();
  const [sex, setSex] = useState<AvatarSex>("male");
  const [showDemo, setShowDemo] = useState(false);
  const demoRef = useRef<HTMLDivElement>(null);

  // L'avatar 3D (three.js + 2,7 MB di dati) si carica solo quando la sezione sta per entrare nello schermo.
  useEffect(() => {
    const el = demoRef.current;
    if (!el || !("IntersectionObserver" in window)) {
      setShowDemo(true);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setShowDemo(true);
        io.disconnect();
      }
    }, { rootMargin: "300px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const config = useMemo(
    () => ({ ...DEFAULT_AVATAR_CONFIG, ...SEX_DEFAULTS[sex], sex, hairColor: sex === "female" ? "#4f3423" : "#2e1f17" }),
    [sex],
  );

  return (
    <div className="lp">
      <section className="lp-section" aria-labelledby="lp-how">
        <span className="lp-index">01 · {t("landing.howIndex")}</span>
        <h2 id="lp-how" className="lp-title">{t("landing.howTitle")}</h2>
        <ol className="lp-steps">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="lp-step">
              <span className="lp-step-n">{String(i + 1).padStart(2, "0")}</span>
              <Icon size={22} aria-hidden="true" />
              <h3>{t(title)}</h3>
              <p>{t(text)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="lp-section lp-demo" aria-labelledby="lp-demo">
        <div className="lp-demo-copy">
          <span className="lp-index">02 · {t("landing.demoIndex")}</span>
          <h2 id="lp-demo" className="lp-title">{t("landing.demoTitle")}</h2>
          <p className="lp-lead">{t("landing.demoText")}</p>
          <div className="lp-toggle" role="radiogroup" aria-label={t("appearance.sex")}>
            {(["male", "female"] as AvatarSex[]).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={sex === v} className={sex === v ? "is-on" : ""} onClick={() => setSex(v)}>
                {t(v === "male" ? "landing.demoHim" : "landing.demoHer")}
              </button>
            ))}
          </div>
          <StartButtons next="/avatar" />
        </div>
        <div className="lp-demo-stage" ref={demoRef}>
          {showDemo ? <FitdayAvatar height={460} config={config} outfit={DEMO_OUTFIT} toolbar={false} /> : <div style={{ height: 460 }} aria-hidden="true" />}
        </div>
      </section>

      <section className="lp-section lp-dark" aria-labelledby="lp-why">
        <span className="lp-index">03 · {t("landing.whyIndex")}</span>
        <h2 id="lp-why" className="lp-title">{t("landing.whyTitle")}</h2>
        <ul className="lp-why">
          {WHY.map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <Icon size={20} aria-hidden="true" />
              <h3>{t(title)}</h3>
              <p>{t(text)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="lp-section" aria-labelledby="lp-price">
        <span className="lp-index">04 · {t("landing.priceIndex")}</span>
        <h2 id="lp-price" className="lp-title">{t("landing.priceTitle")}</h2>
        <div className="lp-prices">
          <div className="lp-price"><strong>{t("pro.free")}</strong><p>{t("landing.priceFree")}</p></div>
          <div className="lp-price lp-price-pro"><strong>Daily Fit Pro</strong><p>{t("landing.pricePro")}</p></div>
        </div>
        <Link className="btn btn-quiet" href="/pro">{t("landing.seePlans")} <ArrowUpRight size={14} /></Link>
      </section>

      <section className="lp-section" aria-labelledby="lp-faq">
        <span className="lp-index">05 · {t("landing.faqIndex")}</span>
        <h2 id="lp-faq" className="lp-title">{t("landing.faqTitle")}</h2>
        <div className="lp-faq">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{t(q)}</summary>
              <p>{t(a)}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="lp-section lp-final" aria-labelledby="lp-final">
        <h2 id="lp-final" className="lp-title">{t("landing.finalTitle")}</h2>
        <StartButtons dark />
      </section>
    </div>
  );
}
