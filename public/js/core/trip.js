// Logica del viaggio: funzioni pure, senza DOM né rete.
import { addDaysIso } from '../italianCalendar.js';

export const DEFAULT_GROUPS = [
  { id: 'solo', name: 'Solo', adults: 1, childrenAges: [] },
  { id: 'coppia', name: 'Coppia', adults: 2, childrenAges: [] },
  { id: 'famiglia', name: 'Famiglia', adults: 2, childrenAges: [6] }
];

// Filtri sui voli: scali e durata valgono per ciascuna tratta, la notte per andata e ritorno separate
export const NO_FILTERS = { stops: null, hours: null, nightOut: null, nightBack: null };

export const STALE_MS = 24 * 60 * 60 * 1000;
const MAX_HISTORY = 180;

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
    filters: NO_FILTERS,
    route: null, // tappe, per i viaggi in più città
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

// ---------- Tappe ----------
// route = { returnFirst, stops: [{ city, country, query, gate: { iata, city } | null, nights, leg }] }
// leg = come si arriva dalla tappa precedente: { from, mode: 'train' | 'bus' | 'car' | 'flight', price, flight }
// "destination" resta sempre l'aeroporto di arrivo del volo di andata.
export function fitNights(stops, total) {
  const out = stops.map((s) => ({ ...s, nights: Math.max(1, s.nights || Math.round(total / stops.length)) }));
  let diff = Math.max(total, out.length) - out.reduce((n, s) => n + s.nights, 0);
  while (diff) {
    const pick = diff > 0
      ? out.reduce((a, b) => (b.nights < a.nights ? b : a))
      : out.reduce((a, b) => (b.nights >= a.nights ? b : a));
    pick.nights += Math.sign(diff);
    diff -= Math.sign(diff);
  }
  return out;
}
// Aggiunge o toglie una notte a una tappa prendendola da quella vicina: le date del viaggio non cambiano.
// Restituisce null se non c'è una notte da spostare.
export function moveNight(stops, i, by) {
  const near = [...stops.keys()].filter((n) => n !== i).sort((a, b) => (a < i) - (b < i) || Math.abs(a - i) - Math.abs(b - i));
  const other = by > 0 ? near.find((n) => stops[n].nights > 1) : near[0];
  if (other === undefined || stops[i].nights + by < 1) return null;
  return stops.map((s, n) => (n === i ? { ...s, nights: s.nights + by } : n === other ? { ...s, nights: s.nights - by } : s));
}
export const stopsOf = (t) => (t.route ? fitNights(t.route.stops, nights(t)) : [{ ...t.destination, nights: nights(t) }]);
// Le copie di un viaggio si distinguono dal numero di versione
export const tripName = (t) => (t.variant ? `${baseName(t)} (versione ${t.variant})` : baseName(t));
export function copyTrip(trip, all, now = Date.now()) {
  const versions = all.filter((t) => baseName(t) === baseName(trip)).map((t) => t.variant || 1);
  // Il controllo giornaliero e il link condiviso non si copiano: restano sull'originale
  const { shareToken: _link, ...rest } = structuredClone(trip);
  return { ...rest, id: newId(), createdAt: now, updatedAt: now, watch: false, variant: versions.length ? Math.max(...versions) + 1 : undefined };
}
// Tutte le versioni dello stesso viaggio, dalla prima
export const versionsOf = (trip, all) =>
  all.filter((t) => baseName(t) === baseName(trip)).sort((a, b) => (a.variant || 1) - (b.variant || 1));
