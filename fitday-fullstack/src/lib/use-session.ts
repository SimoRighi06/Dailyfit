"use client";
import { useEffect, useState } from "react";
import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

type SessionState = { user: User | null; ready: boolean };

// Stato condiviso da tutte le pagine: la sessione viene verificata con Supabase una sola volta
// per caricamento dell'app (non a ogni cambio pagina) e poi aggiornata dagli eventi di auth.
let state: SessionState = { user: null, ready: false };
let started = false;
const listeners = new Set<(next: SessionState) => void>();

function publish(next: SessionState) {
  state = next;
  listeners.forEach((listener) => listener(state));
}

function start() {
  if (started) return;
  started = true;
  try {
    const supabase = createClient();
    supabase.auth.getUser()
      .then((res: { data: { user: User | null } }) => publish({ user: res.data.user ?? null, ready: true }))
      .catch(() => publish({ user: null, ready: true }));
    supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      // Prima della verifica iniziale si aspetta getUser(), che controlla il token con il server.
      if (state.ready) publish({ user: session?.user ?? null, ready: true });
    });
  } catch (e) {
    console.error("[session] client Supabase:", e);
    queueMicrotask(() => publish({ user: null, ready: true }));
  }
}

/** Utente della sessione corrente. `ready` è false finché Supabase non ha risposto. */
export function useSessionUser() {
  // Primo render sempre "non pronto", come lato server: niente differenze di idratazione.
  const [snapshot, setSnapshot] = useState<SessionState>({ user: null, ready: false });

  useEffect(() => {
    listeners.add(setSnapshot);
    start();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (state.ready) setSnapshot(state);
    return () => { listeners.delete(setSnapshot); };
  }, []);

  return snapshot;
}
