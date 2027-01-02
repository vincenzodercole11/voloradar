// Le schermate: funzioni da stato a HTML, senza effetti collaterali.
import { html } from './html.js';
import { ago, dateRange, dayMonth, duration, euro, groupText, plural, weekday } from './format.js';
import {
  budgetOf, candidateDates, costs, currentQuote, daysBetween, filtersOf, hasFilters, hasHotelFilters, headcount, hotelFiltersOf, hotelKinds, itemTotal, kindsOf, nights, returnFrom, isOpenJaw,
  legTo, lateDays, rowPrice, scanRows, shorterFlight, stay, stopsOf, todayIso, totalHistory, trend, tripName
} from '../core/trip.js';
import { addDaysIso, getItalianRedDayInfo } from '../italianCalendar.js';
import { placeFrom } from '../airports.js';
import { isAbroad, todosOf } from '../checklist.js';

const icon = (d) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const ICONS = {
  back: icon('M15 5l-7 7 7 7'),
  next: icon('M9 5l7 7-7 7'),
  plus: icon('M12 5v14M5 12h14'),
  minus: icon('M5 12h14'),
  close: icon('M6 6l12 12M18 6L6 18'),
  trash: icon('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'),
  out: icon('M8 16L17 7M9 7h8v8')
};

const topbar = ({ user, back }) => html`
  <header class="topbar">
    ${back
      ? html`<a class="nav-link" href="#/" data-key="back">${ICONS.back}Viaggi</a>`
      : html`<a class="brand" href="#/">OurTrip</a>`}
    <button type="button" class="nav-link" data-do="account" data-key="account">${user || 'Accedi'}</button>
  </header>`;

export function homeView({ trips, user }) {
  const today = todayIso();
  const next = trips.filter((t) => t.ret >= today);
  const past = trips.filter((t) => t.ret < today).reverse();

  if (!trips.length) {
    return html`${topbar({ user })}
      <main class="empty">
        <h1>Dove andiamo?</h1>
        <p>Scegli meta, date e gruppo. OurTrip cerca volo e hotel e tiene d’occhio i prezzi.</p>
        <button type="button" class="btn btn-main" data-do="new-trip" data-key="new">Crea il primo viaggio</button>
      </main>`;
  }
  return html`${topbar({ user })}
    <main class="home">
      <div class="home-head">
        <h1>Viaggi</h1>
        <button type="button" class="btn btn-main" data-do="new-trip" data-key="new">Nuovo viaggio</button>
      </div>
      <ul class="trip-list">${next.map(tripRow)}</ul>
      ${past.length ? html`<h2 class="label">Passati</h2><ul class="trip-list is-past">${past.map(tripRow)}</ul>` : ''}
      <p class="muted credits">Orari di treni e bus da <a class="link" href="https://transitous.org/sources/" target="_blank" rel="noopener">Transitous</a>, clima da <a class="link" href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>. <a class="link" href="https://github.com/vincenzodercole11/voloradar/issues" target="_blank" rel="noopener">Contatti</a></p>
    </main>`;
}

function tripRow(trip) {
  const c = costs(trip);
  const t = tripTrend(trip);
  return html`<li>
    <a class="trip-row" href="#/t/${trip.id}" data-key="trip-${trip.id}">
      <span class="trip-name">${tripName(trip)}</span>
      <span class="trip-cost">${c.total ? euro(c.total) : '—'}</span>
      <span class="muted">${dateRange(trip.dep, trip.ret)} · ${trip.group.name}</span>
      <span class="muted trip-delta">${t ? trendText(t.delta) : c.total && !c.complete ? 'parziale' : trip.watch ? 'seguito' : ''}</span>
    </a>
  </li>`;
}

function tripTrend(trip) {
  const list = kindsOf(trip).map((k) => currentQuote(trip, k)).filter((q) => q && !q.booked).map(trend).filter(Boolean);
  if (!list.length) return null;
  return { delta: list.reduce((s, t) => s + t.delta, 0), since: Math.min(...list.map((t) => t.since)) };
}

function trendText(delta) {
  if (!delta) return 'prezzo stabile';
  return html`<span class="${delta < 0 ? 'down' : 'up'}">${delta < 0 ? '↓' : '↑'} ${euro(Math.abs(delta))}</span>`;
}

