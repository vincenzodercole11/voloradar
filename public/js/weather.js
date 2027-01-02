// Che tempo ha fatto negli stessi giorni dell'ultimo anno disponibile (Open-Meteo, dati storici).
// Non è una previsione: serve a farsi un'idea del clima quando si scelgono le date.
const API = 'https://archive-api.open-meteo.com/v1/archive';
const KEY = 'ourtrip-weather';
const MAX_SAVED = 80;
const PAUSE_MS = 10 * 60 * 1000;

const iso = (d) => d.toISOString().slice(0, 10);
// Il 29 febbraio non esiste tutti gli anni
const yearBefore = (day) => `${Number(day.slice(0, 4)) - 1}${day.slice(4) === '-02-29' ? '-02-28' : day.slice(4)}`;

// Gli stessi giorni, nell'anno più recente già concluso (i dati arrivano con qualche giorno di ritardo)
export function pastPeriod(from, to, now = new Date()) {
  const last = iso(new Date(now.getTime() - 7 * 86400000));
  let [a, b] = [from, to];
  while (b > last) [a, b] = [yearBefore(a), yearBefore(b)];
  return [a, b];
}

export function summarize(daily) {
  const nums = (list) => (Array.isArray(list) ? list.filter((v) => typeof v === 'number') : []);
  const [max, min, rain] = [nums(daily?.temperature_2m_max), nums(daily?.temperature_2m_min), nums(daily?.precipitation_sum)];
  if (!max.length || !min.length) return null;
  const avg = (list) => Math.round(list.reduce((n, v) => n + v, 0) / list.length);
  return { min: avg(min), max: avg(max), wet: rain.filter((mm) => mm >= 1).length, days: max.length };
}

export function createWeather({ storage = globalThis.localStorage, fetcher = (...a) => fetch(...a), now = () => new Date() } = {}) {
  let saved = {};
  try { saved = JSON.parse(storage.getItem(KEY)) || {}; } catch { /* memoria non leggibile: si riparte da zero */ }
  const running = new Map();
  let pausedUntil = 0;
  const keyOf = (city, from, to) => `${city}|${from}|${to}`;

  return {
    get: (city, from, to) => saved[keyOf(city, from, to)] || null,
    // true se è arrivato un dato nuovo
    load(place, city, from, to) {
      const key = keyOf(city, from, to);
      if (saved[key] || now().getTime() < pausedUntil) return Promise.resolve(false);
      if (running.has(key)) return running.get(key);
      const [start, end] = pastPeriod(from, to, now());
      const params = new URLSearchParams({
        latitude: place.lat.toFixed(2), longitude: place.lon.toFixed(2), start_date: start, end_date: end,
        daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum', timezone: 'auto'
      });
      const job = fetcher(`${API}?${params}`, { signal: AbortSignal.timeout(20000) })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const summary = summarize((await res.json()).daily);
          if (!summary) return false;
          saved = Object.fromEntries([...Object.entries(saved), [key, { ...summary, year: Number(start.slice(0, 4)) }]].slice(-MAX_SAVED));
          try { storage.setItem(KEY, JSON.stringify(saved)); } catch { /* memoria piena: resta valido per questa visita */ }
          return true;
        })
        .catch((err) => {
          // Limite giornaliero o rete assente: inutile insistere subito
          pausedUntil = now().getTime() + PAUSE_MS;
          console.warn('Meteo non disponibile:', err?.message || err);
          return false;
        })
        .finally(() => running.delete(key));
      running.set(key, job);
      return job;
    }
  };
}
