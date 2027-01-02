// Collega stato, ricerche, account e interfaccia.
import { search } from './api.js';
import { coordsOf, placeFrom, searchName } from './airports.js';
import { citiesOf, countryNamed, countryOf, customCity } from './countries.js';
import { createGround } from './ground.js';
import { createStore } from './core/store.js';
import { createQuotes } from './core/quotes.js';
import { createSync } from './core/sync.js';
import {
  applyResults, bookItem, copyTrip, createTrip, currentQuote, filtersOf, isValidTrip, hotelFiltersOf, hotelKind, hotelKinds, minNights, newId, stay, todayIso, versionsOf, nights, normalizeGroup, pinItem, setDates, setDestination, setLeg, setRoute,
  shiftDeparture, stopsOf, tripName
} from './core/trip.js';
import { addDaysIso } from './italianCalendar.js';
import * as cloud from './supabaseClient.js';
import { disablePush, enablePush, pushStatus } from './push.js';
import { createTranslator } from './translate.js';
import { createWeather } from './weather.js';
import { todosOf } from './checklist.js';
import { tripCalendar } from './calendar.js';
import { homeView, sharedView, tripView, tripText } from './ui/views.js';
import { bindCharts } from './ui/chart.js';
import {
  accountSheet, addItemSheet, budgetSheet, citiesSheet, datesSheet, editItemSheet, groupSheet, legSheet, mergeStops, placeSheet, quoteSheet, routeSheet, shareSheet, todoSheet, compareSheet
} from './ui/sheets.js';

const root = document.getElementById('app');
const toastEl = document.getElementById('toast');

let user = null;
let syncState = '';
let accountPanel = null;
let push = 'unsupported';

const store = createStore(localStorage);
const quotes = createQuotes({ store, search, onChange: requestRender });
const ground = createGround();
const translator = createTranslator();
const weather = createWeather();

// Clima di ogni tappa: la posizione è quella della città, o dell'aeroporto se non si trova
async function spotOf(stop) {
  const airport = () => { const c = coordsOf(stop.gate?.iata || stop.iata); return c ? { lat: c[0], lon: c[1] } : null; };
  if (!stop.query) return airport() || ground.locate({ ...stop, query: searchName(stop) }).catch(() => null);
  return (await ground.locate(stop).catch(() => null)) || airport();
}
async function loadWeather(id) {
  const trip = store.get(id);
  if (!trip || trip.ret < todayIso()) return;
  await Promise.all(hotelKinds(trip).map(async (kind) => {
    const { stop, checkIn, checkOut } = stay(trip, kind);
    if (weather.get(stop.city, checkIn, checkOut)) return;
    const spot = await spotOf(stop);
    if (spot && await weather.load(spot, stop.city, checkIn, checkOut)) requestRender();
  }));
}

// Voti del gruppo sulle attività di un viaggio condiviso
const voter = () => {
  let id = localStorage.getItem('ourtrip-voter');
  if (!id) localStorage.setItem('ourtrip-voter', id = crypto.randomUUID());
  return id;
};
let votes = { token: null, map: {} };
const votesFor = (token) => (token && votes.token === token ? votes.map : {});
async function loadVotes(token) {
  if (!token) return;
  try {
    const map = (await cloud.fetchVotes(token, voter())) || {};
    votes = { token, map };
    requestRender();
  } catch (err) {
    console.warn('Voti non scaricati:', err?.message || err);
  }
}

// Tutto ciò che serve dalla rete per il viaggio aperto. Senza connessione si guardano i dati salvati.
function warm(id) {
  if (!navigator.onLine) return;
  quotes.ensure(id);
  loadWeather(id);
  loadVotes(store.get(id)?.shareToken);
}
const sync = createSync({
  store,
  cloud,
  findPlace: placeFrom,
  onState(s) {
    syncState = s;
    if (user) accountPanel?.draw();
  }
});

store.subscribe(() => {
  requestRender();
  sync.schedule();
});

