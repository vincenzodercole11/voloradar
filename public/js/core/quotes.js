// Ricerche prezzi: cache, richieste in corso e applicazione dei risultati al viaggio giusto.
import {
  applyResults, budgetOf, candidateDates, carPlan, costs, currentQuote, filtersOf, flightSig, hasHotelFilters, hotelFiltersOf, hotelKind, hotelKinds, isOpenJaw, itemKey, kindsOf, needsRefresh, nights,
  returnFrom, roomsFor, scanRows, scanSig, sigOf, stay, stopsOf, todayIso, tripName, withScanRow
} from './trip.js';
import { searchName } from '../airports.js';
import { addDaysIso } from '../italianCalendar.js';

const CACHE_MS = 30 * 60 * 1000;
const SCAN_PARALLEL = 2; // con più richieste insieme il fornitore rallenta e fallisce

export const flightParams = (trip, dep = trip.dep) => ({
  origin: trip.origin.iata,
  destination: trip.destination.iata,
  departureDate: dep,
  returnDate: addDaysIso(dep, nights(trip)),
  ...(isOpenJaw(trip) ? { returnOrigin: returnFrom(trip).iata } : {}),
  passengers: trip.group.adults,
  children: trip.group.childrenAges.length,
  childrenAges: trip.group.childrenAges,
  cabin: trip.cabin
});

export function hotelParams(trip, kind = 'hotel') {
  const { stop, checkIn, checkOut } = stay(trip, kind);
  return {
    cityName: searchName(stop),
    cityCode: stop.iata || stop.gate?.iata || trip.destination.iata,
    checkIn,
    checkOut,
    guests: trip.group.adults,
    children: trip.group.childrenAges.length,
    childrenAges: trip.group.childrenAges,
    rooms: roomsFor(trip)
  };
}

// Cosa deve cercare il controllo giornaliero sul server (funzione "price-watch")
export function watchJobs(trip) {
  const job = (kind, action, params) => {
    const q = currentQuote(trip, kind);
    if (q?.booked) return null;
    return {
      action, params, sig: sigOf(trip, kind),
      pin: q?.mode === 'pin' ? itemKey(kind, q.item) : null,
      filters: kind === 'flight' ? filtersOf(trip) : hasHotelFilters(trip) ? hotelFiltersOf(trip) : null,
      city: kind === 'flight' ? trip.destination.city : stay(trip, kind).stop.city,
      price: q?.item?.price ?? null, // ultimo prezzo visto nell'app: l'avviso parte da qui
      at: q?.checkedAt ?? null
    };
  };
  const jobs = {
    name: tripName(trip),
    flight: job('flight', 'flights', flightParams(trip)),
    ...Object.fromEntries(hotelKinds(trip).map((k) => [k, job(k, 'hotels', hotelParams(trip, k))]))
  };
  // Per l'avviso "budget superato": il limite e ciò che non cambia (prenotazioni, spostamenti, attività)
  const budget = budgetOf(trip);
  const moving = Object.values(jobs).reduce((n, j) => n + (j?.price || 0), 0);
  return { ...jobs, budget: budget ? { limit: budget.total, fixed: costs(trip).total - moving } : null };
}

