const DAYS = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
export const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const nf = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' });

export const euro = (n) => `€\u00a0${nf.format(Math.round(n))}`;
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const parts = (iso) => iso.split('-').map(Number);
export const weekday = (iso) => DAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
export const dayMonth = (iso) => { const [, m, d] = parts(iso); return `${d} ${MONTHS[m - 1].slice(0, 3)}`; };
export function dateRange(a, b) {
  const [ya, ma, da] = parts(a);
  const [yb, mb] = parts(b);
  const year = yb !== new Date().getFullYear() ? ` ${yb}` : '';
  return ya === yb && ma === mb ? `${da}–${dayMonth(b)}${year}` : `${dayMonth(a)} – ${dayMonth(b)}${year}`;
}
export const duration = (min) => `${Math.floor(min / 60)}h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}m` : ''}`;
export function ago(ts) {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'adesso';
  if (min < 60) return `${min} min fa`;
  if (min < 24 * 60) return plural(Math.round(min / 60), 'ora fa', 'ore fa');
  return plural(Math.round(min / 1440), 'giorno fa', 'giorni fa');
}
export const groupText = (g) => {
  const kids = g.childrenAges.length;
  return plural(g.adults, 'adulto', 'adulti') + (kids ? `, ${plural(kids, 'bambino', 'bambini')}` : '');
};