// ---------- Disegno ----------
const currentId = () => location.hash.match(/^#\/t\/([\w-]+)$/)?.[1] || null;
// Un viaggio aperto da un link condiviso: #/s/<codice>
const sharedToken = () => location.hash.match(/^#\/s\/([a-f0-9]{32,64})$/)?.[1] || null;
let shared = { token: null, trip: null, error: '' };
async function loadShared() {
  const token = sharedToken();
  if (!token) return;
  if (shared.token !== token) shared = { token, trip: null, error: '' };
  requestRender();
  try {
    const trip = await cloud.fetchShared(token);
    if (sharedToken() !== token) return;
    shared = isValidTrip(trip) ? { token, trip, error: '' } : { token, trip: null, error: 'gone' };
    if (shared.trip) loadVotes(token);
  } catch (err) {
    console.warn('Viaggio condiviso non scaricato:', err?.message || err);
    if (sharedToken() !== token) return;
    shared = { ...shared, error: shared.trip ? '' : 'offline' };
  }
  requestRender();
}
const shareUrl = (token) => `${location.origin}${location.pathname}#/s/${token}`;
async function send(data, copied) {
  try {
    if (navigator.share) return await navigator.share(data);
    await navigator.clipboard.writeText(data.url || data.text);
    toast(copied);
  } catch (err) {
    if (err?.name !== 'AbortError') toast('Non riesco a condividere.');
  }
}

let queued = false;
function requestRender() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    render();
  });
}

function render() {
  const name = user && (user.user_metadata?.full_name?.split(' ')[0] || user.email?.split('@')[0] || 'Account');
  const trip = currentId() && store.get(currentId());
  if (currentId() && !trip) {
    history.replaceState(null, '', '#/');
  }
  const key = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const guest = sharedToken() && shared.token === sharedToken() ? shared : null;
  const climate = (i) => { const { stop, checkIn, checkOut } = stay(trip, hotelKind(i)); return weather.get(stop.city, checkIn, checkOut); };
  const page = guest ? sharedView({ shared: { ...guest, votes: votesFor(guest.token) }, user: name })
    : trip ? tripView({ trip, user: name, quotes, push, versions: versionsOf(trip, store.list()).length, weather: climate, votes: votesFor(trip.shareToken) })
      : homeView({ trips: store.list(), user: name });
  root.innerHTML = `${navigator.onLine ? '' : '<p class="offline" role="status">Senza connessione: vedi i dati salvati su questo dispositivo.</p>'}${page}`;
  const titled = guest?.trip || trip;
  document.title = titled ? `${tripName(titled)} · OurTrip` : 'OurTrip';
  if (key) root.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

let toastTimer;
function toast(text, undo) {
  toastEl.replaceChildren(document.createTextNode(text));
  if (undo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Annulla';
    b.addEventListener('click', () => { toastEl.hidden = true; undo(); });
    toastEl.append(b);
  }
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 7000);
}

// ---------- Azioni sul viaggio aperto ----------
const tripNow = () => store.get(currentId());
function change(fn) {
  const id = currentId();
  store.update(id, fn);
  warm(id);
}

const tripActions = {
  update: change,
  setFilters: (patch) => change((t) => {
    const next = { ...t, filters: { ...filtersOf(t), ...patch } };
    // Il "più economico" cambia con il filtro: va ricalcolato dalla ricerca
    return currentQuote(t, 'flight')?.mode === 'auto' ? { ...next, flight: null } : next;
  }),
  setHotelFilters: (patch) => change((t) => {
    const next = { ...t, hotelFilters: { ...hotelFiltersOf(t), ...patch } };
    for (const k of hotelKinds(t)) if (currentQuote(t, k)?.mode === 'auto') next[k] = null;
    return next;
  }),
  pin: (kind, item) => change((t) => pinItem(t, kind, item)),
  followCheapest: (kind, items) => change((t) =>
    t[kind]?.mode === 'auto' && currentQuote(t, kind) ? t : applyResults({ ...t, [kind]: null }, kind, items)),
  book: (kind, price) => change((t) => bookItem(t, kind, price)),
  unbook: (kind) => change((t) => ({ ...t, [kind]: null })),
  saveItem: (item) => change((t) => ({
    ...t,
    items: t.items.some((i) => i.id === item.id) ? t.items.map((i) => (i.id === item.id ? item : i)) : [...t.items, item]
  })),
  removeItem: (id) => change((t) => ({ ...t, items: t.items.filter((i) => i.id !== id) }))
};

