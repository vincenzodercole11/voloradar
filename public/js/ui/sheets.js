import { html } from './html.js';
import { openSheet } from './sheet.js';
import { ICONS, airportName, filterText, hotelFilterText, legLines, rideText } from './views.js';
import { DAY_PARTS, estimate } from '../ground.js';
import { googleFlightsUrl } from '../googleFlights.js';
import { MONTHS, dateRange, dayMonth, euro, groupText, plural, weekday } from './format.js';
import { addDaysIso, getItalianHolidaysMap, getItalianRedDayInfo } from '../italianCalendar.js';
import { findAirports, searchName, stripAccents } from '../airports.js';
import { findCountries } from '../countries.js';
import {
  HOURS, NO_FILTERS, NO_HOTEL_FILTERS, carPlan, costs, currentQuote, hasHotelFilters, hotelFiltersOf, daysBetween, eligible, filtersOf, fitNights, hasFilters, hotelKind, isOpenJaw, itemKey, legTo, moveNight, newId, nights, normalizeGroup,
  returnFrom, roomsFor, stay, stopsOf, todayIso, trend, tripName
} from '../core/trip.js';

const head = (title) => html`
  <div class="sheet-head"><h2>${title}</h2>
    <button type="button" class="icon-btn" data-close aria-label="Chiudi">${ICONS.close}</button></div>`;

const stepper = (key, label, hint, value, min, max) => html`
  <div class="field-row"><span>${label}${hint ? html`<small class="muted">${hint}</small>` : ''}</span>
    <span class="stepper">
      <button type="button" class="icon-btn" data-step="${key}" data-by="-1" data-key="${key}-" aria-label="Meno: ${label}" ${value <= min ? html`disabled` : ''}>${ICONS.minus}</button>
      <output>${value}</output>
      <button type="button" class="icon-btn" data-step="${key}" data-by="1" data-key="${key}+" aria-label="Più: ${label}" ${value >= max ? html`disabled` : ''}>${ICONS.plus}</button>
    </span></div>`;

const segmented = (name, label, options, value) => html`
  <div class="segmented" role="group" aria-label="${label}">
    ${options.map(([v, text]) => html`<button type="button" data-seg="${name}" data-val="${v}" data-key="${name}-${v}" aria-pressed="${String(v) === String(value) ? 'true' : 'false'}">${text}</button>`)}
  </div>`;

const on = (el, sel, type, fn) => el.querySelectorAll(sel).forEach((n) => n.addEventListener(type, (e) => fn(n, e)));

// Importi scritti all'italiana: "1.234,50" o "45,5"
export function parseAmount(text) {
  const s = String(text).replace(/[€\s]/g, '');
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
  return s !== '' && Number.isFinite(n) && n >= 0 ? n : null;
}

// ---------- Luogo ----------
export function placeSheet({ title, exclude, origin, onOrigin, onPick, onCountry }) {
  const hint = !onCountry ? 'Città o aeroporto' : onPick ? 'Paese, città o aeroporto' : 'Paese';
  let matches = [];
  let active = -1;
  const sheet = openSheet({
    view: () => html`${head(title)}
      <div class="sheet-body">
        ${origin ? html`<p class="muted">Partenza da <button type="button" class="token" id="changeOrigin">${origin.city}</button></p>` : ''}
        <input class="input" id="placeInput" type="search" placeholder="${hint}" aria-label="${title}" role="combobox" aria-expanded="true" aria-controls="placeList" autocomplete="off" autocorrect="off" spellcheck="false" autofocus />
        <ul class="options" id="placeList" role="listbox" aria-label="Risultati"></ul>
      </div>`,
    bind(el) {
      const input = el.querySelector('#placeInput');
      const list = el.querySelector('#placeList');
      const render = () => {
        const countries = onCountry ? findCountries(input.value) : [];
        matches = [...countries, ...(onPick ? findAirports(input.value).filter((a) => a.iata !== exclude) : [])].slice(0, 8);
        if (active >= matches.length) active = -1;
        list.innerHTML = matches.length
          ? html`${matches.map((a, i) => html`
              <li class="option ${i === active ? 'is-active' : ''}" id="place-${i}" role="option" aria-selected="${i === active ? 'true' : 'false'}" data-i="${i}">
                ${a.iso && a.name && !a.iata ? html`<span class="row-title">${a.name}</span><span class="muted">Paese</span>
                <span class="muted row-sub">Scegli le città dalla lista</span>` : html`<span class="row-title">${a.city}</span><span class="muted">${a.iata}</span>
                <span class="muted row-sub">${a.isCity ? 'Tutti gli aeroporti' : a.name} · ${a.country}</span>`}
              </li>`)}`
          : html`<li class="muted">Nessun luogo con questo nome. Prova con la città più vicina.</li>`;
        input.setAttribute('aria-activedescendant', active >= 0 ? `place-${active}` : '');
      };
      const pick = (i) => {
        const m = matches[i];
        if (!m) return;
        if (m.iata) onPick({ iata: m.iata, city: m.city }, sheet);
        else onCountry(m, sheet);
      };
      input.addEventListener('input', () => { active = input.value.trim() ? 0 : -1; render(); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % (matches.length || 1);
          render();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          pick(active);
        }
      });
      list.addEventListener('click', (e) => {
        const li = e.target.closest('[data-i]');
        if (li) pick(Number(li.dataset.i));
      });
      el.querySelector('#changeOrigin')?.addEventListener('click', () => onOrigin());
      render();
    }
  });
  return sheet;
}

// ---------- Tappe ----------
const MAX_STOPS = 8;

// Scelta delle città, nell'ordine di visita
export function citiesSheet({ countries, active, citiesOf, custom, selected = [], onPick, onAddCountry }) {
  const same = (a, b) => a.query === b.query;
  let picked = [...selected];
  let shown = [];
  let iso = active || countries[0].iso;
  const sheet = openSheet({
    view: () => html`${head('Quali città?')}
      <div class="sheet-body">
        <div class="countries">
          ${countries.map((c) => html`<button type="button" class="chip" data-iso2="${c.iso}" data-key="c-${c.iso}" aria-pressed="${c.iso === iso ? 'true' : 'false'}">${c.name}</button>`)}
          <button type="button" class="link" id="addCountry">Aggiungi un Paese</button>
        </div>
        <p class="muted">Tocca le città nell’ordine in cui le visitate.</p>
        <input class="input" id="cityInput" type="search" placeholder="Cerca o scrivi una città" aria-label="Cerca una città" autocomplete="off" autocorrect="off" spellcheck="false" />
        <ul class="options" id="cityList"></ul>
      </div>
      <div class="sheet-foot"><button type="button" class="btn btn-main" id="citiesOk"></button></div>`,
    bind(el) {
      const input = el.querySelector('#cityInput');
      const list = el.querySelector('#cityList');
      const ok = el.querySelector('#citiesOk');
      const render = () => {
        const text = input.value.trim();
        const q = stripAccents(text);
        const pool = q ? countries.flatMap((c) => citiesOf(c.iso)) : citiesOf(iso);
        const rest = pool.filter((c) => !picked.some((p) => same(p, c)));
        shown = (q ? [...picked, ...rest].filter((c) => stripAccents(`${c.city} ${c.query}`).includes(q)) : [...picked, ...rest]).slice(0, 24);
        if (q.length > 1 && !shown.some((c) => stripAccents(c.city) === q)) shown.push(custom(iso, text));
        list.innerHTML = html`${shown.map((c, i) => {
          const n = picked.findIndex((p) => same(p, c)) + 1;
          return html`<li><button type="button" class="option ${n ? 'is-active' : ''}" data-city="${i}" aria-pressed="${n ? 'true' : 'false'}" ${!n && picked.length >= MAX_STOPS ? html`disabled` : ''}>
            <span class="row-title">${c.city}</span><span class="badge" aria-hidden="true">${n || ''}</span>
            <span class="muted row-sub">${[countries.length > 1 && c.country, c.gate && c.gate.city !== c.city && `aeroporto di ${c.gate.city}`].filter(Boolean).join(' · ')}</span>
          </button></li>`;
        })}`;
        ok.disabled = !picked.length;
        ok.textContent = picked.length ? `Continua con ${plural(picked.length, 'città', 'città')}` : 'Scegli almeno una città';
      };
      const toggle = (c) => {
        if (!c) return;
        if (picked.some((p) => same(p, c))) picked = picked.filter((p) => !same(p, c));
        else if (picked.length < MAX_STOPS) picked.push(c);
        input.value = '';
        render();
      };
      input.addEventListener('input', render);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (input.value.trim()) toggle(shown[0]); } });
      list.addEventListener('click', (e) => {
        const b = e.target.closest('[data-city]');
        if (b) toggle(shown[Number(b.dataset.city)]);
      });
      on(el, '[data-iso2]', 'click', (b) => { iso = b.dataset.iso2; sheet.draw(); });
      el.querySelector('#addCountry').addEventListener('click', () => onAddCountry(picked));
      ok.addEventListener('click', () => onPick(picked, sheet));
      render();
    }
  });
  return sheet;
}

