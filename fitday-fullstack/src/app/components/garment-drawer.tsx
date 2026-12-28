"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { X, Pencil, Trash2, ImagePlus, Check } from "lucide-react";
import { GARMENT_CATEGORIES, GARMENT_FITS, LAUNDRY_STATUSES, type Garment, type GarmentCategory, type GarmentFit, type LaundryStatus } from "@/types/wardrobe";
import { categoryInitials, colorHex, garmentImageUrl, LAUNDRY_META, safeJson } from "@/lib/garment-utils";
import { categoryTranslationKey, fitTranslationKey, localizeApiMessage, statusTranslationKey, useI18n } from "@/lib/i18n";
import { prepareWear } from "@/lib/avatar/prepare-wear";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { useDialogFocus } from "@/lib/use-dialog-focus";

export function GarmentDrawer({ garment, onClose, onSaved, onDeleted }: {
  garment: Garment | null;
  onClose: () => void;
  onSaved: (g: Garment) => void;
  onDeleted: (g: Garment) => void;
}) {
  const open = !!garment;
  const { t, language } = useI18n();
  const apiText = (message: string | undefined, status: number) => message ? localizeApiMessage(message, t) : t("wardrobe.unknownError", { status });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState(""); const [category, setCategory] = useState<GarmentCategory>("tshirt");
  const [brand, setBrand] = useState(""); const [color, setColor] = useState(""); const [hex, setHex] = useState("#101010");
  const [fit, setFit] = useState<GarmentFit>("regular"); const [notes, setNotes] = useState("");
  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  useDialogFocus(open, dialogRef, onClose);

  useEffect(() => {
    if (!garment) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEditing(false); setConfirmDel(false); setError(""); setNewPhoto(null); setRemovePhoto(false);
    setName(garment.name); setCategory(garment.category); setBrand(garment.brand ?? "");
    setColor(garment.color); setHex(garment.color_hex ?? colorHex(garment.color)); setFit(garment.fit); setNotes(garment.notes ?? "");
    setPreview(garmentImageUrl(garment));
  }, [garment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview); }, [preview]);

  if (!garment) return null;

  async function pickPhoto(picked: File | null) {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) { setError(t("wardrobe.imageOnly")); return; }
    const f = await shrinkPhoto(picked);
    if (f.size > 5 * 1024 * 1024) { setError(t("wardrobe.photoTooBig")); return; }
    setError(""); setRemovePhoto(false); setNewPhoto(f); setPreview(URL.createObjectURL(f));
  }

  async function setStatus(status: LaundryStatus) {
    if (!garment || busy) return;
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/garments/${garment.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ laundry_status: status }) });
      const payload = await safeJson(res);
      if (!res.ok || !payload?.garment) { setError(apiText(payload?.error, res.status)); console.error("[drawer] stato:", res.status, payload); return; }
      onSaved(payload.garment);
    } catch (e) { console.error("[drawer] stato:", e); setError(t("outfits.networkError")); }
    finally { setBusy(false); }
  }

  async function save(e: FormEvent) {
    e.preventDefault(); if (!garment) return;
    setBusy(true); setError("");
    try {
      let res: Response;
      if (newPhoto || removePhoto) {
        const fd = new FormData();
        fd.append("name", name); fd.append("category", category); fd.append("brand", brand);
        fd.append("color", color); fd.append("color_hex", hex); fd.append("fit", fit); fd.append("notes", notes);
        if (newPhoto) fd.append("photo", newPhoto);
        if (removePhoto) fd.append("remove_photo", "true");
        res = await fetch(`/api/garments/${garment.id}`, { method: "PATCH", body: fd });
      } else {
        res = await fetch(`/api/garments/${garment.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, category, brand, color, color_hex: hex, fit, notes }) });
      }
      const payload = await safeJson(res);
      if (!res.ok || !payload?.garment) throw new Error(apiText(payload?.error, res.status));
      if (newPhoto) prepareWear(payload.garment);
      onSaved(payload.garment); setEditing(false); setNewPhoto(null); setRemovePhoto(false); setPreview(garmentImageUrl(payload.garment));
    } catch (err: unknown) { setError(err instanceof Error ? err.message : t("wardrobe.unexpectedError")); console.error("💥 [drawer] save:", err); }
    finally { setBusy(false); }
  }

  async function del() {
    if (!garment) return;
    // La rimozione (con "Annulla") è gestita dalla pagina: una sola richiesta DELETE.
    onDeleted(garment); onClose();
  }

  const photo = removePhoto ? null : preview;
  const meta = LAUNDRY_META[garment.laundry_status];
  const locale = language === "it" ? "it-IT" : language === "de" ? "de-DE" : "en-GB";

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside ref={dialogRef} className="drawer" role="dialog" aria-modal="true" aria-label={t("drawer.detail", { name: garment.name })}>
        <header className="drawer-head">
          <span className="chip">{t(categoryTranslationKey(garment.category))}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-quiet drawer-icon" onClick={() => { setEditing(v => !v); setConfirmDel(false); }} aria-label={t("drawer.edit")}><Pencil size={14} /></button>
            <button data-autofocus className="btn btn-quiet drawer-icon" onClick={onClose} aria-label={t("common.close")}><X size={14} /></button>
          </div>
        </header>

        <div className="drawer-photo" style={{ background: `${colorHex(garment.color_hex ?? garment.color)}22` }}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt={garment.name} />
          ) : <span className="drawer-initials">{categoryInitials(garment.category)}</span>}
          {editing && (
            <label className="drawer-photo-btn">
              <ImagePlus size={13} /> {photo ? t("drawer.changePhoto") : t("drawer.addPhoto")}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => pickPhoto(e.target.files?.[0] ?? null)} />
            </label>
          )}
          {editing && photo && <button className="drawer-photo-remove" onClick={() => { setRemovePhoto(true); setNewPhoto(null); setPreview(null); }}>{t("drawer.remove")}</button>}
        </div>

        {!editing ? (
          <div className="drawer-body">
            <h2 className="drawer-title">{garment.name}</h2>
            <span className={`pill ${meta.pill}`}>{t(statusTranslationKey(garment.laundry_status))}</span>
            <dl className="drawer-meta">
              <div><dt>{t("common.brand")}</dt><dd>{garment.brand || "—"}</dd></div>
              <div><dt>{t("common.color")}</dt><dd><i className="swatch" style={{ background: colorHex(garment.color_hex ?? garment.color) }} />{garment.color}</dd></div>
              <div><dt>{t("common.fit")}</dt><dd>{t(fitTranslationKey(garment.fit))}</dd></div>
              <div><dt>{t("drawer.added")}</dt><dd>{new Date(garment.created_at).toLocaleDateString(locale)}</dd></div>
            </dl>
            {garment.notes && <p className="drawer-notes">{garment.notes}</p>}
            <div className="drawer-section-label">{t("drawer.laundry")}</div>
            <div className="status-grid">
              {LAUNDRY_STATUSES.map(s => (
                <button key={s} disabled={busy} onClick={() => setStatus(s)}
                  className={`status-btn ${garment.laundry_status === s ? `on ${LAUNDRY_META[s].pill}` : ""}`}>
                  {garment.laundry_status === s && <Check size={11} />} {t(statusTranslationKey(s))}
                </button>
              ))}
            </div>
            {error && <div className="notice error" role="alert">{error}</div>}
            <div className="drawer-actions">
              <button className="btn btn-primary" onClick={() => setEditing(true)}><Pencil size={13} /> {t("drawer.edit")}</button>
              {!confirmDel
                ? <button className="btn btn-danger" onClick={() => setConfirmDel(true)}><Trash2 size={13} /> {t("drawer.delete")}</button>
                : <button className="btn btn-danger confirm" disabled={busy} onClick={del}>{t("drawer.confirmDelete")}</button>}
            </div>
          </div>
        ) : (
          <form className="drawer-body" onSubmit={save}>
            <div className="field"><label htmlFor="edit-name">{t("wardrobe.name")}</label><input id="edit-name" className="input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="drawer-row">
              <div className="field"><label htmlFor="edit-category">{t("wardrobe.category")}</label><select id="edit-category" className="input" value={category} onChange={e => setCategory(e.target.value as GarmentCategory)}>{GARMENT_CATEGORIES.map(c => <option key={c} value={c}>{t(categoryTranslationKey(c))}</option>)}</select></div>
              <div className="field"><label htmlFor="edit-fit">{t("common.fit")}</label><select id="edit-fit" className="input" value={fit} onChange={e => setFit(e.target.value as GarmentFit)}>{GARMENT_FITS.map(f => <option key={f} value={f}>{t(fitTranslationKey(f))}</option>)}</select></div>
            </div>
            <div className="field"><label htmlFor="edit-brand">{t("common.brand")}</label><input id="edit-brand" className="input" value={brand} onChange={e => setBrand(e.target.value)} /></div>
            <div className="drawer-row">
              <div className="field"><label htmlFor="edit-color">{t("common.color")}</label><input id="edit-color" className="input" value={color} onChange={e => setColor(e.target.value)} required /></div>
              <div className="field"><label htmlFor="edit-hex">{t("wardrobe.colorHex")}</label><div style={{ display: "flex", gap: 6 }}><input type="color" aria-label={t("wardrobe.colorPicker")} value={hex} onChange={e => setHex(e.target.value)} style={{ width: 42, height: 42, padding: 0 }} /><input id="edit-hex" className="input" value={hex} onChange={e => setHex(e.target.value)} /></div></div>
            </div>
            <div className="field"><label htmlFor="edit-notes">{t("common.notes")}</label><textarea id="edit-notes" className="input" rows={3} value={notes} onChange={e => setNotes(e.target.value)} /></div>
            {error && <div className="notice error" role="alert">{error}</div>}
            <div className="drawer-actions">
              <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? t("common.saving") : t("drawer.saveChanges")}</button>
              <button className="btn" type="button" onClick={() => setEditing(false)}>{t("common.cancel")}</button>
            </div>
          </form>
        )}
      </aside>
    </>
  );
}