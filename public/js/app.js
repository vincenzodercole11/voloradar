import { findAirports, extractIata } from './airports.js?v=20270102r';
import {
  searchFlightsLocal,
  searchHotelsLocal,
  searchActivitiesLocal,
  searchFlightsWithFallback,
  searchHotelsWithFallback,
  searchActivitiesWithFallback
} from './travelEngine.js?v=20270102r';
import {
  initSupabase,
  getSupabaseStatus,
  saveLocalSupabaseConfig,
  onAuthStateChange,
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  signOutUser,
  fetchUserTrips,
  saveTripToCloud,
  deleteTripFromCloud,
  fetchTravelerProfile,
  saveTravelerProfile
} from './supabaseClient.js?v=20270102r';
import { createItalianCalendarController, addDaysIso } from './italianCalendar.js?v=20270102r';

const RECENT_KEY = 'voloradar_recent_searches_v1';
const TRIP_KEY = 'voloradar_trip_v1';

const state = {
  allFlights: [],
  filteredFlights: [],
  sortBy: 'price',
  metaLinks: [],
  lastQuery: null,

  allHotels: [],
  hotelSortBy: 'price',
  hotelMetaLinks: [],
  lastHotelQuery: null,

  allActivities: [],
  lastActivityQuery: null,

  user: null,
  cloudTrips: [],
  multiLegs: [],
  trip: loadTrip()
};

function defaultDays() {
  return [
    { label: 'Giorno 1', date: '', items: [] },
    { label: 'Giorno 2', date: '', items: [] },
    { label: 'Giorno 3', date: '', items: [] },
    { label: 'Giorno 4', date: '', items: [] }
  ];
}

function loadTrip() {
  try {
    const raw = JSON.parse(localStorage.getItem(TRIP_KEY) || 'null');
    if (raw && Array.isArray(raw.days)) return raw;
  } catch {
    // ignore
  }
  return { flight: null, hotel: null, days: defaultDays() };
}

function saveTrip() {
  try {
    localStorage.setItem(TRIP_KEY, JSON.stringify(state.trip));
  } catch {
    // ignore
  }
  renderItinerary();
}

// ==================== ELEMENTS ====================
const navTabs = document.querySelectorAll('.nav-tab');
const tabPanels = document.querySelectorAll('.tab-panel');
const tripBadge = document.getElementById('tripBadge');

// Flights
const searchForm = document.getElementById('searchForm');
const originInput = document.getElementById('originInput');
const destinationInput = document.getElementById('destinationInput');
const originSuggestions = document.getElementById('originSuggestions');
const destinationSuggestions = document.getElementById('destinationSuggestions');
const swapAirportsBtn = document.getElementById('swapAirportsBtn');
const departureDateInput = document.getElementById('departureDateInput');
const returnDateInput = document.getElementById('returnDateInput');
const returnDateGroup = document.getElementById('returnDateGroup');
const passengersInput = document.getElementById('passengersInput');
const childrenInput = document.getElementById('childrenInput');
const cabinInput = document.getElementById('cabinInput');
const searchSubmitBtn = document.getElementById('searchSubmitBtn');
const recentSearchesBar = document.getElementById('recentSearchesBar');
const recentSearchesList = document.getElementById('recentSearchesList');
const resultsSection = document.getElementById('resultsSection');
const metaLinksContainer = document.getElementById('metaLinksContainer');
const demoNoticeBanner = document.getElementById('demoNoticeBanner');
const loadingState = document.getElementById('loadingState');
const errorState = document.getElementById('errorState');
const flightsList = document.getElementById('flightsList');
const resultsCountText = document.getElementById('resultsCountText');
const routeSummaryText = document.getElementById('routeSummaryText');
const maxPriceRange = document.getElementById('maxPriceRange');
const maxPriceValue = document.getElementById('maxPriceValue');
const airlinesFilterList = document.getElementById('airlinesFilterList');
const sourcesFilterList = document.getElementById('sourcesFilterList');
const resetFiltersBtn = document.getElementById('resetFiltersBtn');

// Hotels
const hotelSearchForm = document.getElementById('hotelSearchForm');
const hotelCityInput = document.getElementById('hotelCityInput');
const hotelCitySuggestions = document.getElementById('hotelCitySuggestions');
const hotelCheckInInput = document.getElementById('hotelCheckInInput');
const hotelCheckOutInput = document.getElementById('hotelCheckOutInput');
const hotelGuestsInput = document.getElementById('hotelGuestsInput');
const hotelChildrenInput = document.getElementById('hotelChildrenInput');
const hotelRoomsInput = document.getElementById('hotelRoomsInput');
const hotelSearchBtn = document.getElementById('hotelSearchBtn');
const hotelResultsSection = document.getElementById('hotelResultsSection');
const hotelMetaLinks = document.getElementById('hotelMetaLinks');
const hotelCountText = document.getElementById('hotelCountText');
const hotelSummaryText = document.getElementById('hotelSummaryText');
const hotelLoadingState = document.getElementById('hotelLoadingState');
const hotelsList = document.getElementById('hotelsList');
const hotelBreakfastOnly = document.getElementById('hotelBreakfastOnly');
const hotelFreeCancelOnly = document.getElementById('hotelFreeCancelOnly');
const hotelMaxPriceRange = document.getElementById('hotelMaxPriceRange');
const hotelMaxPriceVal = document.getElementById('hotelMaxPriceVal');
const resetHotelFiltersBtn = document.getElementById('resetHotelFiltersBtn');

// Activities
const activitySearchForm = document.getElementById('activitySearchForm');
const activityCityInput = document.getElementById('activityCityInput');
const activityCitySuggestions = document.getElementById('activityCitySuggestions');
const activityCategoryInput = document.getElementById('activityCategoryInput');
const activitySearchBtn = document.getElementById('activitySearchBtn');
const activityResultsSection = document.getElementById('activityResultsSection');
const activityMetaLinks = document.getElementById('activityMetaLinks');
const activityCountText = document.getElementById('activityCountText');
const activitySummaryText = document.getElementById('activitySummaryText');
const activityLoadingState = document.getElementById('activityLoadingState');
const activitiesGrid = document.getElementById('activitiesGrid');

// Itinerary
const budgetFlights = document.getElementById('budgetFlights');
const budgetHotels = document.getElementById('budgetHotels');
const budgetActivities = document.getElementById('budgetActivities');
const budgetTotal = document.getElementById('budgetTotal');
const selectedFlightSlot = document.getElementById('selectedFlightSlot');
const selectedHotelSlot = document.getElementById('selectedHotelSlot');
const daysContainer = document.getElementById('daysContainer');
const addDayBtn = document.getElementById('addDayBtn');
const copyItineraryBtn = document.getElementById('copyItineraryBtn');
const printItineraryBtn = document.getElementById('printItineraryBtn');
const clearItineraryBtn = document.getElementById('clearItineraryBtn');

// Cloud Trips & Auth Modal
const cloudTripsBar = document.getElementById('cloudTripsBar');
const tripTitleInput = document.getElementById('tripTitleInput');
const cloudTripsSelect = document.getElementById('cloudTripsSelect');
const saveCloudTripBtn = document.getElementById('saveCloudTripBtn');
const newCloudTripBtn = document.getElementById('newCloudTripBtn');
const deleteCloudTripBtn = document.getElementById('deleteCloudTripBtn');

const providerStatusPill = document.getElementById('providerStatusPill');
const providerStatusText = document.getElementById('providerStatusText');
const openAuthModalBtn = document.getElementById('openAuthModalBtn');
const authModal = document.getElementById('authModal');
const closeAuthModalBtn = document.getElementById('closeAuthModalBtn');
const authUserView = document.getElementById('authUserView');
const authUserEmail = document.getElementById('authUserEmail');
const signOutBtn = document.getElementById('signOutBtn');
const authLoginView = document.getElementById('authLoginView');
const authForm = document.getElementById('authForm');
const authEmailInput = document.getElementById('authEmailInput');
const authPasswordInput = document.getElementById('authPasswordInput');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const authFeedback = document.getElementById('authFeedback');
const supabaseConfigForm = document.getElementById('supabaseConfigForm');
const sbUrlInput = document.getElementById('sbUrlInput');
const sbAnonKeyInput = document.getElementById('sbAnonKeyInput');

// ==================== NAVIGATION ====================
function switchTab(tabId) {
  navTabs.forEach((btn) => {
    const isActive = btn.dataset.tab === tabId;
    btn.classList.toggle('active', isActive);
    if (isActive) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
  tabPanels.forEach((panel) => {
    const active = panel.id === `tab-${tabId}`;
    panel.hidden = !active;
    panel.classList.toggle('active', active);
  });
}

navTabs.forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.jumpTab));
});

document.querySelectorAll('.quick-route-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const originEl = document.getElementById('originInput');
    const destEl = document.getElementById('destinationInput');
    const formEl = document.getElementById('searchForm');
    if (originEl && destEl && formEl) {
      originEl.value = chip.dataset.origin || '';
      originEl.dataset.iata = chip.dataset.originIata || '';
      destEl.value = chip.dataset.dest || '';
      destEl.dataset.iata = chip.dataset.destIata || '';
      formEl.requestSubmit();
    }
  });
});

document.getElementById('editSearchBtn')?.addEventListener('click', () => {
  document.getElementById('tab-flights')?.classList.toggle('search-expanded');
});

document.getElementById('toggleFiltersBtn')?.addEventListener('click', () => {
  document.getElementById('flightsFiltersPanel')?.classList.toggle('open');
});

document.getElementById('closeFiltersBtn')?.addEventListener('click', () => {
  document.getElementById('flightsFiltersPanel')?.classList.remove('open');
});

// ==================== DATES & AUTOCOMPLETE ====================
function formatDateISO(date) {
  return date.toISOString().split('T')[0];
}

function initDates() {
  const today = new Date();
  const dep = new Date(today);
  dep.setDate(today.getDate() + 14);
  const ret = new Date(today);
  ret.setDate(today.getDate() + 18);

  const minStr = formatDateISO(today);
  const depStr = formatDateISO(dep);
  const retStr = formatDateISO(ret);

  departureDateInput.min = minStr;
  returnDateInput.min = minStr;
  departureDateInput.value = depStr;
  returnDateInput.value = retStr;

  hotelCheckInInput.min = minStr;
  hotelCheckOutInput.min = minStr;
  hotelCheckInInput.value = depStr;
  hotelCheckOutInput.value = retStr;
}

