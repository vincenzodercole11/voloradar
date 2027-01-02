import { findAirports, extractIata } from './airports.js?v=20270102u';
import { searchFlightsWithFallback } from './travelEngine.js?v=20270102u';
import {
  initSupabase,
  getSupabaseStatus,
  onAuthStateChange,
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  signOutUser,
  fetchTravelerProfile,
  saveTravelerProfile
} from './supabaseClient.js?v=20270102u';
import { createItalianCalendarController, addDaysIso } from './italianCalendar.js?v=20270102u';

const PROFILE_STORAGE_KEY = 'voloradar_traveler_profile_v1';

const DEFAULT_PROFILE = {
  defaultOrigin: 'ROM',
  defaultOriginLabel: 'Roma (ROM)',
  activeGroupId: 'solo',
  groups: [
    { id: 'solo', name: 'Solo', adults: 1, childrenAges: [] },
    { id: 'coppia', name: 'Coppia', adults: 2, childrenAges: [] },
    { id: 'famiglia', name: 'Famiglia', adults: 2, childrenAges: [6] }
  ]
};

const CABIN_LABELS = {
  ECONOMY: 'Economy',
  PREMIUM_ECONOMY: 'Premium',
  BUSINESS: 'Business',
  FIRST: 'First'
};

const SEARCH_FAILED_MSG = 'La ricerca non è riuscita. Controlla la connessione e riprova tra poco.';

const SHORT_MONTHS_IT = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
const SHORT_DAYS_IT = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

function loadLocalProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_PROFILE,
        ...parsed,
        groups: Array.isArray(parsed.groups) && parsed.groups.length ? parsed.groups : structuredClone(DEFAULT_PROFILE.groups)
      };
    }
  } catch {
    // ignore
  }
  return structuredClone(DEFAULT_PROFILE);
}

let travelerProfile = loadLocalProfile();

const state = {
  user: null,
  adults: 1,
  childrenAges: [],
  cabin: 'ECONOMY',
  multiLegs: [],
  activeMultiLegCalIdx: null,
  allFlights: [],
  bookingUrl: '',
  sortBy: 'price',
  directOnly: false
};

// ==================== DOM ELEMENTS ====================
const openAuthModalBtn = document.getElementById('openAuthModalBtn');
const authModal = document.getElementById('authModal');
const closeAuthModalBtn = document.getElementById('closeAuthModalBtn');
const authUserView = document.getElementById('authUserView');
const authUserEmail = document.getElementById('authUserEmail');
const signOutBtn = document.getElementById('signOutBtn');
const authLoginView = document.getElementById('authLoginView');
const googleSignInBtn = document.getElementById('googleSignInBtn');
const authForm = document.getElementById('authForm');
const authEmailInput = document.getElementById('authEmailInput');
const authPasswordInput = document.getElementById('authPasswordInput');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const authFeedback = document.getElementById('authFeedback');

const defaultOriginInput = document.getElementById('defaultOriginInput');
const defaultOriginSuggestions = document.getElementById('defaultOriginSuggestions');
const saveDefaultOriginBtn = document.getElementById('saveDefaultOriginBtn');
const savedGroupsList = document.getElementById('savedGroupsList');

const searchWrap = document.getElementById('searchWrap');
const compactSearchBar = document.getElementById('compactSearchBar');
const compactRouteText = document.getElementById('compactRouteText');
const compactMetaText = document.getElementById('compactMetaText');
const editSearchBtn = document.getElementById('editSearchBtn');

const searchForm = document.getElementById('searchForm');
const inlineGroupChips = document.getElementById('inlineGroupChips');
const travelersTriggerBtn = document.getElementById('travelersTriggerBtn');
const travelersTriggerLabel = document.getElementById('travelersTriggerLabel');
const inlineTravelersPanel = document.getElementById('inlineTravelersPanel');
const adultsMinusBtn = document.getElementById('adultsMinusBtn');
const adultsPlusBtn = document.getElementById('adultsPlusBtn');
const adultsCountText = document.getElementById('adultsCountText');
const childrenMinusBtn = document.getElementById('childrenMinusBtn');
const childrenPlusBtn = document.getElementById('childrenPlusBtn');
const childrenCountText = document.getElementById('childrenCountText');
const inlineChildrenAgesRow = document.getElementById('inlineChildrenAgesRow');
const quickGroupNameInput = document.getElementById('quickGroupNameInput');
const quickSaveGroupBtn = document.getElementById('quickSaveGroupBtn');
const travelersConfirmBtn = document.getElementById('travelersConfirmBtn');

const singleTripFields = document.getElementById('singleTripFields');
const originInput = document.getElementById('originInput');
const originSuggestions = document.getElementById('originSuggestions');
const setOriginDefaultBtn = document.getElementById('setOriginDefaultBtn');
const swapAirportsBtn = document.getElementById('swapAirportsBtn');
const destinationInput = document.getElementById('destinationInput');
const destinationSuggestions = document.getElementById('destinationSuggestions');

const openCalendarBtn = document.getElementById('openCalendarBtn');
const dateFieldTitle = document.getElementById('dateFieldTitle');
const dateTriggerLabel = document.getElementById('dateTriggerLabel');
const dateFlexBadge = document.getElementById('dateFlexBadge');

const multiCitySection = document.getElementById('multiCitySection');
const multiCityLegsList = document.getElementById('multiCityLegsList');
const addMultiLegBtn = document.getElementById('addMultiLegBtn');

const inlineCalendarPanel = document.getElementById('inlineCalendarPanel');
const calPrevMonthBtn = document.getElementById('calPrevMonthBtn');
const calNextMonthBtn = document.getElementById('calNextMonthBtn');
const calMonthLabel = document.getElementById('calMonthLabel');
const calGrid = document.getElementById('calGrid');
const calHolidaysList = document.getElementById('calHolidaysList');
const calFlexRow = document.getElementById('calFlexRow');
const calSelectionSummary = document.getElementById('calSelectionSummary');
const calConfirmBtn = document.getElementById('calConfirmBtn');

const departureDateInput = document.getElementById('departureDateInput');
const returnDateInput = document.getElementById('returnDateInput');
const flexDaysInput = document.getElementById('flexDaysInput');
const passengersInput = document.getElementById('passengersInput');
const childrenInput = document.getElementById('childrenInput');
const cabinInput = document.getElementById('cabinInput');

