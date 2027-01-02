// Unico punto di contatto con la funzione Supabase "routestack-proxy".
// Restituisce la lista (anche vuota) oppure lancia un errore: mai dati inventati.
const TIMEOUT_MS = 90000;

const price = (v) => (Number(v) > 0 ? Math.round(Number(v)) : null);

const CLEANERS = {
  flights: (f) => (price(f.price) && f.outbound ? { ...f, price: price(f.price) } : null),
  hotels: (h) => (price(h.totalPrice) ? { ...h, price: price(h.totalPrice) } : null),
  activities: (a) => (a.title ? { ...a, price: price(a.price) } : null),
  cars: (c) => (price(c.price) && c.name ? { ...c, price: price(c.price) } : null)
};

export async function search(action, params) {
  const env = window.__VOLORADAR_ENV__ || {};
  const url = (env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const key = (env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) throw new Error('Ricerca prezzi non configurata');

  const res = await fetch(`${url}/functions/v1/routestack-proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify({ action, params }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data?.ok || !Array.isArray(data.items)) throw new Error(data?.error || data?.reason || 'Risposta non valida');
  return data.items.map(CLEANERS[action]).filter(Boolean);
}
