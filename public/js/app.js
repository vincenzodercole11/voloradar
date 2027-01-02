import {
  findAirports,
  extractIata,
  getAirportByIata,
  resolveRouteStackDestinationQuery
} from './airports.js?v=20270102u';
import {
  searchFlightsWithFallback,
  searchHotelsWithFallback,
  searchActivitiesWithFallback,
  searchGroundTransport
} from './travelEngine.js?v=20270102u';
import {
  initSupabase,
  getSupabaseStatus,
  onAuthStateChange,
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  signOutUser,
  fetchUserTrips,
  saveTripToCloud,
  fetchTravelerProfile,
  saveTravelerProfile
} from './supabaseClient.js?v=20270102u';
import { createItalianCalendarController, addDaysIso } from './italianCalendar.js?v=20270102u';

const PROFILE_STORAGE_KEY = 'voloradar_traveler_profile_v1';
const TRIP_STORAGE_KEY = 'ourtrip_active_plan_v1';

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

const TRANSPORT_NAMES = {
  flight: { noun: 'volo', plural: 'Voli', icon: '✈' },
  train: { noun: 'treno', plural: 'Treni', icon: '🚆' },
  car: { noun: 'auto', plural: 'Percorsi auto', icon: '🚗' },
  none: { noun: '', plural: '', icon: '' }
};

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

function loadLocalTrip() {
  try {
    const raw = JSON.parse(localStorage.getItem(TRIP_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        cloudId: raw.cloudId || null,
        title: raw.title || 'Il nostro viaggio',
        transport: raw.transport || null,
        hotel: raw.hotel || null,
        activities: Array.isArray(raw.activities) ? raw.activities : []
      };
    }
  } catch {
    // ignore
  }
  return { cloudId: null, title: 'Il nostro viaggio', transport: null, hotel: null, activities: [] };
}

let travelerProfile = loadLocalProfile();

const state = {
  user: null,
  cloudTrips: [],
  trip: loadLocalTrip(),

  adults: 1,
  childrenAges: [],
  cabin: 'ECONOMY',
  activityInterest: 'all',

  multiLegs: [],
  activeMultiLegCalIdx: null,

  activeResultPane: 'transport',
  allFlights: [],
  sortBy: 'price',
  directOnly: false,

  allHotels: [],
  hotelSortBy: 'price',

  allActivities: [],
  resultsInterest: 'all'
};

// ==================== DOM ELEMENTS ====================
const openTripModalBtn = document.getElementById('openTripModalBtn');
const tripPillLabel = document.getElementById('tripPillLabel');
const tripModal = document.getElementById('tripModal');
const closeTripModalBtn = document.getElementById('closeTripModalBtn');
const tripTitleInput = document.getElementById('tripTitleInput');
const saveCloudTripBtn = document.getElementById('saveCloudTripBtn');
const savedTripsWrap = document.getElementById('savedTripsWrap');
const cloudTripsSelect = document.getElementById('cloudTripsSelect');
const newTripBtn = document.getElementById('newTripBtn');
const tripSummaryContent = document.getElementById('tripSummaryContent');
const tripTotalAmount = document.getElementById('tripTotalAmount');
const clearTripBtn = document.getElementById('clearTripBtn');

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
const cabinRowWrap = document.getElementById('cabinRowWrap');
const quickGroupNameInput = document.getElementById('quickGroupNameInput');
const quickSaveGroupBtn = document.getElementById('quickSaveGroupBtn');
const travelersConfirmBtn = document.getElementById('travelersConfirmBtn');

const tripTypeRow = document.getElementById('tripTypeRow');
const multiCityOptionLabel = document.getElementById('multiCityOptionLabel');

const singleTripFields = document.getElementById('singleTripFields');
const originFieldBox = document.getElementById('originFieldBox');
const routeDividerBox = document.getElementById('routeDividerBox');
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

const includeHotelsCheck = document.getElementById('includeHotelsCheck');
const includeActivitiesCheck = document.getElementById('includeActivitiesCheck');
const activityInterestsRow = document.getElementById('activityInterestsRow');

const departureDateInput = document.getElementById('departureDateInput');
const returnDateInput = document.getElementById('returnDateInput');
const flexDaysInput = document.getElementById('flexDaysInput');
const passengersInput = document.getElementById('passengersInput');
const childrenInput = document.getElementById('childrenInput');
const cabinInput = document.getElementById('cabinInput');

const searchSubmitBtn = document.getElementById('searchSubmitBtn');
const inlineSearchStatus = document.getElementById('inlineSearchStatus');

const resultsSection = document.getElementById('resultsSection');
const resultsCategoryTabs = document.getElementById('resultsCategoryTabs');
const transportResultsPane = document.getElementById('transportResultsPane');
const flexResultsBar = document.getElementById('flexResultsBar');
const resultsCountText = document.getElementById('resultsCountText');
const directOnlyWrap = document.getElementById('directOnlyWrap');
const directOnlyToggle = document.getElementById('directOnlyToggle');
const flightsList = document.getElementById('flightsList');

const hotelResultsPane = document.getElementById('hotelResultsPane');
const hotelCountText = document.getElementById('hotelCountText');
const hotelsList = document.getElementById('hotelsList');