// Notti, ordine e città del volo di ritorno
export function routeSheet({ dep, stops: initial, returnFirst = false, onSave, onCities, onPlace }) {
  let stops = initial.map((s) => ({ ...s }));
  let fixed = true;
  const keep = () => fixed && stops.length > 1;
  const sheet = openSheet({
    view() {
      const withGate = stops.filter((s) => s.gate);
      const first = withGate[0]?.gate;
      const last = withGate.at(-1)?.gate;
      let day = 0;
      const total = stops.reduce((n, s) => n + s.nights, 0);
      return html`${head('Itinerario')}
        <div class="sheet-body">
          ${stops.length > 1 ? html`${segmented('fixed', 'Date del viaggio', [['yes', 'Date fisse'], ['no', 'Durata libera']], fixed ? 'yes' : 'no')}
            <p class="muted">${fixed ? `${dateRange(dep, addDaysIso(dep, total))}: le notti passano da una città all’altra.` : 'Il ritorno si sposta con le notti.'}</p>` : ''}
          <ol class="stops">${stops.map((s, i) => {
            const from = addDaysIso(dep, day);
            day += s.nights;
            return html`<li>
              ${stepper(`n${i}`, s.city, `${plural(s.nights, 'notte', 'notti')}, ${dateRange(from, addDaysIso(dep, day))}`, s.nights, 1, keep() && !moveNight(stops, i, 1) ? s.nights : 30)}
              ${stops.length > 1 ? html`<p class="stop-actions">
                ${i ? html`<button type="button" class="link" data-up="${i}" data-key="up-${i}" aria-label="Sposta prima ${s.city}">Sposta prima</button>` : ''}
                <button type="button" class="link" data-drop="${i}" data-key="drop-${i}" aria-label="Togli ${s.city}">Togli</button></p>` : ''}</li>`;
          })}</ol>
          <button type="button" class="btn" id="addCity">Aggiungi o cambia città</button>
          ${first && last.iata !== first.iata ? html`<p class="field-label">Volo di ritorno da</p>
            ${segmented('back', 'Volo di ritorno da', [['last', last.city], ['first', first.city]], returnFirst ? 'first' : 'last')}` : ''}
          <button type="button" class="link" id="otherPlace">Scegli un’altra meta</button>
        </div>
        <div class="sheet-foot"><button type="button" class="btn btn-main" id="routeOk">Salva · ${dateRange(dep, addDaysIso(dep, total))}</button></div>`;
    },
    bind(el) {
      on(el, '[data-step]', 'click', (b) => {
        const i = Number(b.dataset.step.slice(1));
        const by = Number(b.dataset.by);
        if (keep()) stops = moveNight(stops, i, by) || stops;
        else stops[i].nights += by;
        sheet.draw();
      });
      on(el, '[data-seg="fixed"]', 'click', (b) => { fixed = b.dataset.val === 'yes'; sheet.draw(); });
      on(el, '[data-up]', 'click', (b) => { const i = Number(b.dataset.up); stops.splice(i - 1, 0, ...stops.splice(i, 1)); sheet.draw(); });
      on(el, '[data-drop]', 'click', (b) => {
        const i = Number(b.dataset.drop);
        const [gone] = stops.splice(i, 1);
        if (fixed) stops[Math.max(0, i - 1)].nights += gone.nights;
        sheet.draw();
      });
      on(el, '[data-seg="back"]', 'click', (b) => { returnFirst = b.dataset.val === 'first'; sheet.draw(); });
      on(el, '#addCity', 'click', () => onCities({ stops, returnFirst }));
      on(el, '#otherPlace', 'click', () => onPlace());
      on(el, '#routeOk', 'click', () => onSave({ stops, returnFirst }, sheet));
    }
  });
  return sheet;
}
// Come si va da una tappa alla successiva
export const MODES = { train: 'Treno', bus: 'Bus', car: 'Auto', flight: 'Volo' };
export function legSheet({ getTrip, index, quotes, ground, onSave }) {
  const { group } = getTrip();
  const day = stay(getTrip(), hotelKind(index)).checkIn;
  const stops = stopsOf(getTrip());
  const [from, to] = [stops[index - 1], stops[index]];
  const canFly = from.gate && to.gate && from.gate.iata !== to.gate.iata;
  const saved = legTo(getTrip(), index);
  let mode = saved?.mode || (canFly && from.country !== to.country ? 'flight' : 'train');
  let flights = null;
  let failed = false;
  // Treni, bus e auto
  let hour = 8;
  let rides = null;
  let ridesDay = day;
  let ridesFailed = false;
  let pick = saved?.ride && saved.day === day ? saved.ride : null;
  let price = saved && saved.mode !== 'flight' && saved.price ? String(saved.price) : '';
  let guess = Boolean(saved?.approx);
  const sameRide = (a, b) => Boolean(a && b) && a.name === b.name && a.dep === b.dep;
  async function loadRides() {
    const asked = `${mode}${hour}`;
    rides = null;
    ridesFailed = false;
    let res = null;
    try { res = await ground(from, to, mode, day, hour); } catch { /* servizio non raggiungibile */ }
    if (asked !== `${mode}${hour}`) return;
    rides = res?.options || [];
    ridesDay = res?.day || day;
    ridesFailed = !res;
    sheet.draw();
  }
  const rideList = () => {
    if (!rides) return html`<p class="muted loading" role="status">Cerco gli orari</p>`;
    if (ridesFailed) return html`<p>Gli orari non rispondono.</p><button type="button" class="btn" id="retryRides">Riprova</button>`;
    if (!rides.length) return html`<p class="muted">${mode === 'car' ? 'Nessun percorso trovato in auto.' : `Negli orari pubblici non c’è ${mode === 'bus' ? 'un bus' : 'un treno'} per questa tratta.`}</p>
      ${mode === 'bus' ? html`<button type="button" class="btn" id="tryTrain">Vedi i treni</button>` : ''}`;
    return html`${ridesDay !== day ? html`<p class="muted">Gli orari del ${dayMonth(day)} non sono ancora usciti: questi sono del ${weekday(ridesDay)} ${dayMonth(ridesDay)}.</p>` : ''}
      <ul class="options">${rides.map((o, i) => {
        const cost = mode === 'train' ? estimate(from, to, o, group) : null;
        const active = sameRide(o, pick);
        return html`<li><button type="button" class="option ${active ? 'is-active' : ''}" data-ride="${i}" data-key="ride-${i}" aria-pressed="${active ? 'true' : 'false'}">
          <span class="row-title">${o.name}</span><span class="row-price">${cost ? `circa ${euro(cost)}` : ''}</span>
          <span class="muted row-sub">${rideText(o)}</span></button></li>`;
      })}</ul>`;
  };
  async function load() {
    flights = null;
    failed = false;
    flights = await quotes.legFlights(getTrip(), index);
    failed = !flights;
    if (mode === 'flight') sheet.draw();
  }
  const flightList = () => {
    if (failed) return html`<p>La ricerca non è riuscita.</p><button type="button" class="btn" id="retry">Riprova</button>`;
    if (!flights) return html`<p class="muted loading" role="status">Cerco i voli, può volerci fino a un minuto</p>`;
    if (!flights.length) return html`<p class="muted">Nessun volo per questa data.</p>`;
    return html`<ul class="options">${flights.map((f) => html`<li><button type="button" class="option" data-opt="${itemKey('flight', f)}">
      <span class="row-title">${f.airlineName}</span><span class="row-price">${euro(f.price)}</span>
      <span class="muted row-sub">${legLines(f.outbound, day)}</span></button></li>`)}</ul>`;
  };
  const maps = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from.query)}&destination=${encodeURIComponent(to.query)}`;
  const sheet = openSheet({
    view: () => html`${head(`${from.city} → ${to.city}`)}
      <div class="sheet-body">
        <p class="muted">${weekday(day)} ${dayMonth(day)}, ${groupText(group)}</p>
        ${segmented('mode', 'Mezzo', Object.entries(MODES).filter(([m]) => m !== 'flight' || canFly), mode)}
        ${mode === 'flight' ? flightList() : html`
          ${mode === 'car' ? '' : segmented('hour', 'Partenza', Object.entries(DAY_PARTS), hour)}
          ${rideList()}
          <a class="link" href="${maps}&travelmode=${mode === 'car' ? 'driving' : 'transit'}" target="_blank" rel="noopener noreferrer">Percorso su Google Maps</a>
          <form id="legForm" novalidate>
            <label class="field-label" for="legPrice">Costo per tutto il gruppo, in euro</label>
            <input class="input" id="legPrice" inputmode="decimal" autocomplete="off" placeholder="Se lo sai già" value="${price}" />
            ${guess && price ? html`<p class="muted">Prezzo indicativo della tariffa normale: correggilo quando compri i biglietti.</p>` : ''}
            <button type="submit" class="btn btn-main">Salva</button>
          </form>`}
        ${saved ? html`<button type="button" class="link danger" id="legClear">Togli lo spostamento</button>` : ''}
      </div>`,
    bind(el) {
      const setMode = (next) => {
        if (mode === next) return;
        mode = next;
        pick = null;
        if (guess) { price = ''; guess = false; }
        if (mode !== 'flight') loadRides();
        else if (!flights) load();
        sheet.draw();
      };
      on(el, '[data-seg="mode"]', 'click', (b) => setMode(b.dataset.val));
      on(el, '#tryTrain', 'click', () => setMode('train'));
      on(el, '[data-seg="hour"]', 'click', (b) => { hour = Number(b.dataset.val); loadRides(); sheet.draw(); });
      on(el, '#retryRides', 'click', () => { loadRides(); sheet.draw(); });
      on(el, '#legPrice', 'input', (i) => { price = i.value; guess = false; });
      on(el, '[data-ride]', 'click', (b) => {
        pick = rides[Number(b.dataset.ride)];
        const cost = mode === 'train' ? estimate(from, to, pick, group) : null;
        if (!price || guess) { price = cost ? String(cost) : ''; guess = Boolean(cost); }
        sheet.draw();
      });
      on(el, '#retry', 'click', () => { load(); sheet.draw(); });
      on(el, '[data-opt]', 'click', (b) => {
        const flight = flights.find((f) => itemKey('flight', f) === b.dataset.opt);
        onSave({ mode, price: flight.price, flight, day });
        sheet.close();
      });
      on(el, '#legClear', 'click', () => { onSave(null); sheet.close(); });
      on(el, '#legForm', 'submit', (f, e) => {
        e.preventDefault();
        const input = f.querySelector('input');
        const amount = input.value.trim() ? parseAmount(input.value) : null;
        if (input.value.trim() && amount === null) return fieldError(input, 'Scrivi un importo, per esempio 120');
        onSave({ mode, price: amount, approx: guess, ride: pick, day });
        sheet.close();
      });
    }
  });
  if (mode === 'flight') load();
  else loadRides();
  return sheet;
}

// Aggiorna l'elenco delle città mantenendo la durata complessiva
export const mergeStops = (before, cities, total) =>
  fitNights(cities.map((c) => ({ ...c, nights: before.find((s) => s.query === c.query)?.nights })), total);

// ---------- Date ----------
export function datesSheet({ dep = '', ret = '', flex = 3, min = 1, onPick }) {
  const today = todayIso();
  let [year, month] = (dep || today).split('-').map(Number);
  const sheet = openSheet({
    view() {
      const first = `${year}-${String(month).padStart(2, '0')}-01`;
      const total = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
      const holidays = Object.entries(getItalianHolidaysMap(year)).filter(([d]) => d.startsWith(first.slice(0, 7))).sort();
      return html`${head('Quando?')}
        <div class="sheet-body">
          <div class="cal-head">
            <button type="button" class="icon-btn" data-month="-1" data-key="prev" aria-label="Mese precedente" ${first <= today ? html`disabled` : ''}>${ICONS.back}</button>
            <strong aria-live="polite">${MONTHS[month - 1]} ${year}</strong>
            <button type="button" class="icon-btn" data-month="1" data-key="next" aria-label="Mese successivo">${ICONS.next}</button>
          </div>
          <div class="cal">
            ${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((d) => html`<span class="muted" aria-hidden="true">${d}</span>`)}
            ${Array.from({ length: total }, (_, i) => {
              const iso = addDaysIso(first, i);
              const red = getItalianRedDayInfo(iso);
              const cls = [iso === dep && 'is-start', iso === ret && 'is-end', dep && ret && iso > dep && iso < ret && 'in-range', red.isRed && 'red', ret && 'has-range'].filter(Boolean).join(' ');
              return html`<button type="button" class="${cls}" data-iso="${iso}" data-key="${iso}" aria-pressed="${iso === dep || iso === ret ? 'true' : 'false'}" aria-label="${weekday(iso)} ${dayMonth(iso)}${red.isHoliday ? `, ${red.label}` : ''}" ${i === 0 ? html`style="grid-column:${offset + 1}"` : ''} ${iso < today ? html`disabled` : ''}><span>${i + 1}</span></button>`;
            })}
          </div>
          <p class="muted cal-note">${holidays.map(([d, name]) => `${Number(d.slice(8))} ${name}`).join(' · ')}</p>
          <p class="field-label">Puoi spostare la partenza?</p>
          ${segmented('flex', 'Flessibilità', [[0, 'No'], [1, '±1 giorno'], [2, '±2'], [3, '±3']], flex)}
        </div>
        <div class="sheet-foot">
          <button type="button" class="btn btn-main" id="datesOk" data-key="ok" ${dep && ret && daysBetween(dep, ret) >= min ? '' : html`disabled`}>
            ${!dep ? 'Scegli la partenza' : !ret ? 'Scegli il ritorno' : daysBetween(dep, ret) < min ? `Servono almeno ${min} notti` : `${dateRange(dep, ret)} · ${plural(daysBetween(dep, ret), 'notte', 'notti')}`}</button>
        </div>`;
    },
    bind(el) {
      on(el, '[data-month]', 'click', (b) => {
        month += Number(b.dataset.month);
        if (month < 1) { month = 12; year--; }
        if (month > 12) { month = 1; year++; }
        sheet.draw();
      });
      on(el, '[data-iso]', 'click', (b) => {
        const d = b.dataset.iso;
        if (!dep || ret || d <= dep) { dep = d; ret = ''; } else ret = d;
        sheet.draw();
      });
      on(el, '[data-seg]', 'click', (b) => { flex = Number(b.dataset.val); sheet.draw(); });
      el.querySelector('#datesOk').addEventListener('click', () => onPick({ dep, ret, flex }, sheet));
    }
  });
  return sheet;
}

// ---------- Gruppo ----------
export function groupSheet({ store, selected, onPick }) {
  let edit = null;
  const sheet = openSheet({
    view: () => (edit ? editor() : list()),
    bind(el) {
      on(el, '[data-pick]', 'click', (b) => {
        store.setProfile({ activeGroupId: b.dataset.pick });
        onPick(store.profile().groups.find((g) => g.id === b.dataset.pick), sheet);
      });
      on(el, '[data-edit]', 'click', (b) => {
        const g = store.profile().groups.find((x) => x.id === b.dataset.edit);
        edit = g ? structuredClone(g) : { id: newId(), name: '', adults: 2, childrenAges: [], isNew: true };
        sheet.draw();
      });
      if (!edit) return;
      const name = el.querySelector('#groupName');
      name.addEventListener('input', () => { edit.name = name.value; });
      on(el, '[data-step]', 'click', (b) => {
        const by = Number(b.dataset.by);
        if (b.dataset.step === 'adults') edit.adults += by;
        else if (by > 0) edit.childrenAges.push(6);
        else edit.childrenAges.pop();
        sheet.draw();
      });
      on(el, '[data-age]', 'change', (s) => { edit.childrenAges[Number(s.dataset.age)] = Number(s.value); });
      el.querySelector('#groupBack').addEventListener('click', () => { edit = null; sheet.draw(); });
      el.querySelector('#groupDelete')?.addEventListener('click', () => {
        const groups = store.profile().groups.filter((g) => g.id !== edit.id);
        store.setProfile({ groups, activeGroupId: groups[0].id });
        edit = null;
        sheet.draw();
      });
      el.querySelector('#groupForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const g = normalizeGroup({ ...edit, name: edit.name.trim() || 'Gruppo' });
        const groups = store.profile().groups;
        store.setProfile({
          groups: groups.some((x) => x.id === g.id) ? groups.map((x) => (x.id === g.id ? g : x)) : [...groups, g],
          activeGroupId: g.id
        });
        onPick(g, sheet);
      });
    }
  });
  function list() {
    return html`${head('Con chi?')}
      <div class="sheet-body"><ul class="options">
        ${store.profile().groups.map((g) => html`<li class="option-split">
          <button type="button" class="option ${g.id === selected ? 'is-active' : ''}" data-pick="${g.id}" data-key="pick-${g.id}">
            <span class="row-title">${g.name}</span><span class="muted row-sub">${groupText(g)}</span></button>
          <button type="button" class="link" data-edit="${g.id}" aria-label="Modifica ${g.name}">Modifica</button></li>`)}
      </ul>
      <button type="button" class="btn" data-edit="new">Nuovo gruppo</button></div>`;
  }
  function editor() {
    return html`${head(edit.isNew ? 'Nuovo gruppo' : 'Modifica gruppo')}
      <form id="groupForm"><div class="sheet-body">
        <label class="field-label" for="groupName">Nome</label>
        <input class="input" id="groupName" data-key="name" value="${edit.name}" maxlength="40" placeholder="Es. Amici del mare" autocomplete="off" autofocus />
        ${stepper('adults', 'Adulti', '', edit.adults, 1, 9)}
        ${stepper('kids', 'Bambini', '0–17 anni', edit.childrenAges.length, 0, 6)}
        ${edit.childrenAges.length ? html`<div class="ages">${edit.childrenAges.map((age, i) => html`
          <label>Età ${i + 1}<select class="input" data-age="${i}" data-key="age-${i}">${Array.from({ length: 18 }, (_, y) => html`<option value="${y}" ${y === age ? html`selected` : ''}>${y}</option>`)}</select></label>`)}</div>` : ''}
        ${!edit.isNew && store.profile().groups.length > 1 ? html`<button type="button" class="link danger" id="groupDelete">Elimina gruppo</button>` : ''}
      </div>
      <div class="sheet-foot">
        <button type="button" class="btn" id="groupBack">Indietro</button>
        <button type="submit" class="btn btn-main">Salva e usa</button>
      </div></form>`;
  }
  return sheet;
}

// ---------- Volo e hotel ----------
function googleLink(trip, kind) {
  if (kind !== 'flight') return `https://www.google.com/travel/search?q=${encodeURIComponent(`hotel ${stay(trip, kind).stop.city}`)}&hl=it`;
  return googleFlightsUrl({
    legs: [[trip.dep, trip.origin.iata, trip.destination.iata], [trip.ret, returnFrom(trip).iata, trip.origin.iata]],
    adults: trip.group.adults,
    children: trip.group.childrenAges.length,
    cabin: trip.cabin
  });
}

