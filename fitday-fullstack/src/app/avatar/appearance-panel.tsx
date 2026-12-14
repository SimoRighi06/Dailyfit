"use client";
import { useRef, useState } from "react";
import { ChevronDown, ExternalLink, RotateCcw, ScanFace, Trash2, Upload } from "lucide-react";
import { SectionHeader } from "@/app/components/app-shell";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import {
  BEARD_STYLES,
  DEFAULT_AVATAR_CONFIG,
  EYE_COLORS,
  FACE_SHAPES,
  HAIR_COLORS,
  HAIR_STYLES,
  LIMITS,
  SEX_DEFAULTS,
  SKIN_TONES,
  bmiOf,
  type AvatarConfig,
  type AvatarSex,
} from "@/lib/avatar-config";
import type { useAvatar } from "@/lib/use-avatar";

type Props = ReturnType<typeof useAvatar>;

function Swatches({ label, options, value, onPick }: {
  label: string;
  options: readonly { name: string; value: string }[];
  value: string;
  onPick: (v: string) => void;
}) {
  return (
    <div className="ap-group">
      <div className="ap-label">{label}</div>
      <div className="ap-swatches" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            aria-label={o.name}
            title={o.name}
            className={`ap-swatch${value === o.value ? " is-on" : ""}`}
            style={{ background: o.value }}
            onClick={() => onPick(o.value)}
          />
        ))}
      </div>
    </div>
  );
}