export function tripView({ trip, user, quotes, push, versions = 1, weather = () => null, votes = {} }) {
  const c = costs(trip);
  const n = nights(trip);
  const past = trip.dep < todayIso();
  const t = tripTrend(trip);
  const busy = quotes.busy(trip);
  const checked = kindsOf(trip).map((k) => currentQuote(trip, k)).filter((q) => q && !q.booked).map((q) => q.checkedAt);
  const allBooked = kindsOf(trip).every((k) => trip[k]?.booked);

  return html`${topbar({ user, back: true })}
    <main class="trip">
      <section class="hero">
        <h1><button type="button" class="token" data-do="edit-destination" data-key="dest">${tripName(trip)}</button></h1>
        <p class="sentence">
          da <button type="button" class="token" data-do="edit-origin" data-key="origin">${trip.origin.city}</button>,
          <button type="button" class="token" data-do="edit-dates" data-key="dates">${dateRange(trip.dep, trip.ret)}</button>
          con <button type="button" class="token" data-do="edit-group" data-key="group">${trip.group.name}</button>
        </p>
        <p class="muted">${plural(n, 'notte', 'notti')} · ${groupText(trip.group)}</p>
        ${past ? '' : html`<button type="button" class="link" data-do="edit-stops" data-key="stops">${trip.route ? 'Modifica itinerario' : 'Aggiungi altre città'}</button>`}
        ${versions > 1 ? html`<button type="button" class="link" data-do="compare" data-key="compare">Confronta le ${versions} versioni</button>` : ''}

        <div class="total">
          <output class="total-value">${c.total ? euro(c.total) : busy ? '…' : '—'}</output>
          <span class="muted">${c.total && headcount(trip.group) > 1 ? html`${euro(c.perPerson)} a persona` : 'totale stimato'}${c.total && !c.complete ? ' · parziale' : ''}</span>
        </div>
        ${breakdown(c)}
        ${budgetLine(trip, c)}
        <p class="status">
          ${t ? html`${trendText(t.delta)} <span class="muted">dal ${dayMonth(todayIso(new Date(t.since)))}</span>` : ''}
          ${past || allBooked ? '' : busy
            ? html`<span class="muted loading" role="status">Cerco i prezzi</span>`
            : html`<span class="muted">${checked.length ? `Controllato ${ago(Math.min(...checked))}` : ''}</span>
              <button type="button" class="link" data-do="refresh" data-key="refresh">Aggiorna</button>`}
        </p>
        ${past || allBooked ? '' : watchBox(trip, user, push)}
      </section>

      <div class="detail">
        ${!trip.flex && !past && !trip.flight?.booked ? html`<button type="button" class="link" data-do="flex" data-key="flex">Confronta i prezzi partendo qualche giorno prima o dopo</button>` : ''}
        ${datesStrip(trip, quotes)}
        ${totalChart(trip)}
        ${trip.route ? itinerary(trip, quotes, past, weather) : html`<section>
          <h2 class="label">Prenotazioni</h2>
          ${climate(weather(0))}
          ${quoteRow(trip, 'flight', quotes, past)}
          ${quoteRow(trip, 'hotel', quotes, past)}
        </section>`}
        ${program(trip, false, votes)}
        ${past ? '' : checklist(trip)}
        <div class="trip-actions">
          <button type="button" class="btn" data-do="share" data-key="share">Condividi</button>
          <button type="button" class="btn" data-do="calendar" data-key="calendar">Calendario</button>
          <button type="button" class="btn" data-do="copy-trip" data-key="copy">Duplica</button>
          <button type="button" class="link danger" data-do="delete-trip" data-key="delete">Elimina viaggio</button>
        </div>
      </div>
    </main>`;
}

const PUSH_TEXT = {
  on: 'Ricevi un avviso quando scendono.',
  denied: 'Gli avvisi sono bloccati: consenti le notifiche per OurTrip nelle impostazioni del browser.',
  install: 'Per ricevere gli avvisi, aggiungi OurTrip alla schermata Home e aprila da lì.'
};