function filtersBox(trip, open) {
  const f = filtersOf(trip);
  const night = (name, label, value) => html`<p class="field-label">${label}</p>
    ${segmented(name, label, [['', 'Indifferente'], ['true', 'Di notte'], ['false', 'Di giorno']], value ?? '')}`;
  return html`<details class="filters" ${open ? html`open` : ''}>
    <summary data-key="filters"><span>Filtri</span><span class="muted">${hasFilters(trip) ? filterText(trip) : 'nessuno'}</span></summary>
    <p class="field-label">Scali per tratta</p>
    ${segmented('stops', 'Scali per tratta', [['', 'Tutti'], [0, 'Diretto'], [1, 'Max 1'], [2, 'Max 2']], f.stops ?? '')}
    <label class="field-label" for="hours">Durata massima per tratta</label>
    <select class="input" id="hours" data-key="hours"><option value="">Qualsiasi</option>
      ${HOURS.map((h) => html`<option value="${h}" ${f.hours === h ? html`selected` : ''}>${h} ore</option>`)}</select>
    ${night('nightOut', 'Andata', f.nightOut)}
    ${night('nightBack', 'Ritorno', f.nightBack)}
  </details>`;
}

function hotelFiltersBox(trip, open) {
  const f = hotelFiltersOf(trip);
  return html`<details class="filters" ${open ? html`open` : ''}>
    <summary data-key="filters"><span>Filtri</span><span class="muted">${hasHotelFilters(trip) ? hotelFilterText(trip) : 'nessuno'}</span></summary>
    <p class="field-label">Stelle</p>
    ${segmented('hstars', 'Stelle', [['', 'Tutte'], [3, '3 o più'], [4, '4 o più'], [5, '5']], f.stars ?? '')}
    <p class="field-label">Voto degli ospiti, su 5</p>
    ${segmented('hrating', 'Voto degli ospiti', [['', 'Tutti'], [4, 'Da 4'], [4.5, 'Da 4,5']], f.rating ?? '')}
    <p class="field-label">Colazione</p>
    ${segmented('hbreakfast', 'Colazione', [['', 'Indifferente'], ['true', 'Inclusa']], f.breakfast ? 'true' : '')}
    <p class="field-label">Cancellazione</p>
    ${segmented('hrefund', 'Cancellazione', [['', 'Indifferente'], ['true', 'Gratuita']], f.refund ? 'true' : '')}
    ${trip.route ? html`<p class="muted">I filtri valgono per gli hotel di tutte le città.</p>` : ''}
  </details>`;
}