function setupTripToggle() {
  const radios = document.querySelectorAll('input[name="tripType"]');
  const singleTripFields = document.getElementById('singleTripFields');
  const multiCitySection = document.getElementById('multiCitySection');
  const multiCityLegsList = document.getElementById('multiCityLegsList');
  const addMultiLegBtn = document.getElementById('addMultiLegBtn');

  function ensureDefaultMultiLegs() {
    if (state.multiLegs.length >= 2) return;
    const baseDate = departureDateInput.value || formatDateISO(new Date());
    state.multiLegs = [
      {
        origin: originInput.value || '',
        originIata: originInput.dataset.iata || '',
        originCity: originInput.dataset.city || '',
        destination: destinationInput.value || '',
        destinationIata: destinationInput.dataset.iata || '',
        destinationCity: destinationInput.dataset.city || '',
        date: baseDate
      },
      {
        origin: destinationInput.value || '',
        originIata: destinationInput.dataset.iata || '',
        originCity: destinationInput.dataset.city || '',
        destination: '',
        destinationIata: '',
        destinationCity: '',
        date: addDaysIso(baseDate, 4)
      }
    ];
  }

  function renderMultiLegs() {
    if (!multiCityLegsList) return;
    const minDate = departureDateInput.min || formatDateISO(new Date());
    multiCityLegsList.innerHTML = state.multiLegs
      .map(
        (_, idx) => `
      <div class="multi-leg-row" data-leg-idx="${idx}">
        <span class="multi-leg-badge">Tratta ${idx + 1}</span>
        <div class="field-group autocomplete-wrap">
          <input type="text" class="multi-origin-input" placeholder="Da (città o aeroporto)" autocomplete="off" aria-label="Partenza tratta ${idx + 1}" />
          <ul class="suggestions-list multi-origin-suggestions" hidden></ul>
        </div>
        <div class="field-group autocomplete-wrap">
          <input type="text" class="multi-dest-input" placeholder="A (città o aeroporto)" autocomplete="off" aria-label="Destinazione tratta ${idx + 1}" />
          <ul class="suggestions-list multi-dest-suggestions" hidden></ul>
        </div>
        <input type="date" class="multi-date-input" min="${minDate}" aria-label="Data tratta ${idx + 1}" />
        ${state.multiLegs.length > 2 ? `<button type="button" class="btn-ghost btn-sm multi-remove-leg-btn" aria-label="Rimuovi tratta ${idx + 1}">✕</button>` : ''}
      </div>`
      )
      .join('');

    multiCityLegsList.querySelectorAll('.multi-leg-row').forEach((row) => {
      const idx = Number(row.dataset.legIdx);
      const leg = state.multiLegs[idx];
      const origEl = row.querySelector('.multi-origin-input');
      const origList = row.querySelector('.multi-origin-suggestions');
      const destEl = row.querySelector('.multi-dest-input');
      const destList = row.querySelector('.multi-dest-suggestions');
      const dateEl = row.querySelector('.multi-date-input');
      const removeBtn = row.querySelector('.multi-remove-leg-btn');

      origEl.value = leg.origin || '';
      origEl.dataset.iata = leg.originIata || '';
      origEl.dataset.city = leg.originCity || '';
      destEl.value = leg.destination || '';
      destEl.dataset.iata = leg.destinationIata || '';
      destEl.dataset.city = leg.destinationCity || '';
      dateEl.value = leg.date || minDate;

      setupAutocomplete(origEl, origList);
      setupAutocomplete(destEl, destList);

      const syncOrig = () => {
        leg.origin = origEl.value;
        leg.originIata = origEl.dataset.iata || '';
        leg.originCity = origEl.dataset.city || '';
      };
      origEl.addEventListener('input', syncOrig);
      origList.addEventListener('mousedown', () => setTimeout(syncOrig, 0));

      const syncDest = () => {
        const prevDest = leg.destination;
        leg.destination = destEl.value;
        leg.destinationIata = destEl.dataset.iata || '';
        leg.destinationCity = destEl.dataset.city || '';

        const nextLeg = state.multiLegs[idx + 1];
        if (nextLeg && (!nextLeg.origin || nextLeg.origin === prevDest)) {
          nextLeg.origin = leg.destination;
          nextLeg.originIata = leg.destinationIata;
          nextLeg.originCity = leg.destinationCity;
          const nextOrigEl = multiCityLegsList.querySelector(`.multi-leg-row[data-leg-idx="${idx + 1}"] .multi-origin-input`);
          if (nextOrigEl) {
            nextOrigEl.value = nextLeg.origin;
            nextOrigEl.dataset.iata = nextLeg.originIata;
            nextOrigEl.dataset.city = nextLeg.originCity;
          }
        }
      };
      destEl.addEventListener('input', syncDest);
      destList.addEventListener('mousedown', () => setTimeout(syncDest, 0));

      dateEl.addEventListener('change', () => {
        leg.date = dateEl.value;
      });

      if (removeBtn) {
        removeBtn.addEventListener('click', () => {
          state.multiLegs.splice(idx, 1);
          renderMultiLegs();
        });
      }
    });

    if (addMultiLegBtn) {
      addMultiLegBtn.disabled = state.multiLegs.length >= 4;
    }
  }

  addMultiLegBtn?.addEventListener('click', () => {
    if (state.multiLegs.length >= 4) return;
    const last = state.multiLegs[state.multiLegs.length - 1] || {};
    state.multiLegs.push({
      origin: last.destination || '',
      originIata: last.destinationIata || '',
      originCity: last.destinationCity || '',
      destination: '',
      destinationIata: '',
      destinationCity: '',
      date: last.date ? addDaysIso(last.date, 3) : departureDateInput.value || formatDateISO(new Date())
    });
    renderMultiLegs();
  });

  function applyTripMode() {
    const mode = document.querySelector('input[name="tripType"]:checked')?.value || 'roundtrip';
    const isRoundTrip = mode === 'roundtrip';
    const isMultiCity = mode === 'multicity';

    returnDateGroup.style.display = isRoundTrip ? 'flex' : 'none';
    returnDateInput.required = isRoundTrip;

    if (singleTripFields) singleTripFields.hidden = isMultiCity;
    if (multiCitySection) multiCitySection.hidden = !isMultiCity;

    originInput.required = !isMultiCity;
    destinationInput.required = !isMultiCity;
    departureDateInput.required = !isMultiCity;

    if (isMultiCity) {
      ensureDefaultMultiLegs();
      renderMultiLegs();
    }
  }

  radios.forEach((r) => {
    r.addEventListener('change', applyTripMode);
  });
}

