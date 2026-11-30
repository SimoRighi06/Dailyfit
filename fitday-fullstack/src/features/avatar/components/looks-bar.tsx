"use client";

import type { SavedLook } from "../lib/types";

export function LooksBar({
  looks,
  onSave,
  onLoad,
  onDelete,
}: {
  looks: SavedLook[];
  onSave: () => void;
  onLoad: (look: SavedLook) => void;
  onDelete: (look: SavedLook) => void;
}) {
  return (
    <section className="fd-section" aria-label="Look salvati">
      <div className="fd-section-head">
        <h3 className="fd-section-title">LOOK SALVATI</h3>
        <button type="button" className="fd-mini-btn" onClick={onSave}>
          SALVA
        </button>
      </div>

      {looks.length === 0 ? (
        <p className="fd-empty">Nessun look salvato. Configura l&apos;avatar e premi SALVA.</p>
      ) : (
        <div className="fd-look-list">
          {looks.map((look) => (
            <article className="fd-look-row" key={look.id}>
              <button type="button" className="fd-look-load" onClick={() => onLoad(look)}>
                <span className="fd-look-name">{look.name}</span>
                <span className="fd-look-date">
                  {new Intl.DateTimeFormat("it-IT", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  }).format(new Date(look.createdAt))}
                </span>
              </button>
              <button
                type="button"
                className="fd-card-remove"
                aria-label={`Elimina ${look.name}`}
                onClick={() => onDelete(look)}
              >
                ×
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