function historyChart(history, tr) {
  const prices = history.map((p) => p.price);
  const max = Math.max(...prices);
  const span = max - tr.min || 1;
  const t0 = history[0].at;
  const time = history[history.length - 1].at - t0 || 1;
  const points = history.map((p) => `${(((p.at - t0) / time) * 100).toFixed(1)},${(36 - ((p.price - tr.min) / span) * 32).toFixed(1)}`).join(' ');
  if (max === tr.min) return html`<p class="muted">Prezzo stabile a ${euro(max)} dal ${dayMonth(todayIso(new Date(tr.since)))}</p>`;
  const label = `${plural(tr.count, 'rilevazione', 'rilevazioni')} dal ${dayMonth(todayIso(new Date(tr.since)))}`;
  return html`<figure class="history">
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="${label}: da ${euro(prices[0])} a ${euro(prices[prices.length - 1])}"><polyline points="${points}"/></svg>
    <figcaption class="muted">${label}. Minimo ${euro(tr.min)}, massimo ${euro(max)}</figcaption></figure>`;
}

export function quoteSheet({ kind, getTrip, quotes, actions }) {
  let options = null;
  let failed = false;
  let sort = 'price';
  let paying = false;
  let loadedFor = '';
  let filtersOpen = false;

  const isFlight = kind === 'flight';
  async function load() {
    const trip = getTrip();
    if (!trip || trip[kind]?.booked || trip.dep < todayIso()) return;
    const key = paramsKey(trip);
    loadedFor = key;
    options = null;
    failed = false;
    const res = await quotes.options(trip.id, kind);
    if (loadedFor !== key) return;
    options = res;
    failed = !res;
    sheet.draw();
  }
  const paramsKey = (t) => [t.cabin, roomsFor(t)].join('|');
  const changed = () => { paying = false; load(); sheet.draw(); };

  const sheet = openSheet({
    view() {
      const trip = getTrip();
      const q = currentQuote(trip, kind);
      if (paying) return payForm(q);
      const tr = trend(q);
      return html`${head(isFlight ? 'Volo' : trip.route ? `Hotel a ${stay(trip, kind).stop.city}` : 'Hotel')}
        <div class="sheet-body">
          <p class="muted">${summary(trip)}</p>
          ${q?.booked ? bookedBox(q) : html`
            ${isFlight
              ? html`${segmented('cabin', 'Classe', [['ECONOMY', 'Economy'], ['PREMIUM_ECONOMY', 'Premium'], ['BUSINESS', 'Business'], ['FIRST', 'First']], trip.cabin)}
                ${filtersBox(trip, filtersOpen)}`
              : html`${stepper('rooms', 'Camere', '', roomsFor(trip), 1, 6)}${hotelFiltersBox(trip, filtersOpen)}`}
            ${tr ? historyChart(q.history, tr) : ''}
            ${optionList(trip, q)}`}
        </div>
        ${q?.booked ? '' : html`<div class="sheet-foot">
          <a class="btn" href="${googleLink(trip, kind)}" target="_blank" rel="noopener noreferrer">Google${isFlight ? ' Flights' : ''}${ICONS.out}</a>
          <button type="button" class="btn btn-main" id="pay">Ho prenotato</button>
        </div>`}`;
    },
    bind(el) {
      const trip = getTrip();
      on(el, '[data-seg="cabin"]', 'click', (b) => { actions.update((t) => ({ ...t, cabin: b.dataset.val })); changed(); });
      on(el, '[data-seg="sort"]', 'click', (b) => { sort = b.dataset.val; sheet.draw(); });
      const filter = (patch) => { actions.setFilters(patch); sheet.draw(); };
      on(el, '.filters', 'toggle', (d) => { filtersOpen = d.open; });
      on(el, '[data-seg="stops"]', 'click', (b) => filter({ stops: b.dataset.val === '' ? null : Number(b.dataset.val) }));
      on(el, '[data-seg^="night"]', 'click', (b) => filter({ [b.dataset.seg]: b.dataset.val === '' ? null : b.dataset.val === 'true' }));
      on(el, '#hours', 'change', (s) => filter({ hours: s.value ? Number(s.value) : null }));
      const hotelFilter = (patch) => { actions.setHotelFilters(patch); sheet.draw(); };
      on(el, '[data-seg="hstars"]', 'click', (b) => hotelFilter({ stars: Number(b.dataset.val) || null }));
      on(el, '[data-seg="hrating"]', 'click', (b) => hotelFilter({ rating: Number(b.dataset.val) || null }));
      on(el, '[data-seg="hbreakfast"]', 'click', (b) => hotelFilter({ breakfast: b.dataset.val ? true : null }));
      on(el, '[data-seg="hrefund"]', 'click', (b) => hotelFilter({ refund: b.dataset.val ? true : null }));
      on(el, '#noFilters', 'click', () => (isFlight ? filter(NO_FILTERS) : hotelFilter(NO_HOTEL_FILTERS)));
      on(el, '.thumb', 'error', (img) => { img.closest('.option').classList.remove('has-photo'); img.remove(); });
      on(el, '[data-step="rooms"]', 'click', (b) => { actions.update((t) => ({ ...t, rooms: roomsFor(t) + Number(b.dataset.by) })); changed(); });
      on(el, '[data-opt]', 'click', (b) => {
        const item = options.find((i) => itemKey(kind, i) === b.dataset.opt);
        if (item) { actions.pin(kind, item); sheet.close(); }
      });
      on(el, '#auto', 'click', () => { actions.followCheapest(kind, options); sheet.close(); });
      on(el, '#retry', 'click', () => { load(); sheet.draw(); });
      on(el, '#pay', 'click', () => { paying = true; sheet.draw(); });
      on(el, '#unbook', 'click', () => { actions.unbook(kind); load(); sheet.draw(); });
      on(el, '#payBack', 'click', () => { paying = false; sheet.draw(); });
      on(el, '#payForm', 'submit', (f, e) => {
        e.preventDefault();
        const input = f.querySelector('input');
        const amount = parseAmount(input.value);
        if (!amount) return fieldError(input, 'Scrivi un importo, per esempio 320');
        actions.book(kind, amount, trip);
        sheet.close();
      });
    }
  });

  function summary(trip) {
    if (!isFlight) {
      const { checkIn, checkOut } = stay(trip, kind);
      return `${dateRange(checkIn, checkOut)}, ${groupText(trip.group)}`;
    }
    const back = isOpenJaw(trip) ? `, ritorno da ${returnFrom(trip).city}` : ' e ritorno';
    return `${trip.origin.city} → ${trip.destination.city}${back}. ${dateRange(trip.dep, trip.ret)}, ${groupText(trip.group)}`;
  }
  const bookedBox = (q) => html`
    <p class="big">${euro(q.item.price)}</p>
    <p>${(isFlight ? q.item.airlineName : q.item.name) || 'Prezzo inserito da te'}</p>
    ${q.item.outbound ? html`<p class="muted">${legLines(q.item.outbound, getTrip().dep)}</p>${q.item.inbound ? html`<p class="muted">${legLines(q.item.inbound, getTrip().ret)}</p>` : ''}` : ''}
    <p class="muted">Prenotato: il prezzo è bloccato e non viene più controllato.</p>
    <button type="button" class="btn" id="unbook">Annulla prenotazione e torna a cercare</button>`;

  function payForm(q) {
    return html`${head('Quanto avete pagato?')}
      <form id="payForm" novalidate><div class="sheet-body">
        <label class="field-label" for="payInput">Totale per tutto il gruppo, in euro</label>
        <input class="input" id="payInput" inputmode="decimal" autocomplete="off" value="${q?.item?.price ?? ''}" autofocus />
        <p class="muted">${isFlight ? 'Volo' : 'Hotel'} resterà a questo prezzo nel totale del viaggio.</p>
      </div><div class="sheet-foot">
        <button type="button" class="btn" id="payBack">Indietro</button>
        <button type="submit" class="btn btn-main">Salva</button>
      </div></form>`;
  }

  function optionList(trip, q) {
    if (trip.dep < todayIso()) return html`<p class="muted">Il viaggio è già iniziato: non ci sono prezzi da cercare.</p>`;
    if (failed) return html`<p>La ricerca non è riuscita. Puoi riprovare oppure, se avete già prenotato, inserire il prezzo pagato.</p>
      <button type="button" class="btn" id="retry">Riprova</button>`;
    if (!options) return html`<p class="muted loading" role="status">Cerco le offerte, può volerci fino a un minuto</p>`;
    const list = [...eligible(trip, kind, options)].sort((a, b) =>
      sort === 'duration' ? total(a) - total(b) : sort === 'rating' ? (b.rating || 0) - (a.rating || 0) : a.price - b.price);
    if (!list.length) return options.length
      ? html`<p class="muted">Nessun ${isFlight ? 'volo' : 'hotel'} con questi filtri.</p><button type="button" class="btn" id="noFilters">Togli i filtri</button>`
      : html`<p class="muted">Nessuna offerta per queste date.</p>`;
    const chosen = q?.item && itemKey(kind, q.item);
    const second = isFlight ? ['duration', 'Durata'] : options.some((o) => o.rating) ? ['rating', 'Voto'] : null;
    return html`
      ${second ? segmented('sort', 'Ordina', [['price', 'Prezzo'], second], sort) : ''}
      <ul class="options">
        <li><button type="button" class="option ${q?.mode !== 'pin' ? 'is-active' : ''}" id="auto" aria-pressed="${q?.mode !== 'pin' ? 'true' : 'false'}">
          <span class="row-title">Segui il più economico</span><span class="muted row-sub">Il totale si aggiorna con l’offerta migliore</span></button></li>
        ${list.map((i) => {
          const key = itemKey(kind, i);
          const active = q?.mode === 'pin' && key === chosen;
          const photo = !isFlight && /^https:/.test(i.image || '');
          return html`<li><button type="button" class="option ${active ? 'is-active' : ''} ${photo ? 'has-photo' : ''}" data-opt="${key}" aria-pressed="${active ? 'true' : 'false'}">
            ${photo ? html`<img class="thumb" src="${i.image}" alt="" loading="lazy" referrerpolicy="no-referrer" width="72" height="56" />` : ''}
            <span class="row-title">${isFlight ? i.airlineName : i.name}</span><span class="row-price">${euro(i.price)}</span>
            ${isFlight
              ? html`<span class="muted row-sub">${legLines(i.outbound, trip.dep)}</span>${i.inbound ? html`<span class="muted row-sub">${legLines(i.inbound, trip.ret)}</span>` : ''}`
              : html`<span class="muted row-sub">${[i.stars && `${i.stars} stelle`, i.rating && `voto ${String(i.rating).replace('.', ',')}`, i.area, i.distanceKm && i.distanceKm < 60 && `a ${String(Math.round(i.distanceKm * 10) / 10).replace('.', ',')} km dal centro`, i.breakfastIncluded && 'colazione inclusa', i.freeCancellation && 'cancellazione gratuita', i.payAtHotel && 'paghi in hotel'].filter(Boolean).join(' · ')}</span>`}
          </button>${isFlight ? '' : html`<a class="link map-link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${i.name}, ${stay(trip, kind).stop.city}`)}" target="_blank" rel="noopener noreferrer">Vedi ${i.name} sulla mappa</a>`}</li>`;
        })}
      </ul>`;
  }
  const total = (f) => f.outbound.durationMinutes + (f.inbound?.durationMinutes || 0);
  load();
  return sheet;
}

function fieldError(input, text) {
  input.setAttribute('aria-invalid', 'true');
  let p = input.parentElement.querySelector('.field-error');
  if (!p) {
    p = document.createElement('p');
    p.className = 'field-error';
    p.setAttribute('role', 'alert');
    input.after(p);
  }
  p.textContent = text;
  input.focus();
}

// ---------- Attività e spese ----------
const itemForm = (trip, item, submit) => html`
  <form id="itemForm" novalidate>
    <label class="field-label" for="itemTitle">Cosa</label>
    <input class="input" id="itemTitle" maxlength="120" autocomplete="off" placeholder="Es. Cena, treno, museo" value="${item.title}" />
    <label class="field-label" for="itemPrice">Costo in euro</label>
    <div class="inline">
      <input class="input" id="itemPrice" inputmode="decimal" autocomplete="off" placeholder="0" value="${item.price || ''}" />
      <select class="input" id="itemPer" aria-label="Il costo è">
        <option value="person" ${item.per === 'person' ? html`selected` : ''}>a persona</option>
        <option value="group" ${item.per === 'group' ? html`selected` : ''}>in totale</option>
      </select>
    </div>
    <label class="field-label" for="itemDay">Giorno</label>
    <select class="input" id="itemDay">
      <option value="">Senza data</option>
      ${Array.from({ length: nights(trip) + 1 }, (_, d) => html`<option value="${d}" ${item.day === d ? html`selected` : ''}>${weekday(addDaysIso(trip.dep, d))} ${dayMonth(addDaysIso(trip.dep, d))}</option>`)}
    </select>
    <label class="field-label" for="itemTime">Ora <span class="muted">(se serve)</span></label>
    <input class="input" id="itemTime" type="time" value="${item.time || ''}" />
    <button type="submit" class="btn btn-main">${submit}</button>
  </form>`;

function bindItemForm(el, base, save) {
  el.querySelector('#itemForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = el.querySelector('#itemTitle');
    const price = el.querySelector('#itemPrice');
    if (!title.value.trim()) return fieldError(title, 'Scrivi di cosa si tratta');
    const amount = price.value.trim() ? parseAmount(price.value) : 0;
    if (amount === null) return fieldError(price, 'Scrivi un importo, per esempio 25');
    const day = el.querySelector('#itemDay').value;
    const time = el.querySelector('#itemTime').value;
    // L'ora vale solo insieme a un giorno
    save({ ...base, title: title.value.trim(), price: amount, per: el.querySelector('#itemPer').value, day: day === '' ? null : Number(day), time: day !== '' && /^\d\d:\d\d$/.test(time) ? time : null });
  });
}

const PAGE_SIZE = 24;
const ACTIVITY_SITES = [
  ['GetYourGuide', (q) => `https://www.getyourguide.com/s/?q=${encodeURIComponent(q)}`],
  ['Viator', (q) => `https://www.viator.com/searchResults/all?text=${encodeURIComponent(q)}`]
];
const hoursText = (h) => h && (h < 1 ? `${Math.round(h * 60)} min` : h >= 24 ? plural(Math.round(h / 24), 'giorno', 'giorni') : h === 1 ? '1 ora' : `${String(Math.round(h * 10) / 10).replace('.', ',')} ore`);

