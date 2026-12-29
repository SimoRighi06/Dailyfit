"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Download, Save, Shuffle, Sparkles } from "lucide-react";
import { AppShell, SectionHeader } from "@/app/components/app-shell";
import { AvatarViewer } from "@/app/components/avatar-viewer-lazy";
import { FitdayAvatar } from "@/app/components/fitday-avatar-lazy";
import { outfitFromGarments } from "@/lib/avatar/wear";
import { ProNudge } from "@/app/components/pro-nudge";
import { categoryInitials, colorHex, garmentImageUrl, safeJson } from "@/lib/garment-utils";
import { localizeApiMessage, statusTranslationKey, useI18n, type TranslationKey } from "@/lib/i18n";
import { useAvatar } from "@/lib/use-avatar";
import { AppearancePanel } from "./appearance-panel";
import { BOTTOM_CATEGORIES, TOP_CATEGORIES } from "@/lib/outfit-engine";
import type { Garment, Outfit } from "@/types/wardrobe";
import { RequireAuth } from "@/app/components/require-auth";
import "./avatar-page.css";

type Slot = "top" | "bottom" | "shoes" | "socks";
type Selection = Record<Slot, string | null>;

const SLOTS: { key: Slot; label: TranslationKey; match: (g: Garment) => boolean }[] = [
  { key: "top", label: "slot.top", match: (g) => TOP_CATEGORIES.includes(g.category) },
  { key: "bottom", label: "slot.bottom", match: (g) => BOTTOM_CATEGORIES.includes(g.category) },
  { key: "shoes", label: "slot.shoes", match: (g) => g.category === "shoes" },
  { key: "socks", label: "slot.socks", match: (g) => g.category === "socks" },
];
/** Le calze sono facoltative: per salvare il look bastano sopra, sotto e scarpe. */
const REQUIRED: Slot[] = ["top", "bottom", "shoes"];

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const garmentColor = (g?: Garment | null) => (g ? colorHex(g.color_hex ?? g.color) : null);

function selectionFromOutfit(outfit: Outfit | null): Selection {
  const items = outfit?.items ?? [];
  return {
    top: items.find((g) => TOP_CATEGORIES.includes(g.category))?.id ?? null,
    bottom: items.find((g) => BOTTOM_CATEGORIES.includes(g.category))?.id ?? null,
    shoes: items.find((g) => g.category === "shoes")?.id ?? null,
    socks: items.find((g) => g.category === "socks")?.id ?? null,
  };
}

export default function AvatarPage() {
  return (
    <RequireAuth titleKey="nav.avatar" descriptionKey="gate.avatar">
      <AvatarStudio />
    </RequireAuth>
  );
}

