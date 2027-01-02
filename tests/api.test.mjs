import assert from 'node:assert/strict';
import { AIRPORTS, findAirports, extractIata, placeFrom, searchName } from '../public/js/airports.js';
import { addDaysIso, getItalianHolidaysMap } from '../public/js/italianCalendar.js';
import * as T from '../public/js/core/trip.js';
import { createStore } from '../public/js/core/store.js';
import { createSync } from '../public/js/core/sync.js';
import { createQuotes, watchJobs } from '../public/js/core/quotes.js';
import fs from 'node:fs';
import vm from 'node:vm';
import { citiesOf, countryNamed, customCity, findCountries } from '../public/js/countries.js';
import { createGround, estimate } from '../public/js/ground.js';
import { createTranslator, pieces } from '../public/js/translate.js';
import { tripCalendar } from '../public/js/calendar.js';
import { tripText } from '../public/js/ui/views.js';
import { niceTicks, priceChart } from '../public/js/ui/chart.js';
import { createWeather, pastPeriod, summarize } from '../public/js/weather.js';
import { defaultTodos, todosOf } from '../public/js/checklist.js';
import { googleFlightsUrl } from '../public/js/googleFlights.js';
import { budgetChange, budgetMessage, comparePrice, dropMessage, followed, matches, matchesHotel } from '../supabase/functions/price-watch/drops.js';
import { html } from '../public/js/ui/html.js';

const ROM = { iata: 'ROM', city: 'Roma' };
const LIS = { iata: 'LIS', city: 'Lisbona' };
const dep = addDaysIso(T.todayIso(), 40);
const trip = (o = {}) => T.createTrip({ origin: ROM, destination: LIS, dep, ret: addDaysIso(dep, 5), flex: 2, group: { id: 'g', name: 'Noi', adults: 2, childrenAges: [4] }, ...o });
const leg = (stops = 0) => ({ departureTime: '09:00', arrivalTime: '12:00', durationMinutes: 180, stops });
const flight = (n, price, stops = 0) => ({ flightNumber: n, price, outbound: leg(stops), inbound: leg(stops) });
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

