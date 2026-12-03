"use client";
import { useEffect, useState } from "react";
import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

/** Utente della sessione corrente. `ready` è false finché Supabase non ha risposto. */
export function useSessionUser() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    let unsubscribe = () => {};
    const done = (next: User | null) => {
      if (!alive) return;
      setUser(next);
      setReady(true);
    };
    try {
      const supabase = createClient();
      supabase.auth.getUser()
        .then((res: { data: { user: User | null } }) => done(res.data.user ?? null))
        .catch(() => done(null));
      const { data } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
        if (alive) setUser(session?.user ?? null);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch (e) {
      console.error("[session] client Supabase:", e);
      queueMicrotask(() => done(null));
    }
    return () => { alive = false; unsubscribe(); };
  }, []);

  return { user, ready };
}