// ---------- Tappe ----------
function pickCities(countries, selected, onPick, active) {
  citiesSheet({
    countries,
    active,
    selected,
    citiesOf,
    custom: customCity,
    onPick,
    onAddCountry: (picked) => placeSheet({
      title: 'Quale altro Paese?',
      onCountry: (c) => pickCities(countries.some((x) => x.iso === c.iso) ? countries : [...countries, c], picked, onPick, c.iso)
    })
  });
}
const countriesIn = (stops) => [...new Set(stops.map((s) => s.country))].map(countryNamed);
// L'aeroporto della prima città che ne ha uno, o quello principale del Paese
const firstGate = (stops) => stops.find((s) => s.gate)?.gate || citiesOf(countriesIn(stops)[0].iso).find((c) => c.gate).gate;

// Una città sola con il suo aeroporto è una meta semplice
function withStops(trip, { stops, returnFirst = false }) {
  const [only] = stops;
  if (stops.length === 1 && only.gate?.city === only.city) {
    const t = trip.route || trip.destination.iata !== only.gate.iata ? setDestination(trip, only.gate) : trip;
    return only.nights && only.nights !== nights(t) ? setDates(t, { dep: t.dep, ret: addDaysIso(t.dep, only.nights), center: t.center }) : t;
  }
  return setRoute(trip, { returnFirst, stops }, firstGate(stops));
}

function editRoute(draft) {
  routeSheet({
    dep: tripNow().dep,
    ...draft,
    onSave(next, s) { change((t) => withStops(t, next)); s.close(); },
    onCities: (now) => pickCities(countriesIn(now.stops), now.stops, (cities) => editRoute({
      ...now,
      stops: mergeStops(now.stops, cities, now.stops.reduce((n, s) => n + s.nights, 0))
    })),
    onPlace: editPlace
  });
}

function editPlace() {
  placeSheet({
    title: 'Dove andiamo?',
    exclude: tripNow().origin.iata,
    onPick(destination, s) { change((t) => setDestination(t, destination)); s.close(); },
    onCountry: (country) => pickCities([country], [], (cities) =>
      editRoute({ stops: mergeStops([], cities, nights(tripNow())) }))
  });
}

function editStops() {
  const trip = tripNow();
  if (trip.route) return editRoute({ stops: stopsOf(trip), returnFirst: trip.route.returnFirst });
  const { destination } = trip;
  const country = countryOf(destination.iata);
  if (!country) return editPlace();
  const here = citiesOf(country.iso).find((c) => c.city === destination.city) ||
    { city: destination.city, query: searchName(destination), gate: destination, country: country.name };
  pickCities([country], [here], (cities) => editRoute({ stops: mergeStops([], cities, nights(trip)) }));
}

function newTrip() {
  const p = store.profile();
  let origin = placeFrom(p.defaultOrigin) || { iata: 'ROM', city: 'Roma' };
  const askOrigin = () => placeSheet({
    title: 'Da dove partite?',
    onPick(place) {
      origin = place;
      store.setProfile({ defaultOrigin: place.iata, defaultOriginLabel: `${place.city} (${place.iata})` });
      askDestination();
    }
  });
  const askDestination = () => placeSheet({
    title: 'Dove andiamo?',
    exclude: origin.iata,
    origin,
    onOrigin: askOrigin,
    onPick: (destination) => askDates(destination),
    onCountry: (country) => pickCities([country], [], (cities) => askDates(firstGate(cities), cities))
  });
  const askDates = (destination, cities) => datesSheet({
      min: cities?.length,
      onPick: (dates) => groupSheet({
        store,
        selected: store.profile().activeGroupId,
        onPick(group, sheet) {
          sheet.close();
          const base = createTrip({ origin, destination, ...dates, group });
          const trip = store.add(cities ? withStops(base, { stops: mergeStops([], cities, nights(base)) }) : base);
          location.hash = `#/t/${trip.id}`;
        }
      })
  });
  askDestination();
}

const openQuote = (kind) => quoteSheet({ kind, getTrip: tripNow, quotes, actions: tripActions });