function watchBox(trip, user, push) {
  if (!trip.watch) return html`<button type="button" class="btn btn-main watch" data-do="watch" data-key="watch">Salva e segui il prezzo</button>`;
  if (!user) return html`<div class="watch"><button type="button" class="btn btn-main" data-do="watch" data-key="watch">Accedi per attivare il controllo</button>
    <p class="muted">Il viaggio è salvato su questo dispositivo. Con un account i prezzi vengono controllati ogni giorno, anche ad app chiusa.</p></div>`;
  return html`<div class="watch">
    ${push === 'off' ? html`<button type="button" class="btn btn-main" data-do="push" data-key="push">Avvisami se il prezzo scende</button>` : ''}
    <p><strong>Viaggio salvato.</strong> <span class="muted">Prezzi controllati ogni giorno, anche ad app chiusa. ${PUSH_TEXT[push] || ''}</span></p>
    <button type="button" class="link" data-do="unwatch" data-key="watch">Interrompi</button></div>`;
}

const COST_PARTS = [['flight', 'Volo'], ['hotel', 'Hotel'], ['transfers', 'Spostamenti'], ['extras', 'Attività']];
function breakdown(c) {
  const parts = COST_PARTS.filter(([k]) => c[k]);
  return parts.length < 2 ? '' : html`<dl class="breakdown">${parts.map(([k, name]) => html`<div><dt class="muted">${name}</dt><dd>${euro(c[k])}</dd></div>`)}</dl>`;
}

// Riepilogo da mandare al gruppo
export function tripText(trip) {
  const c = costs(trip);
  const day = (iso) => `${weekday(iso)} ${dayMonth(iso)}`;
  const flight = currentQuote(trip, 'flight')?.item;
  const fly = (leg, iso) => `Volo ${day(leg.departureDate || iso)}: ${airportName(leg.origin)} → ${airportName(leg.destination)}, ${legText(leg)}`;
  return [
    `${tripName(trip)}, ${dateRange(trip.dep, trip.ret)}`,
    groupText(trip.group),
    '',
    flight?.outbound && fly(flight.outbound, trip.dep),
    ...hotelKinds(trip).flatMap((kind, i) => {
      const { stop, checkIn, checkOut } = stay(trip, kind);
      const leg = legTo(trip, i);
      const hotel = currentQuote(trip, kind)?.item?.name;
      return [
        leg && `${leg.ride?.name || MODE_TEXT[leg.mode]} ${day(checkIn)}: ${stopsOf(trip)[i - 1].city} → ${stop.city}${leg.ride ? `, ${rideText(leg.ride)}` : ''}`,
        `${stop.city}, ${dateRange(checkIn, checkOut)}${hotel ? `: ${hotel}` : ''}`
      ];
    }),
    flight?.inbound && fly(flight.inbound, trip.ret),
    ...sorted(trip.items).map((i) => `${i.day === null ? '' : `${day(addDaysIso(trip.dep, i.day))}${i.time ? ` ore ${i.time}` : ''}: `}${i.title}`),
    c.total ? `\nTotale ${c.complete ? '' : 'parziale '}${euro(c.total)}${headcount(trip.group) > 1 ? `, ${euro(c.perPerson)} a persona` : ''}` : false
  ].filter((x) => x === '' || Boolean(x)).join('\n');
}

// Per giorno, poi per orario; senza data in fondo
const sorted = (items) => [...items].sort((a, b) => (a.day ?? 999) - (b.day ?? 999) || (a.time || '99').localeCompare(b.time || '99'));

function budgetLine(trip, c) {
  const b = budgetOf(trip);
  if (!b) return html`<button type="button" class="link" data-do="edit-budget" data-key="budget">Imposta un budget</button>`;
  const people = b.perPerson ? headcount(trip.group) : 1;
  const left = b.amount - c.total / people;
  const each = b.perPerson ? ' a persona' : '';
  const [name, most] = COST_PARTS.map(([k, label]) => [label, c[k] || 0]).sort((x, y) => y[1] - x[1])[0];
  return html`
    <button type="button" class="budget ${left < 0 ? 'is-over' : ''}" data-do="edit-budget" data-key="budget">
      <span class="meter" aria-hidden="true"><span style="width:${Math.min(100, (c.total / b.total) * 100)}%"></span></span>
      <span>${left < 0 ? `${euro(-left)}${each} oltre il budget` : `${euro(left)}${each} ancora disponibili`} <span class="muted">su ${euro(b.amount)}${each}</span></span>
      ${left < 0 && most ? html`<span class="muted budget-why">Pesa di più: ${name.toLowerCase()}, ${euro(most)} (${Math.round((most / c.total) * 100)}% del totale)</span>` : ''}
    </button>`;
}

