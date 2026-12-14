"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/**
 * Tema chiaro/scuro.
 * La scelta resta nel browser (localStorage). Se l'utente non ha mai scelto, si segue il sistema.
 * Il tema è l'attributo data-theme su <html>: lo imposta già lo script in <head> (vedi THEME_SCRIPT),
 * così la pagina non "lampeggia" chiara prima di diventare scura.
 */
export type Theme = "light" | "dark";

const STORAGE_KEY = "fitday-theme";

export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}})();`;

function read(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // storage non disponibile (es. navigazione privata): il tema vale solo per questa visita
  }
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => "light");
}

export function ThemeToggle() {
  const theme = useTheme();
  const { t } = useI18n();
  const dark = theme === "dark";
  const label = dark ? t("common.themeLight") : t("common.themeDark");
  return (
    <button
      type="button"
      className="btn btn-quiet theme-toggle"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={label}
      title={label}
    >
      {dark ? <Sun size={14} /> : <Moon size={14} />}
    </button>
  );
}