const actions = {
  'new-trip': newTrip,
  account() {
    accountPanel = accountSheet({ getUser: () => user, auth, syncState: () => syncState });
  },
  watch() {
    change((t) => ({ ...t, watch: true }));
    if (!user) actions.account();
    else if (push === 'off') actions.push();
  },
  async push() {
    try {
      setPush(await enablePush(user.id));
    } catch (err) {
      console.warn('Avvisi non attivati:', err?.message || err);
      toast('Non riesco ad attivare gli avvisi. Riprova tra poco.');
    }
  },
  unwatch: () => change((t) => ({ ...t, watch: false })),
  refresh: () => (navigator.onLine ? quotes.refresh(currentId()) : toast('Senza connessione non posso aggiornare i prezzi.')),
  compare: () => compareSheet({ trips: versionsOf(tripNow(), store.list()), current: currentId() }),
  // Le spunte non toccano i prezzi: niente nuove ricerche
  todo: (id) => store.update(currentId(), (t) => ({ ...t, todos: todosOf(t).map((x) => (x.id === id ? { ...x, done: !x.done } : x)) })),
  'drop-todo': (id) => store.update(currentId(), (t) => ({ ...t, todos: todosOf(t).filter((x) => x.id !== id) })),
  'add-todo': () => todoSheet({ onSave: (text) => store.update(currentId(), (t) => ({ ...t, todos: [...todosOf(t), { id: newId(), text, done: false }] })) }),
  async like(id) {
    const token = sharedToken();
    const before = votesFor(token)[id] || { n: 0, mine: false };
    const set = (v) => { votes = { token, map: { ...votesFor(token), [id]: v } }; requestRender(); };
    set({ n: before.n + (before.mine ? -1 : 1), mine: !before.mine });
    try {
      await cloud.voteItem(token, id, voter(), !before.mine);
    } catch (err) {
      console.warn('Voto non salvato:', err?.message || err);
      set(before);
      toast('Voto non salvato. Riprova.');
    }
  },
  'pick-date': (dep) => change((t) => (dep === t.dep ? t : shiftDeparture(t, dep))),
  'edit-destination': () => (tripNow().route ? editStops() : editPlace()),
  'edit-stops': editStops,
  'edit-origin': () => placeSheet({
    title: 'Da dove partite?',
    exclude: tripNow().destination.iata,
    onPick(origin, s) { change((t) => ({ ...t, origin })); s.close(); }
  }),
  'edit-dates': () => datesSheet({ ...tripNow(), min: minNights(tripNow()), onPick(d, s) { change((t) => setDates(t, d)); s.close(); } }),
  'edit-group': () => groupSheet({
    store,
    selected: tripNow().group.id,
    onPick(group, s) { change((t) => ({ ...t, group: normalizeGroup(group), rooms: null })); s.close(); }
  }),
  'edit-budget': () => budgetSheet({ trip: tripNow(), onSave: (budget, budgetPer) => change((t) => ({ ...t, budget, budgetPer })) }),
  flex: () => change((t) => setDates(t, { dep: t.dep, ret: t.ret, flex: 3, center: t.dep })),
  'open-leg': (i) => legSheet({
    getTrip: tripNow, index: Number(i), quotes, ground, onSave: (leg) => change((t) => setLeg(t, Number(i), leg))
  }),
  'open-flight': () => openQuote('flight'),
  'open-hotel': (kind) => openQuote(kind || 'hotel'),
  'add-item': () => addItemSheet({ getTrip: tripNow, quotes, translator, actions: tripActions }),
  'edit-item': (id) => editItemSheet({ getTrip: tripNow, id, actions: tripActions }),
  shorter: (hours) => tripActions.setFilters({ hours: Number(hours) }),
  share() {
    const id = currentId();
    shareSheet({
      getTrip: tripNow,
      linkOf: (t) => (t.shareToken ? shareUrl(t.shareToken) : ''),
      signedIn: () => Boolean(user),
      async makeLink() {
        // Il link mostra la copia online: prima va caricata l'ultima versione
        await sync.flush();
        if (store.dirty().some((t) => t.id === id)) throw new Error('viaggio non ancora online');
        const token = await cloud.shareTrip(id);
        if (!token) throw new Error('link non creato');
        store.update(id, (t) => ({ ...t, shareToken: token }));
      },
      async stopLink() {
        await cloud.unshareTrip(id);
        store.update(id, ({ shareToken: _old, ...t }) => t);
        toast('Link disattivato: chi lo apre non vede più il viaggio.');
      },
      sendLink: () => send({ title: tripName(tripNow()), url: shareUrl(tripNow().shareToken) }, 'Link copiato: incollalo in chat.'),
      sendText: () => send({ title: tripName(tripNow()), text: tripText(tripNow()) }, 'Riepilogo copiato: incollalo in chat.'),
      login: actions.account
    });
  },
  'reload-shared': loadShared,
  'import-shared'() {
    if (!shared.trip) return;
    const copy = store.add(copyTrip(shared.trip, store.list()));
    location.hash = `#/t/${copy.id}`;
    toast(`Salvato tra i tuoi viaggi: ${tripName(copy)}.`);
  },
  calendar() {
    const trip = tripNow();
    const url = URL.createObjectURL(new Blob([tripCalendar(trip)], { type: 'text/calendar' }));
    const name = tripName(trip).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const a = Object.assign(document.createElement('a'), { href: url, download: `ourtrip-${name}.ics` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('Calendario scaricato: aprilo per aggiungere gli eventi.');
  },
  'copy-trip'() {
    const copy = store.add(copyTrip(tripNow(), store.list()));
    location.hash = `#/t/${copy.id}`;
    toast(`Copia creata: ${tripName(copy)}.`);
  },
  'delete-trip'() {
    const trip = store.remove(currentId());
    location.hash = '#/';
    toast(`Viaggio eliminato: ${tripName(trip)}.`, () => store.add(trip));
  }
};

bindCharts(root);
root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]');
  if (el) actions[el.dataset.do]?.(el.dataset.arg);
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
  if (currentId()) warm(currentId());
  loadShared();
});
// Un'altra scheda ha modificato i dati
window.addEventListener('storage', (e) => { if (e.key?.startsWith('voloradar_')) store.reload(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (user) sync.pull();
  loadShared();
  quotes.forgetErrors();
  if (currentId()) warm(currentId());
});

// ---------- Account ----------
let savedProfile = '';
async function loadProfile() {
  try {
    const row = await cloud.fetchTravelerProfile(user.id);
    if (row) {
      store.setProfile({
        defaultOrigin: row.default_origin || store.profile().defaultOrigin,
        defaultOriginLabel: row.default_origin_label || store.profile().defaultOriginLabel,
        activeGroupId: row.active_group_id || store.profile().activeGroupId,
        groups: Array.isArray(row.groups_json) && row.groups_json.length ? row.groups_json.map(normalizeGroup) : store.profile().groups
      });
      savedProfile = JSON.stringify(store.profile());
    }
    await pushProfile();
    store.subscribe(pushProfile);
  } catch (err) {
    console.warn('Profilo non sincronizzato:', err?.message || err);
  }
}
async function pushProfile() {
  const snapshot = JSON.stringify(store.profile());
  if (!user || snapshot === savedProfile) return;
  savedProfile = snapshot;
  try {
    await cloud.saveTravelerProfile(user.id, store.profile());
  } catch {
    savedProfile = '';
  }
}

function setPush(next) {
  push = next;
  requestRender();
}
// Con il permesso già dato rinnova l'iscrizione di questo dispositivo, altrimenti resta il pulsante
async function refreshPush() {
  const uid = user.id;
  let next = pushStatus();
  if (next === 'granted') next = await enablePush(uid).catch(() => 'off');
  if (user?.id === uid) setPush(next);
}

function setUser(next) {
  if (next?.id === user?.id) return;
  user = next;
  requestRender();
  if (user) {
    loadProfile();
    sync.start(user.id);
    refreshPush();
  }
}

const auth = {
  async login(email, password) { setUser(await cloud.signInWithEmail(email, password)); },
  async signup(email, password) {
    const res = await cloud.signUpWithEmail(email, password);
    if (!res?.session) return 'Ti abbiamo inviato un’email: apri il link per confermare l’account.';
    setUser(res.session.user);
  },
  google: () => cloud.signInWithGoogle().then(() => ''),
  async signOut() {
    await sync.stop();
    await disablePush().catch((err) => console.warn('Avvisi non disattivati:', err?.message || err));
    await cloud.signOutUser();
    setUser(null);
    // Su questo dispositivo restano solo i viaggi non ancora nel cloud
    store.forgetSynced();
  }
};

render();
if (currentId()) warm(currentId());
loadShared();
window.addEventListener('offline', requestRender);
window.addEventListener('online', () => {
  requestRender();
  quotes.forgetErrors();
  if (currentId()) warm(currentId());
  loadShared();
});
cloud.onAuthStateChange((u) => { if (u) setUser(u); });
cloud.initSupabase().then(({ user: u }) => { if (u) setUser(u); });
// Dopo la prima visita l'app si apre anche senza rete: il service worker conserva i file appena caricati
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(async () => {
    const reg = await navigator.serviceWorker.ready;
    const files = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(`${location.origin}/`) && !u.includes('?'));
    reg.active?.postMessage({ cache: [location.origin + location.pathname, ...files] });
  }).catch(() => {});
}