// Il totale nel tempo: aiuta a capire se conviene prenotare o aspettare
function totalChart(trip) {
  const h = totalHistory(trip);
  const totals = h.map((p) => p.total);
  const [min, max] = [Math.min(...totals), Math.max(...totals)];
  if (h.length < 2 || min === max) return '';
  const span = daysBetween(h[0].day, h.at(-1).day) || 1;
  const points = h.map((p) => `${((daysBetween(h[0].day, p.day) / span) * 100).toFixed(1)},${(36 - ((p.total - min) / (max - min)) * 32).toFixed(1)}`).join(' ');
  const last = totals.at(-1);
  const low = h.find((p) => p.total === min);
  return html`<section>
    <h2 class="label">Andamento del totale</h2>
    <figure class="history">
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Totale dal ${dayMonth(h[0].day)}: da ${euro(totals[0])} a ${euro(last)}"><polyline points="${points}"/></svg>
      <figcaption class="muted"><span class="history-ends"><span>${dayMonth(h[0].day)} · ${euro(totals[0])}</span><span>${dayMonth(h.at(-1).day)} · ${euro(last)}</span></span>
        ${last === min ? 'È il prezzo più basso visto finora.' : `Il minimo è stato ${euro(min)} il ${dayMonth(low.day)}: ora costa ${euro(last - min)} in più.`}</figcaption>
    </figure>
  </section>`;
}

// Il viaggio di un altro, aperto da un link: si guarda e, volendo, si copia
export function sharedView({ shared, user }) {
  const trip = shared.trip;
  if (!trip) {
    return html`${topbar({ user })}<main class="empty">${shared.error === 'gone'
      ? html`<h1>Link non valido</h1><p>Questo viaggio non è più condiviso, oppure il link è incompleto.</p><a class="btn btn-main" href="#/">Vai ai miei viaggi</a>`
      : shared.error
        ? html`<h1>Non si apre</h1><p>Non riesco a scaricare il viaggio. Controlla la connessione.</p><button type="button" class="btn btn-main" data-do="reload-shared">Riprova</button>`
        : html`<p class="muted loading" role="status">Apro il viaggio</p>`}</main>`;
  }
  const c = costs(trip);
  const flight = currentQuote(trip, 'flight')?.item;
  const stops = stopsOf(trip);
  const fact = (title, price, sub) => html`<div class="row is-wide"><span class="row-title">${title}</span><span class="row-price">${price ? euro(price) : ''}</span>
    ${sub ? html`<span class="muted row-sub">${sub}</span>` : ''}</div>`;
  return html`${topbar({ user })}
    <main class="trip shared">
      <section class="hero">
        <p class="muted">Viaggio condiviso con te</p>
        <h1>${tripName(trip)}</h1>
        <p class="sentence">da ${trip.origin.city}, ${dateRange(trip.dep, trip.ret)} con ${trip.group.name}</p>
        <p class="muted">${plural(nights(trip), 'notte', 'notti')} · ${groupText(trip.group)}</p>
        <div class="total">
          <output class="total-value">${c.total ? euro(c.total) : '—'}</output>
          <span class="muted">${c.total && headcount(trip.group) > 1 ? html`${euro(c.perPerson)} a persona` : 'totale stimato'}${c.total && !c.complete ? ' · parziale' : ''}</span>
        </div>
        ${breakdown(c)}
        <p class="muted">Aggiornato ${ago(trip.updatedAt)} da chi l’ha condiviso. Qui puoi solo guardare.</p>
      </section>
      <div class="detail">
        <section class="itinerary">
          <h2 class="label">Itinerario</h2>
          ${flight
            ? fact(flight.airlineName || 'Volo', flight.price, flight.manual ? 'Volo' : html`${legLines(flight.outbound, trip.dep)}${flight.inbound ? legLines(flight.inbound, trip.ret) : ''}`)
            : fact('Volo', 0, 'Prezzo non ancora trovato')}
          ${hotelKinds(trip).map((kind, i) => {
            const { stop, checkIn, checkOut } = stay(trip, kind);
            const leg = legTo(trip, i);
            const hotel = currentQuote(trip, kind)?.item;
            return html`
              ${leg ? fact(leg.ride?.name || MODE_TEXT[leg.mode], leg.price, `${stops[i - 1].city} → ${stop.city}, ${dayMonth(checkIn)}${leg.flight ? ` · ${legText(leg.flight.outbound)}` : leg.ride ? ` · ${rideText(leg.ride)}` : ''}`) : ''}
              <h3 class="stop"><span>${stop.city}</span><span class="muted">${dateRange(checkIn, checkOut)} · ${plural(daysBetween(checkIn, checkOut), 'notte', 'notti')}</span></h3>
              ${hotel ? fact(hotel.name || 'Hotel', hotel.price, [hotel.manual ? '' : hotel.area, hotel.breakfastIncluded && 'colazione inclusa'].filter(Boolean).join(' · ') || 'Hotel') : fact('Hotel', 0, 'Prezzo non ancora trovato')}`;
          })}
        </section>
        ${program(trip, true, shared.votes || {})}
        <div class="trip-actions">
          <button type="button" class="btn btn-main" data-do="import-shared" data-key="import">Salva tra i miei viaggi</button>
          <button type="button" class="btn" data-do="reload-shared" data-key="reload">Aggiorna</button>
        </div>
      </div>
    </main>`;
}