const tests = {
  async 'auto, versioni, avviso budget, clima, lista prima di partire'() {
    // Auto: aeroporti del volo, poi quelli scelti a mano
    let t = T.applyResults(trip(), 'flight', [{ ...flight('AZ 1', 300), outbound: { ...leg(), origin: 'FCO', destination: 'LIS' }, inbound: { ...leg(), origin: 'LIS', destination: 'FCO' } }], 1);
    t = T.applyResults(t, 'hotel', [{ id: 'a', name: 'A', price: 200 }], 1);
    assert.deepEqual([T.carPlan(trip()).pickup, T.carPlan(t).pickup, T.carPlan({ ...t, carFrom: 'OPO' }).dropoff, T.carPlan({ ...t, carFrom: 'OPO', carTo: 'FAO' }).dropoff], ['LIS', 'LIS', 'OPO', 'FAO']);
    // Versioni dello stesso viaggio
    const copy = T.copyTrip(t, [t]);
    assert.deepEqual(T.versionsOf(copy, [copy, trip({ destination: ROM, origin: LIS }), t]).map((x) => x.variant || 1), [1, 2]);
    // Avviso quando il totale attraversa il budget
    const jobs = watchJobs({ ...t, budget: 600, items: [{ id: 'i', title: 'Cena', price: 60, per: 'group', day: null }] });
    assert.deepEqual(jobs.budget, { limit: 600, fixed: 60 });
    assert.equal(watchJobs(t).budget, null);
    assert.deepEqual(budgetChange(jobs, { flight: 300, hotel: 200 }, undefined), { state: 'under', note: null }, 'sotto il budget e ci resta');
    const over = budgetChange(jobs, { flight: 390, hotel: 200 }, undefined);
    assert.deepEqual(over, { state: 'over', note: { over: true, total: 650, limit: 600 } });
    assert.equal(budgetChange(jobs, { flight: 400 }, 'over').note, null, 'già avvisato');
    assert.deepEqual(budgetChange(jobs, { flight: 250 }, 'over').note, { over: false, total: 510, limit: 600 });
    assert.equal(budgetChange({ ...jobs, hotel: { ...jobs.hotel, price: null } }, { flight: 900 }, 'under').note, null, 'totale incompleto');
    assert.match(budgetMessage('x', 'Lisbona', over.note).title, /^Lisbona: il totale ha superato il budget$/);
    assert.match(budgetMessage('x', 'Lisbona', over.note).body, /650.*600/);
    // Clima: stessi giorni dell'ultimo anno concluso
    const now = new Date('2027-01-02T10:00:00Z');
    assert.deepEqual(pastPeriod('2027-03-20', '2027-03-24', now), ['2026-03-20', '2026-03-24']);
    assert.deepEqual(pastPeriod('2028-02-27', '2028-02-29', now), ['2026-02-27', '2026-02-28']);
    assert.deepEqual(pastPeriod('2026-12-01', '2026-12-05', now), ['2026-12-01', '2026-12-05']);
    assert.deepEqual(summarize({ temperature_2m_max: [10, 14, null], temperature_2m_min: [2, 5], precipitation_sum: [0, 3.2, 0.4] }), { min: 4, max: 12, wet: 1, days: 2 });
    assert.equal(summarize({}), null);
    const urls = [];
    let fail = false;
    const w = createWeather({ storage: memory(), now: () => now, fetcher: async (u) => { urls.push(u); return fail ? { ok: false, status: 429 } : { ok: true, json: async () => ({ daily: { temperature_2m_max: [18], temperature_2m_min: [9], precipitation_sum: [0] } }) }; } });
    assert.equal(await w.load({ lat: 38.72, lon: -9.14 }, 'Lisbona', '2027-03-20', '2027-03-21'), true);
    assert.deepEqual(w.get('Lisbona', '2027-03-20', '2027-03-21'), { min: 9, max: 18, wet: 0, days: 1, year: 2026 });
    assert.match(urls[0], /latitude=38\.72&longitude=-9\.14&start_date=2026-03-20&end_date=2026-03-21/);
    assert.equal(await w.load({ lat: 38.72, lon: -9.14 }, 'Lisbona', '2027-03-20', '2027-03-21'), false, 'già salvato: nessuna nuova richiesta');
    fail = true;
    assert.equal(await w.load({ lat: 1, lon: 1 }, 'Altrove', '2027-03-20', '2027-03-21'), false);
    fail = false;
    assert.equal(await w.load({ lat: 2, lon: 2 }, 'Terza', '2027-03-20', '2027-03-21'), false, 'dopo un errore aspetta prima di riprovare');
    assert.equal(urls.length, 2);
    // Prima di partire
    const ids = (x) => defaultTodos(x).map((d) => d.id).join();
    assert.equal(ids(trip()), 'doc,health,book', 'Portogallo: Europa, euro');
    assert.equal(ids(trip({ destination: { iata: 'TYO', city: 'Tokyo' } })), 'doc,visa,health,money,net,book');
    assert.equal(ids(trip({ destination: { iata: 'MIL', city: 'Milano' } })), 'doc,book', 'in Italia');
    assert.match(defaultTodos(trip({ destination: { iata: 'LON', city: 'Londra' } }))[0].text, /^Passaporto/);
    assert.deepEqual(todosOf({ ...trip(), todos: [] }), []);
  },
  'andamento del totale, budget a persona, orari, copia di un viaggio condiviso'() {
    const day = 86400000, t0 = Date.parse('2027-01-10T12:00:00');
    let t = T.applyResults(trip(), 'hotel', [{ id: 'a', name: 'A', price: 200 }], t0);
    assert.deepEqual(T.totalHistory(t), [], 'senza volo non c’è un totale');
    t = T.applyResults(t, 'flight', [flight('AZ 1', 300)], t0);
    t = T.applyResults(t, 'flight', [flight('AZ 1', 260)], t0 + day);
    t = T.applyResults(t, 'hotel', [{ id: 'a', name: 'A', price: 230 }], t0 + 2 * day);
    t = { ...t, items: [{ id: 'i', title: 'Cena', price: 10, per: 'group', day: 1, time: '20:00' }, { id: 'j', title: 'Museo', price: 0, per: 'group', day: 1, time: '09:30' }] };
    assert.deepEqual(T.totalHistory(t), [{ day: '2027-01-10', flight: 300, hotel: 200, total: 510 }, { day: '2027-01-11', flight: 260, hotel: 200, total: 470 }, { day: '2027-01-12', flight: 260, hotel: 230, total: 500 }]);
    assert.deepEqual(niceTicks(470, 510), [460, 480, 500, 520]);
    assert.deepEqual(niceTicks(0, 0), [0, 5, 10]);
    for (const [a, b] of [[500, 500], [1, 2], [999, 1001], [806, 12345]]) { const k = niceTicks(a, b); assert.ok(k[0] <= a && k.at(-1) >= b && k.length >= 2 && k.length <= 6, `${a}-${b}: ${k}`); }
    const drawn = String(priceChart(T.totalHistory(t), 505));
    assert.match(drawn, /Il minimo è stato €\u00a0470 \(11 gen\): ora costa €\u00a030 in più/);
    assert.ok(/Budget/.test(drawn) && !/NaN|undefined/.test(drawn) && !/Budget/.test(String(priceChart(T.totalHistory(t), 5000))));
    assert.equal(T.budgetOf(t), null);
    assert.deepEqual(T.budgetOf({ ...t, budget: 100, budgetPer: 'person' }), { perPerson: true, amount: 100, total: 300 });
    assert.deepEqual(T.budgetOf({ ...t, budget: 100 }), { perPerson: false, amount: 100, total: 100 });
    const ics = tripCalendar(t, new Date('2027-01-01T10:00:00Z'));
    assert.match(ics, /DTSTART:\d{8}T200000\r\nDTEND:\d{8}T210000\r\nSUMMARY:Cena/);
    assert.ok(tripText(t).indexOf('ore 09:30: Museo') < tripText(t).indexOf('ore 20:00: Cena'), 'attività in ordine di orario');
    const mine = T.copyTrip({ ...t, shareToken: 'x', variant: 3, watch: true }, []);
    assert.deepEqual([mine.shareToken, mine.variant, mine.watch, T.tripName(mine)], [undefined, undefined, false, 'Lisbona']);
  },
  'filtri hotel, copia e calendario'() {
    const hotels = [
      { id: 'a', name: 'Ostello', price: 100, stars: 2, rating: 3.9 },
      { id: 'b', name: 'Centrale', price: 200, stars: 4, rating: 4.6, breakfastIncluded: true },
      { id: 'c', name: 'Grand', price: 400, stars: 5, rating: 4.4, freeCancellation: true }
    ];
    let t = T.applyResults(trip(), 'hotel', hotels, 1);
    assert.equal(t.hotel.item.id, 'a');
    for (const [f, ids] of [[{ stars: 4 }, 'bc'], [{ rating: 4.5 }, 'b'], [{ breakfast: true }, 'b'], [{ refund: true }, 'c'], [{ stars: 5, breakfast: true }, ''], [{}, 'abc']]) {
      const filtered = { ...t, hotelFilters: f };
      const list = T.eligible(filtered, 'hotel', hotels);
      assert.equal(list.map((h) => h.id).join(''), ids);
      assert.deepEqual(list, hotels.filter((h) => matchesHotel(f, h)), 'stesse regole sul server');
      assert.equal(followed('hotel', { filters: watchJobs(filtered).hotel.filters }, hotels)?.id, ids[0]);
      assert.equal(T.applyResults({ ...filtered, hotel: null }, 'hotel', hotels, 2).hotel.item?.id, ids[0]);
    }
    assert.equal(watchJobs(t).hotel.filters, null);
    // Copia: stessa sostanza, nuova identità, nessun controllo automatico
    t = T.applyResults({ ...t, watch: true, items: [{ id: 'i', title: 'Cena; fado', price: 30, per: 'person', day: 1 }] }, 'flight', [{ ...flight('AZ 1', 300), airlineName: 'ITA', outbound: { ...leg(), origin: 'ROM', destination: 'LIS', departureDate: dep } }], 1);
    const copy = T.copyTrip(t, [t]);
    assert.deepEqual([T.tripName(copy), copy.watch, copy.id !== t.id, T.costs(copy).total], ['Lisbona (versione 2)', false, true, T.costs(t).total]);
    assert.equal(T.tripName(T.copyTrip(t, [t, copy])), 'Lisbona (versione 3)');
    assert.ok(T.isValidTrip(copy));
    // Calendario
    const ics = tripCalendar(t, new Date('2027-01-01T10:00:00Z'));
    const d = (iso) => iso.replaceAll('-', '');
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
    assert.equal(ics.match(/BEGIN:VEVENT/g).length, 4, 'andata, hotel, ritorno, cena');
    assert.ok(ics.includes(`DTSTART:${d(dep)}T090000\r\nDTEND:${d(dep)}T120000`), 'volo con orario');
    assert.ok(ics.includes(`DTSTART;VALUE=DATE:${d(dep)}\r\nDTEND;VALUE=DATE:${d(t.ret)}\r\nSUMMARY:Ostello (Lisbona)`));
    assert.ok(ics.includes('SUMMARY:Volo Roma (ROM) → Lisbona (LIS)') && ics.includes('SUMMARY:Cena\\; fado'));
    assert.ok(ics.split('\r\n').every((l) => l.length <= 61));
  },
  async 'titoli in italiano'() {
    const calls = [];
    let reply = (q) => ({ responseStatus: 200, responseData: { translatedText: q.split('\n').map((l) => `it:${l}`).join('\n') } });
    const fetcher = async (url) => { const q = new URL(url).searchParams.get('q'); calls.push(q); return new Response(JSON.stringify(reply(q))); };
    const storage = memory();
    const t = createTranslator({ storage, fetcher });
    const titles = Array.from({ length: 12 }, (_, i) => `Tour ${i} ${'x'.repeat(60)}`);
    await t.load(titles);
    assert.equal(t.text(titles[11]), `it:${titles[11]}`);
    assert.ok(calls.length === 2 && calls.every((q) => q.length <= 450));
    await createTranslator({ storage, fetcher }).load(titles);
    assert.equal(calls.length, 2, 'già tradotti: nessuna richiesta');
    const long = `Prima frase. ${'Parole e parole. '.repeat(40)}\n${'x '.repeat(400)}\nFine`;
    assert.ok(pieces(long).flat().every((p) => p.length <= 450));
    assert.equal(pieces(long).map((l) => l.join(' ')).join('\n'), long.split('\n').map((l) => l.trim()).join('\n'), 'non si perde testo');
    assert.equal(t.longText(long), null);
    await t.loadLong(long);
    assert.match(t.longText(long), /^it:Prima frase\.[\s\S]*\nit:Fine$/);
    calls.length = 2;
    reply = () => ({ responseStatus: 200, responseData: { translatedText: 'una riga sola' } });
    await t.load(['A', 'B']);
    assert.equal(t.text('A'), 'A', 'righe che non tornano: resta l’inglese');
    reply = () => ({ responseStatus: 429, responseData: { translatedText: 'MYMEMORY WARNING' } });
    await t.load(['C']); await t.load(['D']);
    assert.deepEqual([t.text('C'), calls.length], ['C', 4], 'limite finito: pausa');
  },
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
    const t = T.applyResults({ ...trip(), filters: undefined, directOnly: true }, 'flight', [flight('A', 100, 1), flight('B', 200)], 1);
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
  'avvisi: quando un ribasso merita una notifica'() {
    const t = { ...T.applyResults(trip(), 'flight', [flight('A', 300)], 100), watch: true };
    const job = watchJobs(t).flight;
    const check = (price, ref, at, j = job) => comparePrice('flight', j, [flight('A', price)], ref, at);
    let r = check(297, null, 200);
    assert.equal(r.drop, null, 'sotto 2% non disturba');
    r = check(294, r.ref, 300);
    assert.deepEqual(r.drop, { kind: 'flight', city: 'Lisbona', price: 294, by: 6 }, 'i piccoli cali si sommano');
    assert.equal(check(294, r.ref, 400).drop, null, 'stesso prezzo: un solo avviso');
    const up = check(350, r.ref, 400);
    assert.equal(up.drop, null);
    assert.equal(check(320, up.ref, 500).drop.by, 30, 'dopo un rialzo si riparte da lì');
    assert.equal(check(250, r.ref, 600, { ...job, price: 250, at: 500 }).drop, null, 'prezzo già visto nell’app');
    assert.equal(check(200, r.ref, 600, { ...job, sig: 'altre date', price: null }).drop, null, 'altre date: si riparte da zero');
    assert.equal(comparePrice('flight', job, [], r.ref).ref, r.ref);
    const direct = watchJobs({ ...t, filters: { ...T.NO_FILTERS, stops: 0 } }).flight;
    assert.equal(comparePrice('flight', direct, [flight('B', 100, 1), flight('A', 299)], null).drop, null, 'conta solo il volo seguito');
    const pin = watchJobs(T.pinItem(t, 'flight', flight('Z', 400))).flight;
    assert.equal(comparePrice('flight', pin, [flight('A', 100), flight('Z', 380)], null).drop.price, 380);
  },
  'filtri voli: grafico, elenco e server danno lo stesso risultato'() {
    let seed = 7;
    const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const l = () => ({ departureTime: '10:00', arrivalTime: '12:00', stops: rnd(4), durationMinutes: rnd(9) ? 120 + rnd(1800) : 0, overnight: Boolean(rnd(2)) });
    const offers = Array.from({ length: 400 }, (_, i) => ({ flightNumber: `X${i}`, price: 100 + rnd(900), outbound: l(), inbound: l() })).sort((a, b) => a.price - b.price);
    const scanned = T.withScanRow(trip(), dep, offers, 1);
    assert.ok(T.scanRows(scanned)[dep].offers.length < 150);
    for (const stops of [null, 0, 1, 2]) for (const hours of [null, 4, 12, 20]) for (const nightOut of [null, true, false]) for (const nightBack of [null, true]) {
      const filters = { stops, hours, nightOut, nightBack };
      const t = { ...scanned, filters };
      const list = T.eligible(t, 'flight', offers);
      assert.deepEqual(list, offers.filter((o) => matches(filters, o)));
      assert.equal(T.rowPrice(t, T.scanRows(t)[dep]), list[0]?.price ?? null);
    }
  },
  'Paesi e città'() {
    assert.deepEqual(findCountries('giap'), [{ iso: 'JP', name: 'Giappone' }]);
    assert.deepEqual(findCountries('zz'), []);
    assert.equal(findCountries('').length, 8);
    assert.equal(countryNamed('Corea del Sud').iso, 'KR');
    const jp = citiesOf('JP');
    assert.deepEqual(jp.slice(0, 3).map((c) => [c.city, c.query, c.gate.iata]), [['Tokyo', 'Tokyo, Japan', 'TYO'], ['Kyoto', 'Kyoto, Japan', 'OSA'], ['Osaka', 'Osaka, Japan', 'OSA']]);
    assert.equal(customCity('JP', 'Takayama').query, 'Takayama, Japan');
    for (const iso of ['IT', 'ES', 'PT', 'FR', 'GB', 'US', 'TH', 'ID', 'KE', 'KH', 'MA']) assert.ok(citiesOf(iso).slice(0, 4).every((c) => c.gate), iso);
  },
  'viaggio a tappe: notti, voli, hotel e costi'() {
    const [tokyo, kyoto, osaka] = citiesOf('JP');
    const route = (stops, returnFirst = false) => ({ returnFirst, stops });
    const base = trip({ destination: { iata: 'TYO', city: 'Tokyo' }, ret: addDaysIso(dep, 8) });
    assert.deepEqual(T.fitNights([tokyo, kyoto, osaka], 8).map((s) => s.nights).sort(), [2, 3, 3]);
    assert.deepEqual(T.fitNights([tokyo, kyoto, osaka], 1).map((s) => s.nights), [1, 1, 1]);
    let t = T.setRoute(base, route([{ ...tokyo, nights: 3 }, { ...kyoto, nights: 3 }, { ...osaka, nights: 2 }]));
    assert.equal(T.tripName(t), 'Giappone');
    assert.equal(t.ret, base.ret);
    assert.deepEqual([t.destination.iata, T.returnFrom(t).iata], ['TYO', 'OSA']);
    const jobs = watchJobs(t);
    assert.equal(jobs.flight.params.returnOrigin, 'OSA');
    assert.deepEqual([jobs.hotel, jobs.hotel1, jobs.hotel2].map((j) => [j.params.cityName, j.params.checkIn, j.params.checkOut]), [
      ['Tokyo, Japan', dep, addDaysIso(dep, 3)], ['Kyoto, Japan', addDaysIso(dep, 3), addDaysIso(dep, 6)], ['Osaka, Japan', addDaysIso(dep, 6), addDaysIso(dep, 8)]]);
    // Ogni albergo ha il suo prezzo; il totale è completo solo con tutti
    T.kindsOf(t).forEach((k, i) => {
      assert.equal(T.costs(t).complete, false);
      t = T.applyResults(t, k, [k === 'flight' ? flight('A', 1000) : { id: k, price: 100 * i }], 1);
    });
    assert.deepEqual([T.costs(t).total, T.costs(t).complete], [1600, true]);
    // Spostamento tra tappe: entra nel totale finché le due città restano vicine
    t = T.setLeg(t, 1, { mode: 'train', price: 240 });
    assert.deepEqual([T.costs(t).total, T.legTo(t, 1).mode, T.legTo(t, 2)], [1840, 'train', null]);
    // Una prenotazione segue la sua città anche se cambia l'ordine
    t = T.bookItem(t, 'hotel1', 250);
    const swapped = T.setRoute(t, route([{ ...T.stopsOf(t)[1], nights: 3 }, { ...T.stopsOf(t)[0], nights: 5 }]));
    assert.equal(swapped.hotel.item.price, 250);
    assert.equal(swapped.hotel2, null);
    assert.equal(T.legTo(swapped, 1), null);
    assert.equal(T.currentQuote(swapped, 'flight'), null, 'voli da ricercare');
    assert.deepEqual([swapped.destination.iata, T.returnFrom(swapped).iata], ['OSA', 'TYO']);
    // Andata e ritorno sullo stesso aeroporto; calendario accorciato
    assert.equal(watchJobs(T.setRoute(t, route(t.route.stops, true))).flight.params.returnOrigin, undefined);
    const shorter = T.setDates(t, { dep, ret: addDaysIso(dep, 5) });
    assert.equal(T.stopsOf(shorter).reduce((n, s) => n + s.nights, 0), 5);
    assert.equal(T.stay(shorter, 'hotel2').checkOut, shorter.ret);
    // Volo che atterra il giorno dopo: il primo albergo parte dall'arrivo, e la scelta dell'utente resta
    const long = { ...flight('N', 900), outbound: { ...leg(1), departureDate: dep, arrivalDate: addDaysIso(dep, 1), durationMinutes: 2300 } };
    let n = T.pinItem(t, 'hotel', { id: 'x', price: 90 });
    n = T.applyResults({ ...n, flight: null }, 'flight', [long], 2);
    assert.deepEqual([T.stay(n, 'hotel').checkIn, T.stay(n, 'hotel').checkOut, T.stay(n, 'hotel1').checkIn], [addDaysIso(dep, 1), addDaysIso(dep, 3), addDaysIso(dep, 3)]);
    assert.equal(T.currentQuote(n, 'hotel'), null, 'prezzo dell’albergo da ricercare');
    n = T.applyResults(n, 'hotel', [{ id: 'y', price: 10 }, { id: 'x', price: 60 }], 3);
    assert.deepEqual([n.hotel.mode, n.hotel.item.price], ['pin', 60]);
    const quick = { ...flight('Q', 1000), outbound: { ...leg(1), durationMinutes: 900 } };
    assert.deepEqual(T.shorterFlight(T.withScanRow(n, dep, [long, quick])), { hours: 16, extra: 100, now: 2300 });
    assert.equal(T.shorterFlight(T.withScanRow(n, dep, [long])), null);
    // Cloud, più Paesi, e ritorno a una sola meta
    const copy = T.fromRow(JSON.parse(JSON.stringify(T.toRow(t, 'u', jobs))), placeFrom);
    assert.deepEqual(copy.route, t.route);
    const two = T.setRoute(t, route([{ ...tokyo, nights: 3 }, { ...citiesOf('KR')[0], nights: 3 }]));
    assert.equal(T.tripName(two), 'Giappone e Corea del Sud');
    const one = T.setDestination(t, LIS);
    assert.deepEqual([T.kindsOf(one), one.hotel, T.tripName(one)], [['flight', 'hotel'], null, 'Lisbona']);
    assert.match(dropMessage('x', 'Giappone', [{ kind: 'hotel', city: 'Tokyo', price: 90, by: 10 }, { kind: 'hotel1', city: 'Kyoto', price: 80, by: 10 }]).body, /Hotel Tokyo .*Hotel Kyoto/);
  },
  'notti spostate tra le tappe: la durata del viaggio non cambia'() {
    const s = (...n) => n.map((nights) => ({ nights }));
    const n = (x) => x && x.map((y) => y.nights);
    assert.deepEqual(n(T.moveNight(s(3, 3, 2), 0, 1)), [4, 2, 2]);
    assert.deepEqual(n(T.moveNight(s(3, 1, 2), 0, 1)), [4, 1, 1]);
    assert.deepEqual(n(T.moveNight(s(3, 3, 2), 2, 1)), [3, 2, 3]);
    assert.deepEqual(n(T.moveNight(s(3, 3, 2), 2, -1)), [3, 4, 1]);
    assert.equal(T.moveNight(s(1, 3), 0, -1), null);
    assert.equal(T.moveNight(s(3, 1, 1), 0, 1), null);
  },
  async 'ricerche: un errore passeggero si recupera da solo, uno vero non insiste'() {
    const store = createStore(memory());
    const t = store.add(trip());
    let calls = 0;
    let broken = 1;
    const quotes = createQuotes({ store, retryMs: 0, search: async (action) => {
      if (action === 'flights') { calls++; if (broken-- > 0) throw new Error('503'); }
      return action === 'flights' ? [flight('A', 100)] : [{ id: 'h', price: 50 }];
    } });
    await quotes.ensure(t.id);
    assert.equal(store.get(t.id).flight.item.price, 100);
    assert.equal(Object.keys(T.scanRows(store.get(t.id))).length, T.candidateDates(t).length);
    broken = Infinity; calls = 0;
    await quotes.refresh(t.id);
    assert.ok(calls <= 8, `troppi tentativi: ${calls}`);
    assert.equal(store.get(t.id).flight.item.price, 100, 'resta l’ultimo prezzo');
    // Il servizio riparte: al ritorno nell'app si completa
    const u = store.add(trip());
    await quotes.ensure(u.id);
    assert.equal(T.currentQuote(store.get(u.id), 'flight'), null);
    broken = 0; quotes.forgetErrors();
    await quotes.ensure(u.id);
    assert.equal(store.get(u.id).flight.item.price, 100);
  },
  'link a Google Voli'() {
    // Verificato a mano: apre "Multitratta, 3 passeggeri, Bari → Tokyo, Osaka → Bari"
    assert.equal(googleFlightsUrl({ legs: [['2027-03-21', 'BRI', 'TYO'], ['2027-03-29', 'OSA', 'BRI']], adults: 2, children: 1, cabin: 'ECONOMY' }),
      'https://www.google.com/travel/flights/search?tfs=CBwQAhoeEgoyMDI3LTAzLTIxagcIARIDQlJJcgcIARIDVFlPGh4SCjIwMjctMDMtMjlqBwgBEgNPU0FyBwgBEgNCUklAAUABQAJIAZgBAw&curr=EUR&hl=it');
    assert.match(googleFlightsUrl({ legs: [['2027-03-21', 'BRI', 'LIS'], ['2027-03-25', 'LIS', 'BRI']], adults: 2, children: 1, cabin: 'ECONOMY' }), /JIAZgBAQ&/);
  },
  async 'treni e bus: orari locali, data non ancora pubblicata, errori non memorizzati'() {
    const [tokyo, kyoto] = citiesOf('JP');
    const day = addDaysIso(T.todayIso(), 80);
    const asked = [];
    let broken = true;
    const ground = createGround(async (url) => {
      if (broken) return { ok: false, status: 503 };
      const u = new URL(url);
      if (u.pathname.endsWith('geocode')) return { ok: true, json: async () => [{ type: 'PLACE', country: 'PL', lat: 1, lon: 1 }, { type: 'PLACE', country: 'JP', lat: 35, lon: u.search.includes('Tokyo') ? 139 : 135 }] };
      const time = u.searchParams.get('time');
      asked.push(time);
      const leg = (mode, a, b, more) => ({ mode, from: { tz: 'Asia/Tokyo' }, to: { tz: 'Asia/Tokyo' }, startTime: `${time.slice(0, 10)}T${a}:00Z`, endTime: `${time.slice(0, 10)}T${b}:00Z`, duration: 60, ...more });
      const near = Date.parse(time) < Date.now() + 15 * 86400000;
      return { ok: true, json: async () => ({ itineraries: near ? [{ legs: [leg('SUBWAY', '14:00', '14:10'), leg('HIGHSPEED_RAIL', '14:20', '16:30', { displayName: 'ひかり501号', duration: 7800 })] }] : [] }) };
    });
    await assert.rejects(ground(tokyo, kyoto, 'train', day));
    broken = false;
    const res = await ground(tokyo, kyoto, 'train', day);
    const { id, ...o } = res.options[0];
    assert.deepEqual(o, { name: 'Hikari 501', fast: true, dep: '23:00', arr: '01:30', plus: 1, minutes: 150, changes: 1 });
    assert.equal((Date.parse(day) - Date.parse(res.day)) % (7 * 86400000), 0, 'stesso giorno della settimana');
    assert.equal(asked.length, 2);
    await ground(tokyo, kyoto, 'train', day);
    assert.equal(asked.length, 2, 'risposta riusata');
    assert.equal(estimate(kyoto, tokyo, o, { adults: 2, childrenAges: [8, 3] }), 205);
    const one = { adults: 1, childrenAges: [] };
    assert.equal(estimate(tokyo, citiesOf('IT')[0], o, one), null);
    assert.equal(estimate(kyoto, citiesOf('JP')[2], { name: 'Treno regionale JR', fast: false }, one), 3);
    assert.equal(estimate(kyoto, citiesOf('JP')[2], { name: 'Haruka 11', fast: false }, one), null);
  },
  'avvisi: testo e apertura del viaggio'() {
    const one = dropMessage('x1', 'Lisbona', [{ kind: 'flight', city: 'Lisbona', price: 1228, by: 45 }]);
    assert.equal(one.title, 'Il volo per Lisbona è sceso a €\u00a01.228');
    assert.match(one.body, /45 in meno/);
    const two = dropMessage('x1', 'Lisbona', [{ kind: 'flight', price: 228, by: 45 }, { kind: 'hotel', price: 400, by: 20 }]);
    assert.match(two.title, /volo e hotel sono scesi/);
    assert.match(two.body, /Volo .*228 .*Hotel .*400/);
    assert.equal(two.url, '#/t/x1');
  },
  async 'service worker: tocco sull’avviso'() {
    const on = {};
    const log = [];
    let windows = [];
    const self = {
      addEventListener: (n, f) => { on[n] = f; },
      registration: { scope: 'https://x.test/app/' },
      clients: { matchAll: async () => windows, openWindow: async (u) => log.push(['open', u]) }
    };
    vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, URL, caches: {} });
    const click = async (url) => {
      let p;
      on.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (x) => { p = x; } });
      await p;
    };
    await click('#/t/1');
    windows = [{ focus: async () => {}, navigate: async (u) => log.push(['nav', u]) }];
    await click('#/t/2');
    await click('https://evil.test/');
    assert.deepEqual(log, [['open', 'https://x.test/app/#/t/1'], ['nav', 'https://x.test/app/#/t/2'], ['nav', 'https://x.test/app/#/']]);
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