const searchSubmitBtn = document.getElementById('searchSubmitBtn');
const inlineSearchStatus = document.getElementById('inlineSearchStatus');

const resultsSection = document.getElementById('resultsSection');
const flexResultsBar = document.getElementById('flexResultsBar');
const resultsCountText = document.getElementById('resultsCountText');
const directOnlyToggle = document.getElementById('directOnlyToggle');
const flightsList = document.getElementById('flightsList');

// ==================== HELPERS ====================
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

function formatDateISO(date) {
  // Data locale: con toISOString() dopo mezzanotte in Italia risulterebbe ancora ieri
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatHumanDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${SHORT_DAYS_IT[dt.getUTCDay()]} ${d} ${SHORT_MONTHS_IT[m - 1]}`;
}

function formatMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function getTripType() {
  return document.querySelector('input[name="tripType"]:checked')?.value || 'roundtrip';
}

function showInlineStatus(html, isLoading = false) {
  if (!html) {
    inlineSearchStatus.hidden = true;
    inlineSearchStatus.innerHTML = '';
    return;
  }
  inlineSearchStatus.hidden = false;
  inlineSearchStatus.innerHTML = isLoading
    ? `<span class="mini-spinner" aria-hidden="true"></span><span>${html}</span>`
    : `<span>${html}</span>`;
}

// ==================== AUTOCOMPLETE ====================
function setupAutocomplete(inputEl, listEl, { onSelect } = {}) {
  let inputWrap = inputEl.parentElement;
  if (inputWrap && !inputWrap.classList.contains('autocomplete-input-wrap')) {
    const box = document.createElement('div');
    box.className = 'autocomplete-input-wrap';
    inputWrap.insertBefore(box, inputEl);
    box.appendChild(inputEl);
    inputWrap = box;
  }

  let clearBtn = inputWrap?.querySelector('.autocomplete-clear-btn');
  if (inputWrap && !clearBtn) {
    clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'autocomplete-clear-btn';
    clearBtn.setAttribute('aria-label', 'Cancella testo');
    clearBtn.textContent = '✕';
    inputWrap.appendChild(clearBtn);
  }

  function syncClearBtn() {
    if (clearBtn) clearBtn.hidden = !inputEl.value.trim();
  }

  function render(query) {
    const matches = findAirports(query);
    if (!matches.length) {
      listEl.hidden = true;
      return;
    }
    listEl.innerHTML = matches
      .map(
        (a) => `
      <li class="suggestion-item" role="option" aria-selected="false" data-iata="${a.iata}" data-city="${esc(a.city)}" data-label="${esc(a.city)} (${a.iata})">
        <div>
          <div class="suggestion-city">${esc(a.city)}${a.isCity ? '<span class="city-pill">Tutti</span>' : ''}</div>
          <div class="suggestion-airport">${esc(a.name)} · ${esc(a.country)}</div>
        </div>
        <span class="suggestion-iata">${a.iata}</span>
      </li>`
      )
      .join('');
    listEl.hidden = false;
  }

  if (clearBtn) {
    const handleClear = (e) => {
      e.preventDefault();
      e.stopPropagation();
      inputEl.value = '';
      inputEl.dataset.iata = '';
      inputEl.dataset.city = '';
      syncClearBtn();
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.focus();
      render('');
    };
    clearBtn.addEventListener('mousedown', handleClear);
    clearBtn.addEventListener('click', handleClear);
  }

  inputEl.addEventListener('focus', () => {
    syncClearBtn();
    if (inputEl.dataset.iata || /\([A-Z]{3}\)$/.test(inputEl.value.trim())) {
      requestAnimationFrame(() => inputEl.select());
    }
    render(inputEl.dataset.iata ? '' : inputEl.value);
  });

  inputEl.addEventListener('input', () => {
    inputEl.dataset.iata = '';
    syncClearBtn();
    showInlineStatus('');
    render(inputEl.value);
  });

  inputEl.addEventListener('keydown', (e) => {
    if (listEl.hidden) return;
    const items = [...listEl.querySelectorAll('.suggestion-item')];
    const current = items.findIndex((el) => el.getAttribute('aria-selected') === 'true');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const next = current < 0 ? (step > 0 ? 0 : items.length - 1) : (current + step + items.length) % items.length;
      items.forEach((el, i) => el.setAttribute('aria-selected', String(i === next)));
      items[next].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && current >= 0) {
      e.preventDefault();
      items[current].click();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      listEl.hidden = true;
    } else if (e.key === 'Tab') {
      listEl.hidden = true;
    }
  });

  const selectItem = (e) => {
    const item = e.target.closest('.suggestion-item');
    if (!item) return;
    e.preventDefault();
    inputEl.value = item.dataset.label;
    inputEl.dataset.iata = item.dataset.iata;
    inputEl.dataset.city = item.dataset.city;
    syncClearBtn();
    listEl.hidden = true;
    showInlineStatus('');
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    if (onSelect) onSelect(item.dataset);
  };

  listEl.addEventListener('mousedown', selectItem);
  listEl.addEventListener('click', selectItem);

  document.addEventListener('click', (e) => {
    if (!inputEl.contains(e.target) && !listEl.contains(e.target) && e.target !== clearBtn) {
      listEl.hidden = true;
    }
  });

  syncClearBtn();
}

// ==================== TRAVELERS & GROUPS ====================
function syncHiddenTravelerInputs() {
  passengersInput.value = String(state.adults);
  childrenInput.value = String(state.childrenAges.length);
  cabinInput.value = state.cabin;
}

function updateOriginDefaultBadge() {
  const currentCode = extractIata(originInput.value, originInput.dataset.iata);
  const isDef = Boolean(currentCode && currentCode === travelerProfile.defaultOrigin);
  setOriginDefaultBtn.classList.toggle('is-default', isDef);
  setOriginDefaultBtn.textContent = isDef ? '★ Default' : 'Imposta default';
}

function renderInlineChildrenAges() {
  if (!state.childrenAges.length) {
    inlineChildrenAgesRow.hidden = true;
    inlineChildrenAgesRow.innerHTML = '';
    return;
  }
  inlineChildrenAgesRow.hidden = false;
  inlineChildrenAgesRow.innerHTML = state.childrenAges
    .map((age, idx) => {
      const opts = Array.from({ length: 18 }, (_, y) => `<option value="${y}" ${y === age ? 'selected' : ''}>${y} ${y === 1 ? 'anno' : 'anni'}</option>`).join('');
      return `
      <label class="child-age-pill">
        <span>Bimbo ${idx + 1}:</span>
        <select data-inline-child-age="${idx}" aria-label="Età bambino ${idx + 1}">${opts}</select>
      </label>`;
    })
    .join('');
}

function updateFormLabels() {
  const tripType = getTripType();

  // Travelers summary
  adultsCountText.textContent = String(state.adults);
  adultsMinusBtn.disabled = state.adults <= 1;
  adultsPlusBtn.disabled = state.adults >= 6;
  childrenCountText.textContent = String(state.childrenAges.length);
  childrenMinusBtn.disabled = state.childrenAges.length <= 0;
  childrenPlusBtn.disabled = state.childrenAges.length >= 4;
  renderInlineChildrenAges();

  document.querySelectorAll('.cabin-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cabin === state.cabin);
  });

  const adultsTxt = `${state.adults} adult${state.adults > 1 ? 'i' : 'o'}`;
  const kidsCount = state.childrenAges.length;
  const kidsTxt = kidsCount > 0 ? `, ${kidsCount} bamb. (${state.childrenAges.map((a) => `${a}a`).join(',')})` : '';
  travelersTriggerLabel.textContent = `${adultsTxt}${kidsTxt} · ${CABIN_LABELS[state.cabin] || 'Economy'}`;

  // Dates summary
  const dep = departureDateInput.value;
  const ret = returnDateInput.value;
  const flex = Number(flexDaysInput.value || 0);

  if (tripType === 'oneway') {
    dateFieldTitle.textContent = 'Data di partenza';
    dateTriggerLabel.textContent = dep ? formatHumanDate(dep) : 'Scegli data';
  } else {
    dateFieldTitle.textContent = 'Andata e ritorno';
    dateTriggerLabel.textContent = dep
      ? `${formatHumanDate(dep)}${ret ? ` → ${formatHumanDate(ret)}` : ''}`
      : 'Scegli date';
  }

  if (flex > 0 && tripType !== 'multicity') {
    dateFlexBadge.hidden = false;
    dateFlexBadge.textContent = `±${flex}g`;
  } else {
    dateFlexBadge.hidden = true;
  }

  // Submit CTA label evolves with trip mode
  if (tripType === 'multicity') {
    searchSubmitBtn.textContent = `Cerca ${state.multiLegs.length || 2} tratte`;
  } else if (tripType === 'oneway') {
    searchSubmitBtn.textContent = 'Cerca voli solo andata';
  } else {
    searchSubmitBtn.textContent = 'Cerca voli';
  }

  updateOriginDefaultBadge();
  syncHiddenTravelerInputs();
}

function renderTravelerProfileUI() {
  inlineGroupChips.innerHTML = travelerProfile.groups
    .map((g) => {
      const isActive = g.id === travelerProfile.activeGroupId;
      return `<button type="button" class="group-chip ${isActive ? 'active' : ''}" data-inline-group="${esc(g.id)}">${esc(g.name)}</button>`;
    })
    .join('');

  savedGroupsList.innerHTML = travelerProfile.groups
    .map((g) => {
      const isActive = g.id === travelerProfile.activeGroupId;
      const kids = g.childrenAges?.length
        ? ` · ${g.childrenAges.length} bamb. (${esc(g.childrenAges.map((a) => `${a}a`).join(', '))})`
        : '';
      return `
      <div class="saved-group-row ${isActive ? 'active' : ''}">
        <div>
          <strong>${esc(g.name)}</strong>
          <div class="micro-muted">${esc(g.adults)} adult${g.adults > 1 ? 'i' : 'o'}${kids}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button type="button" class="btn-outline-sm" data-activate-group="${esc(g.id)}">${isActive ? 'Attivo' : 'Usa'}</button>
          ${travelerProfile.groups.length > 1 ? `<button type="button" class="multi-remove-btn" data-delete-group="${esc(g.id)}" aria-label="Elimina gruppo">✕</button>` : ''}
        </div>
      </div>`;
    })
    .join('');
}

function applyProfileToForm({ preserveOriginIfEdited = false } = {}) {
  if (!preserveOriginIfEdited && travelerProfile.defaultOrigin && travelerProfile.defaultOriginLabel) {
    originInput.value = travelerProfile.defaultOriginLabel;
    originInput.dataset.iata = travelerProfile.defaultOrigin;
    originInput.parentElement?.querySelector('.autocomplete-clear-btn')?.removeAttribute('hidden');
  }
  defaultOriginInput.value = travelerProfile.defaultOriginLabel || '';
  defaultOriginInput.dataset.iata = travelerProfile.defaultOrigin || '';

  const activeGroup = travelerProfile.groups.find((g) => g.id === travelerProfile.activeGroupId);
  if (activeGroup) {
    state.adults = Math.min(6, Math.max(1, Number(activeGroup.adults) || 1));
    state.childrenAges = Array.isArray(activeGroup.childrenAges)
      ? activeGroup.childrenAges.slice(0, 4).map((n) => Math.min(17, Math.max(0, Number(n) || 0)))
      : [];
  }
  updateFormLabels();
}

async function persistTravelerProfile() {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(travelerProfile));
  } catch {
    // ignore
  }
  if (state.user) {
    try {
      await saveTravelerProfile(state.user.id, travelerProfile);
    } catch {
      // ignore cloud sync error
    }
  }
}

async function syncProfileFromCloud() {
  if (!state.user) return;
  try {
    const cloud = await fetchTravelerProfile(state.user.id);
    if (cloud) {
      travelerProfile = {
        defaultOrigin: cloud.default_origin || travelerProfile.defaultOrigin,
        defaultOriginLabel: cloud.default_origin_label || travelerProfile.defaultOriginLabel,
        activeGroupId: cloud.active_group_id || travelerProfile.activeGroupId,
        groups: Array.isArray(cloud.groups_json) && cloud.groups_json.length ? cloud.groups_json : travelerProfile.groups
      };
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(travelerProfile));
      renderTravelerProfileUI();
      applyProfileToForm();
    } else {
      await persistTravelerProfile();
    }
  } catch {
    // ignore
  }
}

// ==================== DATES & ITALIAN CALENDAR ====================
function initDates() {
  const today = new Date();
  const dep = new Date(today);
  dep.setDate(today.getDate() + 14);
  const ret = new Date(today);
  ret.setDate(today.getDate() + 18);

  departureDateInput.value = formatDateISO(dep);
  returnDateInput.value = formatDateISO(ret);
}

// Il ritorno non può precedere l'andata (es. scelta solo la nuova data di andata)
function ensureReturnAfterDeparture() {
  const dep = departureDateInput.value;
  if (dep && (!returnDateInput.value || returnDateInput.value < dep)) {
    returnDateInput.value = addDaysIso(dep, 3);
  }
}

const calController = createItalianCalendarController({
  panelEl: inlineCalendarPanel,
  gridEl: calGrid,
  monthLabelEl: calMonthLabel,
  holidaysListEl: calHolidaysList,
  selectionSummaryEl: calSelectionSummary,
  flexPillsContainer: inlineCalendarPanel.querySelector('.cal-flex-pills'),
  prevBtn: calPrevMonthBtn,
  nextBtn: calNextMonthBtn,
  confirmBtn: calConfirmBtn
});

function openSingleTripCalendar({ forceOpen = false } = {}) {
  state.activeMultiLegCalIdx = null;
  calFlexRow.hidden = false;
  inlineTravelersPanel.hidden = true;
  travelersTriggerBtn.setAttribute('aria-expanded', 'false');

  if (forceOpen && !inlineCalendarPanel.hidden) return;

  const isRoundTrip = getTripType() === 'roundtrip';
  const opened = calController.toggle({
    initialStart: departureDateInput.value,
    initialEnd: isRoundTrip ? returnDateInput.value : '',
    roundTrip: isRoundTrip,
    initialFlex: Number(flexDaysInput.value || 0),
    onChange({ startIso, endIso, flexDays }) {
      if (startIso) departureDateInput.value = startIso;
      if (isRoundTrip && endIso) returnDateInput.value = endIso;
      ensureReturnAfterDeparture();
      flexDaysInput.value = String(flexDays);
      showInlineStatus('');
      updateFormLabels();
    },
    onConfirm({ startIso, endIso, flexDays }) {
      if (startIso) departureDateInput.value = startIso;
      if (isRoundTrip && endIso) returnDateInput.value = endIso;
      ensureReturnAfterDeparture();
      flexDaysInput.value = String(flexDays);
      openCalendarBtn.setAttribute('aria-expanded', 'false');
      updateFormLabels();
    }
  });
  openCalendarBtn.setAttribute('aria-expanded', String(opened));
}

function openMultiLegCalendar(legIdx) {
  const leg = state.multiLegs[legIdx];
  if (!leg) return;
  if (!inlineCalendarPanel.hidden && state.activeMultiLegCalIdx === legIdx) {
    inlineCalendarPanel.hidden = true;
    state.activeMultiLegCalIdx = null;
    return;
  }
  inlineCalendarPanel.hidden = true;
  state.activeMultiLegCalIdx = legIdx;
  calFlexRow.hidden = true;
  inlineTravelersPanel.hidden = true;

  calController.toggle({
    initialStart: leg.date,
    initialEnd: '',
    roundTrip: false,
    initialFlex: 0,
    onChange({ startIso }) {
      if (startIso) {
        leg.date = startIso;
        const btn = multiCityLegsList.querySelector(`.multi-leg-card[data-leg-idx="${legIdx}"] .multi-date-val`);
        if (btn) btn.textContent = formatHumanDate(startIso);
      }
    },
    onConfirm({ startIso }) {
      if (startIso) leg.date = startIso;
      state.activeMultiLegCalIdx = null;
      renderMultiLegs();
    }
  });
}

// ==================== MULTI-TRATTA ====================
function ensureDefaultMultiLegs() {
  if (state.multiLegs.length >= 2) return;
  const baseDate = departureDateInput.value || formatDateISO(new Date());
  state.multiLegs = [
    {
      origin: originInput.value || travelerProfile.defaultOriginLabel || '',
      originIata: originInput.dataset.iata || travelerProfile.defaultOrigin || '',
      destination: destinationInput.value || '',
      destinationIata: destinationInput.dataset.iata || '',
      date: baseDate
    },
    {
      origin: destinationInput.value || '',
      originIata: destinationInput.dataset.iata || '',
      destination: '',
      destinationIata: '',
      date: addDaysIso(baseDate, 4)
    }
  ];
}

function renderMultiLegs() {
  multiCityLegsList.innerHTML = state.multiLegs
    .map(
      (leg, idx) => `
    <div class="multi-leg-card multi-leg-row" data-leg-idx="${idx}">
      <div class="multi-leg-top">
        <span class="multi-leg-badge">Tappa ${idx + 1}</span>
        ${state.multiLegs.length > 2 ? `<button type="button" class="multi-remove-btn" aria-label="Rimuovi tappa ${idx + 1}">✕ Rimuovi</button>` : ''}
      </div>
      <div class="multi-leg-inputs">
        <div class="autocomplete-wrapper">
          <input type="text" class="multi-origin-input" placeholder="Da (città o aeroporto)" autocorrect="off" spellcheck="false" aria-label="Partenza tappa ${idx + 1}" />
          <ul class="suggestions-list multi-origin-suggestions" role="listbox" hidden></ul>
        </div>
        <div class="autocomplete-wrapper">
          <input type="text" class="multi-dest-input" placeholder="A (città o aeroporto)" autocorrect="off" spellcheck="false" aria-label="Destinazione tappa ${idx + 1}" />
          <ul class="suggestions-list multi-dest-suggestions" role="listbox" hidden></ul>
        </div>
      </div>
      <button type="button" class="multi-date-btn" aria-label="Data tappa ${idx + 1}">
        <span>Data partenza</span>
        <strong class="multi-date-val">${formatHumanDate(leg.date)}</strong>
      </button>
    </div>`
    )
    .join('');

  multiCityLegsList.querySelectorAll('.multi-leg-card').forEach((card) => {
    const idx = Number(card.dataset.legIdx);
    const leg = state.multiLegs[idx];
    const origEl = card.querySelector('.multi-origin-input');
    const origList = card.querySelector('.multi-origin-suggestions');
    const destEl = card.querySelector('.multi-dest-input');
    const destList = card.querySelector('.multi-dest-suggestions');
    const dateBtn = card.querySelector('.multi-date-btn');
    const removeBtn = card.querySelector('.multi-remove-btn');

    origEl.value = leg.origin || '';
    origEl.dataset.iata = leg.originIata || '';
    destEl.value = leg.destination || '';
    destEl.dataset.iata = leg.destinationIata || '';

    const syncOrig = () => {
      leg.origin = origEl.value;
      leg.originIata = origEl.dataset.iata || '';
    };
    const syncDest = () => {
      const prevDest = leg.destination;
      leg.destination = destEl.value;
      leg.destinationIata = destEl.dataset.iata || '';
      const nextLeg = state.multiLegs[idx + 1];
      if (nextLeg && (!nextLeg.origin || nextLeg.origin === prevDest)) {
        nextLeg.origin = leg.destination;
        nextLeg.originIata = leg.destinationIata;
        const nextOrigInput = multiCityLegsList.querySelector(`.multi-leg-card[data-leg-idx="${idx + 1}"] .multi-origin-input`);
        if (nextOrigInput) {
          nextOrigInput.value = nextLeg.origin;
          nextOrigInput.dataset.iata = nextLeg.originIata;
          const clr = nextOrigInput.parentElement?.querySelector('.autocomplete-clear-btn');
          if (clr) clr.hidden = !nextOrigInput.value.trim();
        }
      }
    };

    setupAutocomplete(origEl, origList, { onSelect: syncOrig });
    setupAutocomplete(destEl, destList, { onSelect: syncDest });
    origEl.addEventListener('input', syncOrig);
    destEl.addEventListener('input', syncDest);

    dateBtn.addEventListener('click', () => openMultiLegCalendar(idx));
    removeBtn?.addEventListener('click', () => {
      state.multiLegs.splice(idx, 1);
      inlineCalendarPanel.hidden = true;
      renderMultiLegs();
      updateFormLabels();
    });
  });

  addMultiLegBtn.disabled = state.multiLegs.length >= 4;
  updateFormLabels();
}

function applyTripMode() {
  const mode = getTripType();
  const isMulti = mode === 'multicity';

  singleTripFields.hidden = isMulti;
  multiCitySection.hidden = !isMulti;
  originInput.required = !isMulti;
  destinationInput.required = !isMulti;
  inlineCalendarPanel.hidden = true;
  openCalendarBtn.setAttribute('aria-expanded', 'false');
  showInlineStatus('');

  if (isMulti) {
    ensureDefaultMultiLegs();
    renderMultiLegs();
  }
  updateFormLabels();
}

// ==================== AUTH UI ====================
function showAuthFeedback(msg, isError = false) {
  authFeedback.hidden = false;
  authFeedback.textContent = msg;
  authFeedback.classList.toggle('error', isError);
}

function updateAuthUI() {
  if (state.user) {
    const displayName =
      state.user.user_metadata?.full_name ||
      state.user.email?.split('@')[0] ||
      'Account';
    openAuthModalBtn.textContent = displayName;
    openAuthModalBtn.classList.add('is-logged');
    authUserView.hidden = false;
    authLoginView.hidden = true;
    authUserEmail.textContent = state.user.email || displayName;
  } else {
    openAuthModalBtn.textContent = 'Accedi';
    openAuthModalBtn.classList.remove('is-logged');
    authUserView.hidden = true;
    authLoginView.hidden = false;
  }
}

async function bootstrapSupabase() {
  onAuthStateChange((newUser) => {
    const prevId = state.user?.id || null;
    state.user = newUser;
    updateAuthUI();
    if (newUser && newUser.id !== prevId) {
      syncProfileFromCloud();
    }
  });
  const { user } = await initSupabase();
  if (user && !state.user) {
    state.user = user;
  }
  updateAuthUI();
  if (state.user) {
    await syncProfileFromCloud();
  }
}

// ==================== FLIGHT SEARCH & RESULTS ====================
function renderLegTimeline(leg) {
  const stopsText =
    leg.stops === 0
      ? 'Diretto'
      : `${leg.stops} ${leg.stops > 1 ? 'scali' : 'scalo'}${leg.layovers?.length ? ` (${esc(leg.layovers.join(', '))})` : ''}`;

  return `
    <div class="leg-row">
      <div class="leg-endpoint">
        <span class="leg-time">${esc(leg.departureTime)}</span>
        <span class="leg-iata">${esc(leg.origin)}</span>
      </div>
      <div class="leg-track">
        <span class="leg-duration">${formatMinutes(leg.durationMinutes)}</span>
        <div class="leg-line"></div>
        <span class="leg-stops ${leg.stops > 0 ? 'has-stops' : ''}">${stopsText}</span>
      </div>
      <div class="leg-endpoint end">
        <span class="leg-time">${esc(leg.arrivalTime)}${leg.nextDay ? ' ⁺¹' : ''}</span>
        <span class="leg-iata">${esc(leg.destination)}</span>
      </div>
    </div>`;
}

function buildBookingUrl({ origin, destination, departureDate, returnDate }) {
  const query = `Flights to ${destination} from ${origin} on ${departureDate} ${returnDate ? `through ${returnDate}` : 'oneway'}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}&curr=EUR&hl=it`;
}

function applySortAndRender() {
  let list = [...state.allFlights];
  if (state.directOnly) {
    list = list.filter((f) => f.outbound.stops === 0 && (!f.inbound || f.inbound.stops === 0));
  }

  list.sort((a, b) => {
    if (state.sortBy === 'price') return a.price - b.price;
    if (state.sortBy === 'duration') return a.outbound.durationMinutes - b.outbound.durationMinutes;
    if (state.sortBy === 'departure') return a.outbound.departureTime.localeCompare(b.outbound.departureTime);
    return 0;
  });

  resultsCountText.textContent = `${list.length} ${list.length === 1 ? 'volo' : 'voli'}`;

  if (!list.length) {
    flightsList.innerHTML = `<div class="inline-status">Nessun volo diretto per questa selezione. Deseleziona "Solo diretti" per vedere tutte le opzioni.</div>`;
    return;
  }

  const bookingUrl = state.bookingUrl;
  flightsList.innerHTML = list
    .map(
      (f) => `
    <article class="flight-card">
      <div class="flight-head">
        <div class="airline-info">
          <span class="airline-code">${esc(f.airlineCode)}</span>
          <div>
            <div class="airline-title">${esc(f.airlineName)}</div>
            <div class="airline-sub">${esc(f.flightNumber)} · ${esc(CABIN_LABELS[f.cabinLabel] || f.cabinLabel || 'Economy')}</div>
          </div>
        </div>
        <div class="flight-price">€ ${Math.round(f.price)}</div>
      </div>
      <div class="legs-stack">
        ${renderLegTimeline(f.outbound)}
        ${f.inbound ? renderLegTimeline(f.inbound) : ''}
      </div>
      <a class="flight-book-link" href="${esc(bookingUrl)}" target="_blank" rel="noopener noreferrer">Cerca su Google Flights<span aria-hidden="true"> ↗</span></a>
    </article>`
    )
    .join('');
}

function collapseFormWithSummary(routeText, metaText) {
  compactRouteText.textContent = routeText;
  compactMetaText.textContent = metaText;
  compactSearchBar.hidden = false;
  searchWrap.hidden = true;
}

async function handleFlightSearch(e) {
  e.preventDefault();
  inlineCalendarPanel.hidden = true;
  inlineTravelersPanel.hidden = true;

  const tripType = getTripType();
  const passengers = state.adults;
  const children = state.childrenAges.length;
  const cabin = state.cabin;
  const paxSummary = `${passengers} ad.${children > 0 ? `, ${children} bamb.` : ''} · ${CABIN_LABELS[cabin] || 'Economy'}`;

  // Multi-tratta
  if (tripType === 'multicity') {
    const legs = state.multiLegs.map((leg) => ({
      origin: extractIata(leg.origin, leg.originIata),
      destination: extractIata(leg.destination, leg.destinationIata),
      departureDate: leg.date
    }));

    if (legs.length < 2 || legs.some((l) => !l.origin || !l.destination || !l.departureDate || l.origin === l.destination)) {
      showInlineStatus('Seleziona partenza, destinazione (diverse) e data per ogni tappa.');
      return;
    }

    if (legs.some((l, i) => i > 0 && l.departureDate < legs[i - 1].departureDate)) {
      showInlineStatus('Le date delle tappe devono essere in ordine cronologico.');
      return;
    }

    searchSubmitBtn.disabled = true;
    resultsSection.hidden = true;
    showInlineStatus('Ricerca tariffe per tutte le tratte in corso...', true);

    try {
      const legResults = await Promise.all(
        legs.map(async (leg, idx) => {
          const res = await searchFlightsWithFallback(
            {
              origin: leg.origin,
              destination: leg.destination,
              departureDate: leg.departureDate,
              returnDate: '',
              passengers,
              children,
              childrenAges: state.childrenAges,
              cabin
            },
            getSupabaseStatus()
          );
          const minPrice = res.items.length ? Math.min(...res.items.map((f) => f.price)) : null;
          return { idx, leg, minPrice, items: res.items, failed: res.failed };
        })
      );

      const hasAnyFlights = legResults.some((r) => r.items.length > 0);
      if (!hasAnyFlights) {
        showInlineStatus(legResults.some((r) => r.failed) ? SEARCH_FAILED_MSG : 'Nessuna disponibilità trovata per le tratte selezionate.');
        return;
      }

      showInlineStatus('');
      collapseFormWithSummary(
        legs.map((l) => `${l.origin} → ${l.destination}`).join(' · '),
        `${legs.length} tratte · ${paxSummary}`
      );

      const activateLeg = (idx) => {
        const chosen = legResults[idx] || legResults[0];
        state.allFlights = chosen.items;
        state.bookingUrl = buildBookingUrl(chosen.leg);
        flexResultsBar.querySelectorAll('.flex-card').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.legIdx) === chosen.idx);
        });
        if (!chosen.items.length) {
          resultsCountText.textContent = '0 voli';
          flightsList.innerHTML = `<div class="inline-status">${chosen.failed ? SEARCH_FAILED_MSG : 'Nessun volo disponibile per questa tappa.'}</div>`;
          return;
        }
        applySortAndRender();
      };

      flexResultsBar.innerHTML = legResults
        .map(
          (r) => `
        <button type="button" class="flex-card" data-leg-idx="${r.idx}">
          <span>Tappa ${r.idx + 1}: ${r.leg.origin} → ${r.leg.destination}</span>
          <strong>${r.minPrice !== null ? `da € ${Math.round(r.minPrice)}` : '—'}</strong>
        </button>`
        )
        .join('');
      flexResultsBar.hidden = false;
      flexResultsBar.querySelectorAll('.flex-card').forEach((btn) => {
        btn.addEventListener('click', () => activateLeg(Number(btn.dataset.legIdx)));
      });

      resultsSection.hidden = false;
      const firstAvailable = legResults.find((r) => r.items.length > 0) || legResults[0];
      activateLeg(firstAvailable.idx);
    } finally {
      searchSubmitBtn.disabled = false;
    }
    return;
  }

  // Tratta singola (Andata/Ritorno o Solo andata)
  const origin = extractIata(originInput.value, originInput.dataset.iata);
  const destination = extractIata(destinationInput.value, destinationInput.dataset.iata);
  const departureDate = departureDateInput.value;
  const returnDate = tripType === 'roundtrip' ? returnDateInput.value : '';
  const flexDays = Number(flexDaysInput.value || 0);

  if (!origin) {
    originInput.focus();
    showInlineStatus('Seleziona una città o aeroporto di partenza.');
    return;
  }
  if (!destination) {
    destinationInput.focus();
    showInlineStatus('Seleziona una destinazione.');
    return;
  }
  if (origin === destination) {
    destinationInput.focus();
    showInlineStatus('Partenza e destinazione devono essere diverse.');
    return;
  }

  searchSubmitBtn.disabled = true;
  resultsSection.hidden = true;
  flexResultsBar.hidden = true;
  showInlineStatus('Ricerca voli in corso...', true);

  try {
    const todayIso = formatDateISO(new Date());
    const offsets = (flexDays > 0 ? [-flexDays, 0, flexDays] : [0])
      .filter((delta) => delta === 0 || addDaysIso(departureDate, delta) >= todayIso);
    const resultsPerOffset = await Promise.all(
      offsets.map(async (delta) => {
        const dep = delta === 0 ? departureDate : addDaysIso(departureDate, delta);
        const ret = returnDate ? (delta === 0 ? returnDate : addDaysIso(returnDate, delta)) : '';
        const res = await searchFlightsWithFallback(
          {
            origin,
            destination,
            departureDate: dep,
            returnDate: ret,
            passengers,
            children,
            childrenAges: state.childrenAges,
            cabin
          },
          getSupabaseStatus()
        );
        const minPrice = res.items.length ? Math.min(...res.items.map((f) => f.price)) : null;
        return { delta, dep, ret, minPrice, items: res.items, failed: res.failed };
      })
    );

    const anyFound = resultsPerOffset.some((r) => r.items.length > 0);
    if (!anyFound) {
      // Zero-noise rule: non esporre contenitori vuoti o finti risultati
      showInlineStatus(resultsPerOffset.some((r) => r.failed) ? SEARCH_FAILED_MSG : 'Nessun volo disponibile per queste date.');
      return;
    }

    showInlineStatus('');
    const chosenDefault =
      resultsPerOffset.find((r) => r.delta === 0 && r.items.length > 0) ||
      resultsPerOffset.find((r) => r.items.length > 0);

    const updateActiveOffset = (entry) => {
      departureDateInput.value = entry.dep;
      if (entry.ret) returnDateInput.value = entry.ret;
      updateFormLabels();
      state.allFlights = entry.items;
      state.bookingUrl = buildBookingUrl({ origin, destination, departureDate: entry.dep, returnDate: entry.ret });
      collapseFormWithSummary(
        `${origin} → ${destination}`,
        `${formatHumanDate(entry.dep)}${entry.ret ? ` → ${formatHumanDate(entry.ret)}` : ''} · ${paxSummary}`
      );
      applySortAndRender();
    };

    if (flexDays > 0) {
      const availableOffsets = resultsPerOffset.filter((r) => r.items.length > 0);
      if (availableOffsets.length > 1) {
        flexResultsBar.innerHTML = availableOffsets
          .map((r, i) => {
            const tag = r.delta === 0 ? 'Date scelte' : r.delta > 0 ? `+${r.delta}g` : `${r.delta}g`;
            return `
            <button type="button" class="flex-card ${r === chosenDefault ? 'active' : ''}" data-offset-idx="${i}">
              <span>${tag} · ${formatHumanDate(r.dep)}</span>
              <strong>da € ${Math.round(r.minPrice)}</strong>
            </button>`;
          })
          .join('');
        flexResultsBar.hidden = false;
        flexResultsBar.querySelectorAll('.flex-card').forEach((btn) => {
          btn.addEventListener('click', () => {
            const picked = availableOffsets[Number(btn.dataset.offsetIdx)];
            if (!picked) return;
            flexResultsBar.querySelectorAll('.flex-card').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            updateActiveOffset(picked);
          });
        });
      }
    }

    resultsSection.hidden = false;
    updateActiveOffset(chosenDefault);
  } finally {
    searchSubmitBtn.disabled = false;
  }
}

// ==================== EVENTS ====================
document.querySelectorAll('input[name="tripType"]').forEach((r) => {
  r.addEventListener('change', applyTripMode);
});

editSearchBtn.addEventListener('click', () => {
  searchWrap.hidden = false;
  compactSearchBar.hidden = true;
});

travelersTriggerBtn.addEventListener('click', () => {
  const willOpen = inlineTravelersPanel.hidden;
  inlineTravelersPanel.hidden = !willOpen;
  inlineCalendarPanel.hidden = true;
  travelersTriggerBtn.setAttribute('aria-expanded', String(willOpen));
  openCalendarBtn.setAttribute('aria-expanded', 'false');
});

travelersConfirmBtn.addEventListener('click', () => {
  inlineTravelersPanel.hidden = true;
  travelersTriggerBtn.setAttribute('aria-expanded', 'false');
});

adultsMinusBtn.addEventListener('click', () => {
  if (state.adults > 1) {
    state.adults -= 1;
    travelerProfile.activeGroupId = '';
    renderTravelerProfileUI();
    updateFormLabels();
  }
});

adultsPlusBtn.addEventListener('click', () => {
  if (state.adults < 6) {
    state.adults += 1;
    travelerProfile.activeGroupId = '';
    renderTravelerProfileUI();
    updateFormLabels();
  }
});

childrenMinusBtn.addEventListener('click', () => {
  if (state.childrenAges.length > 0) {
    state.childrenAges.pop();
    travelerProfile.activeGroupId = '';
    renderTravelerProfileUI();
    updateFormLabels();
  }
});

childrenPlusBtn.addEventListener('click', () => {
  if (state.childrenAges.length < 4) {
    state.childrenAges.push(6);
    travelerProfile.activeGroupId = '';
    renderTravelerProfileUI();
    updateFormLabels();
  }
});

inlineChildrenAgesRow.addEventListener('change', (e) => {
  const idx = e.target.dataset.inlineChildAge;
  if (idx === undefined) return;
  state.childrenAges[Number(idx)] = Math.min(17, Math.max(0, Number(e.target.value || 0)));
  travelerProfile.activeGroupId = '';
  renderTravelerProfileUI();
  updateFormLabels();
});

document.querySelectorAll('.cabin-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.cabin = btn.dataset.cabin;
    updateFormLabels();
  });
});

inlineGroupChips.addEventListener('click', (e) => {
  const chip = e.target.closest('.group-chip[data-inline-group]');
  if (!chip) return;
  travelerProfile.activeGroupId = chip.dataset.inlineGroup;
  renderTravelerProfileUI();
  applyProfileToForm({ preserveOriginIfEdited: true });
  persistTravelerProfile();
});

quickSaveGroupBtn.addEventListener('click', () => {
  const name = quickGroupNameInput.value.trim();
  if (!name) {
    quickGroupNameInput.focus();
    return;
  }
  const id = `grp_${Date.now()}`;
  travelerProfile.groups.push({
    id,
    name,
    adults: state.adults,
    childrenAges: [...state.childrenAges]
  });
  travelerProfile.activeGroupId = id;
  quickGroupNameInput.value = '';
  renderTravelerProfileUI();
  updateFormLabels();
  persistTravelerProfile();
});

savedGroupsList.addEventListener('click', (e) => {
  const actBtn = e.target.closest('[data-activate-group]');
  if (actBtn) {
    travelerProfile.activeGroupId = actBtn.dataset.activateGroup;
    renderTravelerProfileUI();
    applyProfileToForm({ preserveOriginIfEdited: true });
    persistTravelerProfile();
    return;
  }
  const delBtn = e.target.closest('[data-delete-group]');
  if (delBtn && travelerProfile.groups.length > 1) {
    const id = delBtn.dataset.deleteGroup;
    travelerProfile.groups = travelerProfile.groups.filter((g) => g.id !== id);
    if (travelerProfile.activeGroupId === id) {
      travelerProfile.activeGroupId = travelerProfile.groups[0].id;
    }
    renderTravelerProfileUI();
    applyProfileToForm({ preserveOriginIfEdited: true });
    persistTravelerProfile();
  }
});

setOriginDefaultBtn.addEventListener('click', () => {
  const code = extractIata(originInput.value, originInput.dataset.iata);
  if (!code) return;
  travelerProfile.defaultOrigin = code;
  travelerProfile.defaultOriginLabel = originInput.value.trim();
  defaultOriginInput.value = travelerProfile.defaultOriginLabel;
  defaultOriginInput.dataset.iata = code;
  updateOriginDefaultBadge();
  persistTravelerProfile();
});

saveDefaultOriginBtn.addEventListener('click', () => {
  const code = extractIata(defaultOriginInput.value, defaultOriginInput.dataset.iata);
  if (!code) return;
  travelerProfile.defaultOrigin = code;
  travelerProfile.defaultOriginLabel = defaultOriginInput.value.trim();
  applyProfileToForm();
  persistTravelerProfile();
  saveDefaultOriginBtn.textContent = 'Salvato ✓';
  setTimeout(() => { saveDefaultOriginBtn.textContent = 'Salva'; }, 1300);
});

swapAirportsBtn.addEventListener('click', () => {
  const tmpVal = originInput.value;
  const tmpIata = originInput.dataset.iata || '';
  originInput.value = destinationInput.value;
  originInput.dataset.iata = destinationInput.dataset.iata || '';
  destinationInput.value = tmpVal;
  destinationInput.dataset.iata = tmpIata;

  [originInput, destinationInput].forEach((el) => {
    const clr = el.parentElement?.querySelector('.autocomplete-clear-btn');
    if (clr) clr.hidden = !el.value.trim();
  });
  updateOriginDefaultBadge();
});

openCalendarBtn.addEventListener('click', () => openSingleTripCalendar());

addMultiLegBtn.addEventListener('click', () => {
  if (state.multiLegs.length >= 4) return;
  const last = state.multiLegs[state.multiLegs.length - 1] || {};
  state.multiLegs.push({
    origin: last.destination || '',
    originIata: last.destinationIata || '',
    destination: '',
    destinationIata: '',
    date: last.date ? addDaysIso(last.date, 3) : departureDateInput.value
  });
  renderMultiLegs();
});

searchForm.addEventListener('submit', handleFlightSearch);

directOnlyToggle.addEventListener('change', () => {
  state.directOnly = directOnlyToggle.checked;
  applySortAndRender();
});

document.querySelectorAll('.sort-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sort-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.sortBy = btn.dataset.sort;
    applySortAndRender();
  });
});

// Modal & Auth
openAuthModalBtn.addEventListener('click', () => {
  authFeedback.hidden = true;
  authModal.showModal();
});
closeAuthModalBtn.addEventListener('click', () => authModal.close());
authModal.addEventListener('click', (e) => {
  if (e.target === authModal) authModal.close();
});

document.querySelectorAll('input[name="authMode"]').forEach((r) => {
  r.addEventListener('change', () => {
    const mode = document.querySelector('input[name="authMode"]:checked')?.value || 'login';
    authSubmitBtn.textContent = mode === 'signup' ? 'Crea account' : 'Accedi';
    authPasswordInput.setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
  });
});

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const mode = document.querySelector('input[name="authMode"]:checked')?.value || 'login';
  const email = authEmailInput.value.trim();
  const password = authPasswordInput.value;
  authSubmitBtn.disabled = true;
  authFeedback.hidden = true;

  try {
    if (mode === 'signup') {
      const res = await signUpWithEmail(email, password);
      const signedUser = res?.session?.user || (res?.session ? res?.user : null);
      if (res?.user && !res?.session) {
        showAuthFeedback("Controlla l'email per confermare la registrazione.");
      } else {
        if (signedUser) {
          state.user = signedUser;
          updateAuthUI();
          syncProfileFromCloud();
        }
        authModal.close();
      }
    } else {
      const user = await signInWithEmail(email, password);
      if (user) {
        state.user = user;
        updateAuthUI();
        syncProfileFromCloud();
      }
      authModal.close();
    }
  } catch (err) {
    showAuthFeedback(err.message || 'Credenziali non valide.', true);
  } finally {
    authSubmitBtn.disabled = false;
  }
});

googleSignInBtn.addEventListener('click', async () => {
  try {
    authFeedback.hidden = true;
    await signInWithGoogle();
  } catch (err) {
    showAuthFeedback(err?.message || 'Accesso Google non disponibile.', true);
  }
});

signOutBtn.addEventListener('click', async () => {
  await signOutUser();
  state.user = null;
  updateAuthUI();
  authModal.close();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js?v=20270102u')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

// ==================== INIT ====================
initDates();
setupAutocomplete(originInput, originSuggestions, {
  onSelect: () => {
    updateOriginDefaultBadge();
    if (!destinationInput.dataset.iata) {
      destinationInput.focus();
    }
  }
});
setupAutocomplete(destinationInput, destinationSuggestions, {
  onSelect: () => {
    // Evoluzione progressiva: scelta la destinazione, apre subito il calendario italiano
    openSingleTripCalendar({ forceOpen: true });
  }
});
setupAutocomplete(defaultOriginInput, defaultOriginSuggestions);
renderTravelerProfileUI();
applyProfileToForm();
applyTripMode();
bootstrapSupabase();