function datesStrip(trip, quotes) {
  if (!trip.flex || trip.flight?.booked) return '';
  const dates = candidateDates(trip);
  if (dates.length < 2) return '';
  const rows = scanRows(trip);
  const prices = dates.map((d) => rowPrice(trip, rows[d])).filter((p) => p !== null);
  const max = Math.max(...prices, 1);
  const min = prices.length > 1 ? Math.min(...prices) : null;
  const n = nights(trip);
  const here = rowPrice(trip, rows[trip.dep]);
  const saving = here !== null && min !== null ? here - min : 0;
  const best = dates.find((d) => rowPrice(trip, rows[d]) === min);

  return html`<section>
    <h2 class="label">Volo per giorno di partenza</h2>
    ${hasFilters(trip) ? html`<p class="muted">${filterText(trip)}</p>` : ''}
    <div class="dates" style="--n:${dates.length}">
      ${dates.map((d) => {
        const p = rowPrice(trip, rows[d]);
        const state = quotes.status(trip, 'flight', d);
        const red = getItalianRedDayInfo(d);
        const text = p !== null ? euro(p) : state === 'loading' ? '…' : '—';
        const range = `${weekday(d)} ${dayMonth(d)} – ${weekday(addDaysIso(d, n))} ${dayMonth(addDaysIso(d, n))}`;
        return html`
        <button type="button" class="date ${d === trip.dep ? 'is-on' : ''} ${p !== null && p === min ? 'is-min' : ''}" data-do="pick-date" data-arg="${d}" data-key="date-${d}"
          aria-pressed="${d === trip.dep ? 'true' : 'false'}" aria-label="${range}: ${p !== null ? text : state === 'loading' ? 'ricerca in corso' : 'prezzo non disponibile'}" title="${range}${red.isHoliday ? ` · ${red.label}` : ''}">
          <span class="date-price">${text}</span>
          <span class="bar ${state === 'loading' ? 'is-loading' : ''}" style="height:${p !== null ? Math.max(6, Math.round((p / max) * 72)) : 6}px"></span>
          <span class="date-day ${red.isRed ? 'red' : ''}">${weekday(d)}<b>${Number(d.slice(8))}</b></span>
        </button>`;
      })}
    </div>
    ${saving > 0 ? html`<button type="button" class="hint" data-do="pick-date" data-arg="${best}" data-key="best">Partendo ${weekday(best)} ${dayMonth(best)} il volo costa ${euro(saving)} in meno</button>` : ''}
  </section>`;
}

