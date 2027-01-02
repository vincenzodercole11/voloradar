// Collega stato, ricerche, account e interfaccia.
import { search } from './api.js';
import { placeFrom, searchName } from './airports.js';
import { citiesOf, countryNamed, countryOf, customCity } from './countries.js';
import { createGround } from './ground.js';
import { createStore } from './core/store.js';
import { createQuotes } from './core/quotes.js';
import { createSync } from './core/sync.js';
import {
  applyResults, bookItem, copyTrip, createTrip, currentQuote, filtersOf, hotelFiltersOf, hotelKinds, minNights, nights, normalizeGroup, pinItem, setDates, setDestination, setLeg, setRoute,
  shiftDeparture, stopsOf, tripName
} from './core/trip.js';
import { addDaysIso } from './italianCalendar.js';
import * as cloud from './supabaseClient.js';
import { disablePush, enablePush, pushStatus } from './push.js';
import { createTranslator } from './translate.js';
import { tripCalendar } from './calendar.js';
import { homeView, tripView, tripText } from './ui/views.js';
import {
  accountSheet, addItemSheet, budgetSheet, citiesSheet, datesSheet, editItemSheet, groupSheet, legSheet, mergeStops, placeSheet, quoteSheet, routeSheet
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
  root.innerHTML = trip ? tripView({ trip, user: name, quotes, push }) : homeView({ trips: store.list(), user: name });
  document.title = trip ? `${tripName(trip)} · OurTrip` : 'OurTrip';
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
  quotes.ensure(id);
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
  refresh: () => quotes.refresh(currentId()),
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
  'edit-budget': () => budgetSheet({ trip: tripNow(), onSave: (budget) => change((t) => ({ ...t, budget })) }),
  'open-leg': (i) => legSheet({
    getTrip: tripNow, index: Number(i), quotes, ground, onSave: (leg) => change((t) => setLeg(t, Number(i), leg))
  }),
  'open-flight': () => openQuote('flight'),
  'open-hotel': (kind) => openQuote(kind || 'hotel'),
  'add-item': () => addItemSheet({ getTrip: tripNow, quotes, translator, actions: tripActions }),
  'edit-item': (id) => editItemSheet({ getTrip: tripNow, id, actions: tripActions }),
  shorter: (hours) => tripActions.setFilters({ hours: Number(hours) }),
  async share() {
    const trip = tripNow();
    const text = tripText(trip);
    try {
      if (navigator.share) return await navigator.share({ title: tripName(trip), text });
      await navigator.clipboard.writeText(text);
      toast('Riepilogo copiato: incollalo in chat.');
    } catch (err) {
      if (err?.name !== 'AbortError') toast('Non riesco a condividere il riepilogo.');
    }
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

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]');
  if (el) actions[el.dataset.do]?.(el.dataset.arg);
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
  if (currentId()) quotes.ensure(currentId());
});
// Un'altra scheda ha modificato i dati
window.addEventListener('storage', (e) => { if (e.key?.startsWith('voloradar_')) store.reload(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (user) sync.pull();
  quotes.forgetErrors();
  if (currentId()) quotes.ensure(currentId());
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
if (currentId()) quotes.ensure(currentId());
cloud.onAuthStateChange((u) => { if (u) setUser(u); });
cloud.initSupabase().then(({ user: u }) => { if (u) setUser(u); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