export function addItemSheet({ getTrip, quotes, translator, actions }) {
  let tab = 'find';
  let found = null;
  let failed = false;
  let index = 0;
  let text = '';
  let day = '';
  let root = null;
  let open = null; // attività con la descrizione aperta
  let translating = false;
  let page = 1;
  let more = false; // ci sono altre attività da caricare
  let loadingMore = false;
  let cars = null;
  let carsFailed = false;
  let picking = null; // 'from' o 'to': quale aeroporto si sta cambiando
  let carText = '';
  const stops = stopsOf(getTrip());
  async function loadCars() {
    cars = null;
    carsFailed = false;
    const res = await quotes.cars(getTrip());
    cars = res;
    carsFailed = !res;
    if (tab === 'car') sheet.draw();
  }
  const airportChoices = () => findAirports(carText).filter((a) => !a.isCity).slice(0, 6).map((a) => html`<li>
    <button type="button" class="option" data-apt="${a.iata}"><span class="row-title">${a.city}</span><span class="row-price">${a.iata}</span><span class="muted row-sub">${a.name}</span></button></li>`);
  const carName = (c) => String(c.name).replace(/ or similar$/i, ' o simile');
  const carList = (trip) => {
    const plan = carPlan(trip);
    const place = (which, code, label) => html`<div class="field-row"><span>${label}<small class="muted">${airportName(code)}</small></span>
      <button type="button" class="link" data-carpick="${which}" data-key="carpick-${which}">${picking === which ? 'Annulla' : 'Cambia'}</button></div>`;
    const intro = html`${place('from', plan.pickup, `Ritiro, ${dayMonth(plan.pickupDate)}`)}${place('to', plan.dropoff, `Riconsegna, ${dayMonth(plan.dropoffDate)}`)}`;
    if (picking) {
      return html`${intro}
        <input class="input" id="carText" type="search" autocomplete="off" aria-label="Cerca l’aeroporto ${picking === 'from' ? 'di ritiro' : 'di riconsegna'}" placeholder="Città o aeroporto" value="${carText}" autofocus />
        <ul class="options" id="carApts">${airportChoices()}</ul>`;
    }
    if (carsFailed) return html`${intro}<p>Non trovo auto per questi aeroporti. Prova a cambiare il ritiro qui sopra, oppure aggiungi il costo a mano da “Scrivi tu”.</p><button type="button" class="btn" id="retryCars">Riprova</button>`;
    if (!cars) return html`${intro}<p class="muted loading" role="status">Cerco le auto</p>`;
    if (!cars.length) return html`${intro}<p class="muted">Nessuna auto disponibile per queste date.</p>`;
    return html`${intro}<ul class="options">${cars.map((c) => {
      const added = trip.items.some((i) => i.ref === `car:${c.id}`);
      return html`<li class="activity car">
        ${/^https:/.test(c.image || '') ? html`<img src="${c.image}" alt="" loading="lazy" referrerpolicy="no-referrer" width="72" height="72" />` : html`<span class="no-image"></span>`}
        <div><span class="row-title">${carName(c)}</span>
          <span class="muted row-sub">${[c.company, c.seats && `${c.seats} posti`, c.automatic ? 'cambio automatico' : 'cambio manuale', c.freeCancellation && 'cancellazione gratuita'].filter(Boolean).join(' · ')}</span>
          <span class="activity-foot"><span><b>${euro(c.price)}</b> <span class="muted">in totale</span></span>
          <button type="button" class="link" data-car="${c.id}" data-key="car-${c.id}" aria-label="${added ? 'Togli' : 'Aggiungi'} ${carName(c)}">${added ? 'Togli' : 'Aggiungi'}</button></span></div></li>`;
    })}</ul><p class="muted">Prezzi per tutto il periodo, indicativi: guidatore di 35 anni, ritiro e riconsegna alle 10.</p>`;
  };
  const load = async () => {
    const asked = `${index}|${text}`;
    found = null;
    failed = false;
    page = 1;
    more = false;
    const res = await quotes.activities(getTrip(), index, text);
    if (asked !== `${index}|${text}`) return;
    found = res;
    failed = !res;
    more = (res || []).length >= PAGE_SIZE;
    if (tab === 'find') sheet.draw();
    translator.load((found || []).map((a) => a.title), retitle);
  };
  // Solo i titoli: un ridisegno completo cancellerebbe ciò che si sta scrivendo
  const retitle = () => root?.querySelectorAll('[data-title]').forEach((el) => {
    const a = (found || []).find((x) => String(x.id) === el.dataset.title);
    if (a) el.textContent = translator.text(a.title);
  });
  // I giorni passati in quella città, contati dalla partenza
  const daysHere = (trip) => {
    const { checkIn, checkOut } = stay(trip, hotelKind(index));
    const first = daysBetween(trip.dep, checkIn);
    return Array.from({ length: daysBetween(checkIn, checkOut) + 1 }, (_, n) => first + n);
  };
  async function loadMore() {
    const asked = `${index}|${text}`;
    loadingMore = true;
    sheet.draw();
    const res = await quotes.activities(getTrip(), index, text, page + 1);
    if (asked !== `${index}|${text}`) return;
    loadingMore = false;
    if (res) {
      page += 1;
      const fresh = res.filter((a) => !found.some((x) => x.id === a.id));
      found = [...found, ...fresh];
      more = res.length >= PAGE_SIZE && fresh.length > 0;
      translator.load(fresh.map((a) => a.title), retitle);
    }
    sheet.draw();
  }
  const description = (a) => {
    const italian = translator.longText(a.description);
    return html`<p>${italian || a.description}</p>${italian ? '' : translating
      ? html`<p class="muted loading" role="status">Traduzione in corso</p>`
      : html`<p class="muted" role="status">Traduzione non disponibile ora.</p><a class="link" href="https://translate.google.com/?sl=en&tl=it&op=translate&text=${encodeURIComponent(a.description)}" target="_blank" rel="noopener noreferrer">Leggi su Google Traduttore</a>`}`;
  };
  async function toggle(id) {
    open = open === id ? null : id;
    const a = found.find((x) => x.id === open);
    translating = Boolean(a) && !translator.longText(a.description);
    sheet.draw();
    if (!translating) return;
    await translator.loadLong(a.description);
    if (open !== id) return;
    translating = false;
    const box = root?.querySelector('[data-desc]');
    if (box) box.innerHTML = description(a);
  }
  const results = (trip) => {
    if (failed) return html`<p>Non riesco a caricare le attività. Puoi aggiungerle a mano da “Scrivi tu”.</p><button type="button" class="btn" id="retry">Riprova</button>`;
    if (!found) return html`<p class="muted loading" role="status">Cerco attività</p>`;
    if (!found.length) return html`<p class="muted">${text ? `Nessun risultato per “${text}”.` : 'Nessuna attività trovata per questa meta.'}</p>`;
    return html`<ul class="options">${found.map((a) => {
      const added = trip.items.some((i) => i.ref === String(a.id));
      return html`<li class="activity">
        ${/^https:/.test(a.image || '') ? html`<img src="${a.image}" alt="" loading="lazy" referrerpolicy="no-referrer" width="72" height="72" />` : html`<span class="no-image"></span>`}
        <div>${a.description
          ? html`<button type="button" class="row-title" data-open="${a.id}" data-key="open-${a.id}" aria-expanded="${open === a.id ? 'true' : 'false'}"><span data-title="${a.id}">${translator.text(a.title)}</span></button>`
          : html`<span class="row-title" data-title="${a.id}">${translator.text(a.title)}</span>`}
          <span class="muted row-sub">${[hoursText(a.durationHours), a.rating && `★ ${String(a.rating).replace('.', ',')}${a.reviews ? ` (${a.reviews.toLocaleString('it-IT')})` : ''}`, a.freeCancellation && 'cancellazione gratuita'].filter(Boolean).join(' · ')}</span>
          ${open === a.id ? html`<div class="description" data-desc>${description(a)}</div>` : ''}
          <span class="activity-foot"><span>${a.price ? html`<b>da ${euro(a.price)}</b> <span class="muted">a persona</span>` : html`<span class="muted">prezzo da verificare</span>`}</span>
          <button type="button" class="link" data-add="${a.id}" data-key="add-${a.id}" aria-label="${added ? 'Togli' : 'Aggiungi'} ${translator.text(a.title)}">${added ? 'Togli' : 'Aggiungi'}</button></span></div></li>`;
    })}</ul>
      ${more ? html`<button type="button" class="btn" id="moreActs" data-key="moreActs" ${loadingMore ? html`disabled` : ''}>${loadingMore ? 'Carico…' : 'Mostra altre'}</button>` : ''}`;
  };
  const finder = (trip) => {
    const query = [text, searchName(stops[index])].filter(Boolean).join(' ');
    return html`
      ${stops.length > 1 ? html`<label class="field-label" for="actCity">Città</label>
        <select class="input" id="actCity" data-key="actCity">${stops.map((s, i) => html`<option value="${i}" ${i === index ? html`selected` : ''}>${s.city}</option>`)}</select>` : ''}
      <form id="actSearch" class="search" role="search">
        <input class="input" id="actText" type="search" enterkeyhint="search" autocomplete="off" maxlength="60" aria-label="Cerca un’attività a ${stops[index].city}" placeholder="Museo, tour, cucina…" value="${text}" />
        <button type="submit" class="btn">Cerca</button></form>
      <label class="field-label" for="actDay">Aggiungi al giorno</label>
      <select class="input" id="actDay" data-key="actDay"><option value="">Decido dopo</option>
        ${daysHere(trip).map((d) => html`<option value="${d}" ${String(d) === day ? html`selected` : ''}>${weekday(addDaysIso(trip.dep, d))} ${dayMonth(addDaysIso(trip.dep, d))}</option>`)}</select>
      ${results(trip)}
      <p class="muted">Cerca anche su ${ACTIVITY_SITES.map(([name, url], i) => html`${i ? ' o ' : ''}<a class="link" href="${url(query)}" target="_blank" rel="noopener noreferrer">${name}</a>`)}, poi aggiungi il prezzo da “Scrivi tu”. Testi tradotti in automatico.</p>`;
  };
  const sheet = openSheet({
    view() {
      const trip = getTrip();
      return html`${head('Attività e spese')}
        <div class="sheet-body">
          ${segmented('tab', 'Origine', [['find', 'Idee'], ['car', 'Auto'], ['own', 'Scrivi tu']], tab)}
          ${tab === 'own' ? itemForm(trip, { title: '', price: 0, per: 'person', day: day === '' ? null : Number(day) }, 'Aggiungi') : tab === 'car' ? carList(trip) : finder(trip)}
        </div>`;
    },
    bind(el) {
      root = el;
      on(el, '[data-seg="tab"]', 'click', (b) => { tab = b.dataset.val; if (tab === 'car' && !cars) loadCars(); sheet.draw(); });
      on(el, '#retryCars', 'click', () => { loadCars(); sheet.draw(); });
      on(el, '[data-carpick]', 'click', (b) => { picking = picking === b.dataset.carpick ? null : b.dataset.carpick; carText = ''; sheet.draw(); });
      // Solo l'elenco: un ridisegno completo toglierebbe il cursore dal campo
      on(el, '#carText', 'input', (i) => { carText = i.value; el.querySelector('#carApts').innerHTML = html`${airportChoices()}`; });
      on(el, '#carApts', 'click', (_, e) => {
        const apt = e.target.closest('[data-apt]')?.dataset.apt;
        if (!apt) return;
        const field = picking === 'from' ? 'carFrom' : 'carTo';
        actions.update((t) => ({ ...t, [field]: apt }));
        picking = null;
        loadCars();
        sheet.draw();
      });
      on(el, '[data-car]', 'click', (b) => {
        const trip = getTrip();
        const c = cars.find((x) => String(x.id) === b.dataset.car);
        const existing = trip.items.find((i) => i.ref === `car:${c.id}`);
        if (existing) actions.removeItem(existing.id);
        else actions.saveItem({ id: newId(), ref: `car:${c.id}`, title: `Auto a noleggio: ${carName(c)}${c.company ? ` (${c.company})` : ''}`.slice(0, 120), price: c.price, per: 'group', day: daysBetween(trip.dep, carPlan(trip).pickupDate) });
        sheet.draw();
      });
      on(el, '.activity img', 'error', (i) => {
        const blank = document.createElement('span');
        blank.className = 'no-image';
        i.replaceWith(blank);
      });
      on(el, '#moreActs', 'click', loadMore);
      on(el, '[data-open]', 'click', (b) => toggle(b.dataset.open));
      on(el, '#actCity', 'change', (s) => { open = null; index = Number(s.value); day = ''; load(); sheet.draw(); });
      on(el, '#actDay', 'change', (s) => { day = s.value; });
      on(el, '#actSearch', 'submit', (f, e) => { e.preventDefault(); open = null; text = f.querySelector('input').value.trim(); load(); sheet.draw(); });
      on(el, '#retry', 'click', () => { load(); sheet.draw(); });
      on(el, '[data-add]', 'click', (b) => {
        const a = found.find((x) => String(x.id) === b.dataset.add);
        const existing = getTrip().items.find((i) => i.ref === String(a.id));
        if (existing) actions.removeItem(existing.id);
        else actions.saveItem({ id: newId(), ref: String(a.id), title: translator.text(a.title).slice(0, 120), price: a.price || 0, per: 'person', day: day === '' ? null : Number(day) });
        sheet.draw();
      });
      if (tab === 'own') bindItemForm(el, { id: newId() }, (item) => { actions.saveItem(item); sheet.close(); });
    }
  });
  load();
  return sheet;
}

