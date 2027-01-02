// Logica del viaggio: funzioni pure, senza DOM né rete.
import { addDaysIso } from '../italianCalendar.js';

export const DEFAULT_GROUPS = [
  { id: 'solo', name: 'Solo', adults: 1, childrenAges: [] },
  { id: 'coppia', name: 'Coppia', adults: 2, childrenAges: [] },
  { id: 'famiglia', name: 'Famiglia', adults: 2, childrenAges: [6] }
];

export const STALE_MS = 24 * 60 * 60 * 1000;
const MAX_HISTORY = 60;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function newId() {
  return crypto.randomUUID();
}

export function todayIso(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

export function normalizeGroup(g = {}) {
  return {
    id: String(g.id || newId()),
    name: String(g.name || 'Gruppo').slice(0, 40),
    adults: clamp(Math.round(Number(g.adults)) || 1, 1, 9),
    childrenAges: (Array.isArray(g.childrenAges) ? g.childrenAges : [])
      .slice(0, 6)
      .map((a) => clamp(Math.round(Number(a)) || 0, 0, 17))
  };
}

export const headcount = (group) => group.adults + group.childrenAges.length;

export function createTrip({ id = newId(), origin, destination, dep, ret, flex = 0, group }) {
  const now = Date.now();
  return {
    v: 2,
    id,
    createdAt: now,
    updatedAt: now,
    origin,
    destination,
    dep,
    ret,
    center: dep, // data attorno a cui si confrontano le partenze
    flex,
    group: normalizeGroup(group),
    cabin: 'ECONOMY',
    directOnly: false,
    rooms: null, // null = calcolate dal gruppo
    budget: null,
    flight: null,
    hotel: null,
    scan: null,
    items: [],
    watch: false // controllo giornaliero sul server
  };
}

export const nights = (trip) => daysBetween(trip.dep, trip.ret);
export const roomsFor = (trip) => trip.rooms || Math.ceil(trip.group.adults / 2);

// Le "firme" dicono per quali parametri vale un prezzo: se cambiano, il prezzo non conta più.
const who = (t) => `${t.group.adults}+${t.group.childrenAges.join(',')}`;
export const flightSig = (t, dep = t.dep) =>
  [t.origin.iata, t.destination.iata, dep, addDaysIso(dep, nights(t)), who(t), t.cabin].join('|');
export const hotelSig = (t) => [t.destination.iata, t.dep, t.ret, who(t), roomsFor(t)].join('|');
export const scanSig = (t) => [t.origin.iata, t.destination.iata, nights(t), who(t), t.cabin].join('|');
export const sigOf = (t, kind) => (kind === 'flight' ? flightSig(t) : hotelSig(t));

export function currentQuote(trip, kind) {
  const q = trip[kind];
  return q && (q.booked || q.sig === sigOf(trip, kind)) ? q : null;
}

export function setDates(trip, { dep, ret, flex = trip.flex, center = dep }) {
  const n = daysBetween(dep, ret);
  return {
    ...trip,
    dep,
    ret,
    flex,
    center,
    items: trip.items.map((i) => (i.day !== null && i.day > n ? { ...i, day: null } : i))
  };
}

// Sposta la partenza dentro la finestra flessibile mantenendo la durata
export const shiftDeparture = (trip, dep) =>
  setDates(trip, { dep, ret: addDaysIso(dep, nights(trip)), center: trip.center });

export function candidateDates(trip, today = todayIso()) {
  const out = [];
  for (let d = -trip.flex; d <= trip.flex; d++) {
    const iso = addDaysIso(trip.center, d);
    if (iso >= today) out.push(iso);
  }
  return out;
}

export const scanRows = (trip) => (trip.scan?.sig === scanSig(trip) ? trip.scan.rows : {});

const isDirect = (f) => f.outbound?.stops === 0 && (!f.inbound || f.inbound.stops === 0);
const cheapest = (list) => list.reduce((m, x) => (!m || x.price < m.price ? x : m), null);

export function withScanRow(trip, dep, items, at = Date.now()) {
  return {
    ...trip,
    scan: {
      sig: scanSig(trip),
      rows: {
        ...scanRows(trip),
        [dep]: {
          price: cheapest(items)?.price ?? null,
          direct: cheapest(items.filter(isDirect))?.price ?? null,
          at
        }
      }
    }
  };
}

export const rowPrice = (trip, row) => (row ? (trip.directOnly ? row.direct : row.price) : null);

export const itemKey = (kind, item) =>
  kind === 'flight'
    ? [item.flightNumber, item.outbound?.departureTime, item.inbound?.departureTime].join('|')
    : String(item.id || item.name);

export const eligible = (trip, kind, items) =>
  kind === 'flight' && trip.directOnly ? items.filter(isDirect) : items;

const addPoint = (history, price, at) => [...history, { at, price }].slice(-MAX_HISTORY);

// Applica i risultati di una ricerca: segue il più economico, oppure l'opzione scelta dall'utente.
export function applyResults(trip, kind, items, at = Date.now()) {
  const prev = trip[kind];
  if (prev?.booked) return trip;
  const sig = sigOf(trip, kind);
  const live = prev && prev.sig === sig ? prev : null;

  if (live?.mode === 'pin' && live.item) {
    const match = items.find((i) => itemKey(kind, i) === itemKey(kind, live.item));
    const next = match
      ? { ...live, item: match, missing: false, checkedAt: at, history: addPoint(live.history, match.price, at) }
      : { ...live, missing: true, checkedAt: at };
    return { ...trip, [kind]: next };
  }

  const best = cheapest(eligible(trip, kind, items));
  const history = live?.history || [];
  return {
    ...trip,
    [kind]: {
      sig,
      mode: 'auto',
      item: best,
      booked: false,
      missing: false,
      checkedAt: at,
      history: best ? addPoint(history, best.price, at) : history
    }
  };
}

// Rilevazioni fatte dal server mentre l'app era chiusa, dalla più vecchia alla più recente
export function applyChecks(trip, checks) {
  let t = trip;
  for (const c of [...checks].sort((a, b) => a.at - b.at)) {
    const q = t[c.kind];
    if (c.sig !== sigOf(t, c.kind) || q?.booked || (q?.sig === c.sig && q.checkedAt >= c.at)) continue;
    t = applyResults(t, c.kind, c.items, c.at);
    if (c.kind === 'flight') t = withScanRow(t, t.dep, c.items, c.at);
  }
  return t;
}

export function pinItem(trip, kind, item, at = Date.now()) {
  return {
    ...trip,
    [kind]: {
      sig: sigOf(trip, kind),
      mode: 'pin',
      item,
      booked: false,
      missing: false,
      checkedAt: at,
      history: [{ at, price: item.price }]
    }
  };
}

export function bookItem(trip, kind, price, at = Date.now()) {
  const q = currentQuote(trip, kind);
  return {
    ...trip,
    [kind]: {
      sig: sigOf(trip, kind),
      mode: 'pin',
      missing: false,
      checkedAt: at,
      history: q?.history || [],
      item: { ...(q?.item || { manual: true }), price },
      booked: true
    }
  };
}

export function costs(trip) {
  const people = headcount(trip.group);
  const price = (kind) => currentQuote(trip, kind)?.item?.price ?? null;
  const flight = price('flight');
  const hotel = price('hotel');
  const extras = trip.items.reduce((sum, i) => sum + itemTotal(trip, i), 0);
  const total = (flight || 0) + (hotel || 0) + extras;
  return { flight, hotel, extras, total, perPerson: total / people, complete: flight !== null && hotel !== null };
}

export const itemTotal = (trip, item) =>
  (Number(item.price) || 0) * (item.per === 'person' ? headcount(trip.group) : 1);

export function trend(quote) {
  const h = quote?.history || [];
  if (h.length < 2) return null;
  return { delta: h[h.length - 1].price - h[0].price, since: h[0].at, min: Math.min(...h.map((p) => p.price)), count: h.length };
}

export function needsRefresh(trip, kind, now = Date.now()) {
  const q = currentQuote(trip, kind);
  if (q?.booked) return false;
  return !q || now - q.checkedAt > STALE_MS;
}

// ---------- Cloud (tabella "trips" già esistente: il viaggio completo sta in days_json) ----------
export function toRow(trip, userId, jobs = null) {
  return {
    id: trip.id,
    user_id: userId,
    title: trip.destination.city,
    origin: trip.origin.iata,
    destination: trip.destination.iata,
    departure_date: trip.dep,
    return_date: trip.ret,
    flight_json: trip.flight?.item || null,
    hotel_json: trip.hotel?.item || null,
    days_json: { ...trip, jobs }
  };
}

const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

export function isValidTrip(t) {
  return Boolean(
    t && t.v === 2 && t.id && t.origin?.iata && t.destination?.iata &&
    isIso(t.dep) && isIso(t.ret) && t.ret > t.dep && t.group?.adults && Array.isArray(t.group.childrenAges) && Array.isArray(t.items)
  );
}

// Converte anche i viaggi salvati dalle versioni precedenti. null = non interpretabile (non viene toccato).
export function fromRow(row, findPlace) {
  const saved = row.days_json;
  if (saved && !Array.isArray(saved)) {
    const { jobs: _jobs, ...rest } = saved;
    const trip = { ...rest, id: row.id };
    return isValidTrip(trip) ? trip : null;
  }
  const flight = row.flight_json;
  const destination = findPlace(row.destination || flight?.outbound?.destination);
  if (!destination) return null;
  const origin = findPlace(row.origin || flight?.outbound?.origin) || findPlace('ROM');
  const dep = isIso(row.departure_date) ? row.departure_date : addDaysIso(todayIso(), 30);
  const ret = isIso(row.return_date) && row.return_date > dep ? row.return_date : addDaysIso(dep, 4);
  let trip = createTrip({ id: row.id, origin, destination, dep, ret, group: DEFAULT_GROUPS[0] });
  trip.updatedAt = Date.parse(row.updated_at) || 0;
  const n = nights(trip);
  trip.items = (Array.isArray(saved) ? saved : []).flatMap((day, idx) =>
    (Array.isArray(day?.items) ? day.items : [])
      .filter((i) => i?.title)
      .map((i) => ({ id: newId(), title: String(i.title), price: Number(i.price) || 0, per: 'person', day: idx <= n ? idx : null }))
  );
  if (flight?.price > 0 && flight.outbound) trip = pinItem(trip, 'flight', flight);
  const hotel = row.hotel_json;
  if (hotel?.totalPrice > 0) trip = pinItem(trip, 'hotel', { ...hotel, price: hotel.totalPrice });
  return trip;
}