function AvatarStudio() {
  const { t } = useI18n();
  const avatarCtl = useAvatar();
  const { avatar } = avatarCtl;
  const [garments, setGarments] = useState<Garment[]>([]);
  const [selected, setSelected] = useState<Selection>({ top: null, bottom: null, shoes: null, socks: null });
  const [savedSelection, setSavedSelection] = useState<Selection | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const [gRes, oRes] = await Promise.all([
      fetch("/api/garments", { cache: "no-store" }),
      fetch(`/api/outfits/today?date=${today()}`, { cache: "no-store" }),
    ]);
    const gp = await safeJson(gRes);
    const op = await safeJson(oRes);
    setGarments(gp?.garments ?? []);
    const sel = selectionFromOutfit(op?.outfit ?? null);
    setSelected(sel);
    // Solo un look salvato (non l'anteprima) conta come "già salvato".
    setSavedSelection(op?.outfit && !String(op.outfit.id).startsWith("preview-") ? sel : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const worn = useMemo(() => {
    const byId = new Map(garments.map((g) => [g.id, g]));
    return {
      top: byId.get(selected.top ?? ""),
      bottom: byId.get(selected.bottom ?? ""),
      shoes: byId.get(selected.shoes ?? ""),
      socks: byId.get(selected.socks ?? ""),
    };
  }, [garments, selected]);
  const wear = useMemo(() => outfitFromGarments([worn.top, worn.bottom, worn.shoes, worn.socks]), [worn]);
  const dress = useMemo(
    () => ({ top: garmentColor(worn.top), bottom: garmentColor(worn.bottom), shoes: garmentColor(worn.shoes) }),
    [worn],
  );
  const { top: topHex, bottom: bottomHex, shoes: shoesHex } = dress;

  const [capture, setCaptureFn] = useState<(() => string | null) | null>(null);
  const setCapture = useCallback((fn: () => string | null) => setCaptureFn(() => fn), []);
  const [photo, setPhoto] = useState<{ url: string; status: "idle" | "working" | "done" | "error" | "pro"; message?: string }>({ url: "", status: "idle" });

  async function realisticPhoto() {
    const ids = SLOTS.map(({ key }) => selected[key]).filter((id): id is string => Boolean(id));
    if (!ids.length) { setPhoto({ url: "", status: "error", message: t("ai.needPieces") }); return; }
    const image = capture?.();
    if (!image) return;
    setPhoto({ url: "", status: "working" });
    try {
      const res = await fetch("/api/avatar/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image, garment_ids: ids, config: avatar.config }),
      });
      const p = (await res.json().catch(() => null)) as { image?: string; error?: string; code?: string } | null;
      if (p?.code === "pro_required") { setPhoto({ url: "", status: "pro" }); return; }
      if (!res.ok || !p?.image) {
        const key = p?.code === "not_configured" ? "ai.unavailable" : p?.code === "limit" ? "ai.limit" : "ai.failed";
        setPhoto({ url: "", status: "error", message: t(key) });
        return;
      }
      setPhoto({ url: p.image, status: "done" });
    } catch {
      setPhoto({ url: "", status: "error", message: t("ai.failed") });
    }
  }

  const dirty = !savedSelection || SLOTS.some(({ key }) => savedSelection[key] !== selected[key]);
  const complete = REQUIRED.every((key) => selected[key]);

  function toggle(slot: Slot, id: string) {
    setSelected((s) => ({ ...s, [slot]: s[slot] === id ? null : id }));
    setMessage("");
  }

  function shuffle() {
    const next = { ...selected };
    for (const { key, match } of SLOTS.filter((s) => REQUIRED.includes(s.key))) {
      const pool = garments.filter((g) => match(g) && g.laundry_status === "clean");
      if (pool.length) next[key] = pool[Math.floor(Math.random() * pool.length)].id;
    }
    setSelected(next);
    setMessage("");
  }

  async function save() {
    const ids = SLOTS.map(({ key }) => selected[key]).filter((id): id is string => Boolean(id));
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch("/api/outfits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: today(), garment_ids: ids, occasion: "avatar" }),
      });
      const p = await safeJson(res);
      if (!res.ok) throw new Error(p?.error ? localizeApiMessage(p.error, t) : t("avatar.saveFailed"));
      setSavedSelection(selected);
      setMessage(t("avatar.savedToday"));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("avatar.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title={t("nav.avatar")}
      eyebrow={t("avatar.pageEyebrow")}
      action={
        <Link className="btn btn-primary" href="/outfits">
          {t("avatar.goOutfits")} <ArrowUpRight size={13} />
        </Link>
      }
    >
      <div className="avatar-layout">
        <section className="card avatar-stage" style={{ boxShadow: "var(--shadow-lg)" }}>
          {avatarCtl.loading ? (
            <div className="loading" style={{ padding: 24 }}>{t("avatar.preparing")}</div>
          ) : avatar.hasCustomModel ? (
            <AvatarViewer
              key={avatar.modelUrl}
              height={560}
              modelUrl={avatar.modelUrl}
              avatar={avatar.config}
              dress={dress}
              topColor={topHex ?? undefined}
              bottomColor={bottomHex ?? undefined}
              shoeColor={shoesHex ?? undefined}
              topPhoto={garmentImageUrl(worn.top)}
              bottomPhoto={garmentImageUrl(worn.bottom)}
              shoePhoto={garmentImageUrl(worn.shoes)}
            />
          ) : (
            <FitdayAvatar height="min(78vh, 680px)" config={avatar.config} outfit={loading ? undefined : wear} onCapture={setCapture} />
          )}
        </section>

        <div className="avatar-side">
        <AppearancePanel {...avatarCtl} />
        <section className="card card-pad avatar-closet">
          <SectionHeader
            title={t("avatar.dressTitle")}
            note={t("avatar.dressNote")}
            action={
              <button type="button" className="btn btn-quiet" onClick={shuffle} disabled={loading || garments.length === 0}>
                <Shuffle size={13} /> MIX
              </button>
            }
          />

          {loading && <div className="loading" style={{ padding: 12 }}>{t("avatar.openingWardrobe")}</div>}
          {!loading && SLOTS.map(({ key, label, match }) => {
            const options = garments.filter(match);
            return (
              <div className="closet-slot" key={key}>
                <div className="closet-slot-head">
                  <span>{t(label)}</span>
                  <span className="closet-slot-current">{worn[key]?.name ?? "—"}</span>
                </div>
                {options.length === 0 ? (
                  <Link className="closet-empty" href="/wardrobe">{t("avatar.addCategory")}</Link>
                ) : (
                  <div className="closet-row" role="listbox" aria-label={t(label)}>
                    {options.map((g) => {
                      const active = selected[key] === g.id;
                      const photo = garmentImageUrl(g);
                      return (
                        <button
                          type="button"
                          key={g.id}
                          role="option"
                          aria-selected={active}
                          className={`closet-item${active ? " is-active" : ""}${g.laundry_status !== "clean" ? " is-dirty" : ""}`}
                          onClick={() => toggle(key, g.id)}
                          title={`${g.name}${g.laundry_status !== "clean" ? ` (${t(statusTranslationKey(g.laundry_status))})` : ""}`}
                        >
                          <span className="closet-thumb" style={{ background: colorHex(g.color_hex ?? g.color) }}>
                            {photo ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={photo} alt="" />
                            ) : (
                              <span className="closet-initials">{categoryInitials(g.category)}</span>
                            )}
                            {active && <span className="closet-check"><Check size={12} /></span>}
                          </span>
                          <span className="closet-name">{g.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {!loading && (
            <div className="closet-actions">
              <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !complete || !dirty}>
                <Save size={13} /> {saving ? "…" : !dirty ? t("avatar.lookSaved") : t("avatar.saveToday")}
              </button>
              {!complete && <span className="small">{t("avatar.chooseAll")}</span>}
              {message && <span className="small" role="status">{message}</span>}
            </div>
          )}
        </section>

        {!avatar.hasCustomModel && (
          <section className="card card-pad ai-card">
            <SectionHeader title={<>{t("ai.title")} <span className="chip chip-pro">{t("ai.proBadge")}</span></>} note={t("ai.note")} />
            <div className="closet-actions" style={{ borderTop: 0, paddingTop: 0 }}>
              <button type="button" className="btn btn-primary" onClick={realisticPhoto} disabled={photo.status === "working" || !capture}>
                <Sparkles size={13} /> {photo.status === "working" ? t("ai.generating") : t("ai.generate")}
              </button>
              {photo.status === "error" && <span className="small" role="alert">{photo.message}</span>}
            </div>
            {photo.status === "pro" && <ProNudge reason="photo" />}
            {photo.status === "done" && (
              <div className="ai-result">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt={t("ai.title")} />
                <div className="closet-actions" style={{ borderTop: 0, paddingTop: 0 }}>
                  <a className="btn btn-quiet" href={photo.url} download={`daily-fit-look-${today()}.png`}>
                    <Download size={13} /> {t("ai.download")}
                  </a>
                  <span className="small">{t("ai.disclaimer")}</span>
                </div>
              </div>
            )}
          </section>
        )}
        </div>
      </div>
    </AppShell>
  );
}