export function editItemSheet({ getTrip, id, actions }) {
  const item = getTrip().items.find((i) => i.id === id);
  if (!item) return null;
  const sheet = openSheet({
    view: () => html`${head('Modifica')}<div class="sheet-body">${itemForm(getTrip(), item, 'Salva')}
      <button type="button" class="link danger" id="itemDelete">Elimina</button></div>`,
    bind(el) {
      bindItemForm(el, item, (next) => { actions.saveItem(next); sheet.close(); });
      el.querySelector('#itemDelete').addEventListener('click', () => { actions.removeItem(id); sheet.close(); });
    }
  });
  return sheet;
}

// ---------- Budget ----------
export function budgetSheet({ trip, onSave }) {
  let per = trip.budgetPer === 'person' ? 'person' : 'group';
  let typed = trip.budget || '';
  const sheet = openSheet({
    view: () => html`${head('Budget')}
      <form id="budgetForm" novalidate><div class="sheet-body">
        ${segmented('per', 'Il budget è', [['group', 'In tutto'], ['person', 'A persona']], per)}
        <label class="field-label" for="budgetInput">${per === 'person' ? 'Quanto vuole spendere ciascuno, in euro' : 'Quanto volete spendere in tutto, in euro'}</label>
        <input class="input" id="budgetInput" inputmode="decimal" autocomplete="off" value="${typed}" autofocus />
      </div><div class="sheet-foot">
        ${trip.budget ? html`<button type="button" class="btn" id="budgetClear">Togli</button>` : ''}
        <button type="submit" class="btn btn-main">Salva</button></div></form>`,
    bind(el) {
      on(el, '[data-seg="per"]', 'click', (b) => { per = b.dataset.val; typed = el.querySelector('#budgetInput').value; sheet.draw(); });
      el.querySelector('#budgetClear')?.addEventListener('click', () => { onSave(null, 'group'); sheet.close(); });
      el.querySelector('#budgetForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const input = el.querySelector('#budgetInput');
        const n = parseAmount(input.value);
        if (!n) return fieldError(input, 'Scrivi un importo, per esempio 1500');
        onSave(n, per);
        sheet.close();
      });
    }
  });
  return sheet;
}