const activityResultsPane = document.getElementById('activityResultsPane');
const resultsInterestBar = document.getElementById('resultsInterestBar');
const activitiesList = document.getElementById('activitiesList');

// ==================== HELPERS ====================
function formatDateISO(date) {
  return date.toISOString().slice(0, 10);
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

function getTransportMode() {
  return document.querySelector('input[name="transportMode"]:checked')?.value || 'flight';
}

function getTripType() {
  if (getTransportMode() === 'none') return 'roundtrip';
  return document.querySelector('input[name="tripType"]:checked')?.value || 'roundtrip';
}

function groupSizeFactor() {
  return state.adults + state.childrenAges.length * 0.65;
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

// ==================== TRIP PLAN & CLOUD ====================
function computeTripTotal() {
  let sum = 0;
  if (state.trip.transport) sum += Number(state.trip.transport.price) || 0;
  if (state.trip.hotel) sum += Number(state.trip.hotel.totalPrice) || 0;
  for (const a of state.trip.activities) {
    sum += Number(a.groupPrice ?? a.price) || 0;
  }
  return Math.round(sum);
}

function countTripItems() {
  return (state.trip.transport ? 1 : 0) + (state.trip.hotel ? 1 : 0) + state.trip.activities.length;
}

function persistLocalTrip() {
  try {
    localStorage.setItem(TRIP_STORAGE_KEY, JSON.stringify(state.trip));
  } catch {
    // ignore
  }
  renderTripUI();
}

function renderTripUI() {
  const count = countTripItems();
  const total = computeTripTotal();

  if (count > 0 || state.cloudTrips.length > 0) {
    openTripModalBtn.hidden = false;
    tripPillLabel.textContent = count > 0 ? `Viaggio (${count}) · € ${total}` : `Viaggi salvati (${state.cloudTrips.length})`;
  } else {
    openTripModalBtn.hidden = true;
  }

  tripTitleInput.value = state.trip.title || 'Il nostro viaggio';
  tripTotalAmount.textContent = `€ ${total}`;

  if (state.user && state.cloudTrips.length > 0) {
    savedTripsWrap.hidden = false;
    cloudTripsSelect.innerHTML =
      `<option value="">-- I vostri viaggi salvati (${state.cloudTrips.length}) --</option>` +
      state.cloudTrips
        .map((t) => `<option value="${t.id}" ${state.trip.cloudId === t.id ? 'selected' : ''}>${t.title || 'Viaggio'}</option>`)
        .join('');
  } else {
    savedTripsWrap.hidden = true;
  }

  const rows = [];
  if (state.trip.transport) {
    const t = state.trip.transport;
    rows.push(`
      <div class="trip-slot-card">
        <div class="trip-slot-info">
          <strong>${t.airlineName}</strong>
          <span>${t.outbound.origin} → ${t.outbound.destination}</span>
        </div>
        <div class="trip-slot-right">
          <strong>€ ${Math.round(t.price)}</strong>
          <button type="button" class="multi-remove-btn" data-remove-slot="transport" aria-label="Rimuovi trasporto">✕</button>
        </div>
      </div>`);
  }
  if (state.trip.hotel) {
    const h = state.trip.hotel;
    rows.push(`
      <div class="trip-slot-card">
        <div class="trip-slot-info">
          <strong>🏨 ${h.name}</strong>
          <span>${h.nights} nott${h.nights === 1 ? 'e' : 'i'} · ${h.area}</span>
        </div>
        <div class="trip-slot-right">
          <strong>€ ${Math.round(h.totalPrice)}</strong>
          <button type="button" class="multi-remove-btn" data-remove-slot="hotel" aria-label="Rimuovi hotel">✕</button>
        </div>
      </div>`);
  }
  state.trip.activities.forEach((a, idx) => {
    const cost = Math.round(a.groupPrice ?? a.price);
    rows.push(`
      <div class="trip-slot-card">
        <div class="trip-slot-info">
          <strong>🎟 ${a.title}</strong>
          <span>${a.category} · ${a.durationHours}h</span>
        </div>
        <div class="trip-slot-right">
          <strong>€ ${cost}</strong>
          <button type="button" class="multi-remove-btn" data-remove-act="${idx}" aria-label="Rimuovi attività">✕</button>
        </div>
      </div>`);
  });

  tripSummaryContent.innerHTML = rows.length
    ? rows.join('')
    : `<div class="inline-status">Seleziona un trasporto, un hotel o delle attività dai risultati per comporre il vostro viaggio.</div>`;
}

async function refreshCloudTrips() {
  if (!state.user) {
    state.cloudTrips = [];
    renderTripUI();
    return;
  }
  try {
    state.cloudTrips = await fetchUserTrips(state.user.id);
    renderTripUI();
  } catch {
    // ignore
  }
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
      <li class="suggestion-item" role="option" data-iata="${a.iata}" data-city="${a.city}" data-label="${a.city} (${a.iata})">
        <div>
          <div class="suggestion-city">${a.city}${a.isCity ? '<span class="city-pill">Tutti</span>' : ''}</div>
          <div class="suggestion-airport">${a.name} · ${a.country}</div>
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

// ==================== PROGRESSIVE FORM EVOLUTION ====================
function syncHiddenInputs() {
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
  const transportMode = getTransportMode();
  const tripType = getTripType();

  // Travelers summary
  adultsCountText.textContent = String(state.adults);
  adultsMinusBtn.disabled = state.adults <= 1;
  adultsPlusBtn.disabled = state.adults >= 6;
  childrenCountText.textContent = String(state.childrenAges.length);
  childrenMinusBtn.disabled = state.childrenAges.length <= 0;
  childrenPlusBtn.disabled = state.childrenAges.length >= 4;
  renderInlineChildrenAges();

  cabinRowWrap.hidden = transportMode !== 'flight';
  document.querySelectorAll('.cabin-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cabin === state.cabin);
  });

  const adultsTxt = `${state.adults} adult${state.adults > 1 ? 'i' : 'o'}`;
  const kidsCount = state.childrenAges.length;
  const kidsTxt = kidsCount > 0 ? `, ${kidsCount} bamb. (${state.childrenAges.map((a) => `${a}a`).join(',')})` : '';
  const cabinTxt = transportMode === 'flight' ? ` · ${CABIN_LABELS[state.cabin] || 'Economy'}` : '';
  travelersTriggerLabel.textContent = `${adultsTxt}${kidsTxt}${cabinTxt}`;

  // Add-ons visibility
  if (transportMode === 'none' && !includeHotelsCheck.checked && !includeActivitiesCheck.checked) {
    includeHotelsCheck.checked = true;
  }
  activityInterestsRow.hidden = !includeActivitiesCheck.checked;

  // Dates label
  const dep = departureDateInput.value;
  const ret = returnDateInput.value;
  const flex = Number(flexDaysInput.value || 0);

  if (transportMode === 'none') {
    dateFieldTitle.textContent = 'Check-in e Check-out';
    dateTriggerLabel.textContent = dep ? `${formatHumanDate(dep)}${ret ? ` → ${formatHumanDate(ret)}` : ''}` : 'Scegli date';
  } else if (tripType === 'oneway') {
    dateFieldTitle.textContent = 'Data di partenza';
    dateTriggerLabel.textContent = dep ? formatHumanDate(dep) : 'Scegli data';
  } else {
    dateFieldTitle.textContent = 'Andata e ritorno';
    dateTriggerLabel.textContent = dep ? `${formatHumanDate(dep)}${ret ? ` → ${formatHumanDate(ret)}` : ''}` : 'Scegli date';
  }

  if (flex > 0 && transportMode === 'flight' && tripType !== 'multicity') {
    dateFlexBadge.hidden = false;
    dateFlexBadge.textContent = `±${flex}g`;
  } else {
    dateFlexBadge.hidden = true;
  }

  // Dynamic CTA label
  const targets = [];
  if (transportMode !== 'none') {
    if (tripType === 'multicity') targets.push(`${state.multiLegs.length || 2} tratte`);
    else targets.push(TRANSPORT_NAMES[transportMode].noun);
  }
  if (includeHotelsCheck.checked) targets.push('hotel');
  if (includeActivitiesCheck.checked) targets.push('attività');

  if (targets.length === 1) {
    searchSubmitBtn.textContent = `Trova ${targets[0]}`;
  } else if (targets.length === 2) {
    searchSubmitBtn.textContent = `Trova ${targets[0]} e ${targets[1]}`;
  } else {
    searchSubmitBtn.textContent = `Trova ${targets[0]}, ${targets[1]} e ${targets[2]}`;
  }

  updateOriginDefaultBadge();
  syncHiddenInputs();
}

function applyComposerEvolution() {
  const transportMode = getTransportMode();

  // If train/car selected while multicity was active, revert to roundtrip
  if (transportMode !== 'flight' && document.querySelector('input[name="tripType"]:checked')?.value === 'multicity') {
    const rt = document.querySelector('input[name="tripType"][value="roundtrip"]');
    if (rt) rt.checked = true;
  }

  multiCityOptionLabel.hidden = transportMode !== 'flight';
  tripTypeRow.classList.toggle('two-cols', transportMode !== 'flight');
  tripTypeRow.hidden = transportMode === 'none';

  const tripType = getTripType();
  const isMulti = transportMode === 'flight' && tripType === 'multicity';
  const isStayOnly = transportMode === 'none';

  singleTripFields.hidden = isMulti;
  multiCitySection.hidden = !isMulti;

  originFieldBox.hidden = isStayOnly;
  routeDividerBox.hidden = isStayOnly;
  originInput.required = !isMulti && !isStayOnly;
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

function renderTravelerProfileUI() {
  inlineGroupChips.innerHTML = travelerProfile.groups
    .map((g) => {
      const isActive = g.id === travelerProfile.activeGroupId;
      return `<button type="button" class="group-chip ${isActive ? 'active' : ''}" data-inline-group="${g.id}">${g.name}</button>`;
    })
    .join('');

  savedGroupsList.innerHTML = travelerProfile.groups
    .map((g) => {
      const isActive = g.id === travelerProfile.activeGroupId;
      const kids = g.childrenAges?.length
        ? ` · ${g.childrenAges.length} bamb. (${g.childrenAges.map((a) => `${a}a`).join(', ')})`
        : '';
      return `
      <div class="saved-group-row ${isActive ? 'active' : ''}">
        <div>
          <strong>${g.name}</strong>
          <div class="micro-muted">${g.adults} adult${g.adults > 1 ? 'i' : 'o'}${kids}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button type="button" class="btn-outline-sm" data-activate-group="${g.id}">${isActive ? 'Attivo' : 'Usa'}</button>
          ${travelerProfile.groups.length > 1 ? `<button type="button" class="multi-remove-btn" data-delete-group="${g.id}" aria-label="Elimina gruppo">✕</button>` : ''}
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
      // ignore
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
  const transportMode = getTransportMode();
  calFlexRow.hidden = transportMode !== 'flight';
  inlineTravelersPanel.hidden = true;
  travelersTriggerBtn.setAttribute('aria-expanded', 'false');

  if (forceOpen && !inlineCalendarPanel.hidden) return;

  const isRoundTrip = transportMode === 'none' || getTripType() === 'roundtrip';
  const opened = calController.toggle({
    initialStart: departureDateInput.value,
    initialEnd: isRoundTrip ? returnDateInput.value : '',
    roundTrip: isRoundTrip,
    initialFlex: transportMode === 'flight' ? Number(flexDaysInput.value || 0) : 0,
    onChange({ startIso, endIso, flexDays }) {
      if (startIso) departureDateInput.value = startIso;
      if (isRoundTrip && endIso) returnDateInput.value = endIso;
      if (transportMode === 'flight') flexDaysInput.value = String(flexDays);
      showInlineStatus('');
      updateFormLabels();
    },
    onConfirm({ startIso, endIso, flexDays }) {
      if (startIso) departureDateInput.value = startIso;
      if (isRoundTrip && endIso) returnDateInput.value = endIso;
      if (transportMode === 'flight') flexDaysInput.value = String(flexDays);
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
    refreshCloudTrips();
  } else {
    openAuthModalBtn.textContent = 'Accedi';
    openAuthModalBtn.classList.remove('is-logged');
    authUserView.hidden = true;
    authLoginView.hidden = false;
    state.cloudTrips = [];
    renderTripUI();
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

// ==================== RENDER TRANSPORT, HOTELS & ACTIVITIES ====================
function renderLegTimeline(leg) {
  const stopsText =
    leg.stops === 0
      ? 'Diretto'
      : `${leg.stops} scalo${leg.stops > 1 ? 'i' : ''}${leg.layovers?.length ? ` (${leg.layovers.join(', ')})` : ''}`;

  return `
    <div class="leg-row">
      <div class="leg-endpoint">
        <span class="leg-time">${leg.departureTime}</span>
        <span class="leg-iata">${leg.origin}</span>
      </div>
      <div class="leg-track">
        <span class="leg-duration">${formatMinutes(leg.durationMinutes)}</span>
        <div class="leg-line"></div>
        <span class="leg-stops ${leg.stops > 0 ? 'has-stops' : ''}">${stopsText}</span>
      </div>
      <div class="leg-endpoint end">
        <span class="leg-time">${leg.arrivalTime}${leg.nextDay ? ' ⁺¹' : ''}</span>
        <span class="leg-iata">${leg.destination}</span>
      </div>
    </div>`;
}

function renderTransportResults() {
  const mode = getTransportMode();
  directOnlyWrap.hidden = mode !== 'flight';

  let list = [...state.allFlights];
  if (mode === 'flight' && state.directOnly) {
    list = list.filter((f) => f.outbound.stops === 0 && (!f.inbound || f.inbound.stops === 0));
  }

  list.sort((a, b) => {
    if (state.sortBy === 'price') return a.price - b.price;
    if (state.sortBy === 'duration') return a.outbound.durationMinutes - b.outbound.durationMinutes;
    if (state.sortBy === 'departure') return String(a.outbound.departureTime).localeCompare(String(b.outbound.departureTime));
    return 0;
  });

  const labelWord = mode === 'flight' ? (list.length === 1 ? 'volo' : 'voli') : (list.length === 1 ? 'opzione' : 'opzioni');
  resultsCountText.textContent = `${list.length} ${labelWord}`;

  if (!list.length) {
    flightsList.innerHTML = `<div class="inline-status">Nessun collegamento diretto trovato. Deseleziona "Solo diretti" per tutte le opzioni.</div>`;
    return;
  }

  flightsList.innerHTML = list
    .map((f, idx) => {
      const picked = state.trip.transport?.id === f.id;
      const extLink = f.bookingUrl
        ? `<a class="ext-link-inline" href="${f.bookingUrl}" target="_blank" rel="noopener noreferrer">Dettagli percorso ↗</a>`
        : `<span class="micro-muted">Totale gruppo</span>`;

      return `
      <article class="flight-card">
        <div class="flight-head">
          <div class="airline-info">
            <span class="airline-code">${f.airlineCode}</span>
            <div>
              <div class="airline-title">${f.airlineName}</div>
              <div class="airline-sub">${f.flightNumber}${mode === 'flight' ? ` · ${CABIN_LABELS[state.cabin] || 'Economy'}` : ''}</div>
            </div>
          </div>
          <div class="flight-price">€ ${Math.round(f.price)}</div>
        </div>
        <div class="legs-stack">
          ${renderLegTimeline(f.outbound)}
          ${f.inbound ? renderLegTimeline(f.inbound) : ''}
        </div>
        <div class="card-foot">
          ${extLink}
          <button type="button" class="btn-pick ${picked ? 'picked' : ''}" data-pick-transport="${idx}">
            ${picked ? '✓ Scelto' : 'Scegli'}
          </button>
        </div>
      </article>`;
    })
    .join('');

  flightsList.querySelectorAll('[data-pick-transport]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = list[Number(btn.dataset.pickTransport)];
      if (!item) return;
      state.trip.transport = state.trip.transport?.id === item.id ? null : item;
      persistLocalTrip();
      renderTransportResults();
    });
  });
}

function renderHotelResults() {
  const list = [...state.allHotels];
  list.sort((a, b) => {
    if (state.hotelSortBy === 'price') return a.totalPrice - b.totalPrice;
    if (state.hotelSortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
    if (state.hotelSortBy === 'stars') return (b.stars || 0) - (a.stars || 0);
    return 0;
  });

  hotelCountText.textContent = `${list.length} ${list.length === 1 ? 'struttura' : 'strutture'}`;

  hotelsList.innerHTML = list
    .map((h, idx) => {
      const picked = state.trip.hotel?.id === h.id;
      const starsStr = '★'.repeat(Math.max(1, Math.min(5, h.stars || 4)));
      const tags = [];
      if (h.breakfastIncluded) tags.push('<span class="tag-badge green">Colazione inclusa</span>');
      if (h.freeCancellation) tags.push('<span class="tag-badge green">Cancellazione gratuita</span>');
      tags.push(`<span class="tag-badge">Voto ${h.rating}</span>`);

      return `
      <article class="flight-card">
        <div class="flight-head">
          <div class="airline-info">
            <div>
              <div class="airline-title">${h.name}</div>
              <div class="airline-sub">${starsStr} · ${h.area} · ${h.nights} nott${h.nights === 1 ? 'e' : 'i'} (€ ${Math.round(h.pricePerNight)}/notte)</div>
            </div>
          </div>
          <div class="flight-price">€ ${Math.round(h.totalPrice)}</div>
        </div>
        <div class="card-foot">
          <div class="card-tags">${tags.join('')}</div>
          <button type="button" class="btn-pick ${picked ? 'picked' : ''}" data-pick-hotel="${idx}">
            ${picked ? '✓ Scelto' : 'Scegli'}
          </button>
        </div>
      </article>`;
    })
    .join('');

  hotelsList.querySelectorAll('[data-pick-hotel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = list[Number(btn.dataset.pickHotel)];
      if (!item) return;
      state.trip.hotel = state.trip.hotel?.id === item.id ? null : item;
      persistLocalTrip();
      renderHotelResults();
    });
  });
}

function renderActivityResults() {
  const filtered =
    state.resultsInterest === 'all'
      ? state.allActivities
      : state.allActivities.filter((a) => a.category === state.resultsInterest);

  resultsInterestBar.querySelectorAll('.res-interest-chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.rinterest === state.resultsInterest);
  });

  if (!filtered.length) {
    activitiesList.innerHTML = `<div class="inline-status">Nessuna attività in questa categoria. Prova "Tutte".</div>`;
    return;
  }

  const factor = groupSizeFactor();
  activitiesList.innerHTML = filtered
    .map((a, idx) => {
      const groupPrice = Math.round(a.price * factor);
      const picked = state.trip.activities.some((x) => x.id === a.id);

      return `
      <article class="flight-card">
        <div class="flight-head">
          <div class="airline-info">
            <div>
              <div class="airline-title">${a.title}</div>
              <div class="airline-sub">${a.category} · ${a.durationHours}h · ★ ${a.rating} (€ ${Math.round(a.price)}/pers.)</div>
            </div>
          </div>
          <div class="flight-price">€ ${groupPrice}</div>
        </div>
        <div class="card-foot">
          <span class="tag-badge">${a.category}</span>
          <button type="button" class="btn-pick ${picked ? 'picked' : ''}" data-pick-act="${idx}">
            ${picked ? '✓ Aggiunta' : '+ Aggiungi'}
          </button>
        </div>
      </article>`;
    })
    .join('');

  activitiesList.querySelectorAll('[data-pick-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = filtered[Number(btn.dataset.pickAct)];
      if (!item) return;
      const exists = state.trip.activities.some((x) => x.id === item.id);
      if (exists) {
        state.trip.activities = state.trip.activities.filter((x) => x.id !== item.id);
      } else {
        state.trip.activities.push({ ...item, groupPrice: Math.round(item.price * groupSizeFactor()) });
      }
      persistLocalTrip();
      renderActivityResults();
    });
  });
}

function updateResultsCategorySwitcher() {
  const mode = getTransportMode();
  const available = [];
  if (state.allFlights.length > 0 && mode !== 'none') {
    const info = TRANSPORT_NAMES[mode];
    available.push({ id: 'transport', label: `${info.icon} ${info.plural} (${state.allFlights.length})` });
  }
  if (state.allHotels.length > 0) {
    available.push({ id: 'hotels', label: `🏨 Hotel (${state.allHotels.length})` });
  }
  if (state.allActivities.length > 0) {
    available.push({ id: 'activities', label: `🎟 Attività (${state.allActivities.length})` });
  }

  if (!available.length) {
    resultsSection.hidden = true;
    return false;
  }

  if (!available.some((c) => c.id === state.activeResultPane)) {
    state.activeResultPane = available[0].id;
  }

  if (available.length > 1) {
    resultsCategoryTabs.hidden = false;
    resultsCategoryTabs.innerHTML = available
      .map(
        (c) =>
          `<button type="button" class="res-cat-tab ${c.id === state.activeResultPane ? 'active' : ''}" data-res-pane="${c.id}">${c.label}</button>`
      )
      .join('');
    resultsCategoryTabs.querySelectorAll('.res-cat-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeResultPane = btn.dataset.resPane;
        updateResultsCategorySwitcher();
      });
    });
  } else {
    resultsCategoryTabs.hidden = true;
  }

  transportResultsPane.hidden = state.activeResultPane !== 'transport';
  hotelResultsPane.hidden = state.activeResultPane !== 'hotels';
  activityResultsPane.hidden = state.activeResultPane !== 'activities';
  resultsSection.hidden = false;
  return true;
}

function collapseFormWithSummary(routeText, metaText) {
  compactRouteText.textContent = routeText;
  compactMetaText.textContent = metaText;
  compactSearchBar.hidden = false;
  searchWrap.hidden = true;
}

// ==================== UNIFIED TRIP SEARCH ====================
async function handleUnifiedSearch(e) {
  e.preventDefault();
  inlineCalendarPanel.hidden = true;
  inlineTravelersPanel.hidden = true;

  const transportMode = getTransportMode();
  const tripType = getTripType();
  const passengers = state.adults;
  const children = state.childrenAges.length;
  const cabin = state.cabin;
  const wantHotels = includeHotelsCheck.checked;
  const wantActivities = includeActivitiesCheck.checked;
  const sbStatus = getSupabaseStatus();
  const paxSummary = `${passengers} ad.${children > 0 ? `, ${children} bamb.` : ''}`;

  state.allFlights = [];
  state.allHotels = [];
  state.allActivities = [];
  state.resultsInterest = state.activityInterest;
  resultsSection.hidden = true;
  flexResultsBar.hidden = true;

  // MULTI-TRATTA (Aereo + opzionale Hotel/Attività sulla prima destinazione principale)
  if (transportMode === 'flight' && tripType === 'multicity') {
    const legs = state.multiLegs.map((leg) => ({
      origin: extractIata(leg.origin, leg.originIata),
      destination: extractIata(leg.destination, leg.destinationIata),
      destLabel: leg.destination,
      departureDate: leg.date
    }));

    if (legs.length < 2 || legs.some((l) => !l.origin || !l.destination || !l.departureDate || l.origin === l.destination)) {
      showInlineStatus('Seleziona partenza, destinazione (diverse) e data per ogni tappa.');
      return;
    }

    searchSubmitBtn.disabled = true;
    showInlineStatus('Ricerca piano multi-tratta in corso...', true);

    try {
      const mainDest = legs[0];
      const mainCheckOut = legs[1]?.departureDate > mainDest.departureDate ? legs[1].departureDate : addDaysIso(mainDest.departureDate, 3);
      const hotelQuery = resolveRouteStackDestinationQuery(mainDest.destination, mainDest.destLabel);
      const destApt = getAirportByIata(mainDest.destination);

      const [legResults, hotelsRes, actsRes] = await Promise.all([
        Promise.all(
          legs.map(async (leg, idx) => {
            const res = await searchFlightsWithFallback(
              {
                origin: leg.origin,
                destination: leg.destination,
                departureDate: leg.departureDate,
                returnDate: '',
                passengers,
                children,
                cabin
              },
              sbStatus
            );
            const minPrice = res.items.length ? Math.min(...res.items.map((f) => f.price)) : null;
            return { idx, leg, minPrice, items: res.items };
          })
        ),
        wantHotels
          ? searchHotelsWithFallback(
              {
                cityName: hotelQuery,
                cityCode: mainDest.destination,
                checkIn: mainDest.departureDate,
                checkOut: mainCheckOut,
                guests: passengers,
                children,
                rooms: Math.max(1, Math.ceil(passengers / 2))
              },
              sbStatus
            )
          : Promise.resolve({ items: [] }),
        wantActivities
          ? searchActivitiesWithFallback(
              {
                cityCode: mainDest.destination,
                cityName: destApt?.city || mainDest.destLabel,
                isoCountry: destApt?.isoCountry || '',
                startDate: mainDest.departureDate
              },
              sbStatus
            )
          : Promise.resolve({ items: [] })
      ]);

      state.allHotels = hotelsRes.items || [];
      state.allActivities = actsRes.items || [];

      const firstWithFlights = legResults.find((r) => r.items.length > 0);
      if (firstWithFlights) {
        const activateLeg = (idx) => {
          const chosen = legResults[idx] || firstWithFlights;
          state.allFlights = chosen.items;
          flexResultsBar.querySelectorAll('.flex-card').forEach((b) => {
            b.classList.toggle('active', Number(b.dataset.legIdx) === chosen.idx);
          });
          renderTransportResults();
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
        activateLeg(firstWithFlights.idx);
      }

      if (state.allHotels.length) renderHotelResults();
      if (state.allActivities.length) renderActivityResults();

      if (!updateResultsCategorySwitcher()) {
        showInlineStatus('Nessuna disponibilità trovata per le tappe selezionate.');
        return;
      }

      showInlineStatus('');
      collapseFormWithSummary(
        legs.map((l) => `${l.origin} → ${l.destination}`).join(' · '),
        `${legs.length} tappe · ${paxSummary}`
      );
    } finally {
      searchSubmitBtn.disabled = false;
    }
    return;
  }

  // DESTINAZIONE SINGOLA (Aereo / Treno / Auto / Solo soggiorno)
  const isStayOnly = transportMode === 'none';
  const origin = isStayOnly ? '' : extractIata(originInput.value, originInput.dataset.iata);
  const destination = extractIata(destinationInput.value, destinationInput.dataset.iata);
  const departureDate = departureDateInput.value;
  const returnDate = isStayOnly || tripType === 'roundtrip' ? returnDateInput.value : '';
  const hotelCheckOut = returnDate && returnDate > departureDate ? returnDate : addDaysIso(departureDate, 4);
  const flexDays = transportMode === 'flight' ? Number(flexDaysInput.value || 0) : 0;

  if (!isStayOnly && !origin) {
    originInput.focus();
    showInlineStatus('Seleziona da dove partite.');
    return;
  }
  if (!destination) {
    destinationInput.focus();
    showInlineStatus('Seleziona la vostra destinazione.');
    return;
  }
  if (!isStayOnly && origin === destination) {
    destinationInput.focus();
    showInlineStatus('Partenza e destinazione devono essere diverse.');
    return;
  }

  const originApt = origin ? getAirportByIata(origin) : null;
  const destApt = getAirportByIata(destination);
  const cleanDestCity = destApt?.city || destinationInput.value.replace(/\s*\([A-Z]{3}\)\s*/g, '').trim() || destination;
  const hotelQuery = resolveRouteStackDestinationQuery(destination, cleanDestCity);

  searchSubmitBtn.disabled = true;
  showInlineStatus('Composizione opzioni di viaggio in corso...', true);

  let groundNotice = '';

  try {
    const transportPromise = (async () => {
      if (isStayOnly) return { type: 'none', offsets: [] };
      if (transportMode === 'train' || transportMode === 'car') {
        const ground = searchGroundTransport({
          mode: transportMode,
          originAirport: originApt,
          destAirport: destApt,
          returnDate,
          passengers,
          children
        });
        if (!ground.feasible && ground.reason) groundNotice = ground.reason;
        return { type: 'ground', items: ground.items || [] };
      }

      // Flight (with optional flexible dates)
      const offsets = flexDays > 0 ? [-flexDays, 0, flexDays] : [0];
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
              cabin
            },
            sbStatus
          );
          const minPrice = res.items.length ? Math.min(...res.items.map((f) => f.price)) : null;
          return { delta, dep, ret, minPrice, items: res.items };
        })
      );
      return { type: 'flight', offsets: resultsPerOffset };
    })();

    const hotelsPromise = wantHotels
      ? searchHotelsWithFallback(
          {
            cityName: hotelQuery,
            cityCode: destination,
            checkIn: departureDate,
            checkOut: hotelCheckOut,
            guests: passengers,
            children,
            rooms: Math.max(1, Math.ceil(passengers / 2))
          },
          sbStatus
        )
      : Promise.resolve({ items: [] });

    const activitiesPromise = wantActivities
      ? searchActivitiesWithFallback(
          {
            cityCode: destination,
            cityName: cleanDestCity,
            isoCountry: destApt?.isoCountry || '',
            startDate: departureDate
          },
          sbStatus
        )
      : Promise.resolve({ items: [] });

    const [tRes, hRes, aRes] = await Promise.all([transportPromise, hotelsPromise, activitiesPromise]);

    state.allHotels = hRes.items || [];
    state.allActivities = aRes.items || [];

    if (tRes.type === 'ground') {
      state.allFlights = tRes.items;
      if (state.allFlights.length) renderTransportResults();
    } else if (tRes.type === 'flight') {
      const availableOffsets = tRes.offsets.filter((r) => r.items.length > 0);
      const chosenDefault =
        availableOffsets.find((r) => r.delta === 0) || availableOffsets[0] || null;

      if (chosenDefault) {
        const applyOffset = (entry) => {
          departureDateInput.value = entry.dep;
          if (entry.ret) returnDateInput.value = entry.ret;
          updateFormLabels();
          state.allFlights = entry.items;
          renderTransportResults();
        };

        if (flexDays > 0 && availableOffsets.length > 1) {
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
              applyOffset(picked);
            });
          });
        }
        applyOffset(chosenDefault);
      }
    }

    if (state.allHotels.length) renderHotelResults();
    if (state.allActivities.length) renderActivityResults();

    state.activeResultPane = state.allFlights.length
      ? 'transport'
      : state.allHotels.length
        ? 'hotels'
        : 'activities';

    if (!updateResultsCategorySwitcher()) {
      showInlineStatus(groundNotice || 'Nessuna disponibilità trovata per questa selezione.');
      return;
    }

    state.trip.title = cleanDestCity;
    persistLocalTrip();

    showInlineStatus(groundNotice);
    const routeHeader = isStayOnly
      ? cleanDestCity
      : `${originApt?.city?.split('/')[0]?.trim() || origin} → ${cleanDestCity}`;
    collapseFormWithSummary(
      routeHeader,
      `${formatHumanDate(departureDateInput.value)}${returnDate ? ` → ${formatHumanDate(returnDateInput.value)}` : ''} · ${paxSummary}`
    );
  } finally {
    searchSubmitBtn.disabled = false;
  }
}

// ==================== EVENTS ====================
document.querySelectorAll('input[name="transportMode"]').forEach((r) => {
  r.addEventListener('change', applyComposerEvolution);
});

document.querySelectorAll('input[name="tripType"]').forEach((r) => {
  r.addEventListener('change', applyComposerEvolution);
});

includeHotelsCheck.addEventListener('change', updateFormLabels);
includeActivitiesCheck.addEventListener('change', updateFormLabels);

activityInterestsRow.addEventListener('click', (e) => {
  const chip = e.target.closest('.interest-chip[data-interest]');
  if (!chip) return;
  state.activityInterest = chip.dataset.interest;
  activityInterestsRow.querySelectorAll('.interest-chip').forEach((c) => {
    c.classList.toggle('active', c === chip);
  });
});

resultsInterestBar.addEventListener('click', (e) => {
  const chip = e.target.closest('.res-interest-chip[data-rinterest]');
  if (!chip) return;
  state.resultsInterest = chip.dataset.rinterest;
  renderActivityResults();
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

searchForm.addEventListener('submit', handleUnifiedSearch);

directOnlyToggle.addEventListener('change', () => {
  state.directOnly = directOnlyToggle.checked;
  renderTransportResults();
});

document.querySelectorAll('.sort-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sort-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.sortBy = btn.dataset.sort;
    renderTransportResults();
  });
});

document.querySelectorAll('.hotel-sort-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.hotel-sort-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.hotelSortBy = btn.dataset.hsort;
    renderHotelResults();
  });
});

// Trip Summary Modal
openTripModalBtn.addEventListener('click', () => {
  renderTripUI();
  tripModal.showModal();
});
closeTripModalBtn.addEventListener('click', () => tripModal.close());
tripModal.addEventListener('click', (e) => {
  if (e.target === tripModal) tripModal.close();
});

tripTitleInput.addEventListener('input', () => {
  state.trip.title = tripTitleInput.value;
  persistLocalTrip();
});

tripSummaryContent.addEventListener('click', (e) => {
  const slotBtn = e.target.closest('[data-remove-slot]');
  if (slotBtn) {
    const slot = slotBtn.dataset.removeSlot;
    state.trip[slot] = null;
    persistLocalTrip();
    if (state.allFlights.length) renderTransportResults();
    if (state.allHotels.length) renderHotelResults();
    return;
  }
  const actBtn = e.target.closest('[data-remove-act]');
  if (actBtn) {
    state.trip.activities.splice(Number(actBtn.dataset.removeAct), 1);
    persistLocalTrip();
    if (state.allActivities.length) renderActivityResults();
  }
});

clearTripBtn.addEventListener('click', () => {
  state.trip = { cloudId: null, title: 'Il nostro viaggio', transport: null, hotel: null, activities: [] };
  persistLocalTrip();
  if (state.allFlights.length) renderTransportResults();
  if (state.allHotels.length) renderHotelResults();
  if (state.allActivities.length) renderActivityResults();
});

newTripBtn.addEventListener('click', () => {
  state.trip = { cloudId: null, title: 'Nuovo viaggio', transport: null, hotel: null, activities: [] };
  persistLocalTrip();
});

cloudTripsSelect.addEventListener('change', () => {
  const id = cloudTripsSelect.value;
  if (!id) return;
  const found = state.cloudTrips.find((t) => t.id === id);
  if (!found) return;
  state.trip = {
    cloudId: found.id,
    title: found.title || 'Il nostro viaggio',
    transport: found.flight_json || null,
    hotel: found.hotel_json || null,
    activities: Array.isArray(found.days_json) ? found.days_json : []
  };
  persistLocalTrip();
});

saveCloudTripBtn.addEventListener('click', async () => {
  state.trip.title = tripTitleInput.value.trim() || 'Il nostro viaggio';
  persistLocalTrip();
  if (!state.user) {
    tripModal.close();
    authModal.showModal();
    return;
  }
  saveCloudTripBtn.disabled = true;
  saveCloudTripBtn.textContent = '...';
  try {
    const saved = await saveTripToCloud(state.user.id, {
      cloudId: state.trip.cloudId,
      title: state.trip.title,
      origin: state.trip.transport?.outbound?.origin || null,
      destination: state.trip.transport?.outbound?.destination || state.trip.hotel?.area || null,
      departureDate: departureDateInput.value || null,
      returnDate: returnDateInput.value || null,
      flight: state.trip.transport,
      hotel: state.trip.hotel,
      days: state.trip.activities
    });
    if (saved) {
      state.trip.cloudId = saved.id;
      persistLocalTrip();
      await refreshCloudTrips();
      saveCloudTripBtn.textContent = 'Salvato ✓';
      setTimeout(() => { saveCloudTripBtn.textContent = 'Salva'; }, 1300);
    }
  } finally {
    saveCloudTripBtn.disabled = false;
  }
});

// Auth Modal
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
    openSingleTripCalendar({ forceOpen: true });
  }
});
setupAutocomplete(defaultOriginInput, defaultOriginSuggestions);
renderTravelerProfileUI();
applyProfileToForm();
applyComposerEvolution();
renderTripUI();
bootstrapSupabase();