function baseName(t) {
  if (!t.route) return t.destination.city;
  const { stops } = t.route;
  if (stops.length === 1) return stops[0].city;
  const names = [...new Set(stops.map((s) => s.country))];
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : names[0];
}
// Lo spostamento verso la tappa i, se vale ancora (stessa città di partenza)
export function legTo(t, i) {
  const stops = stopsOf(t);
  const leg = i > 0 && stops[i]?.leg;
  return leg && leg.from === stops[i - 1].query ? leg : null;
}
export function setLeg(t, i, leg) {
  const stops = stopsOf(t);
  return { ...t, route: { ...t.route, stops: stops.map((s, n) => (n === i ? { ...s, leg: leg && { ...leg, from: stops[i - 1].query } } : s)) } };
}
export const minNights = (t) => t.route?.stops.length || 1;

const gates = (route) => route.stops.map((s) => s.gate).filter(Boolean);
export const returnFrom = (t) => (t.route && !t.route.returnFirst && gates(t.route).at(-1)) || t.destination;
export const isOpenJaw = (t) => returnFrom(t).iata !== t.destination.iata;

// Gli alberghi: "hotel" è la prima tappa, poi "hotel1", "hotel2"…
export const stopIndex = (kind) => Number(kind.slice(5)) || 0;
export const hotelKind = (i) => (i ? `hotel${i}` : 'hotel');
export const hotelKinds = (t) => stopsOf(t).map((_, i) => hotelKind(i));
export const kindsOf = (t) => ['flight', ...hotelKinds(t)];
// Giorni passati in volo: l'albergo serve solo dall'arrivo (almeno una notte resta sempre)
export function lateDays(t) {
  const out = currentQuote(t, 'flight')?.item?.outbound;
  if (!out) return 0;
  const late = out.departureDate && out.arrivalDate ? daysBetween(out.departureDate, out.arrivalDate) : Number(Boolean(out.nextDay));
  return clamp(late, 0, stopsOf(t)[0].nights - 1);
}
export function stay(t, kind) {
  const stops = stopsOf(t);
  const i = stopIndex(kind);
  const start = addDaysIso(t.dep, stops.slice(0, i).reduce((n, s) => n + s.nights, 0));
  return { stop: stops[i], checkIn: i ? start : addDaysIso(start, lateDays(t)), checkOut: addDaysIso(start, stops[i].nights) };
}

const sameCity = (a, b) => (a.query || a.city) === (b.query || b.city);
// Cambia le tappe: la durata segue le notti, gli alberghi restano legati alla loro città
export function setRoute(trip, route, mainGate) {
  const old = stopsOf(trip);
  const moved = {};
  for (const k of [...hotelKinds(trip), ...route.stops.map((_, i) => hotelKind(i))]) moved[k] = null;
  route.stops.forEach((s, i) => {
    const from = old.findIndex((o) => sameCity(o, s) || (!trip.route && o.city === s.city));
    if (from >= 0) moved[hotelKind(i)] = trip[hotelKind(from)] || null;
  });
  const next = { ...trip, ...moved, route, destination: gates(route)[0] || mainGate };
  return setDates(next, { dep: trip.dep, ret: addDaysIso(trip.dep, route.stops.reduce((n, s) => n + s.nights, 0)), center: trip.center });
}
// Torna a una meta sola
export function setDestination(trip, destination) {
  const clear = Object.fromEntries(hotelKinds(trip).map((k) => [k, null]));
  return { ...trip, ...clear, route: null, destination };
}

export const roomsFor = (trip) => trip.rooms || Math.ceil(trip.group.adults / 2);

// Le "firme" dicono per quali parametri vale un prezzo: se cambiano, il prezzo non conta più.
const who = (t) => `${t.group.adults}+${t.group.childrenAges.join(',')}`;
const back = (t) => (isOpenJaw(t) ? [returnFrom(t).iata] : []);
export const flightSig = (t, dep = t.dep) =>
  [t.origin.iata, t.destination.iata, dep, addDaysIso(dep, nights(t)), who(t), t.cabin, ...back(t)].join('|');
