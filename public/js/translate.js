// Titoli delle attività in italiano, con MyMemory (gratuito, limite giornaliero per connessione).
// Le traduzioni restano sul dispositivo; se il servizio non risponde si tiene il testo inglese.
const KEY = 'ourtrip-it';
const MAX_SAVED = 1500;
const MAX_BYTES = 450; // il servizio accetta 500 byte per richiesta
const size = (s) => new TextEncoder().encode(s).length;
const clean = (s) => s.replace(/\s+/g, ' ').trim();

// Divide un testo lungo in righe, e ogni riga in pezzi (frasi, se serve parole) che il servizio accetta
export function pieces(text) {
  const join = (parts) => parts.reduce((out, p) => {
    const last = out.at(-1);
    if (last && size(`${last} ${p}`) <= MAX_BYTES) out[out.length - 1] = `${last} ${p}`;
    else out.push(p);
    return out;
  }, []);
  return String(text).split('\n').map(clean).filter(Boolean).map((line) =>
    join(line.split(/(?<=[.!?])\s+/).flatMap((s) => (size(s) <= MAX_BYTES ? [s] : join(s.split(' '))))));
}

export function createTranslator({ storage = globalThis.localStorage, fetcher = (...a) => fetch(...a), now = () => Date.now() } = {}) {
  let saved = new Map();
  try { saved = new Map(JSON.parse(storage.getItem(KEY)) || []); } catch { /* archivio illeggibile: si riparte */ }
  let pausedUntil = 0;

  const save = () => {
    saved = new Map([...saved].slice(-MAX_SAVED));
    try { storage.setItem(KEY, JSON.stringify([...saved])); } catch { /* spazio finito: vale solo per ora */ }
  };

  async function batch(lines) {
    const query = new URLSearchParams({ q: lines.join('\n'), langpair: 'en|it' });
    const res = await fetcher(`https://api.mymemory.translated.net/get?${query}`, { signal: AbortSignal.timeout(15000) });
    const json = await res.json();
    if (!res.ok || Number(json.responseStatus) !== 200 || json.quotaFinished) throw new Error('Traduzione non disponibile');
    const out = String(json.responseData?.translatedText || '').split('\n').map(clean);
    // Se le righe non tornano non si sa quale traduzione è di quale titolo
    if (out.length !== lines.length) return;
    lines.forEach((line, i) => out[i] && saved.set(line, out[i]));
    save();
  }

  return {
    text: (s) => saved.get(clean(s)) || s,
    // Testi lunghi: null finché non è tradotto tutto
    longText(s) {
      const lines = pieces(s);
      return lines.flat().every((p) => saved.has(p)) ? lines.map((l) => l.map((p) => saved.get(p)).join(' ')).join('\n') : null;
    },
    loadLong(s) { return this.load(pieces(s).flat()); },
    // Traduce ciò che manca, avvisando a ogni gruppo pronto
    async load(texts, onReady = () => {}) {
      const todo = [...new Set(texts.map(clean))].filter((s) => s && !saved.has(s) && size(s) <= MAX_BYTES);
      const groups = [];
      for (const s of todo) {
        const last = groups.at(-1);
        if (last && size([...last, s].join('\n')) <= MAX_BYTES) last.push(s);
        else groups.push([s]);
      }
      for (const g of groups) {
        if (now() < pausedUntil) return;
        try {
          await batch(g);
          onReady();
        } catch {
          pausedUntil = now() + 10 * 60 * 1000;
        }
      }
    }
  };
}