// Es. "max 1 scalo, fino a 16 ore, andata di notte"
export function filterText(trip) {
  const f = filtersOf(trip);
  const night = (v, leg) => v !== null && `${leg} ${v ? 'di notte' : 'di giorno'}`;
  return [
    f.stops === 0 ? 'solo diretti' : f.stops !== null && `max ${plural(f.stops, 'scalo', 'scali')}`,
    f.hours !== null && `fino a ${f.hours} ore`,
    night(f.nightOut, 'andata'),
    night(f.nightBack, 'ritorno')
  ].filter(Boolean).join(', ');
}

// Es. "4 stelle o più, voto da 4,5, colazione inclusa"
export function hotelFilterText(trip) {
  const f = hotelFiltersOf(trip);
  return [
    f.stars !== null && (f.stars === 5 ? '5 stelle' : `${f.stars} stelle o più`),
    f.rating !== null && `voto da ${String(f.rating).replace('.', ',')}`,
    f.breakfast && 'colazione inclusa',
    f.refund && 'cancellazione gratuita'
  ].filter(Boolean).join(', ');
}

export const stopsText = (leg) =>
  leg.stops ? `${plural(leg.stops, 'scalo', 'scali')}${leg.layovers?.length ? ` (${leg.layovers.join(', ')})` : ''}` : 'diretto';
const plusDays = (leg) => (leg.departureDate && leg.arrivalDate ? daysBetween(leg.departureDate, leg.arrivalDate) : Number(Boolean(leg.nextDay)));
export const legText = (leg) =>
  [`${leg.departureTime}–${leg.arrivalTime}${plusDays(leg) ? ` +${plusDays(leg)}` : ''}`, leg.durationMinutes && duration(leg.durationMinutes), stopsText(leg), leg.overnight && 'di notte']
    .filter(Boolean).join(' · ');

export const airportName = (iata) => {
  const p = placeFrom(iata);
  return p ? `${p.city.split(/[/(]/)[0].trim()} (${iata})` : iata;
};
// Giorno e città, poi orari e durata
export const legLines = (leg, day) => html`
  <span class="leg-where">${weekday(leg.departureDate || day)} ${dayMonth(leg.departureDate || day)}, ${airportName(leg.origin)} → ${airportName(leg.destination)}</span>
  <span class="leg-when">${legText(leg)}</span>`;

// "Nozomi 15 · 08:12–10:23 · 2h 11m · diretto"
export const rideText = (o) => [
  o.dep && `${o.dep}–${o.arr}${o.plus ? ` +${o.plus}` : ''}`, duration(o.minutes), o.km && `${o.km} km`,
  o.dep && (o.changes ? plural(o.changes, 'cambio', 'cambi') : 'diretto')
].filter(Boolean).join(' · ');