export function hotelSig(t, kind = 'hotel') {
  const { stop, checkIn, checkOut } = stay(t, kind);
  return [stop.query || stop.iata, checkIn, checkOut, who(t), roomsFor(t)].join('|');
}
export const scanSig = (t) => ['v2', t.origin.iata, t.destination.iata, nights(t), who(t), t.cabin, ...back(t)].join('|');
export const sigOf = (t, kind) => (kind === 'flight' ? flightSig(t) : hotelSig(t, kind));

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
    route: trip.route ? { ...trip.route, stops: fitNights(trip.route.stops, n) } : null,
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

// Vola di notte: il fornitore lo calcola sui singoli voli; per i dati più vecchi si guarda l'orario
export const isNight = (leg) => leg.overnight ?? Boolean(leg.nextDay || leg.departureTime < '05:00');

// Ciò che serve ai filtri, in forma compatta: [prezzo, scali, minuti, notte andata, notte ritorno]
function summary(f) {
  const legs = [f.outbound, f.inbound].filter(Boolean);
  const unknown = legs.some((l) => !l.durationMinutes);
  return [
    f.price,
    Math.max(...legs.map((l) => l.stops || 0)),
    unknown ? null : Math.max(...legs.map((l) => l.durationMinutes)),
    Number(isNight(f.outbound)),
    f.inbound ? Number(isNight(f.inbound)) : null
  ];
}
export const filtersOf = (t) => t.filters || { ...NO_FILTERS, stops: t.directOnly ? 0 : null };
export const hasFilters = (t) => Object.values(filtersOf(t)).some((v) => v !== null);
const passes = (f, [, stops, minutes, out, back]) =>
  (f.stops === null || stops <= f.stops) &&
  (f.hours === null || (minutes !== null && minutes <= f.hours * 60)) &&
  (f.nightOut === null || out === Number(f.nightOut)) &&
  (f.nightBack === null || back === null || back === Number(f.nightBack));

// Solo le offerte che possono essere le più economiche con qualche combinazione di filtri
function shortlist(items) {
  const out = [];
  const mins = (x) => x[2] ?? Infinity;
  for (const s of items.map(summary).sort((a, b) => a[0] - b[0] || a[1] - b[1] || mins(a) - mins(b))) {
    if (!out.some((o) => o[1] <= s[1] && mins(o) <= mins(s) && o[3] === s[3] && o[4] === s[4])) out.push(s);
  }
  return out;
}

const cheapest = (list) => list.reduce((m, x) => (!m || x.price < m.price ? x : m), null);

export function withScanRow(trip, dep, items, at = Date.now()) {
  return {
    ...trip,
    scan: {
      sig: scanSig(trip),
      rows: {
        ...scanRows(trip),
        [dep]: {
          offers: shortlist(items),
          at
        }
      }
    }
  };
}

export const HOURS = [2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 30];
// Il volo più economico è molto lungo? Il limite di ore che lo accorcia di almeno un quarto con la minima spesa in più
export function shorterFlight(trip) {
  const q = currentQuote(trip, 'flight');
  const row = scanRows(trip)[trip.dep];
  if (!row || !q?.item || q.booked || q.mode !== 'auto') return null;
  const [price, , now] = summary(q.item);
  if (!now || now < 12 * 60) return null;
  let best = null;
  for (const hours of HOURS) {
    if (hours * 60 > now * 0.75) break;
    const offer = row.offers.find((o) => passes({ ...filtersOf(trip), hours }, o));
    const extra = offer && offer[0] - price;
    if (extra > 0 && (!best || extra < best.extra)) best = { hours, extra, now };
  }
  return best;
}

export const rowPrice = (trip, row) => row?.offers.find((o) => passes(filtersOf(trip), o))?.[0] ?? null;

export const itemKey = (kind, item) =>
  kind === 'flight'
    ? [item.flightNumber, item.outbound?.departureTime, item.inbound?.departureTime].join('|')
    : String(item.id || item.name);

