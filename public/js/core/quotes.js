// Ricerche prezzi: cache, richieste in corso e applicazione dei risultati al viaggio giusto.
import {
  applyResults, candidateDates, currentQuote, flightSig, hotelSig, itemKey, needsRefresh, nights,
  roomsFor, scanRows, scanSig, sigOf, todayIso, withScanRow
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
  passengers: trip.group.adults,
  children: trip.group.childrenAges.length,
  childrenAges: trip.group.childrenAges,
  cabin: trip.cabin
});

export const hotelParams = (trip) => ({
  cityName: searchName(trip.destination),
  cityCode: trip.destination.iata,
  checkIn: trip.dep,
  checkOut: trip.ret,
  guests: trip.group.adults,
  children: trip.group.childrenAges.length,
  childrenAges: trip.group.childrenAges,
  rooms: roomsFor(trip)
});

// Cosa deve cercare il controllo giornaliero sul server (funzione "price-watch")
export function watchJobs(trip) {
  const job = (kind, action, params) => {
    const q = currentQuote(trip, kind);
    if (q?.booked) return null;
    return {
      action, params, sig: sigOf(trip, kind),
      pin: q?.mode === 'pin' ? itemKey(kind, q.item) : null,
      direct: kind === 'flight' && trip.directOnly,
      price: q?.item?.price ?? null, // ultimo prezzo visto nell'app: l'avviso parte da qui
      at: q?.checkedAt ?? null
    };
  };
  return { city: trip.destination.city, flight: job('flight', 'flights', flightParams(trip)), hotel: job('hotel', 'hotels', hotelParams(trip)) };
}

export function createQuotes({ store, search, onChange = () => {} }) {
  const cache = new Map(); // chiave -> { at, items }
  const running = new Map(); // chiave -> Promise
  const errors = new Map(); // chiave -> motivo

  function load(key, action, params, force) {
    if (running.has(key)) return running.get(key);
    const hit = cache.get(key);
    if (!force && hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit);
    errors.delete(key);
    const job = search(action, params)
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

  const keyOf = (trip, kind, dep) => `${kind}:${kind === 'flight' ? flightSig(trip, dep) : hotelSig(trip)}`;

  const loadFlights = (trip, dep, force) =>
    load(keyOf(trip, 'flight', dep), 'flights', flightParams(trip, dep), force);

  const loadHotels = (trip, force) =>
    load(keyOf(trip, 'hotel'), 'hotels', hotelParams(trip), force);

  async function refreshKind(id, kind, force) {
    const trip = store.get(id);
    if (!trip || trip[kind]?.booked) return;
    const sig = sigOf(trip, kind);
    const res = await (kind === 'flight' ? loadFlights(trip, trip.dep, force) : loadHotels(trip, force));
    if (!res) return;
    store.update(id, (t) => {
      // Nel frattempo date o gruppo possono essere cambiati: il risultato non vale più
      if (sigOf(t, kind) !== sig || t[kind]?.booked) return t;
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
    const worker = async () => {
      while (queue.length) {
        const dep = queue.shift();
        const now = store.get(id);
        if (!now || scanSig(now) !== sig) return;
        const res = await loadFlights(now, dep, force);
        if (res) store.update(id, (t) => (scanSig(t) === sig ? withScanRow(t, dep, res.items, res.at) : t));
      }
    };
    await Promise.all(Array.from({ length: SCAN_PARALLEL }, worker));
  }

  const isPast = (trip) => trip.dep < todayIso();

  return {
    // Completa ciò che manca o è più vecchio di un giorno. Non riprova da solo ciò che è fallito.
    async ensure(id) {
      const trip = store.get(id);
      if (!trip || isPast(trip)) return;
      const due = ['flight', 'hotel'].filter((k) => needsRefresh(trip, k) && !errors.has(keyOf(trip, k)));
      await Promise.all(due.map((k) => refreshKind(id, k, Boolean(currentQuote(trip, k)))));
      const t = store.get(id);
      if (t && !errors.has(keyOf(t, 'flight'))) await scan(id, false);
    },
    async refresh(id) {
      const trip = store.get(id);
      if (!trip || isPast(trip)) return;
      await Promise.all(['flight', 'hotel'].map((k) => refreshKind(id, k, true)));
      const t = store.get(id);
      if (t && !errors.has(keyOf(t, 'flight'))) await scan(id, true);
    },
    async refreshKind(id, kind) {
      await refreshKind(id, kind, true);
    },
    // Elenco opzioni per il pannello di scelta
    async options(id, kind) {
      const trip = store.get(id);
      const res = await (kind === 'flight' ? loadFlights(trip, trip.dep) : loadHotels(trip));
      if (res) await refreshKind(id, kind, false); // dopo un errore, il totale si completa da qui
      return res?.items || null;
    },
    status(trip, kind, dep) {
      const key = keyOf(trip, kind, dep);
      if (running.has(key)) return 'loading';
      return errors.has(key) ? 'error' : 'idle';
    },
    busy: (trip) =>
      ['flight', 'hotel'].some((k) => running.has(keyOf(trip, k))) ||
      candidateDates(trip).some((d) => running.has(keyOf(trip, 'flight', d))),
    async activities(trip) {
      const res = await load(`act:${trip.destination.iata}:${trip.dep}`, 'activities', {
        cityName: searchName(trip.destination),
        cityCode: trip.destination.iata,
        startDate: trip.dep
      });
      return res?.items || null;
    }
  };
}
