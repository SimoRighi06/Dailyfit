"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";

type ProUser = {
  id: string; email: string; name: string; createdAt: string; lastSignInAt: string | null;
  pro: boolean; owner: boolean;
  stripe: { renewsAt: string | null; cancelling: boolean } | null;
  grant: { expiresAt: string | null } | null;
};

class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method, cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new RequestError(data?.error ?? "Qualcosa non ha funzionato. Riprova.", response.status);
  return data;
}

const messageOf = (e: unknown) => (e instanceof RequestError ? e.message : "Connessione non riuscita. Riprova.");
const day = (value: string) => new Date(value).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });

export function ProaccountLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await call("/api/proaccount/session", "POST", { password });
      router.refresh();
    } catch (e) { setError(messageOf(e)); setBusy(false); }
  }

  return (
    <main className="login-wrap">
      <form className="login-card pa-login" onSubmit={submit}>
        <h1>Abbonamenti</h1>
        <div className="field">
          <label htmlFor="pa-password">Password</label>
          <input className="input" id="pa-password" type="password" autoComplete="current-password" autoFocus required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <div className="notice error" role="alert">{error}</div>}
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Attendi…" : "Entra"}</button>
      </form>
    </main>
  );
}

function planText(user: ProUser) {
  if (user.stripe) return `Pro pagato${user.stripe.renewsAt ? ` · ${user.stripe.cancelling ? "termina" : "si rinnova"} il ${day(user.stripe.renewsAt)}` : ""}`;
  if (user.grant) return user.grant.expiresAt ? `Pro fino al ${day(user.grant.expiresAt)}` : "Pro per sempre";
  return "Gratis";
}

export function ProaccountUsers() {
  const router = useRouter();
  const [users, setUsers] = useState<ProUser[] | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fail = useCallback((e: unknown) => {
    if (e instanceof RequestError && e.status === 401) router.refresh(); // sessione scaduta: torna alla password
    setError(messageOf(e));
  }, [router]);

  const load = useCallback(async () => {
    const { users: list } = await call<{ users: ProUser[] }>("/api/proaccount/users");
    setUsers(list);
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load().catch(fail); }, [load, fail]);

  async function change(user: ProUser, duration: "month" | "year" | "forever" | null) {
    if (!duration && !window.confirm(`Togliere il Pro a ${user.email}?`)) return;
    setBusy(user.id); setError(""); setMessage("");
    try {
      const url = `/api/proaccount/users/${user.id}`;
      await (duration ? call(url, "PUT", { duration }) : call(url, "DELETE"));
      await load();
      setMessage(duration ? `Pro attivato per ${user.email}.` : `Pro tolto a ${user.email}.`);
    } catch (e) { fail(e); }
    finally { setBusy(""); }
  }

  async function logout() {
    try { await call("/api/proaccount/session", "DELETE"); router.refresh(); } catch (e) { fail(e); }
  }

  const term = search.trim().toLowerCase();
  const shown = (users ?? []).filter((u) => `${u.email} ${u.name}`.toLowerCase().includes(term));

  return (
    <main className="pa">
      <header className="pa-head">
        <div>
          <h1>Abbonamenti</h1>
          {users && <p className="muted">{users.length} iscritti · {users.filter((u) => u.pro).length} Pro</p>}
        </div>
        <button className="btn btn-quiet" type="button" onClick={logout}>Esci</button>
      </header>
      <input className="input" type="search" aria-label="Cerca per email o nome" placeholder="Cerca per email o nome" value={search} onChange={(e) => setSearch(e.target.value)} />
      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}
      {!users && !error && <p className="muted">Carico gli iscritti…</p>}
      {users && !shown.length && <p className="muted">Nessun iscritto trovato.</p>}
      <ul className="pa-list">
        {shown.map((user) => (
          <li key={user.id} className="pa-user">
            <div className="pa-who">
              <strong>{user.email}</strong>
              <span className="muted">{user.name && `${user.name} · `}Iscritto il {day(user.createdAt)}{user.lastSignInAt && ` · ultimo accesso ${day(user.lastSignInAt)}`}</span>
            </div>
            <span className={`pa-plan ${user.pro ? "on" : ""}`}>{planText(user)}</span>
            {user.owner ? <span className="muted pa-owner">Il tuo account</span> : (
              <div className="pa-actions">
                <select className="input" aria-label={`Dai Pro a ${user.email}`} value="" disabled={busy !== ""}
                  onChange={(e) => void change(user, e.target.value as "month" | "year" | "forever")}>
                  <option value="" disabled>{busy === user.id ? "Attendi…" : user.grant ? "Cambia durata" : "Dai Pro"}</option>
                  <option value="month">Per 1 mese da oggi</option>
                  <option value="year">Per 1 anno da oggi</option>
                  <option value="forever">Per sempre</option>
                </select>
                {user.grant && <button className="btn btn-danger" type="button" disabled={busy !== ""} onClick={() => void change(user, null)}>Togli Pro</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