function Chips<T extends string>({ label, options, value, onPick, labelOf }: {
  label: string;
  options: readonly T[];
  value: T;
  onPick: (v: T) => void;
  labelOf: (v: T) => string;
}) {
  return (
    <div className="ap-group">
      <div className="ap-label">{label}</div>
      <div className="ap-chips" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} className={`ap-chip${value === o ? " is-on" : ""}`} onClick={() => onPick(o)}>
            {labelOf(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Range({ label, value, min, max, step = 1, display, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="ap-group">
      <div className="ap-label">{label} <span>{display}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

const signedPct = (v: number) => (Math.abs(v) < 0.005 ? "0" : `${v > 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}`);

export function AppearancePanel({ avatar, saving, error, signedOut, updateConfig, uploadModel, removeModel }: Props) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [faceOpen, setFaceOpen] = useState(false);
  const c: AvatarConfig = avatar.config;
  const custom = avatar.hasCustomModel;

  function changeSex(sex: AvatarSex) {
    if (sex === c.sex) return;
    const was = SEX_DEFAULTS[c.sex];
    const next = SEX_DEFAULTS[sex];
    // Se l'utente non aveva toccato statura, peso o capelli, passa ai valori tipici dell'altro corpo.
    updateConfig({
      sex,
      heightCm: c.heightCm === was.heightCm ? next.heightCm : c.heightCm,
      weightKg: c.weightKg === was.weightKg ? next.weightKg : c.weightKg,
      hairStyle: c.hairStyle === was.hairStyle ? next.hairStyle : c.hairStyle,
      beard: sex === "female" ? "none" : c.beard,
    });
  }

  function reset() {
    updateConfig({ ...DEFAULT_AVATAR_CONFIG, ...SEX_DEFAULTS[c.sex], sex: c.sex });
  }

  const bmi = bmiOf(c);

  return (
    <>
      <section className="card card-pad ap-card">
        <SectionHeader
          title={t("appearance.title")}
          note={saving ? t("common.saving") : t("appearance.auto")}
          action={
            <button type="button" className="btn btn-quiet" onClick={reset}>
              <RotateCcw size={13} /> {t("appearance.reset")}
            </button>
          }
        />
        {custom && <p className="small ap-hint">{t("appearance.customModel")}</p>}
        <fieldset className="ap-fieldset">
          <legend className="ap-legend">{t("appearance.body")}</legend>
          {!custom && (
            <Chips<AvatarSex> label={t("appearance.sex")} options={["male", "female"]} value={c.sex} onPick={changeSex} labelOf={(v) => t(`sex.${v}` as TranslationKey)} />
          )}
          <Range label={t("appearance.height")} value={c.heightCm} min={LIMITS.heightCm[0]} max={LIMITS.heightCm[1]} display={`${c.heightCm} cm`} onChange={(heightCm) => updateConfig({ heightCm })} />
          <Range
            label={t("appearance.weight")}
            value={c.weightKg}
            min={LIMITS.weightKg[0]}
            max={LIMITS.weightKg[1]}
            display={`${c.weightKg} kg · ${t("appearance.bmi")} ${bmi.toFixed(1)}`}
            onChange={(weightKg) => updateConfig({ weightKg })}
          />
          {!custom && (
            <Range label={t("appearance.muscle")} value={c.muscle} min={0} max={1} step={0.01} display={`${Math.round(c.muscle * 100)}%`} onChange={(muscle) => updateConfig({ muscle })} />
          )}
          {!custom && c.sex === "female" && (
            <Range label={t("appearance.bust")} value={c.bust} min={0} max={1} step={0.01} display={`${Math.round(c.bust * 100)}%`} onChange={(bust) => updateConfig({ bust })} />
          )}
          <Swatches label={t("appearance.skin")} options={SKIN_TONES} value={c.skin} onPick={(skin) => updateConfig({ skin, keepModelColors: false })} />
        </fieldset>

        <fieldset className="ap-fieldset">
          <legend className="ap-legend">{t("appearance.hair")}</legend>
          <Chips label={t("appearance.hairStyle")} options={HAIR_STYLES} value={c.hairStyle} onPick={(hairStyle) => updateConfig({ hairStyle })} labelOf={(v) => t(`hair.${v}` as TranslationKey)} />
          <Swatches label={t("appearance.hair")} options={HAIR_COLORS} value={c.hairColor} onPick={(hairColor) => updateConfig({ hairColor, keepModelColors: false })} />
          {!custom && c.sex === "male" && (
            <Chips label={t("appearance.beard")} options={BEARD_STYLES} value={c.beard} onPick={(beard) => updateConfig({ beard })} labelOf={(v) => t(`beard.${v}` as TranslationKey)} />
          )}
        </fieldset>

        {!custom && (
          <fieldset className="ap-fieldset">
            <legend className="ap-legend">
              <button type="button" className="ap-toggle" aria-expanded={faceOpen} onClick={() => setFaceOpen((o) => !o)}>
                {t("appearance.face")} <ChevronDown size={14} style={{ transform: faceOpen ? "rotate(180deg)" : undefined }} />
              </button>
            </legend>
            <Swatches label={t("appearance.eyeColor")} options={EYE_COLORS} value={c.eyeColor} onPick={(eyeColor) => updateConfig({ eyeColor })} />
            {faceOpen && (
              <>
                <Chips label={t("appearance.faceShape")} options={FACE_SHAPES} value={c.faceShape} onPick={(faceShape) => updateConfig({ faceShape })} labelOf={(v) => t(`face.${v}` as TranslationKey)} />
                {(
                  [
                    ["jaw", "appearance.jaw"],
                    ["chin", "appearance.chin"],
                    ["cheekbones", "appearance.cheekbones"],
                    ["nose", "appearance.nose"],
                    ["lips", "appearance.lips"],
                    ["eyes", "appearance.eyesSize"],
                  ] as const
                ).map(([key, label]) => (
                  <Range key={key} label={t(label)} value={c[key]} min={-1} max={1} step={0.02} display={signedPct(c[key])} onChange={(v) => updateConfig({ [key]: v })} />
                ))}
              </>
            )}
          </fieldset>
        )}
        {error && <div className="small ap-error" role="alert">{error}</div>}
      </section>

      <section className="card card-pad ap-card">
        <SectionHeader title={t("appearance.faceTitle")} note={t("appearance.faceNote")} />
        <ol className="ap-steps">
          <li>
            {t("appearance.step1")}{" "}
            <a href="https://avaturn.me" target="_blank" rel="noopener noreferrer">avaturn.me <ExternalLink size={11} /></a>
            {" "}{t("appearance.step1b")}
          </li>
          <li>{t("appearance.step2")}</li>
        </ol>
        <input
          ref={fileRef}
          type="file"
          accept=".glb,model/gltf-binary"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) await uploadModel(file);
          }}
        />
        <div className="ap-actions">
          <button type="button" className="btn btn-primary" disabled={saving || signedOut} onClick={() => fileRef.current?.click()}>
            <Upload size={13} /> {avatar.hasCustomModel ? t("appearance.replace") : t("appearance.upload")}
          </button>
          {avatar.hasCustomModel && (
            <button type="button" className="btn btn-quiet" disabled={saving} onClick={removeModel}>
              <Trash2 size={13} /> {t("drawer.delete")}
            </button>
          )}
        </div>
        <p className="small ap-privacy">
          <ScanFace size={12} /> {t("appearance.privacy")}
        </p>
      </section>
    </>
  );
}
