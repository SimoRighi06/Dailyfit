"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { GARMENT_CATEGORIES, GARMENT_FITS, LAUNDRY_STATUSES, type Garment, type Outfit } from "@/types/wardrobe";
import type { AvatarConfig } from "@/lib/avatar-config";

type AdminUser = {
  id: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  displayName: string;
};

type UserDetail = {
  user: AdminUser;
  profile: { display_name: string | null; style_preferences: string[]; favorite_colors: string[] } | null;
  garments: Garment[];
  outfits: Outfit[];
  avatar: { config: AvatarConfig; hasCustomModel: boolean; updatedAt: string | null };
  plan: {
    effectivePlan: "free" | "pro";
    stripeStatus: string | null;
    renewsAt: string | null;
    manualGrant: { expiresAt: string | null; grantedAt: string } | null;
  };
};

type UsersResponse = { users: AdminUser[]; page: number; hasMore: boolean };
type AuditEvent = {
  id: number;
  target_user_id: string | null;
  action: string;
  resource: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
      ? payload.error
      : `Richiesta non riuscita (${response.status}).`;
    throw new Error(message);
  }
  return payload as T;
}

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export function AdminPanel() {
  const [page, setPage] = useState(1);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [expiry, setExpiry] = useState("");
  const [manualGrantExpired, setManualGrantExpired] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadUsers = useCallback(async (requestedPage: number) => {
    setLoadingUsers(true);
    setError("");
    try {
      const result = await requestJson<UsersResponse>(`/api/admin/users?page=${requestedPage}`);
      setUsers(result.users);
      setHasMore(result.hasMore);
      setSelectedId((current) => result.users.some((user) => user.id === current) ? current : result.users[0]?.id ?? "");
      if (result.users.length === 0) setDetail(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossibile caricare gli utenti.");
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const loadDetail = useCallback(async (userId: string) => {
    setLoadingDetail(true);
    setError("");
    try {
      const result = await requestJson<UserDetail>(`/api/admin/users/${userId}`);
      setDetail(result);
      const currentExpiry = result.plan.manualGrant?.expiresAt ?? null;
      setManualGrantExpired(Boolean(currentExpiry && Date.parse(currentExpiry) <= Date.now()));
      setExpiry(currentExpiry && Date.parse(currentExpiry) > Date.now() ? localDateTime(currentExpiry) : "");
    } catch (reason) {
      setDetail(null);
      setError(reason instanceof Error ? reason.message : "Impossibile caricare l'utente.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const loadEvents = useCallback(async () => {
    try {
      const result = await requestJson<{ events: AuditEvent[] }>("/api/admin/audit?limit=30");
      setEvents(result.events);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossibile caricare il registro admin.");
    }
  }, []);

  // These effects start network requests whose callbacks update state after the request settles.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadUsers(page); }, [loadUsers, page]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadEvents(); }, [loadEvents]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (selectedId) void loadDetail(selectedId);
  }, [loadDetail, selectedId]);

  const visibleUsers = useMemo(() => {
    const term = filter.trim().toLowerCase();
    return term ? users.filter((user) => `${user.email} ${user.displayName}`.toLowerCase().includes(term)) : users;
  }, [filter, users]);

  async function mutate(url: string, method: "PATCH" | "DELETE" | "PUT", body: unknown, success: string) {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await requestJson(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setMessage(success);
      await Promise.all([loadDetail(selectedId), loadEvents()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Modifica non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const splitValues = (value: FormDataEntryValue | null) => String(value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    await mutate(`/api/admin/users/${selectedId}`, "PATCH", {
      resource: "profile",
      changes: {
        display_name: String(form.get("display_name") ?? "").trim() || null,
        style_preferences: splitValues(form.get("style_preferences")),
        favorite_colors: splitValues(form.get("favorite_colors")),
      },
    }, "Profilo aggiornato.");
  }

  async function saveGarment(event: FormEvent<HTMLFormElement>, garment: Garment) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await mutate(`/api/admin/users/${selectedId}`, "PATCH", {
      resource: "garment",
      id: garment.id,
      changes: {
        name: String(form.get("name") ?? ""),
        category: String(form.get("category") ?? ""),
        brand: String(form.get("brand") ?? ""),
        color: String(form.get("color") ?? ""),
        fit: String(form.get("fit") ?? ""),
        laundry_status: String(form.get("laundry_status") ?? ""),
        notes: String(form.get("notes") ?? ""),
      },
    }, "Capo aggiornato.");
  }

  async function saveOutfit(event: FormEvent<HTMLFormElement>, outfit: Outfit) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await mutate(`/api/admin/users/${selectedId}`, "PATCH", {
      resource: "outfit",
      id: outfit.id,
      changes: {
        title: String(form.get("title") ?? ""),
        rationale: String(form.get("rationale") ?? ""),
        occasion: String(form.get("occasion") ?? ""),
        garment_ids: form.getAll("garment_ids").map(String),
      },
    }, "Look aggiornato.");
  }

  async function saveAvatar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const config = JSON.parse(String(form.get("config") ?? "")) as AvatarConfig;
      await mutate(`/api/admin/users/${selectedId}`, "PATCH", { resource: "avatar", changes: { config } }, "Avatar aggiornato.");
    } catch (reason) {
      setError(reason instanceof Error ? "JSON avatar non valido." : "Configurazione avatar non valida.");
    }
  }

  async function grantPro() {
    const date = expiry ? new Date(expiry) : null;
    if (date && (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) {
      setError("La scadenza deve essere nel futuro.");
      return;
    }
    const expiresAt = date?.toISOString() ?? null;
    await mutate(`/api/admin/users/${selectedId}/plan`, "PUT", { expiresAt }, "Daily Fit Pro concesso.");
  }

  async function revokePro() {
    if (!window.confirm("Revocare la concessione Pro manuale per questo utente?")) return;
    await mutate(`/api/admin/users/${selectedId}/plan`, "DELETE", {}, "Concessione Pro revocata.");
  }

  async function deleteResource(resource: "garment" | "outfit", id: string) {
    if (!window.confirm(`Eliminare definitivamente questo ${resource === "garment" ? "capo" : "look"}?`)) return;
    await mutate(`/api/admin/users/${selectedId}`, "DELETE", { resource, id }, "Elemento eliminato.");
  }

  async function deleteAvatarModel() {
    if (!window.confirm("Rimuovere il modello avatar personale dell'utente?")) return;
    await mutate(`/api/admin/users/${selectedId}`, "DELETE", { resource: "avatarModel" }, "Modello avatar rimosso.");
  }

  const profile = detail?.profile;

  return (
    <div className="admin-stack">
      <section className="card card-pad admin-warning">
        <strong>Accesso privilegiato</strong>
        <p>Le modifiche ai contenuti e ai piani vengono registrate. Le concessioni Pro non avviano pagamenti Stripe e possono avere una scadenza.</p>
      </section>

      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}

      <div className="admin-layout">
        <section className="card card-pad admin-users">
          <div className="section-head">
            <div>
              <h2 className="section-title">Utenti</h2>
              <div className="section-note">Pagina {page} · filtro sui risultati caricati</div>
            </div>
          </div>
          <input className="input" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filtra email o nome..." aria-label="Filtra utenti" />
          {loadingUsers ? <div className="loading">Caricamento utenti…</div> : (
            <div className="admin-user-list">
              {visibleUsers.map((user) => (
                <button
                  type="button"
                  key={user.id}
                  className={`admin-user${selectedId === user.id ? " selected" : ""}`}
                  onClick={() => setSelectedId(user.id)}
                >
                  <strong>{user.displayName || user.email || "Utente"}</strong>
                  <span>{user.email}</span>
                  <small>{user.id}</small>
                </button>
              ))}
              {visibleUsers.length === 0 && <p className="small muted">Nessun utente in questa pagina corrisponde al filtro.</p>}
            </div>
          )}
          <div className="admin-pagination">
            <button type="button" className="btn btn-quiet" disabled={page <= 1 || loadingUsers} onClick={() => setPage((value) => value - 1)}>Precedenti</button>
            <button type="button" className="btn btn-quiet" disabled={!hasMore || loadingUsers} onClick={() => setPage((value) => value + 1)}>Successivi</button>
          </div>
        </section>

        <div className="admin-detail">
          {loadingDetail && <section className="card card-pad loading">Caricamento dati utente…</section>}
          {!loadingDetail && detail && (
            <>
              <section className="card card-pad">
                <div className="section-head">
                  <div>
                    <h2 className="section-title">{detail.user.displayName || detail.user.email || "Utente"}</h2>
                    <div className="section-note">{detail.user.email} · {detail.user.id}</div>
                  </div>
                  <span className={`pill ${detail.plan.effectivePlan === "pro" ? "pill-green" : ""}`}>
                    {detail.plan.effectivePlan.toUpperCase()}
                  </span>
                </div>
                <div className="admin-plan-grid">
                  <div>
                    <span className="pro-usage-label">Pro manuale</span>
                    <strong>
                      {!detail.plan.manualGrant ? "No" : manualGrantExpired ? "Scaduto" : "Attivo"}
                    </strong>
                  </div>
                  <div><span className="pro-usage-label">Scadenza</span><strong>{detail.plan.manualGrant?.expiresAt ? new Date(detail.plan.manualGrant.expiresAt).toLocaleString() : detail.plan.manualGrant ? "Senza scadenza" : "—"}</strong></div>
                  <div><span className="pro-usage-label">Stripe</span><strong>{detail.plan.stripeStatus ?? "Nessun abbonamento"}</strong></div>
                </div>
                <div className="admin-plan-actions">
                  <label className="field">
                    <span>Scadenza Pro (vuoto = senza scadenza)</span>
                    <input className="input" type="datetime-local" value={expiry} onChange={(event) => setExpiry(event.target.value)} />
                  </label>
                  <div className="admin-button-row">
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={grantPro}>CONCEDI PRO</button>
                    {detail.plan.manualGrant && <button type="button" className="btn btn-danger" disabled={busy} onClick={revokePro}>REVOCA PRO MANUALE</button>}
                  </div>
                  <p className="small muted">La revoca rimuove solo il Pro concesso manualmente; un abbonamento Stripe attivo resta invariato.</p>
                </div>
              </section>

              <section className="card card-pad">
                <h2 className="section-title">Profilo</h2>
                <form className="admin-form" key={detail.user.id} onSubmit={saveProfile}>
                  <label className="field">Nome visualizzato<input className="input" name="display_name" defaultValue={profile?.display_name ?? ""} /></label>
                  <label className="field">Preferenze stile (separate da virgola)<input className="input" name="style_preferences" defaultValue={profile?.style_preferences?.join(", ") ?? ""} /></label>
                  <label className="field">Colori preferiti (separati da virgola)<input className="input" name="favorite_colors" defaultValue={profile?.favorite_colors?.join(", ") ?? ""} /></label>
                  <button className="btn btn-primary" type="submit" disabled={busy}>SALVA PROFILO</button>
                </form>
              </section>

              <section className="card card-pad">
                <h2 className="section-title">Guardaroba ({detail.garments.length})</h2>
                <div className="admin-record-list">
                  {detail.garments.map((garment) => (
                    <form className="admin-record" key={garment.id} onSubmit={(event) => void saveGarment(event, garment)}>
                      <strong>{garment.name}</strong>
                      <div className="admin-form-grid">
                        <label className="field">Nome<input className="input" name="name" defaultValue={garment.name} required /></label>
                        <label className="field">Categoria<select className="input" name="category" defaultValue={garment.category}>{GARMENT_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
                        <label className="field">Brand<input className="input" name="brand" defaultValue={garment.brand ?? ""} /></label>
                        <label className="field">Colore<input className="input" name="color" defaultValue={garment.color} required /></label>
                        <label className="field">Vestibilità<select className="input" name="fit" defaultValue={garment.fit}>{GARMENT_FITS.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
                        <label className="field">Bucato<select className="input" name="laundry_status" defaultValue={garment.laundry_status}>{LAUNDRY_STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
                      </div>
                      {garment.image_url && <a className="small" href={garment.image_url} target="_blank" rel="noreferrer">Apri foto privata</a>}
                      <div className="admin-button-row">
                        <button className="btn btn-primary" type="submit" disabled={busy}>SALVA CAPO</button>
                        <button className="btn btn-danger" type="button" disabled={busy} onClick={() => void deleteResource("garment", garment.id)}>ELIMINA</button>
                      </div>
                    </form>
                  ))}
                  {detail.garments.length === 0 && <p className="small muted">Nessun capo.</p>}
                </div>
              </section>

              <section className="card card-pad">
                <h2 className="section-title">Look salvati ({detail.outfits.length})</h2>
                <div className="admin-record-list">
                  {detail.outfits.map((outfit) => (
                    <form className="admin-record" key={outfit.id} onSubmit={(event) => void saveOutfit(event, outfit)}>
                      <strong>{outfit.outfit_date} · {(outfit.items ?? []).length} capi</strong>
                      <label className="field">Titolo<input className="input" name="title" defaultValue={outfit.title} required /></label>
                      <label className="field">Occasione<input className="input" name="occasion" defaultValue={outfit.occasion ?? ""} /></label>
                      <label className="field">Descrizione<textarea className="input" name="rationale" rows={2} defaultValue={outfit.rationale ?? ""} /></label>
                      <fieldset className="admin-garments">
                        <legend>Capi associati al look</legend>
                        {detail.garments.map((garment) => (
                          <label key={garment.id}>
                            <input type="checkbox" name="garment_ids" value={garment.id} defaultChecked={(outfit.items ?? []).some((item) => item.id === garment.id)} />
                            {garment.name} · {garment.category}
                          </label>
                        ))}
                        {detail.garments.length === 0 && <span className="small muted">Nessun capo disponibile.</span>}
                      </fieldset>
                      <div className="admin-button-row">
                        <button className="btn btn-primary" type="submit" disabled={busy}>SALVA LOOK</button>
                        <button className="btn btn-danger" type="button" disabled={busy} onClick={() => void deleteResource("outfit", outfit.id)}>ELIMINA</button>
                      </div>
                    </form>
                  ))}
                  {detail.outfits.length === 0 && <p className="small muted">Nessun look salvato.</p>}
                </div>
              </section>

              <section className="card card-pad">
                <h2 className="section-title">Avatar</h2>
                <p className="small muted">Modello personale: {detail.avatar.hasCustomModel ? "caricato (file non mostrato in console)" : "modello predefinito"}.</p>
                <form className="admin-form" key={`${detail.user.id}:${detail.avatar.updatedAt ?? "avatar"}`} onSubmit={saveAvatar}>
                  <label className="field">Configurazione avatar (JSON)<textarea className="input admin-json" name="config" rows={8} defaultValue={JSON.stringify(detail.avatar.config, null, 2)} /></label>
                  <button className="btn btn-primary" type="submit" disabled={busy}>SALVA CONFIGURAZIONE AVATAR</button>
                  {detail.avatar.hasCustomModel && <button className="btn btn-danger" type="button" disabled={busy} onClick={() => void deleteAvatarModel()}>RIMUOVI MODELLO PERSONALE</button>}
                </form>
              </section>
            </>
          )}
          {!loadingDetail && !detail && <section className="card card-pad empty-state">Seleziona un utente per modificarne piano e contenuti.</section>}
        </div>
      </div>

      <section className="card card-pad">
        <h2 className="section-title">Registro admin recente</h2>
        <div className="admin-audit-list">
          {events.map((event) => (
            <div className="admin-audit-row" key={event.id}>
              <strong>{event.action} · {event.resource}</strong>
              <span>{event.target_user_id ?? "utente eliminato"} · {event.resource_id ?? ""}</span>
              <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
            </div>
          ))}
          {events.length === 0 && <p className="small muted">Nessuna azione registrata.</p>}
        </div>
      </section>
    </div>
  );
}