function quoteRow(trip, kind, quotes, past) {
  const isFlight = kind === 'flight';
  const where = !isFlight && trip.route ? stay(trip, kind) : null;
  const name = isFlight ? 'Volo' : where ? `Hotel a ${where.stop.city}` : 'Hotel';
  const q = currentQuote(trip, kind);
  const item = q?.item;
  const state = quotes.status(trip, kind);
  let title = name;
  let sub = '';
  let price = '';
  if (item) {
    title = (kind === 'flight' ? item.airlineName : item.name) || name;
    sub = item.manual ? name : kind === 'flight' ? html`${legLines(item.outbound, trip.dep)}${item.inbound ? legLines(item.inbound, trip.ret) : ''}` : [item.address || (where ? 'Hotel' : item.area), item.breakfastIncluded && 'colazione inclusa'].filter(Boolean).join(' · ');
    price = euro(item.price);
  } else if (state === 'loading') sub = 'Cerco le offerte';
  else if (state === 'error') sub = 'Ricerca non riuscita: tocca per riprovare o inserire il prezzo';
  else if (q) sub = isFlight && hasFilters(trip) ? 'Nessun volo con questi filtri' : !isFlight && hasHotelFilters(trip) ? 'Nessun hotel con questi filtri' : 'Nessuna offerta per queste date';
  else if (past) sub = 'Nessun prezzo registrato';

  const tag = q?.booked ? 'Prenotato' : q?.missing ? 'Non più in offerta' : q?.mode === 'auto' && item ? 'Il più economico' : q?.mode === 'pin' ? 'Scelto da te' : '';
  const tr = !q?.booked && trend(q);
  if (isFlight && isOpenJaw(trip) && (!item || item.manual)) sub = [sub, `ritorno da ${returnFrom(trip).city}`].filter(Boolean).join(' · ');
  const shorter = isFlight && shorterFlight(trip);
  const late = kind === 'hotel' && lateDays(trip);
  return html`
    <button type="button" class="row ${isFlight && item && !item.manual ? 'is-wide' : ''}" data-do="open-${isFlight ? 'flight' : 'hotel'}" data-arg="${kind}" data-key="open-${kind}">
      <span class="row-title">${title}</span><span class="row-price">${price}</span>
      <span class="muted row-sub ${state === 'loading' && !item ? 'loading' : ''}">${sub}</span>
      <span class="row-tag ${q?.missing ? 'up' : 'muted'}">${tr && tr.delta ? trendText(tr.delta) : tag}</span>
    </button>
    ${shorter ? html`<button type="button" class="hint" data-do="shorter" data-arg="${shorter.hours}" data-key="shorter">Con ${euro(shorter.extra)} in più, massimo ${shorter.hours} ore di viaggio per tratta invece di ${Math.round(shorter.now / 60)}</button>` : ''}
    ${late ? html`<p class="muted note">${late > 1 ? `Le prime ${late} notti le passate` : 'La prima notte la passate'} in viaggio: hotel cercato dal ${dayMonth(stay(trip, kind).checkIn)}.</p>` : ''}`;
}

export const MODE_TEXT = { train: 'Treno', bus: 'Bus', car: 'Auto', flight: 'Volo' };
// Volo, poi per ogni tappa: come ci si arriva e dove si dorme
// Com'era il tempo negli stessi giorni dell'ultimo anno disponibile
const climate = (w) => (w ? html`<p class="muted note">Nel ${w.year}, in questi giorni: da ${w.min}° a ${w.max}°, ${w.wet ? `pioggia ${w.wet === 1 ? 'un giorno' : `${w.wet} giorni`} su ${w.days}` : 'senza pioggia'}.</p>` : '');

function checklist(trip) {
  const todos = todosOf(trip);
  return html`<section>
    <div class="section-head">
      <h2 class="label">Prima di partire</h2>
      <button type="button" class="link" data-do="add-todo" data-key="add-todo">Aggiungi</button>
    </div>
    ${todos.length ? html`<p class="muted">${todos.filter((t) => t.done).length} di ${todos.length} fatte</p>` : ''}
    <ul class="todos">${todos.map((t) => html`<li>
      <button type="button" class="todo" role="checkbox" aria-checked="${t.done ? 'true' : 'false'}" data-do="todo" data-arg="${t.id}" data-key="todo-${t.id}"><span class="box" aria-hidden="true">${t.done ? '✓' : ''}</span><span>${t.text}</span></button>
      <button type="button" class="icon-btn" data-do="drop-todo" data-arg="${t.id}" data-key="drop-${t.id}" aria-label="Togli: ${t.text}">${ICONS.close}</button></li>`)}</ul>
    ${isAbroad(trip) ? html`<p class="muted">Documenti e visti cambiano da Paese a Paese: controlla su <a class="link" href="https://www.viaggiaresicuri.it" target="_blank" rel="noopener noreferrer">Viaggiare Sicuri</a>.</p>` : ''}
  </section>`;
}