export function createQuotes({ store, search, onChange = () => {}, retryMs = 3000 }) {
  const cache = new Map(); // chiave -> { at, items }
  const running = new Map(); // chiave -> Promise
  const errors = new Map(); // chiave -> motivo

  function load(key, action, params, force) {
    if (running.has(key)) return running.get(key);
    const hit = cache.get(key);
    if (!force && hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit);
    errors.delete(key);
    // Il fornitore ogni tanto si arrende: un secondo tentativo di solito basta
    const job = search(action, params)
      .catch(() => new Promise((r) => setTimeout(r, retryMs)).then(() => search(action, params)))
      .then((items) => {
        const entry = { at: Date.now(), items };
        cache.set(key, entry);
        return entry;
      })
      .catch((err) => {
        errors.set(key, err?.message || 'Errore');
        return null;
      })
      .finally(() => {
        running.delete(key);
        onChange();
      });
    running.set(key, job);
    onChange();
    return job;
  }

  const keyOf = (trip, kind, dep) => (kind === 'flight' ? `flight:${flightSig(trip, dep)}` : `hotel:${sigOf(trip, kind)}`);

  const loadFlights = (trip, dep, force) =>
    load(keyOf(trip, 'flight', dep), 'flights', flightParams(trip, dep), force);

  const loadHotels = (trip, kind, force) =>
    load(keyOf(trip, kind), 'hotels', hotelParams(trip, kind), force);

  async function refreshKind(id, kind, force) {
    const trip = store.get(id);
    if (!trip || trip[kind]?.booked || !kindsOf(trip).includes(kind)) return;
    const sig = sigOf(trip, kind);
    const res = await (kind === 'flight' ? loadFlights(trip, trip.dep, force) : loadHotels(trip, kind, force));
    if (!res) return;
    store.update(id, (t) => {
      // Nel frattempo date o gruppo possono essere cambiati: il risultato non vale più
      if (!kindsOf(t).includes(kind) || sigOf(t, kind) !== sig || t[kind]?.booked) return t;
      // Stessa rilevazione già registrata (es. riapertura dalla cache)
      if (t[kind]?.sig === sig && t[kind].checkedAt === res.at) return t;
      let next = applyResults(t, kind, res.items, res.at);
      if (kind === 'flight') next = withScanRow(next, t.dep, res.items, res.at);
      return next;
    });
  }

  async function scan(id, force) {
    const trip = store.get(id);
    if (!trip || trip.flight?.booked || !trip.flex) return;
    const sig = scanSig(trip);
    const queue = candidateDates(trip).filter((d) => d !== trip.dep && (force || (!scanRows(trip)[d] && !errors.has(keyOf(trip, 'flight', d)))));
    let failed = 0;
    let found = false;
    const worker = async () => {
      // Due date fallite e nessuna trovata: il servizio è fermo, inutile insistere
      while (queue.length && (found || failed < 2)) {
        const dep = queue.shift();
        const now = store.get(id);
        if (!now || scanSig(now) !== sig) return;
        const res = await loadFlights(now, dep, force);
        if (!res) failed++;
        else found = true;
        if (res) store.update(id, (t) => (scanSig(t) === sig ? withScanRow(t, dep, res.items, res.at) : t));
      }
    };
    await Promise.all(Array.from({ length: SCAN_PARALLEL }, worker));
    // Le altre date rispondono ma quella scelta no: si riprova
    const t = store.get(id);
    if (found && t && scanSig(t) === sig && errors.has(keyOf(t, 'flight'))) await refreshKind(id, 'flight', true);
  }

  // Il volo insieme agli alberghi, questi uno alla volta: con troppe richieste il fornitore rallenta
  const refreshAll = (id, kinds, force) => Promise.all([
    kinds.includes('flight') && refreshKind(id, 'flight', force('flight')),
    (async () => {
      for (const k of kinds) if (k !== 'flight') await refreshKind(id, k, force(k));
    })()
  ]).then(async () => {
    // Trovato il volo si sa quando si arriva: se è il giorno dopo, il primo albergo va ricercato
    const t = store.get(id);
    if (t && needsRefresh(t, 'hotel') && !errors.has(keyOf(t, 'hotel'))) await refreshKind(id, 'hotel', false);
  });

  const isPast = (trip) => trip.dep < todayIso();

  return {
    // Completa ciò che manca o è più vecchio di un giorno. Non riprova da solo ciò che è fallito.
    async ensure(id) {
      const trip = store.get(id);
      if (!trip || isPast(trip)) return;
      const due = kindsOf(trip).filter((k) => needsRefresh(trip, k) && !errors.has(keyOf(trip, k)));
      await refreshAll(id, due, (k) => Boolean(currentQuote(trip, k)));
      await scan(id, false);
    },
    async refresh(id) {
      const trip = store.get(id);
      if (!trip || isPast(trip)) return;
      await refreshAll(id, kindsOf(trip), () => true);
      await scan(id, true);
    },
    async refreshKind(id, kind) {
      await refreshKind(id, kind, true);
    },
    // Elenco opzioni per il pannello di scelta
    async options(id, kind) {
      const trip = store.get(id);
      const res = await (kind === 'flight' ? loadFlights(trip, trip.dep) : loadHotels(trip, kind));
      if (res) await refreshKind(id, kind, false); // dopo un errore, il totale si completa da qui
      return res?.items || null;
    },
    status(trip, kind, dep) {
      const key = keyOf(trip, kind, dep);
      if (running.has(key)) return 'loading';
      return errors.has(key) ? 'error' : 'idle';
    },
    // Al ritorno nell'app: il telefono può aver interrotto le ricerche mentre era in secondo piano
    forgetErrors: () => errors.clear(),
    busy: (trip) =>
      kindsOf(trip).some((k) => running.has(keyOf(trip, k))) ||
      candidateDates(trip).some((d) => running.has(keyOf(trip, 'flight', d))),
    // Voli di sola andata tra due tappe
    async legFlights(trip, i) {
      const stops = stopsOf(trip);
      const [from, to] = [stops[i - 1].gate, stops[i].gate];
      const params = { ...flightParams(trip, stay(trip, hotelKind(i)).checkIn), origin: from.iata, destination: to.iata };
      delete params.returnDate;
      delete params.returnOrigin;
      return (await load(`leg:${JSON.stringify(params)}`, 'flights', params))?.items || null;
    },
    // Attività in una tappa, con una ricerca facoltativa ("museo", "cucina"…)
    async activities(trip, i = 0, text = '', page = 1) {
      const { stop, checkIn, checkOut } = stay(trip, hotelKind(i));
      const params = { cityName: searchName(stop), startDate: checkIn, endDate: checkOut, text, page };
      const res = await load(`act:${JSON.stringify(params)}`, 'activities', params);
      return res?.items || null;
    },
    // Auto a noleggio dall'aeroporto di arrivo a quello di ritorno
    async cars(trip) {
      const params = carPlan(trip);
      return (await load(`car:${JSON.stringify(params)}`, 'cars', params))?.items || null;
    }
  };
}