function setupAutocomplete(inputEl, listEl) {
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
    if (clearBtn) {
      clearBtn.hidden = !inputEl.value.trim();
    }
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
          <div class="suggestion-city">${a.city}${a.isCity ? ' <span class="badge badge-direct">Città</span>' : ''}</div>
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
    if (window.innerWidth <= 820) {
      setTimeout(() => {
        inputEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 180);
    }
  });

  inputEl.addEventListener('input', () => {
    inputEl.dataset.iata = '';
    syncClearBtn();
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
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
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

function extractCityName(label, iata) {
  const clean = (label || '').replace(/\([A-Z]{3}\)/g, '').trim();
  return clean || iata;
}

function syncTripDatesToDays(startDate, endDate) {
  if (!startDate) return;
  const start = new Date(startDate);
  const end = endDate ? new Date(endDate) : new Date(start.getTime() + 3 * 86400000);
  const count = Math.min(10, Math.max(1, Math.round((end - start) / 86400000) + 1));

  const newDays = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const existing = state.trip.days[i];
    newDays.push({
      label: `Giorno ${i + 1}`,
      date: formatDateISO(d),
      items: existing ? existing.items : []
    });
  }
  state.trip.days = newDays;
  saveTrip();
}

// ==================== SUPABASE AUTH & CLOUD TRIPS ====================
function showAuthFeedback(msg, isError = false) {
  authFeedback.hidden = false;
  authFeedback.textContent = msg;
  authFeedback.classList.toggle('error', isError);
}

function renderCloudTripsSelect() {
  if (!state.user) {
    cloudTripsBar.hidden = true;
    return;
  }
  cloudTripsBar.hidden = false;
  tripTitleInput.value = state.trip.title || 'Il mio Viaggio';
  const options = [
    `<option value="">-- Seleziona un viaggio salvato (${state.cloudTrips.length}) --</option>`,
    ...state.cloudTrips.map(
      (t) => `<option value="${t.id}" ${state.trip.cloudId === t.id ? 'selected' : ''}>${t.title || 'Viaggio senza nome'}${t.destination ? ` (${t.destination})` : ''}</option>`
    )
  ];
  cloudTripsSelect.innerHTML = options.join('');
}

async function refreshCloudTrips() {
  if (!state.user) {
    state.cloudTrips = [];
    renderCloudTripsSelect();
    return;
  }
  try {
    state.cloudTrips = await fetchUserTrips(state.user.id);
    renderCloudTripsSelect();
  } catch (err) {
    console.error('Errore caricamento viaggi Supabase:', err);
  }
}

function updateAuthUI() {
  const status = getSupabaseStatus();
  if (sbUrlInput && status.url) sbUrlInput.value = status.url;
  if (sbAnonKeyInput && status.anonKey) sbAnonKeyInput.value = status.anonKey;

  if (state.user) {
    providerStatusPill.className = 'status-pill live';
    providerStatusText.textContent = 'Cloud attivo';
    const displayName = state.user.user_metadata?.full_name || state.user.email?.split('@')[0] || 'Account';
    openAuthModalBtn.textContent = displayName;
    authUserView.hidden = false;
    authLoginView.hidden = true;
    authUserEmail.textContent = state.user.email;
    cloudTripsBar.hidden = false;
    refreshCloudTrips();
  } else {
    providerStatusPill.className = status.configured ? 'status-pill demo' : 'status-pill';
    providerStatusText.textContent = status.configured ? 'Cloud pronto' : 'Locale';
    openAuthModalBtn.textContent = 'Accedi';
    authUserView.hidden = true;
    authLoginView.hidden = false;
    cloudTripsBar.hidden = true;
  }
}

async function bootstrapSupabase() {
  onAuthStateChange((newUser) => {
    const prevId = state.user?.id || null;
    state.user = newUser;
    updateAuthUI();
    if (newUser && newUser.id !== prevId) {
      syncProfileFromCloud().then(updateSearchTriggerLabels);
    }
  });
  const { user } = await initSupabase();
  if (user && !state.user) {
    state.user = user;
  }
  updateAuthUI();
  if (state.user) {
    await syncProfileFromCloud();
    updateSearchTriggerLabels();
  }
}

// ==================== FLIGHTS ====================
function buildMetaSearchLinks({ origin, destination, departureDate, returnDate, tripType, passengers, children, cabin }) {
  const pax = Number(passengers) || 1;
  const kids = Number(children) || 0;
  const isRT = tripType === 'roundtrip' && returnDate;
  const gfQuery = isRT
    ? `Flights to ${destination} from ${origin} on ${departureDate} through ${returnDate}`
    : `Flights to ${destination} from ${origin} on ${departureDate} oneway`;
  const depCompact = departureDate.replaceAll('-', '').slice(2);
  const retCompact = isRT ? returnDate.replaceAll('-', '').slice(2) : '';
  const skyCabin = cabin === 'BUSINESS' ? 'business' : cabin === 'FIRST' ? 'first' : cabin === 'PREMIUM_ECONOMY' ? 'premiumeconomy' : 'economy';
  const skyKids = kids > 0 ? `&childrenv2=${Array(kids).fill(8).join('|')}` : '';
  const kayakPax = kids > 0 ? `${pax}adults/${kids}children` : `${pax}adults`;

  return [
    { name: 'Google Flights', url: `https://www.google.com/travel/flights?q=${encodeURIComponent(gfQuery)}&curr=EUR` },
    {
      name: 'Skyscanner',
      url: isRT
        ? `https://www.skyscanner.it/trasporti/voli/${origin.toLowerCase()}/${destination.toLowerCase()}/${depCompact}/${retCompact}/?adults=${pax}${skyKids}&cabinclass=${skyCabin}`
        : `https://www.skyscanner.it/trasporti/voli/${origin.toLowerCase()}/${destination.toLowerCase()}/${depCompact}/?adults=${pax}${skyKids}&cabinclass=${skyCabin}`
    },
    {
      name: 'Kayak',
      url: isRT
        ? `https://www.kayak.it/flights/${origin}-${destination}/${departureDate}/${returnDate}/${kayakPax}`
        : `https://www.kayak.it/flights/${origin}-${destination}/${departureDate}/${kayakPax}`
    },
    {
      name: 'Kiwi.com',
      url: isRT
        ? `https://www.kiwi.com/it/search/results/${origin}/${destination}/${departureDate}/${returnDate}?adults=${pax}&children=${kids}`
        : `https://www.kiwi.com/it/search/results/${origin}/${destination}/${departureDate}/no-return?adults=${pax}&children=${kids}`
    }
  ];
}

function saveRecentSearch(q) {
  try {
    const existing = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    const key = `${q.origin}-${q.destination}-${q.departureDate}-${q.tripType}`;
    const filtered = existing.filter((item) => item.key !== key);
    filtered.unshift({ ...q, key });
    localStorage.setItem(RECENT_KEY, JSON.stringify(filtered.slice(0, 5)));
    renderRecentSearches();
  } catch {
    // ignore
  }
}

function renderRecentSearches() {
  try {
    const items = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    if (!items.length) {
      recentSearchesBar.hidden = true;
      return;
    }
    recentSearchesBar.hidden = false;
    recentSearchesList.innerHTML = items
      .map((item, idx) => `<button type="button" class="recent-chip" data-recent-idx="${idx}">${item.origin} → ${item.destination} · ${item.departureDate}</button>`)
      .join('');

    recentSearchesList.querySelectorAll('.recent-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosen = items[Number(btn.dataset.recentIdx)];
        if (!chosen) return;
        originInput.value = chosen.originLabel || chosen.origin;
        originInput.dataset.iata = chosen.origin;
        destinationInput.value = chosen.destinationLabel || chosen.destination;
        destinationInput.dataset.iata = chosen.destination;
        departureDateInput.value = chosen.departureDate;
        if (chosen.returnDate) returnDateInput.value = chosen.returnDate;
        const radio = document.querySelector(`input[name="tripType"][value="${chosen.tripType}"]`);
        if (radio) {
          radio.checked = true;
          radio.dispatchEvent(new Event('change'));
        }
        searchForm.requestSubmit();
      });
    });
  } catch {
    recentSearchesBar.hidden = true;
  }
}

function formatMinutes(mins) {
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

function getDepartureBucket(timeStr) {
  const hour = Number((timeStr || '12:00').split(':')[0]);
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour <= 23) return 'evening';
  return 'night';
}

function populateDynamicFilters(flights) {
  const airlines = [...new Set(flights.map((f) => f.airlineName))].sort();
  airlinesFilterList.innerHTML = airlines
    .map((name) => `<label><input type="checkbox" name="airlineFilter" value="${name}" checked /> ${name}</label>`)
    .join('');

  const sources = [...new Set(flights.map((f) => f.providerName))];
  sourcesFilterList.innerHTML = sources
    .map((src) => `<label><input type="checkbox" name="sourceFilter" value="${src}" checked /> ${src}</label>`)
    .join('');

  const maxPrice = Math.max(200, ...flights.map((f) => Math.ceil(f.price)));
  maxPriceRange.max = String(maxPrice);
  maxPriceRange.value = String(maxPrice);
  maxPriceValue.textContent = `€ ${maxPrice}`;

  document
    .querySelectorAll('input[name="airlineFilter"], input[name="sourceFilter"]')
    .forEach((el) => el.addEventListener('change', applyFiltersAndSort));
}

function applyFiltersAndSort() {
  const stopsChoice = document.querySelector('input[name="stopsFilter"]:checked')?.value || 'all';
  const activeWindows = new Set([...document.querySelectorAll('input[name="timeWindow"]:checked')].map((el) => el.value));
  const activeAirlines = new Set([...document.querySelectorAll('input[name="airlineFilter"]:checked')].map((el) => el.value));
  const activeSources = new Set([...document.querySelectorAll('input[name="sourceFilter"]:checked')].map((el) => el.value));
  const maxPrice = Number(maxPriceRange.value);

  const list = state.allFlights.filter((f) => {
    const outStops = f.outbound.stops;
    if (stopsChoice === '0' && outStops !== 0) return false;
    if (stopsChoice === '1' && outStops > 1) return false;
    if (!activeWindows.has(getDepartureBucket(f.outbound.departureTime))) return false;
    if (activeAirlines.size > 0 && !activeAirlines.has(f.airlineName)) return false;
    if (activeSources.size > 0 && !activeSources.has(f.providerName)) return false;
    if (f.price > maxPrice) return false;
    return true;
  });

  list.sort((a, b) => {
    if (state.sortBy === 'price') return a.price - b.price;
    if (state.sortBy === 'duration') return a.outbound.durationMinutes - b.outbound.durationMinutes;
    if (state.sortBy === 'departure') return a.outbound.departureTime.localeCompare(b.outbound.departureTime);
    if (state.sortBy === 'arrival') return a.outbound.arrivalTime.localeCompare(b.outbound.arrivalTime);
    return 0;
  });

  state.filteredFlights = list;
  renderFlights(list);
}

function renderLeg(leg, label) {
  const stopsText = leg.stops === 0
    ? 'Diretto'
    : `${leg.stops} scalo${leg.stops > 1 ? 'i' : ''}${leg.layovers?.length ? ` (${leg.layovers.join(', ')})` : ''}`;

  return `
    <div class="leg-row" title="${label}">
      <div class="time-point">
        <span class="time-big">${leg.departureTime}</span>
        <span class="iata-sub">${leg.origin}</span>
      </div>
      <div class="leg-middle">
        <span class="duration-label">${formatMinutes(leg.durationMinutes)}</span>
        <div class="flight-line"></div>
        <span class="stops-label ${leg.stops > 0 ? 'has-stops' : ''}">${stopsText}</span>
      </div>
      <div class="time-point align-right">
        <span class="time-big">${leg.arrivalTime}${leg.nextDay ? ' ⁺¹' : ''}</span>
        <span class="iata-sub">${leg.destination}</span>
      </div>
    </div>`;
}

function renderFlights(flights) {
  resultsCountText.textContent = `${flights.length} ${flights.length === 1 ? 'volo trovato' : 'voli trovati'}`;
  if (state.lastQuery) {
    routeSummaryText.textContent = `${state.lastQuery.origin} → ${state.lastQuery.destination} · ${state.lastQuery.departureDate}${
      state.lastQuery.tripType === 'roundtrip' ? ` / ${state.lastQuery.returnDate}` : ''
    }`;
  }

  if (!flights.length) {
    flightsList.innerHTML = `<div class="empty-state"><strong>Nessun volo corrisponde ai filtri.</strong></div>`;
    return;
  }

  flightsList.innerHTML = flights
    .map((f, idx) => {
      const isSelected = state.trip.flight?.id === f.id;
      return `
      <article class="flight-card" data-flight-idx="${idx}">
        <div class="flight-card-main">
          <div class="airline-col">
            <div class="airline-badge">${f.airlineCode}</div>
            <div>
              <div class="airline-name">${f.airlineName}</div>
              <div class="flight-num">${f.flightNumber}</div>
            </div>
          </div>

          <div class="timeline-col">
            ${renderLeg(f.outbound, 'Andata')}
            ${f.inbound ? renderLeg(f.inbound, 'Ritorno') : ''}
          </div>

          <div class="price-col">
            <div class="price-tag">€ ${Math.round(f.price)}</div>
            <span class="source-badge ${f.isDemo ? 'demo' : 'live'}">${f.providerName}</span>
            <div class="price-actions">
              <button type="button" class="btn-add-trip ${isSelected ? 'added' : ''}" data-add-flight="${idx}">
                ${isSelected ? 'Nel viaggio ✓' : '+ Al viaggio'}
              </button>
              <button type="button" class="btn-outline btn-sm toggle-drawer-btn">Link</button>
            </div>
          </div>
        </div>

        <div class="flight-drawer" hidden>
          <div class="drawer-meta">Classe: <strong>${f.cabinLabel || 'Economy'}</strong> · ${state.lastQuery?.passengers || 1} adult${Number(state.lastQuery?.passengers) > 1 ? 'i' : 'o'}${Number(state.lastQuery?.children) > 0 ? `, ${state.lastQuery.children} bambin${Number(state.lastQuery.children) > 1 ? 'i' : 'o'}` : ''}</div>
          <div class="drawer-links">
            ${state.metaLinks.map((l) => `<a class="meta-pill-link" href="${l.url}" target="_blank" rel="noopener noreferrer">${l.name} ↗</a>`).join('')}
          </div>
        </div>
      </article>`;
    })
    .join('');

  flightsList.querySelectorAll('.toggle-drawer-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const drawer = btn.closest('.flight-card')?.querySelector('.flight-drawer');
      if (drawer) drawer.hidden = !drawer.hidden;
    });
  });

  flightsList.querySelectorAll('[data-add-flight]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = state.filteredFlights[Number(btn.dataset.addFlight)];
      if (!f) return;
      state.trip.flight = {
        ...f,
        departureDate: state.lastQuery?.departureDate,
        returnDate: state.lastQuery?.returnDate
      };
      saveTrip();
      renderFlights(state.filteredFlights);
    });
  });
}

