"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Save, Shuffle } from "lucide-react";
import { AppShell, SectionHeader } from "@/app/components/app-shell";
import { AvatarViewer } from "@/app/components/avatar-viewer";
import { categoryInitials, colorHex, garmentImageUrl, safeJson } from "@/lib/garment-utils";
import { useI18n } from "@/lib/i18n";
import { useAvatar } from "@/lib/use-avatar";
import { AppearancePanel } from "./appearance-panel";
import { BOTTOM_CATEGORIES, TOP_CATEGORIES } from "@/lib/outfit-engine";
import type { Garment, Outfit } from "@/types/wardrobe";
import "./avatar-page.css";

type Slot = "top" | "bottom" | "shoes";
type Selection = Record<Slot, string | null>;

const SLOTS: { key: Slot; label: string; match: (g: Garment) => boolean }[] = [
  { key: "top", label: "Sopra", match: (g) => TOP_CATEGORIES.includes(g.category) },
  { key: "bottom", label: "Sotto", match: (g) => BOTTOM_CATEGORIES.includes(g.category) },
  { key: "shoes", label: "Scarpe", match: (g) => g.category === "shoes" },
];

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
  };
}

export default function AvatarPage() {
  const { t } = useI18n();
  const avatarCtl = useAvatar();
  const { avatar } = avatarCtl;
  const [garments, setGarments] = useState<Garment[]>([]);
  const [selected, setSelected] = useState<Selection>({ top: null, bottom: null, shoes: null });
  const [savedSelection, setSavedSelection] = useState<Selection | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [authError, setAuthError] = useState(false);

  const load = useCallback(async () => {
    const [gRes, oRes] = await Promise.all([
      fetch("/api/garments", { cache: "no-store" }),
      fetch(`/api/outfits/today?date=${today()}`, { cache: "no-store" }),
    ]);
    if (gRes.status === 401) { setAuthError(true); setLoading(false); return; }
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
    return { top: byId.get(selected.top ?? ""), bottom: byId.get(selected.bottom ?? ""), shoes: byId.get(selected.shoes ?? "") };
  }, [garments, selected]);
  const dress = useMemo(
    () => ({ top: garmentColor(worn.top), bottom: garmentColor(worn.bottom), shoes: garmentColor(worn.shoes) }),
    [worn],
  );
  const { top: topHex, bottom: bottomHex, shoes: shoesHex } = dress;

  const dirty = !savedSelection || SLOTS.some(({ key }) => savedSelection[key] !== selected[key]);
  const complete = SLOTS.every(({ key }) => selected[key]);

  function toggle(slot: Slot, id: string) {
    setSelected((s) => ({ ...s, [slot]: s[slot] === id ? null : id }));
    setMessage("");
  }

  function shuffle() {
    const next = { ...selected };
    for (const { key, match } of SLOTS) {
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
      if (!res.ok) throw new Error(p?.error ?? "Salvataggio non riuscito.");
      setSavedSelection(selected);
      setMessage("Look salvato come look di oggi.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Salvataggio non riuscito.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title={t("nav.avatar")}
      eyebrow="Scegli i capi, l'avatar li indossa"
      action={
        <Link className="btn btn-primary" href="/outfits">
          VAI AI LOOK <ArrowUpRight size={13} />
        </Link>
      }
    >
      <div className="avatar-layout">
        <section className="card avatar-stage" style={{ boxShadow: "var(--shadow-lg)" }}>
          {avatarCtl.loading ? (
            <div className="loading" style={{ padding: 24 }}>Preparo il tuo avatar…</div>
          ) : (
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
          )}
        </section>

        <div className="avatar-side">
        <AppearancePanel {...avatarCtl} />
        <section className="card card-pad avatar-closet">
          <SectionHeader
            title="Vesti l'avatar"
            note="Tocca un capo per indossarlo · tocca di nuovo per toglierlo"
            action={
              <button type="button" className="btn btn-quiet" onClick={shuffle} disabled={loading || garments.length === 0}>
                <Shuffle size={13} /> MIX
              </button>
            }
          />

          {loading && <div className="loading" style={{ padding: 12 }}>Apro il guardaroba…</div>}
          {authError && (
            <div className="empty-state">
              <div className="card-title">Accedi per vestire l&apos;avatar</div>
              <Link className="btn btn-primary" style={{ marginTop: 10 }} href="/login">{t("nav.signIn")}</Link>
            </div>
          )}

          {!loading && !authError && SLOTS.map(({ key, label, match }) => {
            const options = garments.filter(match);
            return (
              <div className="closet-slot" key={key}>
                <div className="closet-slot-head">
                  <span>{label}</span>
                  <span className="closet-slot-current">{worn[key]?.name ?? "—"}</span>
                </div>
                {options.length === 0 ? (
                  <Link className="closet-empty" href="/wardrobe">+ Aggiungi un capo di questa categoria</Link>
                ) : (
                  <div className="closet-row" role="listbox" aria-label={label}>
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
                          title={`${g.name}${g.laundry_status !== "clean" ? " (non pulito)" : ""}`}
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

          {!loading && !authError && (
            <div className="closet-actions">
              <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !complete || !dirty}>
                <Save size={13} /> {saving ? "…" : !dirty ? "LOOK SALVATO" : "SALVA COME LOOK DI OGGI"}
              </button>
              {!complete && <span className="small">Scegli sopra, sotto e scarpe per salvare.</span>}
              {message && <span className="small" role="status">{message}</span>}
            </div>
          )}
        </section>
        </div>
      </div>
    </AppShell>
  );
}
