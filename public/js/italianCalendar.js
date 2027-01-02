function computeEasterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function toIsoDateUTC(date) {
  return date.toISOString().slice(0, 10);
}

export function getItalianHolidaysMap(year) {
  const easter = computeEasterSunday(year);
  const easterMonday = new Date(easter.getTime() + 86400000);

  return {
    [`${year}-01-01`]: 'Capodanno',
    [`${year}-01-06`]: 'Epifania',
    [toIsoDateUTC(easter)]: 'Pasqua',
    [toIsoDateUTC(easterMonday)]: "Lunedì dell'Angelo (Pasquetta)",
    [`${year}-04-25`]: 'Festa della Liberazione',
    [`${year}-05-01`]: 'Festa dei Lavoratori',
    [`${year}-06-02`]: 'Festa della Repubblica',
    [`${year}-08-15`]: 'Ferragosto',
    [`${year}-11-01`]: 'Ognissanti',
    [`${year}-12-08`]: 'Immacolata Concezione',
    [`${year}-12-25`]: 'Natale',
    [`${year}-12-26`]: 'Santo Stefano'
  };
}

export function getItalianRedDayInfo(isoDate) {
  if (!isoDate) return { isRed: false, label: '' };
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return { isRed: false, label: '' };
  const holidays = getItalianHolidaysMap(y);
  if (holidays[isoDate]) {
    return { isRed: true, label: holidays[isoDate], isHoliday: true };
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCDay() === 0) {
    return { isRed: true, label: 'Domenica', isHoliday: false };
  }
  return { isRed: false, label: '' };
}

export function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return toIsoDateUTC(dt);
}