async function handleFlightSearch(e) {
  e.preventDefault();
  const tripType = document.querySelector('input[name="tripType"]:checked')?.value || 'roundtrip';
  const passengers = passengersInput.value;
  const children = childrenInput.value;
  const cabin = cabinInput.value;

  if (tripType === 'multicity') {
    const legs = (state.multiLegs || []).map((leg) => ({
      origin: extractIata(leg.origin, leg.originIata),
      destination: extractIata(leg.destination, leg.destinationIata),
      originLabel: leg.origin,
      destinationLabel: leg.destination,
      departureDate: leg.date
    }));

    if (
      legs.length < 2 ||
      legs.some((l) => !l.origin || !l.destination || !l.departureDate || l.origin === l.destination)
    ) {
      alert('Compila tutte le tratte con aeroporti di partenza e destinazione validi e diversi, e seleziona le date.');
      return;
    }

    const flightsTab = document.getElementById('tab-flights');
    const compactRouteText = document.getElementById('compactRouteText');
    const compactMetaText = document.getElementById('compactMetaText');
    const flexResultsBar = document.getElementById('flexResultsBar');
    const multiSearchSubmitBtn = document.getElementById('multiSearchSubmitBtn');

    if (flightsTab) {
      flightsTab.classList.add('has-results');
      flightsTab.classList.remove('search-expanded');
    }
    if (compactRouteText) {
      compactRouteText.textContent = legs.map((l) => `${l.origin} → ${l.destination}`).join(' · ');
    }
    if (compactMetaText) {
      const kidsText = Number(children) > 0 ? `, ${children} bamb.` : '';
      compactMetaText.textContent = `${legs.length} tratte · ${passengers} ad.${kidsText}`;
    }
    if (flexResultsBar) {
      flexResultsBar.hidden = true;
      flexResultsBar.innerHTML = '';
    }

    resultsSection.hidden = false;
    loadingState.hidden = false;
    errorState.hidden = true;
    resultsCountText.textContent = 'Ricerca in corso...';
    if (routeSummaryText) routeSummaryText.textContent = '';
    flightsList.innerHTML = '';
    searchSubmitBtn.disabled = true;
    if (multiSearchSubmitBtn) multiSearchSubmitBtn.disabled = true;

    try {
      const legResults = await Promise.all(
        legs.map(async (leg, idx) => {
          const res = await searchFlightsWithFallback(
            {
              origin: leg.origin,
              destination: leg.destination,
              departureDate: leg.departureDate,
              returnDate: '',
              passengers: Number(passengers),
              children: Number(children),
              cabin
            },
            getSupabaseStatus()
          );
          const minPrice = res.items.length ? Math.min(...res.items.map((f) => f.price)) : null;
          return { idx, leg, minPrice, ...res };
        })
      );

      const activateLeg = (legIdx) => {
        const chosen = legResults[legIdx] || legResults[0];
        if (!chosen) return;
        const legQuery = {
          origin: chosen.leg.origin,
          destination: chosen.leg.destination,
          originLabel: chosen.leg.originLabel,
          destinationLabel: chosen.leg.destinationLabel,
          departureDate: chosen.leg.departureDate,
          returnDate: '',
          tripType: 'oneway',
          passengers,
          children,
          cabin
        };
        state.lastQuery = legQuery;
        state.metaLinks = buildMetaSearchLinks(legQuery);
        metaLinksContainer.innerHTML = state.metaLinks
          .map((l) => `<a class="meta-pill-link" href="${l.url}" target="_blank" rel="noopener noreferrer">${l.name} ↗</a>`)
          .join('');
        state.allFlights = chosen.items;
        demoNoticeBanner.hidden = true;

        if (flexResultsBar) {
          flexResultsBar.querySelectorAll('.flex-date-card').forEach((b) => {
            b.classList.toggle('active', Number(b.dataset.legIdx) === chosen.idx);
          });
        }

        if (!chosen.items.length) {
          resultsCountText.textContent = '0 voli trovati';
          if (routeSummaryText) {
            routeSummaryText.textContent = `Tratta ${chosen.idx + 1}: ${chosen.leg.origin} → ${chosen.leg.destination} · ${chosen.leg.departureDate}`;
          }
          flightsList.innerHTML = `<div class="empty-state"><strong>Nessun volo trovato per la tratta ${chosen.idx + 1} (${chosen.leg.origin} → ${chosen.leg.destination})</strong>${chosen.reason ? `<p class="muted-text">${chosen.reason}</p>` : ''}<p class="muted-text">Prova un'altra data o apri i link di confronto qui sopra.</p></div>`;
          return;
        }
        populateDynamicFilters(state.allFlights);
        applyFiltersAndSort();
      };

      if (flexResultsBar) {
        flexResultsBar.innerHTML = legResults
          .map(
            (r) => `
          <button type="button" class="flex-date-card" data-leg-idx="${r.idx}">
            <span>Tratta ${r.idx + 1}: ${r.leg.origin} → ${r.leg.destination} · ${r.leg.departureDate.slice(5)}</span>
            <strong>${r.minPrice !== null ? `€ ${r.minPrice}` : 'N/D'}</strong>
          </button>`
          )
          .join('');
        flexResultsBar.hidden = false;
        flexResultsBar.querySelectorAll('.flex-date-card').forEach((btn) => {
          btn.addEventListener('click', () => activateLeg(Number(btn.dataset.legIdx)));
        });
      }

      const firstWithResults = legResults.find((r) => r.items.length > 0);
      activateLeg(firstWithResults ? firstWithResults.idx : 0);
    } catch (err) {
      errorState.hidden = false;
      errorState.textContent = `Impossibile completare la ricerca multi-destinazione: ${err.message}`;
    } finally {
      loadingState.hidden = true;
      searchSubmitBtn.disabled = false;
      if (multiSearchSubmitBtn) multiSearchSubmitBtn.disabled = false;
    }
    return;
  }

  const origin = extractIata(originInput.value, originInput.dataset.iata);
  const destination = extractIata(destinationInput.value, destinationInput.dataset.iata);
  const departureDate = departureDateInput.value;
  const returnDate = tripType === 'roundtrip' ? returnDateInput.value : '';

  if (!origin || !destination || origin === destination) {
    alert('Seleziona aeroporti di partenza e destinazione validi e diversi tra loro.');
    return;
  }

  // Sync destination, dates & guests to Hotel and Activities tabs + Itinerary days
  hotelCityInput.value = destinationInput.value;
  hotelCityInput.dataset.iata = destination;
  hotelCheckInInput.value = departureDate;
  if (returnDate) hotelCheckOutInput.value = returnDate;
  if (Number(passengers) <= 4) hotelGuestsInput.value = passengers;
  hotelChildrenInput.value = children;
  activityCityInput.value = destinationInput.value;
  activityCityInput.dataset.iata = destination;
  syncTripDatesToDays(departureDate, returnDate);

  const query = {
    origin,
    destination,
    originLabel: originInput.value,
    destinationLabel: destinationInput.value,
    departureDate,
    returnDate,
    tripType,
    passengers,
    children,
    cabin
  };

  state.lastQuery = query;
  state.metaLinks = buildMetaSearchLinks(query);
  metaLinksContainer.innerHTML = state.metaLinks
    .map((l) => `<a class="meta-pill-link" href="${l.url}" target="_blank" rel="noopener noreferrer">${l.name} ↗</a>`)
    .join('');
  saveRecentSearch(query);

  const flightsTab = document.getElementById('tab-flights');
  const compactRouteText = document.getElementById('compactRouteText');
  const compactMetaText = document.getElementById('compactMetaText');
  if (flightsTab) {
    flightsTab.classList.add('has-results');
    flightsTab.classList.remove('search-expanded');
  }
  if (compactRouteText) compactRouteText.textContent = `${origin} → ${destination}`;
  if (compactMetaText) {
    const kidsText = Number(children) > 0 ? `, ${children} bamb.` : '';
    compactMetaText.textContent = `${departureDate}${returnDate ? ` / ${returnDate}` : ''} · ${passengers} ad.${kidsText}`;
  }

  const flexResultsBar = document.getElementById('flexResultsBar');
  const flexDays = Number(document.getElementById('flexDaysInput')?.value || 0);
  if (flexResultsBar) {
    flexResultsBar.hidden = true;
    flexResultsBar.innerHTML = '';
  }

  resultsSection.hidden = false;
  loadingState.hidden = false;
  errorState.hidden = true;
  resultsCountText.textContent = 'Ricerca in corso...';
  if (routeSummaryText) routeSummaryText.textContent = '';
  flightsList.innerHTML = '';
  searchSubmitBtn.disabled = true;

  try {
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
            passengers: Number(passengers),
            children: Number(children),
            cabin
          },
          getSupabaseStatus()
        );
        const minPrice = res.items.length ? Math.min(...res.items.map((f) => f.price)) : null;
        return { delta, dep, ret, minPrice, ...res };
      })
    );

    const bestPrice = Math.min(
      ...resultsPerOffset.map((r) => (r.minPrice !== null ? r.minPrice : Infinity))
    );

    if (flexDays > 0 && flexResultsBar) {
      flexResultsBar.innerHTML = resultsPerOffset
        .map((r, idx) => {
          const isBest = r.minPrice !== null && r.minPrice === bestPrice;
          const label = r.delta === 0 ? 'Date scelte' : r.delta > 0 ? `+${r.delta}g` : `${r.delta}g`;
          return `
          <button type="button" class="flex-date-card ${r.delta === 0 ? 'active' : ''} ${isBest ? 'best' : ''}" data-flex-idx="${idx}">
            <span>${label} · ${r.dep.slice(5)}${r.ret ? ` / ${r.ret.slice(5)}` : ''}</span>
            <strong>${r.minPrice !== null ? `€ ${r.minPrice}` : 'N/D'}</strong>
          </button>`;
        })
        .join('');
      flexResultsBar.hidden = false;

      flexResultsBar.querySelectorAll('.flex-date-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          const chosen = resultsPerOffset[Number(btn.dataset.flexIdx)];
          if (!chosen) return;
          flexResultsBar.querySelectorAll('.flex-date-card').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          departureDateInput.value = chosen.dep;
          if (chosen.ret) returnDateInput.value = chosen.ret;
          state.allFlights = chosen.items;
          if (compactMetaText) {
            const kidsText = Number(children) > 0 ? `, ${children} bamb.` : '';
            compactMetaText.textContent = `${chosen.dep}${chosen.ret ? ` / ${chosen.ret}` : ''} · ${passengers} ad.${kidsText}`;
          }
          if (!chosen.items.length) {
            resultsCountText.textContent = '0 voli trovati';
            flightsList.innerHTML = `<div class="empty-state"><strong>Nessun volo trovato per ${chosen.dep}</strong></div>`;
            return;
          }
          populateDynamicFilters(state.allFlights);
          applyFiltersAndSort();
        });
      });
    }

    const baseRes = resultsPerOffset.find((r) => r.delta === 0) || resultsPerOffset[0];
    state.allFlights = baseRes.items;
    demoNoticeBanner.hidden = true;
    if (!baseRes.items.length) {
      resultsCountText.textContent = '0 voli trovati';
      flightsList.innerHTML = `<div class="empty-state"><strong>Nessun volo trovato per questa ricerca</strong>${baseRes.reason ? `<p class="muted-text">${baseRes.reason}</p>` : ''}<p class="muted-text">Prova un'altra data o apri i link di confronto qui sopra.</p></div>`;
      return;
    }
    populateDynamicFilters(state.allFlights);
    applyFiltersAndSort();
  } catch (err) {
    errorState.hidden = false;
    errorState.textContent = `Impossibile completare la ricerca: ${err.message}`;
  } finally {
    loadingState.hidden = true;
    searchSubmitBtn.disabled = false;
  }
}

