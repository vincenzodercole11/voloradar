// Template con escape automatico: ogni valore interpolato è testo, salvo altri html`...`.
class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const put = (v) => {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(put).join('');
  if (v === null || v === undefined || v === false || v === true) return '';
  return String(v).replace(/[&<>"']/g, (c) => MAP[c]);
};
export const html = (parts, ...vals) => new Raw(parts.reduce((out, p, i) => out + put(vals[i - 1]) + p));
