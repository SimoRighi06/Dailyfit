"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Cloud, CloudFog, CloudRain, LocateFixed, MapPin, Snowflake, Sun } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { safeJson } from "@/lib/garment-utils";
import { weatherText, type City, type WeatherDay } from "@/lib/weather";

const ICONS = { sun: Sun, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: Snowflake } as const;
const LOCATED_AT = "fitday-located-at";
const RELOCATE_MS = 30 * 60_000; // chi segue la posizione la aggiorna al massimo ogni mezz'ora

function currentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error("geolocalizzazione assente")); return; }
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 10_000, maximumAge: RELOCATE_MS });
  });
}

const locatedRecently = () => { try { return Date.now() - Number(localStorage.getItem(LOCATED_AT) ?? 0) < RELOCATE_MS; } catch { return false; } };
const markLocated = () => { try { localStorage.setItem(LOCATED_AT, String(Date.now())); } catch { /* memoria del browser bloccata: si riproverà */ } };

async function putCity(body: unknown): Promise<City | null> {
  const response = await fetch("/api/weather/city", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => null);
  const payload = response?.ok ? (await safeJson(response)) as { city?: City } | null : null;
  return payload?.city ?? null;
}

type State = { configured: boolean; city: City | null; weather: WeatherDay | null };

/** Meteo di oggi nella città scelta. Senza WEATHER_API_KEY sul server non mostra nulla. */
export function WeatherCard({ date, onCityChange }: { date: string; onCityChange: () => void }) {
  const { t, language } = useI18n();
  const [state, setState] = useState<State | null>(null);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [cities, setCities] = useState<City[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const changed = useRef(onCityChange);
  useEffect(() => { changed.current = onCityChange; }, [onCityChange]);

  const load = useCallback(async () => {
    const response = await fetch(`/api/weather?date=${date}`, { cache: "no-store" }).catch(() => null);
    const next = response?.ok ? (await safeJson(response)) as State | null : null;
    if (next) setState(next);
    return next;
  }, [date]);

  // Chi ha scelto "usa la mia posizione" vede sempre il meteo di dove si trova, senza premere di nuovo.
  useEffect(() => {
    let active = true;
    void (async () => {
      const current = await load();
      if (!active || !current?.city?.auto || locatedRecently()) return;
      const position = await currentPosition().catch(() => null); // permesso tolto o GPS spento: resta l'ultimo luogo
      if (!active || !position) return;
      const city = await putCity({ lat: position.coords.latitude, lon: position.coords.longitude });
      if (!city) return;
      markLocated();
      if (!active || city.q === current.city.q) return;
      await load();
      changed.current();
    })();
    return () => { active = false; };
  }, [load]);

  async function finish(city: City | null) {
    if (!city) { setError(t("weather.saveError")); return; }
    setEditing(false); setCities(null); setQuery("");
    await load();
    changed.current();
  }

  async function locate() {
    setBusy(true); setError("");
    try {
      const { coords } = await currentPosition();
      const city = await putCity({ lat: coords.latitude, lon: coords.longitude });
      if (city) markLocated();
      await finish(city);
    } catch (reason) {
      const denied = typeof reason === "object" && reason !== null && "code" in reason && reason.code === 1;
      setError(t(denied ? "weather.denied" : "weather.locateError"));
    }
    setBusy(false);
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setCities(null);
    const response = await fetch(`/api/weather/city?q=${encodeURIComponent(query.trim())}`, { cache: "no-store" }).catch(() => null);
    const payload = response?.ok ? (await safeJson(response)) as { cities?: City[] } | null : null;
    if (payload?.cities) setCities(payload.cities);
    else setError(t("weather.searchError"));
    setBusy(false);
  }

  async function choose(city: City) {
    setBusy(true); setError("");
    await finish(await putCity(city));
    setBusy(false);
  }

  if (!state?.configured) return null;
  const { city, weather } = state;
  const Icon = weather ? ICONS[weather.sky] : MapPin;

  return (
    <div className="weather-card">
      {city && !editing ? (
        <div className="weather-now">
          <Icon size={26} aria-hidden="true" />
          <div>
            <strong>{city.name}{weather && ` · ${weather.min}° / ${weather.max}°`}</strong>
            <span>{weather
              ? `${weatherText(weather, language)} · ${t("weather.feels", { value: weather.feels })}`
              : t("weather.unavailable")}</span>
          </div>
        </div>
      ) : (
        <form onSubmit={search}>
          <p className="weather-lead">{t("weather.lead")}</p>
          <button type="button" className="btn btn-primary weather-locate" disabled={busy} onClick={() => void locate()}>
            <LocateFixed size={14} aria-hidden="true" /> {busy ? t("weather.locating") : t("weather.useLocation")}
          </button>
          <label htmlFor="weather-city">{t("weather.cityLabel")}</label>
          <div className="weather-search">
            <input className="input" id="weather-city" value={query} minLength={2} maxLength={80} required autoComplete="address-level2"
              placeholder={t("weather.cityPlaceholder")} onChange={(e) => setQuery(e.target.value)} />
            <button className="btn btn-quiet" type="submit" disabled={busy}>{busy ? "…" : t("weather.search")}</button>
          </div>
          {cities && !cities.length && <p role="status">{t("weather.noCity")}</p>}
          {cities && cities.length > 0 && (
            <ul>
              {cities.map((c) => (
                <li key={c.q}><button type="button" disabled={busy} onClick={() => void choose(c)}>
                  {c.name}<span>{[c.region, c.country].filter(Boolean).join(", ")}</span>
                </button></li>
              ))}
            </ul>
          )}
          {city && <button type="button" className="link-button small" onClick={() => { setEditing(false); setCities(null); setError(""); }}>{t("common.cancel")}</button>}
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="weather-foot">
        {city && !editing && <button type="button" className="link-button small" onClick={() => setEditing(true)}>{t("weather.change")}</button>}
        <a href="https://www.weatherapi.com/" target="_blank" rel="noreferrer">Powered by WeatherAPI.com</a>
      </div>
    </div>
  );
}
