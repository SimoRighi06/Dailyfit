"use client";
import { useRef } from "react";
import { ExternalLink, ScanFace, Trash2, Upload } from "lucide-react";
import { SectionHeader } from "@/app/components/app-shell";
import { HAIR_COLORS, SKIN_TONES, type AvatarConfig } from "@/lib/avatar-config";
import type { useAvatar } from "@/lib/use-avatar";

type Props = ReturnType<typeof useAvatar>;

function Swatches({ label, options, value, onPick }: {
  label: string;
  options: readonly { name: string; value: string | null }[];
  value: string | null;
  onPick: (v: string | null) => void;
}) {
  return (
    <div className="ap-group">
      <div className="ap-label">{label}</div>
      <div className="ap-swatches" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.name}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            aria-label={o.name}
            title={o.name}
            className={`ap-swatch${value === o.value ? " is-on" : ""}${o.value ? "" : " is-original"}`}
            style={o.value ? { background: o.value } : undefined}
            onClick={() => onPick(o.value)}
          >
            {!o.value && <span>ORIG.</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="ap-group">
      <div className="ap-label">{label} <span>{Math.round(value * 100)}%</span></div>
      <input type="range" min={min} max={max} step={0.01} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function AppearancePanel({ avatar, saving, error, signedOut, updateConfig, uploadModel, removeModel }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const c: AvatarConfig = avatar.config;

  return (
    <>
      <section className="card card-pad ap-card">
        <SectionHeader
          title="Il tuo aspetto"
          note={signedOut ? "Accedi per salvare il tuo avatar" : saving ? "Salvo…" : "Si salva da solo"}
        />
        <Swatches label="Pelle" options={SKIN_TONES} value={c.skin} onPick={(skin) => updateConfig({ skin })} />
        <Swatches label="Capelli" options={HAIR_COLORS} value={c.hairColor} onPick={(hairColor) => updateConfig({ hairColor })} />
        <label className="ap-check">
          <input type="checkbox" checked={c.hairVisible} onChange={(e) => updateConfig({ hairVisible: e.target.checked })} />
          Mostra i capelli
        </label>
        <Slider label="Altezza" value={c.height} min={0.9} max={1.1} onChange={(height) => updateConfig({ height })} />
        <Slider label="Corporatura" value={c.build} min={0.9} max={1.15} onChange={(build) => updateConfig({ build })} />
        {error && <div className="small ap-error" role="alert">{error}</div>}
      </section>

      <section className="card card-pad ap-card">
        <SectionHeader title="Con la tua faccia" note="Il tuo avatar 3D, uguale a te" />
        <ol className="ap-steps">
          <li>
            Crea il tuo avatar da un selfie su{" "}
            <a href="https://avaturn.me" target="_blank" rel="noopener noreferrer">avaturn.me <ExternalLink size={11} /></a>
            {" "}ed esporta il file <code>.glb</code>.
          </li>
          <li>Caricalo qui: i tuoi capi verranno indossati dal tuo avatar.</li>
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
            <Upload size={13} /> {avatar.hasCustomModel ? "SOSTITUISCI MODELLO" : "CARICA IL TUO AVATAR"}
          </button>
          {avatar.hasCustomModel && (
            <button type="button" className="btn btn-quiet" disabled={saving} onClick={removeModel}>
              <Trash2 size={13} /> ELIMINA
            </button>
          )}
        </div>
        <p className="small ap-privacy">
          <ScanFace size={12} /> Il modello contiene il tuo volto: resta privato, visibile solo a te, e puoi eliminarlo quando vuoi.
        </p>
      </section>
    </>
  );
}
