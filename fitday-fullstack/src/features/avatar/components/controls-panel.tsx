"use client";

import type { ReactNode } from "react";
import { BGS, EYE_COLORS, HAIR_COLORS, HAIR_STYLES, LIGHTS, SKIN_TONES, SLOT_META, SLOTS } from "../lib/presets";
import type { AvatarConfig, LightPreset, SceneConfig, Slot, SlotState } from "../lib/types";

function Row({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`fd-ctl${wide ? " fd-ctl-wide" : ""}`}>
      <span className="fd-ctl-label">{label}</span>
      {children}
    </label>
  );
}

function Range({
  value, min, max, step, onChange, ariaLabel,
}: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; ariaLabel: string }) {
  return (
    <input
      className="fd-range"
      type="range"
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

function Swatches({
  options, value, onChange, ariaLabel,
}: { options: { v: string; l: string }[]; value: string; onChange: (v: string) => void; ariaLabel: string }) {
  return (
    <div className="fd-swatches" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          title={o.l}
          aria-label={o.l}
          aria-pressed={value === o.v}
          className={`fd-swatch${value === o.v ? " on" : ""}`}
          style={{ background: o.v }}
          onClick={() => onChange(o.v)}
        />
      ))}
      <input className="fd-color" type="color" aria-label={`${ariaLabel} personalizzato`} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function ControlsPanel({
  avatar,
  scene,
  onAvatar,
  onSlot,
  onScene,
}: {
  avatar: AvatarConfig;
  scene: SceneConfig;
  onAvatar: (patch: Partial<AvatarConfig>) => void;
  onSlot: (slot: Slot, patch: Partial<SlotState>) => void;
  onScene: (patch: Partial<SceneConfig>) => void;
}) {
  return (
    <>
      <section className="fd-section" aria-label="Persona">
        <div className="fd-section-head">
          <h3 className="fd-section-title">PERSONA</h3>
          <span className="fd-section-note">corpo, capelli, viso</span>
        </div>
        <div className="fd-ctl-grid">
          <Row label={`ALTEZZA · ${Math.round(178 * avatar.height)} CM`}>
            <Range ariaLabel="Altezza" value={avatar.height} min={0.9} max={1.1} step={0.01} onChange={(v) => onAvatar({ height: v })} />
          </Row>
          <Row label={`CORPORATURA · ${Math.round(avatar.build * 100)}%`}>
            <Range ariaLabel="Corporatura" value={avatar.build} min={0.85} max={1.2} step={0.01} onChange={(v) => onAvatar({ build: v })} />
          </Row>
          <Row label="PELLE" wide>
            <Swatches ariaLabel="Tonalità pelle" options={SKIN_TONES} value={avatar.skin} onChange={(v) => onAvatar({ skin: v })} />
          </Row>
          <Row label="CAPELLI · STILE">
            <select className="fd-select" aria-label="Stile capelli" value={avatar.hairStyle} onChange={(e) => onAvatar({ hairStyle: e.target.value as AvatarConfig["hairStyle"] })}>
              {HAIR_STYLES.map((s) => (
                <option key={s.v} value={s.v}>{s.l}</option>
              ))}
            </select>
          </Row>
          <Row label="OCCHI">
            <select className="fd-select" aria-label="Colore occhi" value={avatar.eyes} onChange={(e) => onAvatar({ eyes: e.target.value })}>
              {EYE_COLORS.map((s) => (
                <option key={s.v} value={s.v}>{s.l}</option>
              ))}
            </select>
          </Row>
          <Row label="CAPELLI · COLORE" wide>
            <Swatches ariaLabel="Colore capelli" options={HAIR_COLORS} value={avatar.hairColor} onChange={(v) => onAvatar({ hairColor: v })} />
          </Row>
        </div>
      </section>

      <section className="fd-section" aria-label="Outfit">
        <div className="fd-section-head">
          <h3 className="fd-section-title">OUTFIT</h3>
          <span className="fd-section-note">colore = override · AUTO = colore dalla foto</span>
        </div>
        <div className="fd-ctl-grid">
          <Row label={`VESTITABILITÀ · ${Math.round(avatar.fit * 100)}%`} wide>
            <Range ariaLabel="Vestibilità" value={avatar.fit} min={0.94} max={1.14} step={0.01} onChange={(v) => onAvatar({ fit: v })} />
          </Row>
          {SLOTS.map((slot) => {
            const s = avatar.slots[slot];
            const hasPhoto = !!s.garment?.photo;
            return (
              <div key={slot} className="fd-slot-row fd-ctl-wide">
                <span className="fd-ctl-label">{SLOT_META[slot].short}</span>
                <input
                  className="fd-color"
                  type="color"
                  aria-label={`Colore ${SLOT_META[slot].short}`}
                  value={s.colorOverride ?? s.garment?.color ?? SLOT_META[slot].defaultColor}
                  onChange={(e) => onSlot(slot, { colorOverride: e.target.value })}
                />
                <button
                  type="button"
                  className="fd-mini-btn"
                  disabled={!hasPhoto}
                  title="Usa il colore estratto dalla foto"
                  onClick={() => onSlot(slot, { colorOverride: null })}
                >
                  AUTO
                </button>
                <button
                  type="button"
                  className={`fd-toggle${s.showPrint ? " on" : ""}`}
                  disabled={!hasPhoto}
                  aria-pressed={s.showPrint}
                  title="Mostra la foto del capo indossata"
                  onClick={() => onSlot(slot, { showPrint: !s.showPrint })}
                >
                  FOTO {s.showPrint ? "ON" : "OFF"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="fd-section" aria-label="Scena">
        <div className="fd-section-head">
          <h3 className="fd-section-title">SCENA</h3>
          <span className="fd-section-note">luce, camera, resa</span>
        </div>
        <div className="fd-ctl-grid">
          <Row label="PRESET LUCE">
            <select className="fd-select" aria-label="Preset luce" value={scene.lightPreset} onChange={(e) => onScene({ lightPreset: e.target.value as LightPreset })}>
              {(Object.keys(LIGHTS) as LightPreset[]).map((k) => (
                <option key={k} value={k}>{LIGHTS[k].label}</option>
              ))}
            </select>
          </Row>
          <Row label={`INTENSITÀ · ${scene.light.toFixed(1)}`}>
            <Range ariaLabel="Intensità luce" value={scene.light} min={0.5} max={3.5} step={0.1} onChange={(v) => onScene({ light: v })} />
          </Row>
          <Row label="SFONDO">
            <select className="fd-select" aria-label="Sfondo" value={scene.bg} onChange={(e) => onScene({ bg: e.target.value })}>
              {BGS.map((b) => (
                <option key={b.v} value={b.v}>{b.l}</option>
              ))}
            </select>
          </Row>
          <Row label={`DISTANZA · ${scene.dist.toFixed(1)}`}>
            <Range ariaLabel="Distanza camera" value={scene.dist} min={2.2} max={6.5} step={0.1} onChange={(v) => onScene({ dist: v })} />
          </Row>
          <Row label="AUTO-ROTAZIONE">
            <button type="button" className={`fd-toggle${scene.autoRotate ? " on" : ""}`} aria-pressed={scene.autoRotate} onClick={() => onScene({ autoRotate: !scene.autoRotate })}>
              {scene.autoRotate ? "ON" : "OFF"}
            </button>
          </Row>
          <Row label={`VELOCITÀ · ${scene.speed.toFixed(1)}`}>
            <Range ariaLabel="Velocità rotazione" value={scene.speed} min={0.2} max={3} step={0.1} onChange={(v) => onScene({ speed: v })} />
          </Row>
          <Row label="WIREFRAME">
            <button type="button" className={`fd-toggle${scene.wireframe ? " on" : ""}`} aria-pressed={scene.wireframe} onClick={() => onScene({ wireframe: !scene.wireframe })}>
              {scene.wireframe ? "ON" : "OFF"}
            </button>
          </Row>
          <Row label="GRIGLIA">
            <button type="button" className={`fd-toggle${scene.guides ? " on" : ""}`} aria-pressed={scene.guides} onClick={() => onScene({ guides: !scene.guides })}>
              {scene.guides ? "ON" : "OFF"}
            </button>
          </Row>
          <Row label="QUALITÀ">
            <select className="fd-select" aria-label="Qualità" value={scene.quality} onChange={(e) => onScene({ quality: e.target.value as SceneConfig["quality"] })}>
              <option value="alta">ALTA</option>
              <option value="eco">ECO</option>
            </select>
          </Row>
        </div>
      </section>
    </>
  );
}