// ==================== HOTELS ====================
function buildHotelMetaLinks({ cityName, checkIn, checkOut, guests, children, rooms }) {
  const q = encodeURIComponent(cityName);
  const kids = Number(children) || 0;
  const bookingKids = kids > 0 ? `&group_children=${kids}${Array(kids).fill('&age=8').join('')}` : '';
  const expediaKids = kids > 0 ? `&children=${Array(kids).fill('1_8').join(',')}` : '';
  return [
    { name: 'Booking.com', url: `https://www.booking.com/searchresults.it.html?ss=${q}&checkin=${checkIn}&checkout=${checkOut}&group_adults=${guests}${bookingKids}&no_rooms=${rooms}` },
    { name: 'Airbnb', url: `https://www.airbnb.it/s/${q}/homes?checkin=${checkIn}&checkout=${checkOut}&adults=${guests}&children=${kids}` },
    { name: 'Google Hotels', url: `https://www.google.com/travel/hotels/${q}?q=${q}+hotels&checkin=${checkIn}&checkout=${checkOut}` },
    { name: 'Expedia', url: `https://www.expedia.it/Hotel-Search?destination=${q}&startDate=${checkIn}&endDate=${checkOut}&adults=${guests}${expediaKids}&rooms=${rooms}` }
  ];
}

function applyHotelFiltersAndSort() {
  const minStars = Number(document.querySelector('input[name="hotelStars"]:checked')?.value || 0);
  const breakfastOnly = hotelBreakfastOnly.checked;
  const freeCancelOnly = hotelFreeCancelOnly.checked;
  const maxPerNight = Number(hotelMaxPriceRange.value);

  const filtered = state.allHotels.filter((h) => {
    if (h.stars < minStars) return false;
    if (breakfastOnly && !h.breakfastIncluded) return false;
    if (freeCancelOnly && !h.freeCancellation) return false;
    if (h.pricePerNight > maxPerNight) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (state.hotelSortBy === 'price') return a.totalPrice - b.totalPrice;
    if (state.hotelSortBy === 'rating') return b.rating - a.rating;
    if (state.hotelSortBy === 'distance') return a.distanceKm - b.distanceKm;
    return 0;
  });

  hotelCountText.textContent = `${filtered.length} strutture trovate`;
  if (state.lastHotelQuery) {
    hotelSummaryText.textContent = `${state.lastHotelQuery.cityName} · ${state.lastHotelQuery.checkIn} → ${state.lastHotelQuery.checkOut}`;
  }

  if (!filtered.length) {
    hotelsList.innerHTML = `<div class="empty-state"><strong>Nessun hotel corrisponde ai filtri selezionati.</strong></div>`;
    return;
  }

  hotelsList.innerHTML = filtered
    .map((h) => {
      const isSelected = state.trip.hotel?.id === h.id;
      const starsStr = '★'.repeat(Math.max(1, Math.min(5, h.stars)));
      return `
      <article class="flight-card">
        <div class="hotel-card-main">
          <div>
            <div class="hotel-title-row">
              <span class="hotel-name">${h.name}</span>
              <span class="hotel-stars" aria-label="${h.stars} stelle">${starsStr}</span>
              <span class="hotel-rating-pill">${h.rating.toFixed(1)}</span>
            </div>
            <div class="muted-text">${h.area} · ${h.distanceKm} km dal centro · ${h.reviewsCount} recensioni</div>
            <div class="hotel-tags">
              ${h.breakfastIncluded ? '<span class="hotel-tag good">Colazione inclusa</span>' : ''}
              ${h.freeCancellation ? '<span class="hotel-tag good">Cancellazione gratuita</span>' : ''}
              ${h.amenities.map((a) => `<span class="hotel-tag">${a}</span>`).join('')}
            </div>
          </div>

          <div class="price-col">
            <div class="price-tag">€ ${Math.round(h.totalPrice)}</div>
            <span class="muted-text">€ ${h.pricePerNight}/notte · ${h.nights} notti</span>
            <div class="price-actions">
              <button type="button" class="btn-add-trip ${isSelected ? 'added' : ''}" data-add-hotel="${h.id}">
                ${isSelected ? 'Nel viaggio ✓' : '+ Al viaggio'}
              </button>
            </div>
          </div>
        </div>
      </article>`;
    })
    .join('');

  hotelsList.querySelectorAll('[data-add-hotel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const chosen = state.allHotels.find((h) => h.id === btn.dataset.addHotel);
      if (!chosen) return;
      state.trip.hotel = {
        ...chosen,
        checkIn: state.lastHotelQuery?.checkIn,
        checkOut: state.lastHotelQuery?.checkOut
      };
      saveTrip();
      applyHotelFiltersAndSort();
    });
  });
}

async function handleHotelSearch(e) {
  e.preventDefault();
  const cityCode = extractIata(hotelCityInput.value, hotelCityInput.dataset.iata);
  const cityName = extractCityName(hotelCityInput.value, cityCode);
  const checkIn = hotelCheckInInput.value;
  const checkOut = hotelCheckOutInput.value;
  const guests = hotelGuestsInput.value;
  const children = hotelChildrenInput.value;
  const rooms = hotelRoomsInput.value;

  if (!cityCode) {
    alert('Seleziona una destinazione valida dalla lista.');
    return;
  }

  state.lastHotelQuery = { cityCode, cityName, checkIn, checkOut, guests, children, rooms };
  state.hotelMetaLinks = buildHotelMetaLinks(state.lastHotelQuery);
  hotelMetaLinks.innerHTML = state.hotelMetaLinks
    .map((l) => `<a class="meta-pill-link" href="${l.url}" target="_blank" rel="noopener noreferrer">${l.name} ↗</a>`)
    .join('');

  hotelResultsSection.hidden = false;
  hotelLoadingState.hidden = false;
  hotelsList.innerHTML = '';
  hotelSearchBtn.disabled = true;

  try {
    const { items } = await searchHotelsWithFallback(
      {
        cityCode,
        cityName,
        checkIn,
        checkOut,
        guests: Number(guests),
        children: Number(children),
        rooms: Number(rooms)
      },
      getSupabaseStatus()
    );
    state.allHotels = items;
    const maxNight = Math.max(250, ...state.allHotels.map((h) => h.pricePerNight));
    hotelMaxPriceRange.max = String(maxNight);
    hotelMaxPriceRange.value = String(maxNight);
    hotelMaxPriceVal.textContent = `€ ${maxNight}`;
    applyHotelFiltersAndSort();
  } catch (err) {
    hotelsList.innerHTML = `<div class="error-state">Errore ricerca hotel: ${err.message}</div>`;
  } finally {
    hotelLoadingState.hidden = true;
    hotelSearchBtn.disabled = false;
  }
}

// ==================== ACTIVITIES ====================
function buildActivityMetaLinks(cityName) {
  const q = encodeURIComponent(cityName);
  return [
    { name: 'GetYourGuide', url: `https://www.getyourguide.it/s/?q=${q}` },
    { name: 'Viator', url: `https://www.viator.com/searchResults/all?text=${q}` },
    { name: 'Tiqets', url: `https://www.tiqets.com/it/search/?q=${q}` },
    { name: 'Civitatis', url: `https://www.civitatis.com/it/cerca/?q=${q}` }
  ];
}