// ---------- Versioni a confronto ----------
export function compareSheet({ trips, current }) {
  const totals = trips.map((t) => costs(t).total);
  const best = Math.min(...totals.filter(Boolean));
  return openSheet({
    view: () => html`${head('Versioni a confronto')}
      <div class="sheet-body">
        <ul class="options">${trips.map((t, n) => {
          const c = costs(t);
          const parts = [['Volo', c.flight], ['Hotel', c.hotel], ['Spostamenti', c.transfers], ['Attività', c.extras]].filter(([, v]) => v);
          return html`<li><a class="option ${t.id === current ? 'is-active' : ''}" href="#/t/${t.id}" data-close data-version="${t.id}">
            <span class="row-title">${tripName(t)}</span><span class="row-price">${c.total ? euro(c.total) : '—'}</span>
            <span class="muted row-sub">${dateRange(t.dep, t.ret)} · ${plural(nights(t), 'notte', 'notti')} · ${groupText(t.group)}</span>
            <span class="muted row-sub">${parts.map(([name, v]) => `${name} ${euro(v)}`).join(' · ') || 'Prezzi non ancora trovati'}</span>
            <span class="row-sub ${totals[n] === best ? 'down' : 'muted'}">${!c.total ? '' : totals[n] === best ? (totals.filter((x) => x === best).length > 1 ? 'Stesso prezzo' : 'La più economica') : `${euro(totals[n] - best)} in più`}${c.total && !c.complete ? ' · parziale' : ''}${t.id === current ? ' · aperta ora' : ''}</span>
          </a></li>`;
        })}</ul>
      </div>`
  });
}