function itinerary(trip, quotes, past, weather) {
  const stops = stopsOf(trip);
  return html`<section class="itinerary">
    <h2 class="label">Itinerario</h2>
    ${quoteRow(trip, 'flight', quotes, past)}
    ${hotelKinds(trip).map((kind, i) => {
      const { stop, checkIn, checkOut } = stay(trip, kind);
      const leg = legTo(trip, i);
      const n = daysBetween(checkIn, checkOut);
      return html`
        ${i ? html`<button type="button" class="row leg is-wide" data-do="open-leg" data-arg="${i}" data-key="leg-${i}">
          <span class="row-title">${leg ? leg.ride?.name || MODE_TEXT[leg.mode] : 'Scegli il mezzo'}</span><span class="row-price">${leg?.price ? `${leg.approx ? 'circa ' : ''}${euro(leg.price)}` : ''}</span>
          <span class="muted row-sub">${stops[i - 1].city} → ${stop.city}, ${dayMonth(checkIn)}${leg?.flight ? ` · ${legText(leg.flight.outbound)}` : leg?.ride ? ` · ${rideText(leg.ride)}` : ''}</span>
          <span class="row-tag muted">${!leg ? '' : leg.day && leg.day !== checkIn ? 'data cambiata, ricontrolla' : leg.price ? '' : 'costo da inserire'}</span></button>` : ''}
        <h3 class="stop"><span>${stop.city}</span>${past ? html`<span class="muted">${dateRange(checkIn, checkOut)} · ${plural(n, 'notte', 'notti')}</span>` : html`<button type="button" class="link" data-do="edit-stops" data-key="stop-${i}" aria-label="Cambia le date di ${stop.city}">${dateRange(checkIn, checkOut)} · ${plural(n, 'notte', 'notti')}</button>`}</h3>
        ${climate(weather(i))}
        ${quoteRow(trip, kind, quotes, past)}`;
    })}
    <p class="muted stop-end">${dayMonth(trip.ret)}: volo di ritorno da ${returnFrom(trip).city}, già nel prezzo del volo</p>
  </section>`;
}

function cityOn(trip, day) {
  if (!trip.route) return '';
  let left = day;
  const stop = stopsOf(trip).find((s) => (left -= s.nights) < 0) || stopsOf(trip).at(-1);
  return ` · ${stop.city}`;
}

function program(trip, readonly = false, votes = {}) {
  const byDay = new Map();
  for (const i of sorted(trip.items)) byDay.set(i.day, [...(byDay.get(i.day) || []), i]);
  const days = [...byDay.keys()];
  if (readonly && !trip.items.length) return '';
  // Chi apre il link mette "mi piace"; chi ha creato il viaggio vede quanti sono
  const likes = (i) => {
    const v = votes[i.id];
    if (!readonly) return v?.n ? html`<span class="muted row-sub votes">♥ ${plural(v.n, 'voto', 'voti')} dal gruppo</span>` : '';
    return html`<span class="row-sub votes"><button type="button" class="link" data-do="like" data-arg="${i.id}" data-key="like-${i.id}" aria-pressed="${v?.mine ? 'true' : 'false'}">${v?.mine ? '♥ Ti piace' : '♡ Mi piace'}</button>${v?.n ? html` <span class="muted">${plural(v.n, 'voto', 'voti')}</span>` : ''}</span>`;
  };
  const body = (i) => html`<span class="row-title">${i.time ? html`<span class="time">${i.time}</span> ` : ''}${i.title}</span><span class="row-price">${i.price ? euro(itemTotal(trip, i)) : 'gratis'}</span>
    ${i.price && i.per === 'person' && headcount(trip.group) > 1 ? html`<span class="muted row-sub">${euro(i.price)} a persona</span>` : ''}${likes(i)}`;
  return html`<section>
    <div class="section-head">
      <h2 class="label">Attività e spese</h2>
      ${readonly ? '' : html`<button type="button" class="link" data-do="add-item" data-key="add-item">Aggiungi</button>`}
    </div>
    ${trip.items.length ? '' : html`<p class="muted">Tour, cene, auto a noleggio: cerca un’idea o scrivi la tua, per avere il costo completo.</p>`}
    ${days.map((d) => html`
      <h3 class="day">${d === null ? 'Senza data' : `${weekday(addDaysIso(trip.dep, d))} ${dayMonth(addDaysIso(trip.dep, d))}${cityOn(trip, d)}`}</h3>
      ${byDay.get(d).map((i) => (readonly
        ? html`<div class="row">${body(i)}</div>`
        : html`<button type="button" class="row" data-do="edit-item" data-arg="${i.id}" data-key="item-${i.id}">${body(i)}</button>`))}`)}
  </section>`;
}
