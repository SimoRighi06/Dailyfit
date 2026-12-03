"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_AVATAR_CONFIG, sanitizeAvatarConfig, type AvatarConfig } from "@/lib/avatar-config";

export type AvatarState = {
  modelUrl: string;
  hasCustomModel: boolean;
  config: AvatarConfig;
  /** false finché l'utente non ha mai salvato nulla (serve per l'onboarding). */
  configured: boolean;
};

const FALLBACK: AvatarState = { modelUrl: "/model.glb", hasCustomModel: false, config: DEFAULT_AVATAR_CONFIG, configured: false };

/** Carica l'avatar dell'utente e offre azioni di salvataggio. Da non loggato resta il modello predefinito. */
export function useAvatar() {
  const [avatar, setAvatar] = useState<AvatarState>(FALLBACK);
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/avatar", { cache: "no-store" });
      if (res.status === 401) { setSignedOut(true); return; }
      const p = await res.json().catch(() => null);
      if (res.ok && p?.avatar) setAvatar({ ...p.avatar, config: sanitizeAvatarConfig(p.avatar.config) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [load]);

  const signedOutRef = useRef(false);
  useEffect(() => { signedOutRef.current = signedOut; }, [signedOut]);

  /** Aggiorna subito l'anteprima e salva sul server dopo una breve pausa (utile per gli slider). */
  const updateConfig = useCallback((patch: Partial<AvatarConfig>) => {
    setError("");
    setAvatar((a) => {
      const config = sanitizeAvatarConfig({ ...a.config, ...patch });
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(async () => {
        if (signedOutRef.current) return;
        setSaving(true);
        try {
          const res = await fetch("/api/avatar", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ config }) });
          if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Salvataggio non riuscito.");
          setAvatar((cur) => ({ ...cur, configured: true }));
        } catch (e) {
          setError(e instanceof Error ? e.message : "Salvataggio non riuscito.");
        } finally {
          setSaving(false);
        }
      }, 500);
      return { ...a, config };
    });
  }, []);

  const uploadModel = useCallback(async (file: File) => {
    setSaving(true);
    setError("");
    try {
      const form = new FormData();
      form.append("model", file);
      const res = await fetch("/api/avatar", { method: "POST", body: form });
      const p = await res.json().catch(() => null);
      if (!res.ok) throw new Error(p?.error ?? "Caricamento non riuscito.");
      setAvatar({ ...p.avatar, config: sanitizeAvatarConfig(p.avatar.config) });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Caricamento non riuscito.");
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const removeModel = useCallback(async () => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/avatar", { method: "DELETE" });
      const p = await res.json().catch(() => null);
      if (!res.ok) throw new Error(p?.error ?? "Operazione non riuscita.");
      setAvatar({ ...p.avatar, config: sanitizeAvatarConfig(p.avatar.config) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operazione non riuscita.");
    } finally {
      setSaving(false);
    }
  }, []);

  return { avatar, loading, signedOut, saving, error, updateConfig, uploadModel, removeModel };
}