// ---------- Prima di partire ----------
export function todoSheet({ onSave }) {
  const sheet = openSheet({
    view: () => html`${head('Da fare prima di partire')}
      <form id="todoForm" novalidate><div class="sheet-body">
        <label class="field-label" for="todoText">Cosa</label>
        <input class="input" id="todoText" maxlength="80" autocomplete="off" placeholder="Es. Prenotare il parcheggio" autofocus />
      </div><div class="sheet-foot"><button type="submit" class="btn btn-main">Aggiungi</button></div></form>`,
    bind(el) {
      el.querySelector('#todoForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const input = el.querySelector('#todoText');
        if (!input.value.trim()) return fieldError(input, 'Scrivi cosa c’è da fare');
        onSave(input.value.trim());
        sheet.close();
      });
    }
  });
  return sheet;
}

// ---------- Condivisione ----------
export function shareSheet({ getTrip, linkOf, signedIn, makeLink, stopLink, sendLink, sendText, login }) {
  let busy = false;
  let error = '';
  const run = async (fn) => {
    busy = true;
    error = '';
    sheet.draw();
    try {
      await fn();
    } catch (err) {
      console.warn('Condivisione non riuscita:', err?.message || err);
      error = 'Non ci sono riuscito. Controlla la connessione e riprova.';
    }
    busy = false;
    sheet.draw();
  };
  const sheet = openSheet({
    view() {
      const url = linkOf(getTrip());
      return html`${head('Condividi')}
        <div class="sheet-body">
          <h3 class="field-label">Link al viaggio</h3>
          ${url
            ? html`<p class="muted">Chi ha il link vede il viaggio sempre aggiornato, senza poterlo modificare.</p>
              <input class="input" id="shareUrl" readonly value="${url}" aria-label="Link al viaggio" />
              <div class="trip-actions">
                <button type="button" class="btn btn-main" id="shareSend">Invia il link</button>
                <button type="button" class="link danger" id="shareStop" ${busy ? html`disabled` : ''}>Disattiva il link</button></div>`
            : signedIn()
              ? html`<p class="muted">Il gruppo apre il link e vede volo, hotel, attività e costi sempre aggiornati, senza poter modificare.</p>
                <button type="button" class="btn btn-main" id="shareMake" ${busy ? html`disabled` : ''}>${busy ? 'Creo il link…' : 'Crea il link'}</button>`
              : html`<p class="muted">Per un link che resta aggiornato serve un account: così il viaggio è salvato online.</p>
                <button type="button" class="btn" id="shareLogin">Accedi</button>`}
          ${error ? html`<p class="field-error" role="alert">${error}</p>` : ''}
          <h3 class="field-label share-next">Solo testo</h3>
          <p class="muted">Un riepilogo da incollare in chat. Non si aggiorna.</p>
          <button type="button" class="btn" id="shareText">Invia il riepilogo</button>
        </div>`;
    },
    bind(el) {
      on(el, '#shareMake', 'click', () => run(makeLink));
      on(el, '#shareStop', 'click', () => run(stopLink));
      on(el, '#shareSend', 'click', sendLink);
      on(el, '#shareText', 'click', () => { sheet.close(); sendText(); });
      on(el, '#shareLogin', 'click', login);
      on(el, '#shareUrl', 'focus', (i) => i.select());
    }
  });
  return sheet;
}

// ---------- Account ----------
const AUTH_ERRORS = [
  [/invalid login/i, 'Email o password non corrette.'],
  [/not confirmed/i, 'Devi prima confermare l’email: apri il link che ti abbiamo inviato.'],
  [/already registered/i, 'Questa email è già registrata: accedi.'],
  [/rate limit|too many/i, 'Troppi tentativi. Riprova tra qualche minuto.'],
  [/fetch|network/i, 'Connessione assente. Riprova.']
];
const authMessage = (err) => AUTH_ERRORS.find(([re]) => re.test(err?.message || ''))?.[1] || err?.message || 'Accesso non riuscito.';

export function accountSheet({ getUser, auth, syncState }) {
  let mode = 'login';
  let notice = '';
  let busy = false;
  let email = '';
  const sheet = openSheet({
    view() {
      const user = getUser();
      const sync = { ok: 'Viaggi sincronizzati su tutti i tuoi dispositivi.', syncing: 'Sincronizzazione in corso.', error: 'Sincronizzazione non riuscita. I viaggi sono salvati su questo dispositivo.' }[syncState()];
      if (user) return html`${head('Account')}<div class="sheet-body"><p>${user.email}</p><p class="muted" role="status">${sync || ''}</p></div>
        <div class="sheet-foot"><button type="button" class="btn" id="signOut" ${busy ? html`disabled` : ''}>Esci</button></div>`;
      return html`${head(mode === 'login' ? 'Accedi' : 'Crea account')}
        <div class="sheet-body">
          <p class="muted">Serve per controllare i prezzi ogni giorno e ritrovare i viaggi su altri dispositivi.</p>
          <button type="button" class="btn" id="google">Continua con Google</button>
          <form id="authForm">
            <label class="field-label" for="email">Email</label>
            <input class="input" id="email" type="email" autocomplete="email" autocapitalize="none" required value="${email}" />
            <label class="field-label" for="password">Password</label>
            <input class="input" id="password" type="password" minlength="6" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required />
            ${notice ? html`<p class="notice" role="alert">${notice}</p>` : ''}
            <button type="submit" class="btn btn-main" ${busy ? html`disabled` : ''}>${mode === 'login' ? 'Accedi' : 'Crea account'}</button>
          </form>
          <button type="button" class="link" id="switch">${mode === 'login' ? 'Non hai un account? Crealo' : 'Hai già un account? Accedi'}</button>
        </div>`;
    },
    bind(el) {
      const run = async (job) => {
        busy = true;
        notice = '';
        sheet.draw();
        try {
          notice = (await job()) || '';
        } catch (err) {
          notice = authMessage(err);
        }
        busy = false;
        if (getUser() && !notice) sheet.close();
        else sheet.draw();
      };
      on(el, '#switch', 'click', () => { mode = mode === 'login' ? 'signup' : 'login'; notice = ''; sheet.draw(); });
      on(el, '#google', 'click', () => run(() => auth.google()));
      on(el, '#signOut', 'click', async () => { busy = true; sheet.draw(); await auth.signOut(); sheet.close(); });
      on(el, '#authForm', 'submit', (f, e) => {
        e.preventDefault();
        email = f.querySelector('#email').value.trim();
        const password = f.querySelector('#password').value;
        run(() => (mode === 'login' ? auth.login(email, password) : auth.signup(email, password)));
      });
    }
  });
  return sheet;
}