function renderActivities() {
  const cat = activityCategoryInput.value;
  const filtered = cat === 'all' ? state.allActivities : state.allActivities.filter((a) => a.category === cat);

  activityCountText.textContent = `${filtered.length} attrazioni e attività`;
  if (state.lastActivityQuery) {
    activitySummaryText.textContent = `${state.lastActivityQuery.cityName} (${state.lastActivityQuery.cityCode})`;
  }

  const dayOptions = state.trip.days
    .map((d, idx) => `<option value="${idx}">${d.label}${d.date ? ` (${d.date.slice(5)})` : ''}</option>`)
    .join('');

  activitiesGrid.innerHTML = filtered
    .map(
      (a) => `
      <article class="activity-card">
        <div>
          <span class="activity-cat">${a.category}</span>
          <h3 class="activity-title">${a.title}</h3>
          <div class="activity-meta">
            <span>★ ${a.rating.toFixed(1)}</span>
            <span>Durata: ${a.durationHours}h</span>
            ${a.skipLine ? '<span>Salta-fila</span>' : ''}
          </div>
        </div>
        <div class="activity-footer">
          <strong class="price-tag" style="font-size:1.2rem;">€ ${a.price}</strong>
          <div class="activity-add-controls">
            <select class="day-select-mini" aria-label="Scegli giorno">${dayOptions}</select>
            <button type="button" class="btn-add-trip" data-add-activity="${a.id}">+ Aggiungi</button>
          </div>
        </div>
      </article>`
    )
    .join('');

  activitiesGrid.querySelectorAll('[data-add-activity]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const card = btn.closest('.activity-card');
      const dayIdx = Number(card.querySelector('.day-select-mini').value || 0);
      const act = state.allActivities.find((a) => a.id === btn.dataset.addActivity);
      if (!act || !state.trip.days[dayIdx]) return;
      state.trip.days[dayIdx].items.push({
        uid: `${act.id}-${Date.now()}`,
        title: act.title,
        category: act.category,
        price: act.price,
        durationHours: act.durationHours
      });
      saveTrip();
      btn.textContent = 'Aggiunto ✓';
      btn.classList.add('added');
      setTimeout(() => {
        btn.textContent = '+ Aggiungi';
        btn.classList.remove('added');
      }, 1500);
    });
  });
}

async function handleActivitySearch(e) {
  e.preventDefault();
  const cityCode = extractIata(activityCityInput.value, activityCityInput.dataset.iata);
  const cityName = extractCityName(activityCityInput.value, cityCode);
  if (!cityCode) {
    alert('Seleziona una città valida dalla lista.');
    return;
  }

  state.lastActivityQuery = { cityCode, cityName };
  activityMetaLinks.innerHTML = buildActivityMetaLinks(cityName)
    .map((l) => `<a class="meta-pill-link" href="${l.url}" target="_blank" rel="noopener noreferrer">${l.name} ↗</a>`)
    .join('');

  activityResultsSection.hidden = false;
  activityLoadingState.hidden = false;
  activitiesGrid.innerHTML = '';
  activitySearchBtn.disabled = true;

  try {
    const { items } = await searchActivitiesWithFallback(
      {
        cityCode,
        cityName,
        startDate: state.lastQuery?.departureDate || state.lastHotelQuery?.checkIn || undefined
      },
      getSupabaseStatus()
    );
    state.allActivities = items;
    renderActivities();
  } catch (err) {
    activitiesGrid.innerHTML = `<div class="error-state">Errore caricamento attività: ${err.message}</div>`;
  } finally {
    activityLoadingState.hidden = true;
    activitySearchBtn.disabled = false;
  }
}

// ==================== ITINERARY & BUDGET ====================
function renderItinerary() {
  const flightCost = Number(state.trip.flight?.price || 0);
  const hotelCost = Number(state.trip.hotel?.totalPrice || 0);
  const activitiesCost = state.trip.days.reduce(
    (sum, d) => sum + d.items.reduce((s, it) => s + Number(it.price || 0), 0),
    0
  );
  const total = flightCost + hotelCost + activitiesCost;

  const totalItemsCount =
    (state.trip.flight ? 1 : 0) +
    (state.trip.hotel ? 1 : 0) +
    state.trip.days.reduce((sum, d) => sum + d.items.length, 0);
  tripBadge.textContent = String(totalItemsCount);

  budgetFlights.textContent = `€ ${Math.round(flightCost)}`;
  budgetHotels.textContent = `€ ${Math.round(hotelCost)}`;
  budgetActivities.textContent = `€ ${Math.round(activitiesCost)}`;
  budgetTotal.textContent = `€ ${Math.round(total)}`;

  if (state.trip.flight) {
    const f = state.trip.flight;
    selectedFlightSlot.innerHTML = `
      <div class="slot-filled">
        <div>
          <strong>${f.airlineName} (${f.flightNumber})</strong>
          <div class="day-item-meta">${f.outbound.origin} → ${f.outbound.destination} · ${f.outbound.departureTime}–${f.outbound.arrivalTime}${f.departureDate ? ` · ${f.departureDate}` : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <strong>€ ${Math.round(f.price)}</strong>
          <button type="button" class="day-remove-btn" id="removeTripFlightBtn" title="Rimuovi volo">&times;</button>
        </div>
      </div>`;
    document.getElementById('removeTripFlightBtn').addEventListener('click', () => {
      state.trip.flight = null;
      saveTrip();
    });
  } else {
    selectedFlightSlot.innerHTML = `<div class="slot-empty">Nessun volo selezionato. Cercane uno nella scheda <strong>Voli</strong> e clicca "+ Al viaggio".</div>`;
  }

  if (state.trip.hotel) {
    const h = state.trip.hotel;
    selectedHotelSlot.innerHTML = `
      <div class="slot-filled">
        <div>
          <strong>${h.name}</strong>
          <div class="day-item-meta">${h.area} · ${h.nights} notti${h.checkIn ? ` (${h.checkIn} → ${h.checkOut})` : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <strong>€ ${Math.round(h.totalPrice)}</strong>
          <button type="button" class="day-remove-btn" id="removeTripHotelBtn" title="Rimuovi hotel">&times;</button>
        </div>
      </div>`;
    document.getElementById('removeTripHotelBtn').addEventListener('click', () => {
      state.trip.hotel = null;
      saveTrip();
    });
  } else {
    selectedHotelSlot.innerHTML = `<div class="slot-empty">Nessun hotel selezionato. Cercane uno nella scheda <strong>Hotel</strong> e clicca "+ Al viaggio".</div>`;
  }

  daysContainer.innerHTML = state.trip.days
    .map(
      (day, dayIdx) => `
      <div class="day-card">
        <div class="day-card-header">
          <h3>${day.label}${day.date ? ` · ${day.date}` : ''}</h3>
          <span class="muted-text">${day.items.length} tappe</span>
        </div>
        <div class="day-items-list">
          ${
            day.items.length
              ? day.items
                  .map(
                    (it, itemIdx) => `
                <div class="day-item">
                  <div>
                    <strong>${it.title}</strong>
                    <div class="day-item-meta">${it.category || 'Nota'}${it.durationHours ? ` · ${it.durationHours}h` : ''}${it.price ? ` · € ${it.price}` : ''}</div>
                  </div>
                  <button type="button" class="day-remove-btn" data-remove-day="${dayIdx}" data-remove-item="${itemIdx}" title="Rimuovi">&times;</button>
                </div>`
                  )
                  .join('')
              : `<div class="muted-text">Nessuna attività pianificata per questo giorno.</div>`
          }
        </div>
        <form class="day-note-form" data-day-form="${dayIdx}">
          <input type="text" placeholder="Aggiungi tappa o nota (es. Cena)..." required />
          <input type="number" min="0" step="1" placeholder="€" title="Costo stimato (€)" />
          <button type="submit" class="btn-outline btn-sm">+</button>
        </form>
      </div>`
    )
    .join('');

  daysContainer.querySelectorAll('[data-remove-day]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dIdx = Number(btn.dataset.removeDay);
      const iIdx = Number(btn.dataset.removeItem);
      state.trip.days[dIdx]?.items.splice(iIdx, 1);
      saveTrip();
    });
  });

  daysContainer.querySelectorAll('[data-day-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const dIdx = Number(form.dataset.dayForm);
      const titleInput = form.querySelector('input[type="text"]');
      const priceInput = form.querySelector('input[type="number"]');
      const title = titleInput.value.trim();
      if (!title) return;
      state.trip.days[dIdx].items.push({
        uid: `custom-${Date.now()}`,
        title,
        category: 'Nota personale',
        price: Number(priceInput.value || 0),
        durationHours: 0
      });
      saveTrip();
    });
  });
}

// ==================== LISTENERS ====================
swapAirportsBtn.addEventListener('click', () => {
  const tempVal = originInput.value;
  const tempIata = originInput.dataset.iata;
  originInput.value = destinationInput.value;
  originInput.dataset.iata = destinationInput.dataset.iata || '';
  destinationInput.value = tempVal;
  destinationInput.dataset.iata = tempIata || '';
});

document.querySelectorAll('.sort-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.sort-tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    state.sortBy = tab.dataset.sort;
    applyFiltersAndSort();
  });
});

document.querySelectorAll('.hotel-sort-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.hotel-sort-tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    state.hotelSortBy = tab.dataset.sort;
    applyHotelFiltersAndSort();
  });
});

document
  .querySelectorAll('input[name="stopsFilter"], input[name="timeWindow"]')
  .forEach((el) => el.addEventListener('change', applyFiltersAndSort));

maxPriceRange.addEventListener('input', () => {
  maxPriceValue.textContent = `€ ${maxPriceRange.value}`;
  applyFiltersAndSort();
});

resetFiltersBtn.addEventListener('click', () => {
  document.querySelector('input[name="stopsFilter"][value="all"]').checked = true;
  document
    .querySelectorAll('input[name="timeWindow"], input[name="airlineFilter"], input[name="sourceFilter"]')
    .forEach((cb) => { cb.checked = true; });
  maxPriceRange.value = maxPriceRange.max;
  maxPriceValue.textContent = `€ ${maxPriceRange.value}`;
  applyFiltersAndSort();
});

document.querySelectorAll('input[name="hotelStars"]').forEach((el) => el.addEventListener('change', applyHotelFiltersAndSort));
hotelBreakfastOnly.addEventListener('change', applyHotelFiltersAndSort);
hotelFreeCancelOnly.addEventListener('change', applyHotelFiltersAndSort);
hotelMaxPriceRange.addEventListener('input', () => {
  hotelMaxPriceVal.textContent = `€ ${hotelMaxPriceRange.value}`;
  applyHotelFiltersAndSort();
});
resetHotelFiltersBtn.addEventListener('click', () => {
  document.querySelector('input[name="hotelStars"][value="0"]').checked = true;
  hotelBreakfastOnly.checked = false;
  hotelFreeCancelOnly.checked = false;
  hotelMaxPriceRange.value = hotelMaxPriceRange.max;
  hotelMaxPriceVal.textContent = `€ ${hotelMaxPriceRange.value}`;
  applyHotelFiltersAndSort();
});

