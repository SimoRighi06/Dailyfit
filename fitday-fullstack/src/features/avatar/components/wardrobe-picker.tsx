"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fileToDataUrl } from "../lib/image";
import { DEMO_GARMENTS, normalizeGarments, SLOT_META, SLOTS } from "../lib/presets";
import { newId } from "../lib/storages";
import type { GarmentItem, Slot, WardrobeStatus } from "../lib/types";

type Tab = Slot | "all";

export function WardrobePicker({
  wornIds,
  onWear,
  onClear,
  onStatus,
  onToast,
}: {
  wornIds: Record<Slot, string | null>;
  onWear: (slot: Slot, garment: GarmentItem) => void;
  onClear: (slot: Slot) => void;
  onStatus: (status: WardrobeStatus) => void;
  onToast: (message: string) => void;
}) {
  const [items, setItems] = useState<GarmentItem[]>([]);
  const [status, setStatus] = useState<WardrobeStatus>("loading");
  const [tab, setTab] = useState<Tab>("top");
  const [query, setQuery] = useState("");
  const [urlDraft, setUrlDraft] = useState("");
  const [attempt, setAttempt] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/garments", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((payload) => {
        const normalized = normalizeGarments(payload);
        if (normalized.length === 0) throw new Error("Guardaroba vuoto");
        setItems(normalized);
        setStatus("live");
        onStatus("live");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn("Wardrobe API non disponibile, uso capi demo:", error);
        setItems(DEMO_GARMENTS);
        setStatus("demo");
        onStatus("demo");
      });
    return () => controller.abort();
  }, [attempt, onStatus]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((g) => {
      if (tab !== "all" && g.slot !== tab) return false;
      if (!q) return true;
      return `${g.name} ${g.category}`.toLowerCase().includes(q);
    });
  }, [items, tab, query]);

  const activeSlot: Slot = tab === "all" ? "top" : tab;

  const wear = useCallback(
    (garment: GarmentItem) => {
      const slot: Slot = tab === "all" ? (garment.slot ?? "top") : tab;
      onWear(slot, garment);
      onToast(`${garment.name} indossato · ${SLOT_META[slot].short}`);
    },
    [tab, onWear, onToast],
  );

  const handleFile = async (file: File) => {
    try {
      const dataUrl = await fileToDataUrl(file);
      const garment: GarmentItem = {
        id: newId("upload"),
        name: file.name.replace(/\.[^.]+$/, ""),
        category: "Caricato",
        slot: activeSlot,
        photo: dataUrl,
        color: null,
      };
      onWear(activeSlot, garment);
      onToast(`Foto caricata e indossata · ${SLOT_META[activeSlot].short}`);
    } catch {
      onToast("File non valido: usa un'immagine");
    }
  };

  const loadUrl = () => {
    const url = urlDraft.trim();
    if (!/^(https?:\/\/|data:image\/|blob:)/i.test(url)) {
      onToast("URL immagine non valido");
      return;
    }
    const garment: GarmentItem = {
      id: newId("url"),
      name: "Capo da URL",
      category: "Esterno",
      slot: activeSlot,
      photo: url,
      color: null,
    };
    onWear(activeSlot, garment);
    setUrlDraft("");
    onToast(`Capo da URL indossato · ${SLOT_META[activeSlot].short}`);
  };

  return (
    <section className="fd-section" aria-label="Guardaroba">
      <div className="fd-section-head">
        <h3 className="fd-section-title">GUARDAROBA</h3>
        <span className={`fd-chip ${status === "live" ? "live" : status === "demo" ? "warn" : ""}`}>
          {status === "live" ? "LIVE" : status === "demo" ? "DEMO" : "…"}
        </span>
      </div>

      <div className="fd-tabs" role="tablist" aria-label="Categoria capi">
        {SLOTS.map((s) => (
          <button key={s} type="button" role="tab" aria-selected={tab === s} className={`fd-tab${tab === s ? " on" : ""}`} onClick={() => setTab(s)}>
            {SLOT_META[s].short}
          </button>
        ))}
        <button type="button" role="tab" aria-selected={tab === "all"} className={`fd-tab${tab === "all" ? " on" : ""}`} onClick={() => setTab("all")}>
          TUTTI
        </button>
      </div>

      <input
        className="fd-search"
        type="search"
        placeholder="Cerca nel guardaroba…"
        aria-label="Cerca capi"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="fd-cards" role="list">
        {status === "loading" &&
          Array.from({ length: 6 }, (_, i) => <div key={i} className="fd-skel" aria-hidden="true" />)}

        {status !== "loading" && filtered.length === 0 && (
          <p className="fd-empty">Nessun capo in questa categoria. Carica una foto qui sotto.</p>
        )}

        {status !== "loading" &&
          filtered.map((g) => {
            const slot = tab === "all" ? (g.slot ?? "top") : tab;
            const worn = wornIds[slot] === g.id;
            return (
              <div key={g.id} role="listitem" className={`fd-card${worn ? " worn" : ""}`}>
                <button type="button" className="fd-card-hit" onClick={() => wear(g)} aria-label={`Indossa ${g.name}`}>
                  <span className="fd-card-thumb">
                    {g.photo ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={g.photo} alt={g.name} loading="lazy" />
                    ) : (
                      <span className="fd-card-letter" style={{ background: g.color ?? "#2a2a33" }}>
                        {g.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </span>
                  <span className="fd-card-name">{g.name}</span>
                  <span className="fd-card-cat">{g.category || SLOT_META[slot].short}</span>
                  {worn && <span className="fd-card-badge">INDOSSATO</span>}
                </button>
                {worn && (
                  <button
                    type="button"
                    className="fd-card-remove"
                    aria-label={`Rimuovi ${g.name}`}
                    onClick={() => {
                      onClear(slot);
                      onToast(`${g.name} rimosso`);
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
      </div>

      <div className="fd-picker-foot">
        <button type="button" className="fd-btn ghost" onClick={() => fileRef.current?.click()}>
          CARICA FOTO · {SLOT_META[activeSlot].short}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = "";
          }}
        />
        {status === "demo" && (
          <button
            type="button"
            className="fd-btn ghost"
            onClick={() => {
              setStatus("loading");
              onStatus("loading");
              setAttempt((a) => a + 1);
            }}
          >
            RIPROVA API
          </button>
        )}
      </div>
      <div className="fd-url-row">
        <input
          className="fd-search"
          type="url"
          placeholder="…oppure incolla URL immagine capo"
          aria-label="URL immagine capo"
          value={urlDraft}
          onChange={(e) => setUrlDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") loadUrl();
          }}
        />
        <button type="button" className="fd-mini-btn" disabled={!urlDraft.trim()} onClick={loadUrl}>
          USA
        </button>
      </div>
    </section>
  );
}