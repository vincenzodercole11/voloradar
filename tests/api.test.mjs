import assert from 'node:assert/strict';
import { AIRPORTS, findAirports, extractIata, placeFrom, searchName } from '../public/js/airports.js';
import { addDaysIso, getItalianHolidaysMap } from '../public/js/italianCalendar.js';
import * as T from '../public/js/core/trip.js';
import { createStore } from '../public/js/core/store.js';
import { createSync } from '../public/js/core/sync.js';
import { createQuotes, watchJobs } from '../public/js/core/quotes.js';
import { html } from '../public/js/ui/html.js';

const ROM = { iata: 'ROM', city: 'Roma' };
const LIS = { iata: 'LIS', city: 'Lisbona' };
const dep = addDaysIso(T.todayIso(), 40);
const trip = (o = {}) => T.createTrip({ origin: ROM, destination: LIS, dep, ret: addDaysIso(dep, 5), flex: 2, group: { id: 'g', name: 'Noi', adults: 2, childrenAges: [4] }, ...o });
const leg = (stops = 0) => ({ departureTime: '09:00', arrivalTime: '12:00', durationMinutes: 180, stops });
const flight = (n, price, stops = 0) => ({ flightNumber: n, price, outbound: leg(stops), inbound: leg(stops) });
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

const tests = {
  'catalogo aeroporti'() {
    assert.ok(AIRPORTS.length >= 4000);
    assert.equal(findAirports('bora bora')[0].iata, 'BOB');
    assert.equal(extractIata('Roma (FCO)', ''), 'FCO');
    assert.equal(placeFrom('Roma (ROM)').city, 'Roma');
    assert.equal(placeFrom(''), null);
    assert.equal(searchName(LIS), 'Lisbon, Portugal');
    assert.equal(searchName(ROM), 'Rome, Italy');
    assert.equal(searchName({ iata: 'SIN', city: 'Singapore' }), 'Singapore');
  },
  'festività italiane'() {
    assert.equal(getItalianHolidaysMap(2027)['2027-03-28'], 'Pasqua');
    assert.equal(addDaysIso('2027-03-25', 3), '2027-03-28');
  },
  'html: escape automatico'() {
    assert.equal(String(html`<p title="${'"x"'}">${'<b>'}${[html`<i>${'&'}</i>`]}${null}${0}</p>`), '<p title="&quot;x&quot;">&lt;b&gt;<i>&amp;</i>0</p>');
  },
  'costi per gruppo e per persona'() {
    let t = T.applyResults(trip(), 'flight', [flight('A', 300), flight('B', 200)], 1);
    t = { ...t, items: [{ id: '1', title: 'x', price: 10, per: 'person', day: 0 }, { id: '2', title: 'y', price: 40, per: 'group', day: null }] };
    const c = T.costs(t);
    assert.deepEqual([c.flight, c.hotel, c.extras, c.total, c.perPerson, c.complete], [200, null, 70, 270, 90, false]);
  },
  'un prezzo vale solo per le date e il gruppo cercati'() {
    const t = T.applyResults(trip(), 'flight', [flight('A', 300)], 1);
    assert.equal(T.costs(T.shiftDeparture(t, addDaysIso(dep, 1))).flight, null);
    assert.equal(T.costs({ ...t, group: { ...t.group, adults: 3 } }).flight, null);
  },
  'prenotato: bloccato anche se cambiano le ricerche'() {
    const t = T.bookItem(T.applyResults(trip(), 'flight', [flight('A', 300)], 1), 'flight', 280);
    assert.equal(T.costs(T.applyResults(t, 'flight', [flight('A', 100)], 2)).flight, 280);
    assert.equal(T.needsRefresh(t, 'flight'), false);
  },
  'volo scelto: storico, e avviso se sparisce'() {
    let t = T.pinItem(trip(), 'flight', flight('A', 300), 1);
    t = T.applyResults(t, 'flight', [flight('A', 260), flight('B', 90)], 2);
    assert.equal(T.costs(t).flight, 260);
    assert.equal(T.trend(t.flight).delta, -40);
    t = T.applyResults(t, 'flight', [flight('B', 90)], 3);
    assert.equal(t.flight.missing, true);
    assert.equal(T.costs(t).flight, 260);
  },
  'solo diretti'() {
    const t = T.applyResults({ ...trip(), directOnly: true }, 'flight', [flight('A', 100, 1), flight('B', 200)], 1);
    assert.equal(t.flight.item.flightNumber, 'B');
  },
  'date flessibili: finestra ferma, niente passato, durata invariata'() {
    const t = T.shiftDeparture(trip(), addDaysIso(dep, 2));
    assert.equal(T.nights(t), 5);
    assert.deepEqual(T.candidateDates(t), [-2, -1, 0, 1, 2].map((d) => addDaysIso(dep, d)));
    assert.equal(T.candidateDates(t, dep).length, 3);
  },
  'viaggio accorciato: le attività fuori periodo perdono la data'() {
    const t = T.setDates({ ...trip(), items: [{ id: '1', day: 5 }, { id: '2', day: 1 }] }, { dep, ret: addDaysIso(dep, 2) });
    assert.deepEqual(t.items.map((i) => i.day), [null, 1]);
  },
  'righe cloud: andata e ritorno, e formato delle versioni precedenti'() {
    const t = trip();
    assert.deepEqual(T.fromRow(JSON.parse(JSON.stringify(T.toRow(t, 'u'))), placeFrom), JSON.parse(JSON.stringify(t)));
    const old = T.fromRow({ id: 'x', origin: 'Roma (FCO)', destination: 'LHR', departure_date: dep, return_date: addDaysIso(dep, 3), updated_at: '2026-01-01T00:00:00Z',
      flight_json: flight('A', 120), hotel_json: { id: 'h', name: 'H', totalPrice: 300 }, days_json: [{ items: [{ title: 'Museo', price: 10 }] }] }, placeFrom);
    assert.ok(T.isValidTrip(old));
    assert.deepEqual([old.origin.iata, old.destination.iata, T.costs(old).total], ['FCO', 'LHR', 430]);
    assert.equal(T.fromRow({ id: 'y', days_json: [] }, placeFrom), null);
  },
  'archivio: dati locali corrotti non bloccano l’app'() {
    const s = memory();
    s.setItem('voloradar_trips_v2', '{rotto');
    assert.deepEqual(createStore(s).list(), []);
    s.setItem('voloradar_trips_v2', JSON.stringify({ trips: { a: { id: 'a' } } }));
    assert.deepEqual(createStore(s).list(), []);
  },
  'sincronizzazione tra due dispositivi'() {
    const a = createStore(memory());
    const b = createStore(memory());
    const t = a.add(trip());
    assert.equal(a.dirty().length, 1);
    a.markSynced(t.id, t.updatedAt);
    b.mergeCloud([t]);
    assert.equal(b.dirty().length, 0);
    const newer = b.update(t.id, (x) => ({ ...x, budget: 900 }));
    a.mergeCloud([newer]);
    assert.equal(a.get(t.id).budget, 900);
    a.update(t.id, (x) => ({ ...x, budget: 1000 }));
    a.mergeCloud([newer]);
    assert.equal(a.get(t.id).budget, 1000, 'la modifica locale più recente vince');
    a.mergeCloud([]);
    assert.ok(a.get(t.id), 'eliminato altrove ma modificato qui: resta');
    b.markSynced(t.id, newer.updatedAt);
    b.mergeCloud([]);
    assert.equal(b.get(t.id), null, 'eliminato altrove: sparisce');
  },
  'controllo giornaliero: ignora date vecchie e prenotazioni'() {
    const t = trip();
    const check = { kind: 'flight', sig: T.flightSig(t), at: 5, items: [flight('A', 100)] };
    assert.equal(T.applyChecks(T.shiftDeparture(t, addDaysIso(dep, 1)), [check]).flight, null);
    const booked = T.bookItem(t, 'flight', 280);
    assert.equal(T.applyChecks(booked, [check]), booked);
    assert.equal(watchJobs(booked).flight, null);
    assert.equal(watchJobs(T.pinItem(t, 'flight', flight('A', 1))).flight.pin, 'A|09:00|09:00');
  },
  async 'sync: errore di rete, poi ripresa senza perdite'() {
    const store = createStore(memory());
    const t = store.add(trip());
    const rows = new Map();
    let down = true;
    let checks = [];
    const cloud = {
      fetchChecks: async () => checks,
      fetchTrips: async () => { if (down) throw new Error('rete'); return [...rows.values()]; },
      upsertTrip: async (r) => rows.set(r.id, structuredClone(r)),
      deleteTrip: async (_u, id) => rows.delete(id)
    };
    const states = [];
    const warn = console.warn; console.warn = () => {};
    const sync = createSync({ store, cloud, findPlace: placeFrom, onState: (s) => states.push(s) });
    await sync.start('u');
    console.warn = warn;
    assert.equal(states.at(-1), 'error');
    assert.ok(store.get(t.id));
    down = false;
    await sync.pull();
    assert.equal(rows.size, 1);
    // Il server ha controllato i prezzi ad app chiusa
    store.update(t.id, (x) => ({ ...x, watch: true }));
    await sync.pull();
    const { jobs } = rows.get(t.id).days_json;
    assert.deepEqual([jobs.flight.params.destination, jobs.hotel.params.cityName, jobs.flight.sig], ['LIS', 'Lisbon, Portugal', T.flightSig(t)]);
    checks = [[300, 1e12], [250, 2e12]].map(([p, at]) => ({ tripId: t.id, kind: 'flight', sig: jobs.flight.sig, at, items: [flight('A', p)] }));
    await sync.pull();
    await sync.pull();
    assert.deepEqual(store.get(t.id).flight.history.map((h) => h.price), [300, 250], 'ogni rilevazione conta una volta');
    assert.equal(rows.get(t.id).flight_json.price, 250);
    store.remove(t.id);
    await sync.pull();
    assert.deepEqual([rows.size, store.list().length], [0, 0], 'il viaggio eliminato non ritorna');
    // Eliminato mentre il suo caricamento è ancora in corso
    const u = store.add(trip());
    const upsert = cloud.upsertTrip;
    cloud.upsertTrip = async (r) => { store.remove(u.id); await upsert(r); };
    await sync.pull();
    cloud.upsertTrip = upsert;
    await sync.pull();
    assert.deepEqual([rows.size, store.list().length], [0, 0]);
  },
  async 'ricerche: un risultato in ritardo non sovrascrive date nuove'() {
    const store = createStore(memory());
    const t = store.add(trip({ flex: 0 }));
    const pending = [];
    const quotes = createQuotes({ store, search: (action, p) => new Promise((ok) => pending.push({ action, p, ok })) });
    const first = quotes.refreshKind(t.id, 'flight');
    store.update(t.id, (x) => T.shiftDeparture(x, addDaysIso(dep, 1)));
    const second = quotes.refreshKind(t.id, 'flight');
    pending[1].ok([flight('NEW', 500)]);
    await second;
    pending[0].ok([flight('OLD', 1)]);
    await first;
    assert.equal(T.costs(store.get(t.id)).flight, 500);
  }
};

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL ${name}\n${err.stack}`);
  }
}
process.exit(failed ? 1 : 0);