activityCategoryInput.addEventListener('change', () => {
  if (state.allActivities.length) renderActivities();
});

addDayBtn.addEventListener('click', () => {
  const nextNum = state.trip.days.length + 1;
  state.trip.days.push({ label: `Giorno ${nextNum}`, date: '', items: [] });
  saveTrip();
});

printItineraryBtn.addEventListener('click', () => window.print());

copyItineraryBtn.addEventListener('click', async () => {
  const lines = ['=== ITINERARIO VOLORADAR ==='];
  if (state.trip.flight) {
    const f = state.trip.flight;
    lines.push(`Volo: ${f.airlineName} ${f.flightNumber} (${f.outbound.origin}->${f.outbound.destination}) - €${Math.round(f.price)}`);
  }
  if (state.trip.hotel) {
    const h = state.trip.hotel;
    lines.push(`Hotel: ${h.name} (${h.nights} notti) - €${Math.round(h.totalPrice)}`);
  }
  state.trip.days.forEach((d) => {
    lines.push(`\n${d.label}${d.date ? ` (${d.date})` : ''}:`);
    if (!d.items.length) lines.push('  - Nessuna tappa');
    d.items.forEach((it) => lines.push(`  - ${it.title}${it.price ? ` (€${it.price})` : ''}`));
  });
  lines.push(`\nTotale stimato: ${budgetTotal.textContent}`);
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    copyItineraryBtn.textContent = 'Copiato ✓';
    setTimeout(() => { copyItineraryBtn.textContent = 'Copia riepilogo'; }, 1600);
  } catch {
    alert(lines.join('\n'));
  }
});

clearItineraryBtn.addEventListener('click', () => {
  if (!confirm('Vuoi svuotare tutto il viaggio salvato?')) return;
  state.trip = { flight: null, hotel: null, days: defaultDays() };
  saveTrip();
});

openAuthModalBtn.addEventListener('click', () => {
  authFeedback.hidden = true;
  authModal.showModal();
});
closeAuthModalBtn.addEventListener('click', () => authModal.close());
authModal.addEventListener('click', (e) => { if (e.target === authModal) authModal.close(); });

document.querySelectorAll('input[name="authMode"]').forEach((r) => {
  r.addEventListener('change', () => {
    const mode = document.querySelector('input[name="authMode"]:checked')?.value || 'login';
    authSubmitBtn.textContent = mode === 'signup' ? 'Crea account' : 'Accedi';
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
        showAuthFeedback('Registrazione completata! Controlla la tua email per confermare l\'account.');
      } else {
        if (signedUser) {
          state.user = signedUser;
          updateAuthUI();
          syncProfileFromCloud().then(updateSearchTriggerLabels);
        }
        showAuthFeedback('Account creato e connesso!');
        authModal.close();
      }
    } else {
      const user = await signInWithEmail(email, password);
      if (user) {
        state.user = user;
        updateAuthUI();
        syncProfileFromCloud().then(updateSearchTriggerLabels);
      }
      authModal.close();
    }
  } catch (err) {
    showAuthFeedback(err.message || 'Errore autenticazione.', true);
  } finally {
    authSubmitBtn.disabled = false;
  }
});

signOutBtn.addEventListener('click', async () => {
  await signOutUser();
  state.user = null;
  updateAuthUI();
  authModal.close();
});

tripTitleInput.addEventListener('input', () => {
  state.trip.title = tripTitleInput.value;
  saveTrip();
});

saveCloudTripBtn.addEventListener('click', async () => {
  if (!state.user) return;
  saveCloudTripBtn.disabled = true;
  saveCloudTripBtn.textContent = 'Salvataggio...';
  try {
    const payload = {
      ...state.trip,
      title: tripTitleInput.value.trim() || 'Il mio Viaggio',
      origin: state.lastQuery?.origin || state.trip.flight?.outbound?.origin || null,
      destination: state.lastQuery?.destination || state.trip.flight?.outbound?.destination || null,
      departureDate: state.lastQuery?.departureDate || null,
      returnDate: state.lastQuery?.returnDate || null
    };
    const saved = await saveTripToCloud(state.user.id, payload);
    if (saved) {
      state.trip.cloudId = saved.id;
      state.trip.title = saved.title;
      saveTrip();
      await refreshCloudTrips();
      saveCloudTripBtn.textContent = 'Salvato ✓';
      setTimeout(() => { saveCloudTripBtn.textContent = 'Salva su Supabase'; }, 1500);
    }
  } catch (err) {
    alert(`Errore salvataggio Supabase: ${err.message}`);
    saveCloudTripBtn.textContent = 'Salva su Supabase';
  } finally {
    saveCloudTripBtn.disabled = false;
  }
});

cloudTripsSelect.addEventListener('change', () => {
  const id = cloudTripsSelect.value;
  if (!id) return;
  const found = state.cloudTrips.find((t) => t.id === id);
  if (!found) return;
  state.trip = {
    cloudId: found.id,
    title: found.title || 'Il mio Viaggio',
    flight: found.flight_json || null,
    hotel: found.hotel_json || null,
    days: Array.isArray(found.days_json) && found.days_json.length ? found.days_json : defaultDays()
  };
  saveTrip();
  tripTitleInput.value = state.trip.title;
});

newCloudTripBtn.addEventListener('click', () => {
  state.trip = { cloudId: null, title: 'Nuovo Viaggio', flight: null, hotel: null, days: defaultDays() };
  saveTrip();
  renderCloudTripsSelect();
});

deleteCloudTripBtn.addEventListener('click', async () => {
  if (!state.user || !state.trip.cloudId) return;
  if (!confirm('Eliminare questo viaggio da Supabase?')) return;
  try {
    await deleteTripFromCloud(state.user.id, state.trip.cloudId);
    state.trip = { cloudId: null, title: 'Il mio Viaggio', flight: null, hotel: null, days: defaultDays() };
    saveTrip();
    await refreshCloudTrips();
  } catch (err) {
    alert(`Errore eliminazione: ${err.message}`);
  }
});

searchForm.addEventListener('submit', handleFlightSearch);
hotelSearchForm.addEventListener('submit', handleHotelSearch);
activitySearchForm.addEventListener('submit', handleActivitySearch);

// ==================== TRAVELER PROFILE & GROUPS ====================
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

let travelerProfile = (() => {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_PROFILE, ...parsed, groups: Array.isArray(parsed.groups) && parsed.groups.length ? parsed.groups : DEFAULT_PROFILE.groups };
    }
  } catch {
    // ignore
  }
  return structuredClone(DEFAULT_PROFILE);
})();

const travelGroupSelect = document.getElementById('travelGroupSelect');
const defaultOriginInput = document.getElementById('defaultOriginInput');
const defaultOriginSuggestions = document.getElementById('defaultOriginSuggestions');
const saveDefaultOriginBtn = document.getElementById('saveDefaultOriginBtn');
const savedGroupsList = document.getElementById('savedGroupsList');
const newGroupForm = document.getElementById('newGroupForm');
const newGroupNameInput = document.getElementById('newGroupNameInput');
const newGroupAdultsInput = document.getElementById('newGroupAdultsInput');
const addChildAgeBtn = document.getElementById('addChildAgeBtn');
const newGroupChildrenAges = document.getElementById('newGroupChildrenAges');

let draftChildrenAges = [];

function renderDraftChildrenAges() {
  if (!newGroupChildrenAges) return;
  newGroupChildrenAges.innerHTML = draftChildrenAges
    .map(
      (age, idx) => `
    <span class="child-age-chip">
      Bamb. ${idx + 1}:
      <input type="number" min="0" max="17" value="${age}" data-child-age-idx="${idx}" aria-label="Età bambino ${idx + 1}" />
      anni
      <button type="button" class="btn-text" data-remove-child-idx="${idx}" aria-label="Rimuovi">&times;</button>
    </span>`
    )
    .join('');
}

function applyProfileToSearchForm() {
  if (travelerProfile.defaultOrigin && travelerProfile.defaultOriginLabel) {
    originInput.value = travelerProfile.defaultOriginLabel;
    originInput.dataset.iata = travelerProfile.defaultOrigin;
  }
  if (defaultOriginInput) {
    defaultOriginInput.value = travelerProfile.defaultOriginLabel || '';
    defaultOriginInput.dataset.iata = travelerProfile.defaultOrigin || '';
  }
  const activeGroup = travelerProfile.groups.find((g) => g.id === travelerProfile.activeGroupId);
  if (activeGroup) {
    passengersInput.value = String(Math.min(6, Math.max(1, activeGroup.adults || 1)));
    const kidsCount = Array.isArray(activeGroup.childrenAges) ? activeGroup.childrenAges.length : 0;
    childrenInput.value = String(Math.min(4, kidsCount));
    if (hotelGuestsInput) hotelGuestsInput.value = String(Math.min(6, Math.max(1, activeGroup.adults || 2)));
    if (hotelChildrenInput) hotelChildrenInput.value = String(Math.min(4, kidsCount));
  }
}

function renderTravelerProfileUI() {
  const inlineGroupChips = document.getElementById('inlineGroupChips');
  if (inlineGroupChips) {
    inlineGroupChips.innerHTML = travelerProfile.groups
      .map((g) => {
        const isActive = g.id === travelerProfile.activeGroupId;
        return `<button type="button" class="group-chip ${isActive ? 'active' : ''}" data-inline-group="${g.id}">${g.name}</button>`;
      })
      .join('');
  }

  if (travelGroupSelect) {
    travelGroupSelect.innerHTML =
      '<option value="">Personalizzato</option>' +
      travelerProfile.groups
        .map((g) => {
          const kids = g.childrenAges?.length ? `, ${g.childrenAges.length}b (${g.childrenAges.join(',')}a)` : '';
          return `<option value="${g.id}">${g.name} (${g.adults} ad.${kids})</option>`;
        })
        .join('');
    travelGroupSelect.value = travelerProfile.activeGroupId || '';
  }

  if (savedGroupsList) {
    savedGroupsList.innerHTML = travelerProfile.groups
      .map((g) => {
        const isActive = g.id === travelerProfile.activeGroupId;
        const kidsText = g.childrenAges?.length
          ? ` + ${g.childrenAges.length} bamb. (${g.childrenAges.map((a) => `${a} anni`).join(', ')})`
          : '';
        return `
        <div class="saved-group-item ${isActive ? 'active' : ''}">
          <div>
            <strong>${g.name}</strong>
            <div class="muted-text">${g.adults} adult${g.adults > 1 ? 'i' : 'o'}${kidsText}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn-outline btn-sm" data-activate-group="${g.id}">${isActive ? 'Attivo ✓' : 'Usa'}</button>
            ${travelerProfile.groups.length > 1 ? `<button type="button" class="btn-text" data-delete-group="${g.id}" aria-label="Elimina gruppo">&times;</button>` : ''}
          </div>
        </div>`;
      })
      .join('');
  }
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
      // ignore cloud sync errors silently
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
      applyProfileToSearchForm();
    } else {
      await persistTravelerProfile();
    }
  } catch {
    // ignore
  }
}

