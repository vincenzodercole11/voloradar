// Andamento del prezzo di un viaggio: grafico completo nella pagina, linea in miniatura nell'elenco.
// La linea è SVG (si allarga con lo schermo); punti, scritte e dettagli sono HTML, così non si deformano.
import { html } from './html.js';
import { dayMonth, euro } from './format.js';
import { daysBetween } from '../core/trip.js';

// Valori "tondi" per l'asse: pochi, e sempre sotto il minimo e sopra il massimo
export function niceTicks(min, max) {
  const pad = min === max ? Math.max(10, min * 0.05) : 0;
  const [a, b] = [Math.max(0, min - pad), max + pad];
  const raw = (b - a) / 3;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].find((n) => n * unit >= raw) * unit);
  const ticks = [];
  for (let v = Math.floor(a / step) * step; ticks.length < 2 || ticks.at(-1) < b; v += step) ticks.push(v);
  return ticks;
}

function scale(history, ticks) {
  const first = history[0].day;
  const span = daysBetween(first, history.at(-1).day) || 1;
  const [low, high] = [ticks[0], ticks.at(-1)];
  return {
    x: (day) => Number(((daysBetween(first, day) / span) * 100).toFixed(2)),
    y: (v) => Number((100 - ((v - low) / (high - low)) * 100).toFixed(2))
  };
}

export function priceChart(history, budget = null) {
  const totals = history.map((p) => p.total);
  const [min, max] = [Math.min(...totals), Math.max(...totals)];
  // Un budget molto lontano dai prezzi schiaccerebbe la linea: in quel caso non si disegna
  const room = Math.max(max - min, max * 0.1) * 1.5;
  const limit = budget && budget > min - room && budget < max + room ? budget : null;
  const ticks = niceTicks(Math.min(min, limit ?? min), Math.max(max, limit ?? max));
  const { x, y } = scale(history, ticks);
  const [first, last] = [history[0], history.at(-1)];
  const low = history.findLast((p) => p.total === min);
  const note = min === max ? 'Il prezzo non è cambiato.'
    : last.total === min ? 'È il prezzo più basso visto finora.'
      : `Il minimo è stato ${euro(min)} (${dayMonth(low.day)}): ora costa ${euro(last.total - min)} in più.`;
  const parts = (p) => [['Volo', p.flight], ['Hotel', p.hotel], ['Altro', p.total - p.flight - p.hotel]].filter(([, v]) => v);

  return html`<figure class="price-chart">
    ${limit ? html`<p class="muted chart-key"><span class="dash" aria-hidden="true"></span>Budget ${euro(limit)}</p>` : ''}
    <div class="plot" tabindex="0" data-chart data-key="price-chart" role="img" aria-label="Totale del viaggio dal ${dayMonth(first.day)} al ${dayMonth(last.day)}: da ${euro(first.total)} a ${euro(last.total)}. ${note}">
      ${ticks.map((v) => html`<span class="tick" style="top:${y(v)}%"><span>${euro(v)}</span></span>`)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${history.map((p) => `${x(p.day)},${y(p.total)}`).join(' ')}"/></svg>
      ${limit ? html`<span class="limit" style="top:${y(limit)}%"></span>` : ''}
      ${history.map((p) => html`<span class="point ${p === last ? 'is-last' : ''}" data-x="${x(p.day)}" style="left:${x(p.day)}%;top:${y(p.total)}%"></span>
        <span class="tip" style="left:${x(p.day)}%;transform:translateX(-${x(p.day)}%)"><span class="muted">${dayMonth(p.day)}</span> <b>${euro(p.total)}</b>${parts(p).map(([name, v]) => html`<span class="tip-row"><span>${name}</span><span>${euro(v)}</span></span>`)}</span>`)}
    </div>
    <div class="chart-days muted"><span>${dayMonth(first.day)}</span><span>${dayMonth(last.day)}</span></div>
    <figcaption class="muted">${note}</figcaption>
    <details><summary class="link">Vedi i prezzi giorno per giorno</summary>
      <table><thead><tr><th scope="col">Giorno</th><th scope="col">Volo</th><th scope="col">Hotel</th><th scope="col">Totale</th></tr></thead>
        <tbody>${history.toReversed().map((p) => html`<tr><th scope="row">${dayMonth(p.day)}</th><td>${euro(p.flight)}</td><td>${euro(p.hotel)}</td><td>${euro(p.total)}</td></tr>`)}</tbody></table>
    </details>
  </figure>`;
}

// Solo la forma: il prezzo e la variazione sono scritti accanto
export function sparkline(history) {
  if (history.length < 2) return '';
  const totals = history.map((p) => p.total);
  const [min, max] = [Math.min(...totals), Math.max(...totals)];
  const { x } = scale(history, [0, 1]);
  const y = (v) => (min === max ? 50 : Number((92 - ((v - min) / (max - min)) * 84).toFixed(1)));
  return html`<svg class="spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${history.map((p) => `${x(p.day)},${y(p.total)}`).join(' ')}"/></svg>`;
}

// Dito, mouse o frecce: mostra il giorno più vicino
export function bindCharts(root) {
  const points = (plot) => [...plot.querySelectorAll('.point')];
  const show = (plot, point) => {
    plot.querySelectorAll('.is-active').forEach((el) => el.classList.remove('is-active'));
    if (!point) return;
    point.classList.add('is-active');
    point.nextElementSibling.classList.add('is-active');
  };
  const follow = (e) => {
    const plot = e.target.closest?.('[data-chart]');
    if (!plot) return;
    const box = plot.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * 100;
    show(plot, points(plot).reduce((a, b) => (Math.abs(b.dataset.x - at) < Math.abs(a.dataset.x - at) ? b : a)));
  };
  root.addEventListener('pointerdown', follow);
  root.addEventListener('pointermove', follow);
  root.addEventListener('pointerout', (e) => {
    const plot = e.target.closest?.('[data-chart]');
    if (plot && e.pointerType === 'mouse' && !plot.contains(e.relatedTarget)) show(plot, null);
  });
  root.addEventListener('focusout', (e) => { if (e.target.matches?.('[data-chart]')) show(e.target, null); });
  root.addEventListener('keydown', (e) => {
    const plot = e.target.closest?.('[data-chart]');
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!plot || !by) return;
    e.preventDefault();
    const list = points(plot);
    const now = list.findIndex((p) => p.classList.contains('is-active'));
    show(plot, list[now < 0 ? list.length - 1 : Math.min(list.length - 1, Math.max(0, now + by))]);
  });
}