// Filtri sugli alberghi: valgono per tutte le tappe
export const NO_HOTEL_FILTERS = { stars: null, rating: null, breakfast: null, refund: null };
export const hotelFiltersOf = (t) => ({ ...NO_HOTEL_FILTERS, ...t.hotelFilters });
export const hasHotelFilters = (t) => Object.values(hotelFiltersOf(t)).some((v) => v !== null);
export const passesHotel = (f, h) =>
  (f.stars === null || (h.stars || 0) >= f.stars) &&
  (f.rating === null || (h.rating || 0) >= f.rating) &&
  (!f.breakfast || Boolean(h.breakfastIncluded)) &&
  (!f.refund || Boolean(h.freeCancellation));

export function eligible(trip, kind, items) {
  if (kind === 'flight') return hasFilters(trip) ? items.filter((i) => passes(filtersOf(trip), summary(i))) : items;
  return hasHotelFilters(trip) ? items.filter((i) => passesHotel(hotelFiltersOf(trip), i)) : items;
}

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

  // Cambiano le notti ma l'albergo scelto c'è ancora: la scelta resta, con il prezzo nuovo
  const kept = kind !== 'flight' && !live && prev?.mode === 'pin' && prev.item && items.find((i) => itemKey(kind, i) === itemKey(kind, prev.item));
  if (kept) return pinItem(trip, kind, kept, at);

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
    if (!kindsOf(t).includes(c.kind) || c.sig !== sigOf(t, c.kind) || q?.booked || (q?.sig === c.sig && q.checkedAt >= c.at)) continue;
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
  const hotels = hotelKinds(trip).map(price);
  const hotel = hotels.every((p) => p === null) ? null : hotels.reduce((n, p) => n + (p || 0), 0);
  const transfers = stopsOf(trip).reduce((n, _, i) => n + (legTo(trip, i)?.price || 0), 0);
  const extras = trip.items.reduce((sum, i) => sum + itemTotal(trip, i), 0);
  const total = (flight || 0) + (hotel || 0) + transfers + extras;
  return { flight, hotel, transfers, extras, total, perPerson: total / people, complete: flight !== null && hotels.every((p) => p !== null) };
}

// Dove si ritira e si riconsegna l'auto a noleggio: gli aeroporti scelti a mano, poi quelli del volo
export function carPlan(trip) {
  const flight = currentQuote(trip, 'flight')?.item;
  return {
    pickup: trip.carFrom || flight?.outbound?.destination || trip.destination.iata,
    dropoff: trip.carTo || (isOpenJaw(trip) ? flight?.inbound?.origin || returnFrom(trip).iata : trip.carFrom || flight?.outbound?.destination || trip.destination.iata),
    pickupDate: stay(trip, 'hotel').checkIn,
    dropoffDate: trip.ret
  };
}

// Il budget può essere in tutto o a persona
export function budgetOf(trip) {
  if (!trip.budget) return null;
  const perPerson = trip.budgetPer === 'person';
  return { perPerson, amount: trip.budget, total: trip.budget * (perPerson ? headcount(trip.group) : 1) };
}

// Il totale giorno per giorno, da quando si conoscono i prezzi di volo e hotel
export function totalHistory(trip) {
  const lines = kindsOf(trip).map((k) => currentQuote(trip, k)).map((q) =>
    (q?.item ? (q.history?.length ? q.history : [{ at: 0, price: q.item.price }]).map((p) => ({ day: p.at ? todayIso(new Date(p.at)) : '', price: p.price })) : null));
  if (lines.some((l) => !l)) return [];
  const c = costs(trip);
  const days = [...new Set(lines.flat().map((p) => p.day).filter(Boolean))].sort();
  return days.flatMap((day) => {
    const prices = lines.map((l) => l.findLast((p) => p.day <= day)?.price);
    if (prices.includes(undefined)) return [];
    const [flight, ...hotels] = prices;
    const hotel = hotels.reduce((n, p) => n + p, 0);
    return [{ day, flight, hotel, total: flight + hotel + c.transfers + c.extras }];
  });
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
    title: tripName(trip),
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