travelGroupSelect?.addEventListener('change', () => {
  travelerProfile.activeGroupId = travelGroupSelect.value;
  renderTravelerProfileUI();
  applyProfileToSearchForm();
  persistTravelerProfile();
});

saveDefaultOriginBtn?.addEventListener('click', () => {
  if (!defaultOriginInput) return;
  const code = extractIata(defaultOriginInput.value, defaultOriginInput.dataset.iata);
  if (!code) {
    alert('Seleziona una città di partenza valida.');
    return;
  }
  travelerProfile.defaultOrigin = code;
  travelerProfile.defaultOriginLabel = defaultOriginInput.value.trim();
  applyProfileToSearchForm();
  persistTravelerProfile();
  saveDefaultOriginBtn.textContent = 'Salvato ✓';
  setTimeout(() => { saveDefaultOriginBtn.textContent = 'Salva'; }, 1400);
});

addChildAgeBtn?.addEventListener('click', () => {
  if (draftChildrenAges.length >= 4) return;
  draftChildrenAges.push(6);
  renderDraftChildrenAges();
});

newGroupChildrenAges?.addEventListener('input', (e) => {
  const idx = e.target.dataset.childAgeIdx;
  if (idx === undefined) return;
  draftChildrenAges[Number(idx)] = Math.min(17, Math.max(0, Number(e.target.value || 0)));
});

newGroupChildrenAges?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-remove-child-idx]');
  if (!btn) return;
  draftChildrenAges.splice(Number(btn.dataset.removeChildIdx), 1);
  renderDraftChildrenAges();
});

newGroupForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = newGroupNameInput.value.trim();
  if (!name) return;
  const id = `grp-${Date.now()}`;
  travelerProfile.groups.push({
    id,
    name,
    adults: Number(newGroupAdultsInput.value || 2),
    childrenAges: [...draftChildrenAges]
  });
  travelerProfile.activeGroupId = id;
  draftChildrenAges = [];
  newGroupNameInput.value = '';
  renderDraftChildrenAges();
  renderTravelerProfileUI();
  applyProfileToSearchForm();
  persistTravelerProfile();
});

savedGroupsList?.addEventListener('click', (e) => {
  const actBtn = e.target.closest('[data-activate-group]');
  if (actBtn) {
    travelerProfile.activeGroupId = actBtn.dataset.activateGroup;
    renderTravelerProfileUI();
    applyProfileToSearchForm();
    persistTravelerProfile();
    return;
  }
  const delBtn = e.target.closest('[data-delete-group]');
  if (delBtn) {
    const id = delBtn.dataset.deleteGroup;
    travelerProfile.groups = travelerProfile.groups.filter((g) => g.id !== id);
    if (travelerProfile.activeGroupId === id) {
      travelerProfile.activeGroupId = travelerProfile.groups[0]?.id || '';
    }
    renderTravelerProfileUI();
    applyProfileToSearchForm();
    persistTravelerProfile();
  }
});

// ==================== ITALIAN CALENDAR (INLINE) ====================
const inlineCalendarPanel = document.getElementById('inlineCalendarPanel');
const inlineTravelersPanel = document.getElementById('inlineTravelersPanel');

const calController = createItalianCalendarController({
  panelEl: inlineCalendarPanel,
  gridEl: document.getElementById('calGrid'),
  monthLabelEl: document.getElementById('calMonthLabel'),
  holidaysListEl: document.getElementById('calHolidaysList'),
  selectionSummaryEl: document.getElementById('calSelectionSummary'),
  flexPillsContainer: document.querySelector('.cal-flex-pills'),
  prevBtn: document.getElementById('calPrevMonthBtn'),
  nextBtn: document.getElementById('calNextMonthBtn'),
  confirmBtn: document.getElementById('calConfirmBtn')
});

const MONTHS_SHORT_IT = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];

function formatShortDateIt(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS_SHORT_IT[m - 1]}`;
}

function updateSearchTriggerLabels() {
  const dateLabelEl = document.getElementById('dateTriggerLabel');
  const flexBadgeEl = document.getElementById('dateFlexBadge');
  const travelersLabelEl = document.getElementById('travelersTriggerLabel');
  const flexVal = Number(document.getElementById('flexDaysInput')?.value || 0);
  const roundTrip = document.querySelector('input[name="tripType"]:checked')?.value !== 'oneway';

  if (dateLabelEl) {
    const startTxt = formatShortDateIt(departureDateInput.value);
    const endTxt = roundTrip && returnDateInput.value ? ` – ${formatShortDateIt(returnDateInput.value)}` : '';
    dateLabelEl.textContent = `${startTxt}${endTxt}`;
  }
  if (flexBadgeEl) {
    flexBadgeEl.hidden = flexVal <= 0;
    if (flexVal > 0) flexBadgeEl.textContent = `±${flexVal}g`;
  }

  if (travelersLabelEl) {
    const ad = Number(passengersInput.value || 1);
    const ch = Number(childrenInput.value || 0);
    const cab = cabinInput.options[cabinInput.selectedIndex]?.text || 'Economy';
    const adTxt = `${ad} adult${ad > 1 ? 'i' : 'o'}`;
    const chTxt = ch > 0 ? `, ${ch} bamb.` : '';
    travelersLabelEl.textContent = `${adTxt}${chTxt} · ${cab}`;
  }
}

document.getElementById('openCalendarBtn')?.addEventListener('click', (e) => {
  const roundTrip = document.querySelector('input[name="tripType"]:checked')?.value !== 'oneway';
  const flexEl = document.getElementById('flexDaysInput');
  if (inlineTravelersPanel) inlineTravelersPanel.hidden = true;
  const syncDates = ({ startIso, endIso, flexDays }) => {
    if (startIso) departureDateInput.value = startIso;
    if (roundTrip && endIso) returnDateInput.value = endIso;
    if (flexEl) flexEl.value = String(flexDays);
    updateSearchTriggerLabels();
  };
  const opened = calController.toggle({
    initialStart: departureDateInput.value,
    initialEnd: returnDateInput.value,
    roundTrip,
    initialFlex: Number(flexEl?.value || 0),
    onChange: syncDates,
    onConfirm: syncDates
  });
  e.currentTarget.setAttribute('aria-expanded', String(opened));
});

document.getElementById('travelersTriggerBtn')?.addEventListener('click', (e) => {
  if (!inlineTravelersPanel) return;
  if (inlineCalendarPanel) inlineCalendarPanel.hidden = true;
  const willOpen = inlineTravelersPanel.hidden;
  inlineTravelersPanel.hidden = !willOpen;
  e.currentTarget.setAttribute('aria-expanded', String(willOpen));
});

document.getElementById('travelersConfirmBtn')?.addEventListener('click', () => {
  if (inlineTravelersPanel) inlineTravelersPanel.hidden = true;
  updateSearchTriggerLabels();
});

document.getElementById('manageGroupsBtn')?.addEventListener('click', () => {
  if (inlineTravelersPanel) inlineTravelersPanel.hidden = true;
  document.getElementById('openAuthModalBtn')?.click();
});

document.getElementById('inlineGroupChips')?.addEventListener('click', (e) => {
  const chip = e.target.closest('.group-chip[data-inline-group]');
  if (!chip) return;
  travelerProfile.activeGroupId = chip.dataset.inlineGroup;
  renderTravelerProfileUI();
  applyProfileToSearchForm();
  updateSearchTriggerLabels();
  persistTravelerProfile();
});

document.getElementById('setOriginDefaultBtn')?.addEventListener('click', (e) => {
  const code = extractIata(originInput.value, originInput.dataset.iata);
  if (!code) return;
  travelerProfile.defaultOrigin = code;
  travelerProfile.defaultOriginLabel = originInput.value.trim();
  if (defaultOriginInput) {
    defaultOriginInput.value = travelerProfile.defaultOriginLabel;
    defaultOriginInput.dataset.iata = code;
  }
  persistTravelerProfile();
  const btn = e.currentTarget;
  btn.textContent = 'Default ✓';
  setTimeout(() => { btn.textContent = 'Imposta default'; }, 1400);
});

document.querySelectorAll('input[name="tripType"]').forEach((r) => {
  r.addEventListener('change', updateSearchTriggerLabels);
});
[travelGroupSelect, passengersInput, childrenInput, cabinInput].forEach((el) => {
  el?.addEventListener('change', updateSearchTriggerLabels);
});

document.getElementById('googleSignInBtn')?.addEventListener('click', async () => {
  try {
    authFeedback.hidden = true;
    await signInWithGoogle();
  } catch (err) {
    authFeedback.hidden = false;
    authFeedback.className = 'auth-feedback error';
    authFeedback.textContent = err?.message || 'Accesso Google non disponibile.';
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js?v=20270102r')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

// ==================== INIT ====================
initDates();
setupTripToggle();
setupAutocomplete(originInput, originSuggestions);
setupAutocomplete(destinationInput, destinationSuggestions);
setupAutocomplete(hotelCityInput, hotelCitySuggestions);
setupAutocomplete(activityCityInput, activityCitySuggestions);
if (defaultOriginInput && defaultOriginSuggestions) {
  setupAutocomplete(defaultOriginInput, defaultOriginSuggestions);
}
renderTravelerProfileUI();
applyProfileToSearchForm();
updateSearchTriggerLabels();
renderRecentSearches();
renderItinerary();
bootstrapSupabase();
