import { html } from './html.js';
import { openSheet } from './sheet.js';
import { ICONS, legText } from './views.js';
import { MONTHS, dateRange, dayMonth, euro, groupText, plural, weekday } from './format.js';
import { addDaysIso, getItalianHolidaysMap, getItalianRedDayInfo } from '../italianCalendar.js';
import { findAirports } from '../airports.js';
import {
  currentQuote, daysBetween, eligible, itemKey, newId, nights, normalizeGroup, roomsFor, todayIso, trend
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
export function placeSheet({ title, exclude, origin, onOrigin, onPick }) {
  let matches = [];
  let active = -1;
  const sheet = openSheet({
    view: () => html`${head(title)}
      <div class="sheet-body">
        ${origin ? html`<p class="muted">Partenza da <button type="button" class="token" id="changeOrigin">${origin.city}</button></p>` : ''}
        <input class="input" id="placeInput" type="search" placeholder="Città o aeroporto" aria-label="${title}" role="combobox" aria-expanded="true" aria-controls="placeList" autocomplete="off" autocorrect="off" spellcheck="false" autofocus />
        <ul class="options" id="placeList" role="listbox" aria-label="Risultati"></ul>
      </div>`,
    bind(el) {
      const input = el.querySelector('#placeInput');
      const list = el.querySelector('#placeList');
      const render = () => {
        matches = findAirports(input.value).filter((a) => a.iata !== exclude).slice(0, 8);
        if (active >= matches.length) active = -1;
        list.innerHTML = matches.length
          ? html`${matches.map((a, i) => html`
              <li class="option ${i === active ? 'is-active' : ''}" id="place-${i}" role="option" aria-selected="${i === active ? 'true' : 'false'}" data-i="${i}">
                <span class="row-title">${a.city}</span><span class="muted">${a.iata}</span>
                <span class="muted row-sub">${a.isCity ? 'Tutti gli aeroporti' : a.name} · ${a.country}</span>
              </li>`)}`
          : html`<li class="muted">Nessun luogo con questo nome. Prova con la città più vicina.</li>`;
        input.setAttribute('aria-activedescendant', active >= 0 ? `place-${active}` : '');
      };
      const pick = (i) => matches[i] && onPick({ iata: matches[i].iata, city: matches[i].city }, sheet);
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

// ---------- Date ----------
export function datesSheet({ dep = '', ret = '', flex = 3, onPick }) {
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
          <button type="button" class="btn btn-main" id="datesOk" data-key="ok" ${dep && ret ? '' : html`disabled`}>
            ${!dep ? 'Scegli la partenza' : !ret ? 'Scegli il ritorno' : `${dateRange(dep, ret)} · ${plural(daysBetween(dep, ret), 'notte', 'notti')}`}</button>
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
const googleLink = (trip, kind) =>
  kind === 'flight'
    ? `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights to ${trip.destination.iata} from ${trip.origin.iata} on ${trip.dep} through ${trip.ret}`)}&curr=EUR&hl=it`
    : `https://www.google.com/travel/search?q=${encodeURIComponent(`hotel ${trip.destination.city}`)}&hl=it`;

function historyChart(history, tr) {
  const prices = history.map((p) => p.price);
  const max = Math.max(...prices);
  const span = max - tr.min || 1;
  const t0 = history[0].at;
  const time = history[history.length - 1].at - t0 || 1;
  const points = history.map((p) => `${(((p.at - t0) / time) * 100).toFixed(1)},${(36 - ((p.price - tr.min) / span) * 32).toFixed(1)}`).join(' ');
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
      return html`${head(isFlight ? 'Volo' : 'Hotel')}
        <div class="sheet-body">
          ${q?.booked ? bookedBox(q) : html`
            ${isFlight
              ? html`${segmented('cabin', 'Classe', [['ECONOMY', 'Economy'], ['PREMIUM_ECONOMY', 'Premium'], ['BUSINESS', 'Business'], ['FIRST', 'First']], trip.cabin)}
                <label class="field-row"><span>Solo voli diretti</span><input type="checkbox" class="switch" id="direct" data-key="direct" ${trip.directOnly ? html`checked` : ''} /></label>`
              : stepper('rooms', 'Camere', '', roomsFor(trip), 1, 6)}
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
      on(el, '#direct', 'change', (c) => { actions.setDirect(c.checked); sheet.draw(); });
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

  const bookedBox = (q) => html`
    <p class="big">${euro(q.item.price)}</p>
    <p>${(isFlight ? q.item.airlineName : q.item.name) || 'Prezzo inserito da te'}</p>
    ${q.item.outbound ? html`<p class="muted">${legText(q.item.outbound)}</p>` : ''}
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
    if (!list.length) return html`<p class="muted">${options.length ? 'Nessun volo diretto per queste date.' : 'Nessuna offerta per queste date.'}</p>`;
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
          return html`<li><button type="button" class="option ${active ? 'is-active' : ''}" data-opt="${key}" aria-pressed="${active ? 'true' : 'false'}">
            <span class="row-title">${isFlight ? i.airlineName : i.name}</span><span class="row-price">${euro(i.price)}</span>
            ${isFlight
              ? html`<span class="muted row-sub">${legText(i.outbound)}</span>${i.inbound ? html`<span class="muted row-sub">${legText(i.inbound)}</span>` : ''}`
              : html`<span class="muted row-sub">${[i.rating && `voto ${String(i.rating).replace('.', ',')}`, i.area, i.breakfastIncluded && 'colazione', i.freeCancellation && 'cancellazione gratuita'].filter(Boolean).join(' · ')}</span>`}
          </button></li>`;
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
    save({ ...base, title: title.value.trim(), price: amount, per: el.querySelector('#itemPer').value, day: day === '' ? null : Number(day) });
  });
}

export function addItemSheet({ getTrip, quotes, actions }) {
  let tab = 'find';
  let found = null;
  let failed = false;
  const load = async () => {
    found = null;
    failed = false;
    found = await quotes.activities(getTrip());
    failed = !found;
    if (tab === 'find') sheet.draw();
  };
  const sheet = openSheet({
    view() {
      const trip = getTrip();
      return html`${head('Aggiungi')}
        <div class="sheet-body">
          ${segmented('tab', 'Origine', [['find', `Idee a ${trip.destination.city}`], ['own', 'Scrivi tu']], tab)}
          ${tab === 'own' ? itemForm(trip, { title: '', price: 0, per: 'person', day: null }, 'Aggiungi')
            : failed ? html`<p>Non riesco a caricare le attività. Puoi aggiungerle a mano da “Scrivi tu”.</p><button type="button" class="btn" id="retry">Riprova</button>`
            : !found ? html`<p class="muted loading" role="status">Cerco attività</p>`
            : !found.length ? html`<p class="muted">Nessuna attività trovata per questa meta.</p>`
            : html`<ul class="options">${found.map((a) => {
                const added = trip.items.some((i) => i.ref === String(a.id));
                return html`<li class="option-split"><div class="option">
                  <span class="row-title">${a.title}</span><span class="row-price">${a.price ? euro(a.price) : ''}</span>
                  <span class="muted row-sub">${[a.durationHours && `${String(a.durationHours).replace('.', ',')} ore`, a.price ? 'a persona' : 'prezzo da verificare'].filter(Boolean).join(' · ')}</span></div>
                  <button type="button" class="link" data-add="${a.id}" data-key="add-${a.id}" aria-label="${added ? 'Togli' : 'Aggiungi'} ${a.title}">${added ? 'Togli' : 'Aggiungi'}</button></li>`;
              })}</ul>`}
        </div>`;
    },
    bind(el) {
      on(el, '[data-seg="tab"]', 'click', (b) => { tab = b.dataset.val; sheet.draw(); });
      on(el, '#retry', 'click', () => { load(); sheet.draw(); });
      on(el, '[data-add]', 'click', (b) => {
        const a = found.find((x) => String(x.id) === b.dataset.add);
        const existing = getTrip().items.find((i) => i.ref === String(a.id));
        if (existing) actions.removeItem(existing.id);
        else actions.saveItem({ id: newId(), ref: String(a.id), title: a.title, price: a.price || 0, per: 'person', day: null });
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
  const sheet = openSheet({
    view: () => html`${head('Budget')}
      <form id="budgetForm" novalidate><div class="sheet-body">
        <label class="field-label" for="budgetInput">Quanto volete spendere in tutto, in euro</label>
        <input class="input" id="budgetInput" inputmode="decimal" autocomplete="off" value="${trip.budget || ''}" autofocus />
      </div><div class="sheet-foot">
        ${trip.budget ? html`<button type="button" class="btn" id="budgetClear">Togli</button>` : ''}
        <button type="submit" class="btn btn-main">Salva</button></div></form>`,
    bind(el) {
      el.querySelector('#budgetClear')?.addEventListener('click', () => { onSave(null); sheet.close(); });
      el.querySelector('#budgetForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const input = el.querySelector('#budgetInput');
        const n = parseAmount(input.value);
        if (!n) return fieldError(input, 'Scrivi un importo, per esempio 1500');
        onSave(n);
        sheet.close();
      });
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
