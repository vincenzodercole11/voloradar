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

const MONTH_NAMES_IT = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'
];
const WEEKDAYS_IT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export function createItalianCalendarController({
  panelEl,
  gridEl,
  monthLabelEl,
  holidaysListEl,
  selectionSummaryEl,
  flexPillsContainer,
  prevBtn,
  nextBtn,
  confirmBtn
}) {
  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth(); // 0-11
  let startIso = '';
  let endIso = '';
  let isRoundTrip = true;
  let flexDays = 0;
  let onChangeCb = null;
  let onConfirmCb = null;

  function syncFlexPills() {
    if (!flexPillsContainer) return;
    flexPillsContainer.querySelectorAll('.flex-pill').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.flex) === flexDays);
    });
  }

  function render() {
    monthLabelEl.textContent = `${MONTH_NAMES_IT[viewMonth]} ${viewYear}`;
    const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const startWeekday = (firstOfMonth.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
    const now = new Date();
    const todayIso = toIsoDateUTC(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));

    const cells = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push('<span class="cal-empty"></span>');
    }

    const monthHolidays = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const redInfo = getItalianRedDayInfo(iso);
      if (redInfo.isHoliday) {
        monthHolidays.push(`${day} ${MONTH_NAMES_IT[viewMonth].slice(0, 3)}: ${redInfo.label}`);
      }
      const isPast = iso < todayIso;
      const isStart = iso === startIso;
      const isEnd = isRoundTrip && iso === endIso;
      const isInRange = isRoundTrip && startIso && endIso && iso > startIso && iso < endIso;
      const classes = [
        'cal-day',
        redInfo.isRed ? 'cal-red' : '',
        redInfo.isHoliday ? 'cal-holiday' : '',
        isStart ? 'cal-start' : '',
        isEnd ? 'cal-end' : '',
        isInRange ? 'cal-in-range' : '',
        isPast ? 'cal-past' : ''
      ].filter(Boolean).join(' ');

      cells.push(
        `<button type="button" class="${classes}" data-iso="${iso}" ${isPast ? 'disabled' : ''} title="${redInfo.label || iso}">${day}</button>`
      );
    }

    gridEl.innerHTML =
      WEEKDAYS_IT.map((w, idx) => `<span class="cal-weekday ${idx === 6 ? 'cal-red' : ''}">${w}</span>`).join('') +
      cells.join('');

    holidaysListEl.innerHTML = monthHolidays.length
      ? `<strong>Giorni rossi del mese:</strong> ${monthHolidays.join(' · ')}`
      : '<span class="muted-text">Nessuna festività infrasettimanale in questo mese (domeniche evidenziate in rosso).</span>';

    const flexLabel = flexDays > 0 ? ` (±${flexDays}g)` : '';
    selectionSummaryEl.textContent = isRoundTrip
      ? `Andata: ${startIso || '—'} · Ritorno: ${endIso || '—'}${flexLabel}`
      : `Partenza: ${startIso || '—'}${flexLabel}`;
    syncFlexPills();
  }

  gridEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.cal-day[data-iso]');
    if (!btn || btn.disabled) return;
    const picked = btn.dataset.iso;
    if (!isRoundTrip) {
      startIso = picked;
      endIso = '';
    } else if (!startIso || (startIso && endIso) || picked < startIso) {
      startIso = picked;
      endIso = '';
    } else {
      endIso = picked;
    }
    render();
    if (onChangeCb) onChangeCb({ startIso, endIso, flexDays });
  });

  prevBtn?.addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }
    render();
  });

  nextBtn?.addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    }
    render();
  });

  flexPillsContainer?.addEventListener('click', (e) => {
    const pill = e.target.closest('.flex-pill[data-flex]');
    if (!pill) return;
    flexDays = Number(pill.dataset.flex || 0);
    render();
    if (onChangeCb) onChangeCb({ startIso, endIso, flexDays });
  });

  confirmBtn?.addEventListener('click', () => {
    if (isRoundTrip && startIso && !endIso) {
      endIso = addDaysIso(startIso, 3);
    }
    if (onConfirmCb) {
      onConfirmCb({ startIso, endIso, flexDays });
    }
    if (panelEl) panelEl.hidden = true;
  });

  return {
    toggle({ initialStart, initialEnd, roundTrip = true, initialFlex = 0, onChange, onConfirm }) {
      if (panelEl && !panelEl.hidden) {
        panelEl.hidden = true;
        return false;
      }
      startIso = initialStart || toIsoDateUTC(new Date(Date.now() + 14 * 86400000));
      endIso = roundTrip ? (initialEnd || addDaysIso(startIso, 4)) : '';
      isRoundTrip = roundTrip;
      flexDays = Number(initialFlex || 0);
      onChangeCb = onChange;
      onConfirmCb = onConfirm;

      const [y, m] = startIso.split('-').map(Number);
      if (y && m) {
        viewYear = y;
        viewMonth = m - 1;
      }
      render();
      if (panelEl) panelEl.hidden = false;
      return true;
    }
  };
}
