"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ImagePlus, Plus, X } from "lucide-react";
import { prepareWear } from "@/lib/avatar/prepare-wear";
import { shrinkPhoto } from "@/lib/shrink-photo";
import Image from "next/image";
import { GARMENT_CATEGORIES, GARMENT_FITS, LAUNDRY_STATUSES, type Garment, type GarmentCategory, type GarmentFit, type LaundryStatus } from "@/types/wardrobe";
import { safeJson } from "@/lib/garment-utils";
import { categoryTranslationKey, fitTranslationKey, localizeApiMessage, statusTranslationKey, useI18n } from "@/lib/i18n";
import { ProNudge } from "@/app/components/pro-nudge";

export function GarmentForm({ onCreated, onNotify }: {
  onCreated: (garment: Garment) => void;
  onNotify: (message: string) => void;
}) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState("");
  const [upsell, setUpsell] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<GarmentCategory>("tshirt");
  const [brand, setBrand] = useState("");
  const [color, setColor] = useState("");
  const [hex, setHex] = useState("#101010");
  const [fit, setFit] = useState<GarmentFit>("regular");
  const [status, setStatus] = useState<LaundryStatus>("clean");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => () => {
    if (photoPreview?.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  async function pickPhoto(picked: File | null) {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) {
      setFormError(t("wardrobe.imageOnly"));
      return;
    }
    const file = await shrinkPhoto(picked);
    if (file.size > 5 * 1024 * 1024) {
      setFormError(t("wardrobe.photoTooBig"));
      return;
    }
    setFormError("");
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function addGarment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdding(true);
    setFormError("");

    try {
      let response: Response;
      if (photo) {
        const formData = new FormData();
        formData.append("name", name);
        formData.append("category", category);
        formData.append("brand", brand);
        formData.append("color", color);
        formData.append("color_hex", hex);
        formData.append("fit", fit);
        formData.append("laundry_status", status);
        formData.append("photo", photo);
        response = await fetch("/api/garments", { method: "POST", body: formData });
      } else {
        response = await fetch("/api/garments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            category,
            brand,
            color,
            color_hex: hex,
            fit,
            laundry_status: status,
          }),
        });
      }

      const payload = await safeJson(response);
      if (!response.ok || !payload?.garment) {
        setUpsell(payload?.upgrade === true);
        throw new Error(payload?.error ?? `Errore (${response.status})`);
      }
      setUpsell(false);

      onCreated(payload.garment);
      if (photo) prepareWear(payload.garment);
      setName("");
      setBrand("");
      setColor("");
      setHex("#101010");
      setPhoto(null);
      setPhotoPreview(null);
      onNotify(t("wardrobe.added"));
    } catch (error: unknown) {
      setFormError(error instanceof Error ? localizeApiMessage(error.message, t) : t("wardrobe.unexpectedError"));
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="card card-pad">
      <div className="card-head">
        <div>
          <div className="eyebrow">{t("wardrobe.title")}</div>
          <h2 className="card-title">{t("wardrobe.addTitle")}</h2>
          <p className="small">{t("wardrobe.photoNote")}</p>
        </div>
      </div>
      <form onSubmit={addGarment} className="add-grid">
        <label
          className={`dropzone ${dragOver ? "over" : ""} ${photoPreview ? "has" : ""}`}
          onDragOver={event => { event.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={event => {
            event.preventDefault();
            setDragOver(false);
            pickPhoto(event.dataTransfer.files?.[0] ?? null);
          }}
        >
          {photoPreview
            ? <Image src={photoPreview} alt={t("wardrobe.previewAlt")} width={400} height={400} unoptimized />
            : <><ImagePlus size={22} /><span>{t("wardrobe.dropPhoto")}</span></>}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={t("wardrobe.dropPhoto")} onChange={event => pickPhoto(event.target.files?.[0] ?? null)} />
          {photoPreview && (
            <button
              type="button"
              className="dz-remove"
              aria-label={t("wardrobe.removePhoto")}
              onClick={event => {
                event.preventDefault();
                setPhoto(null);
                setPhotoPreview(null);
              }}
            >
              <X size={12} />
            </button>
          )}
        </label>

        <div className="add-fields">
          <div className="field">
            <label htmlFor="garment-name">{t("wardrobe.name")}</label>
            <input id="garment-name" className="input" value={name} onChange={event => setName(event.target.value)} placeholder={t("wardrobe.nameExample")} required />
          </div>
          <div className="drawer-row">
            <div className="field">
              <label htmlFor="garment-category">{t("wardrobe.category")}</label>
              <select id="garment-category" className="input" value={category} onChange={event => setCategory(event.target.value as GarmentCategory)}>
                {GARMENT_CATEGORIES.map(item => <option key={item} value={item}>{t(categoryTranslationKey(item))}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="garment-brand">{t("common.brand")}</label>
              <input id="garment-brand" className="input" value={brand} onChange={event => setBrand(event.target.value)} placeholder={t("wardrobe.brandExample")} />
            </div>
          </div>
          <div className="drawer-row">
            <div className="field">
              <label htmlFor="garment-color">{t("common.color")}</label>
              <input id="garment-color" className="input" value={color} onChange={event => setColor(event.target.value)} placeholder="black, navy, volt…" required />
            </div>
            <div className="field">
              <label htmlFor="garment-hex">HEX</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input type="color" value={hex} onChange={event => setHex(event.target.value)} aria-label={t("wardrobe.colorPicker")} style={{ width: 42, height: 42, padding: 0 }} />
                <input id="garment-hex" className="input" value={hex} onChange={event => setHex(event.target.value)} />
              </div>
            </div>
          </div>
          <div className="drawer-row">
            <div className="field">
              <label htmlFor="garment-fit">{t("common.fit")}</label>
              <select id="garment-fit" className="input" value={fit} onChange={event => setFit(event.target.value as GarmentFit)}>
                {GARMENT_FITS.map(item => <option key={item} value={item}>{t(fitTranslationKey(item))}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="garment-status">{t("wardrobe.status")}</label>
              <select id="garment-status" className="input" value={status} onChange={event => setStatus(event.target.value as LaundryStatus)}>
                {LAUNDRY_STATUSES.map(item => <option key={item} value={item}>{t(statusTranslationKey(item))}</option>)}
              </select>
            </div>
          </div>
          {formError && <div className="notice error" role="alert">{formError}</div>}
          {upsell && <ProNudge reason="garments" />}
          <button className="btn btn-primary" type="submit" disabled={adding} style={{ justifySelf: "start" }}>
            {adding ? t("wardrobe.adding") : <><Plus size={15} /> {t("wardrobe.addButton")}</>}
          </button>
        </div>
      </form>
    </section>
  );
}
