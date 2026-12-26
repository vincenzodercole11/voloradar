import { findAirports, extractIata } from './airports.js';

const RECENT_KEY = 'voloradar_recent_searches_v1';

const state = {
  allFlights: [],
  filteredFlights: [],
  sortBy: 'price',
  metaLinks: [],
  lastQuery: null,
  providers: []
};

// Elements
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

const providerStatusPill = document.getElementById('providerStatusPill');
const providerStatusText = document.getElementById('providerStatusText');
const activeProvidersDetail = document.getElementById('activeProvidersDetail');
const apiModal = document.getElementById('apiModal');
const openApiModalBtn = document.getElementById('openApiModalBtn');
const closeApiModalBtn = document.getElementById('closeApiModalBtn');
const bannerConfigBtn = document.getElementById('bannerConfigBtn');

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
  departureDateInput.min = minStr;
  returnDateInput.min = minStr;
  departureDateInput.value = formatDateISO(dep);
  returnDateInput.value = formatDateISO(ret);
}

function setupTripToggle() {
  const radios = document.querySelectorAll('input[name="tripType"]');
  radios.forEach((r) => {
    r.addEventListener('change', () => {
      const isRoundTrip = r.value === 'roundtrip' && r.checked;
      returnDateGroup.style.display = isRoundTrip ? 'flex' : 'none';
      returnDateInput.required = isRoundTrip;
    });
  });
}

function setupAutocomplete(inputEl, listEl) {
  function render(query) {
    const matches = findAirports(query);
    if (!matches.length) {
      listEl.hidden = true;
      return;
    }
    listEl.innerHTML = matches
      .map(
        (a) => `
      <li class="suggestion-item" role="option" data-iata="${a.iata}" data-label="${a.city} (${a.iata})">
        <div>
          <div class="suggestion-city">${a.city}</div>
          <div class="suggestion-airport">${a.name} · ${a.country}</div>
        </div>
        <span class="suggestion-iata">${a.iata}</span>
      </li>`
      )
      .join('');
    listEl.hidden = false;
  }

  inputEl.addEventListener('focus', () => render(inputEl.value));
  inputEl.addEventListener('input', () => {
    inputEl.dataset.iata = '';
    render(inputEl.value);
  });

  listEl.addEventListener('mousedown', (e) => {
    const item = e.target.closest('.suggestion-item');
    if (!item) return;
    inputEl.value = item.dataset.label;
    inputEl.dataset.iata = item.dataset.iata;
    listEl.hidden = true;
  });

  document.addEventListener('click', (e) => {
    if (!inputEl.contains(e.target) && !listEl.contains(e.target)) {
      listEl.hidden = true;
    }
  });
}

function buildMetaSearchLinks({ origin, destination, departureDate, returnDate, tripType, passengers, cabin }) {
  const pax = Number(passengers) || 1;
  const isRT = tripType === 'roundtrip' && returnDate;

  // Google Flights query
  const gfQuery = isRT
    ? `Flights to ${destination} from ${origin} on ${departureDate} through ${returnDate}`
    : `Flights to ${destination} from ${origin} on ${departureDate} oneway`;
  const googleFlightsUrl = `https://www.google.com/travel/flights?q=${encodeURIComponent(gfQuery)}&curr=EUR`;

  // Skyscanner format YYMMDD
  const depCompact = departureDate.replaceAll('-', '').slice(2);
  const retCompact = isRT ? returnDate.replaceAll('-', '').slice(2) : '';
  const skyCabin = cabin === 'BUSINESS' ? 'business' : cabin === 'FIRST' ? 'first' : cabin === 'PREMIUM_ECONOMY' ? 'premiumeconomy' : 'economy';
  const skyscannerUrl = isRT
    ? `https://www.skyscanner.it/trasporti/voli/${origin.toLowerCase()}/${destination.toLowerCase()}/${depCompact}/${retCompact}/?adults=${pax}&cabinclass=${skyCabin}`
    : `https://www.skyscanner.it/trasporti/voli/${origin.toLowerCase()}/${destination.toLowerCase()}/${depCompact}/?adults=${pax}&cabinclass=${skyCabin}`;

  // Kayak
  const kayakUrl = isRT
    ? `https://www.kayak.it/flights/${origin}-${destination}/${departureDate}/${returnDate}/${pax}adults?sort=bestflight_a`
    : `https://www.kayak.it/flights/${origin}-${destination}/${departureDate}/${pax}adults?sort=bestflight_a`;

  // Momondo
  const momondoUrl = isRT
    ? `https://www.momondo.it/flight-search/${origin}-${destination}/${departureDate}/${returnDate}/${pax}adults`
    : `https://www.momondo.it/flight-search/${origin}-${destination}/${departureDate}/${pax}adults`;

  // Kiwi.com
  const kiwiUrl = isRT
    ? `https://www.kiwi.com/it/search/results/${origin}/${destination}/${departureDate}/${returnDate}?adults=${pax}`
    : `https://www.kiwi.com/it/search/results/${origin}/${destination}/${departureDate}/no-return?adults=${pax}`;

  return [
    { name: 'Google Flights', url: googleFlightsUrl },
    { name: 'Skyscanner', url: skyscannerUrl },
    { name: 'Kayak', url: kayakUrl },
    { name: 'Momondo', url: momondoUrl },
    { name: 'Kiwi.com', url: kiwiUrl }
  ];
}

function renderMetaLinks(links) {
  metaLinksContainer.innerHTML = links
    .map(
      (l) => `
      <a class="meta-pill-link" href="${l.url}" target="_blank" rel="noopener noreferrer">
        <span>${l.name}</span>
        <span aria-hidden="true">↗</span>
      </a>`
    )
    .join('');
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
    // Ignore storage errors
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
      .map(
        (item, idx) => `
        <button type="button" class="recent-chip" data-recent-idx="${idx}">
          ${item.origin} → ${item.destination} · ${item.departureDate}
        </button>`
      )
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

async function fetchProviderStatus() {
  try {
    const res = await fetch('/api/search?status=1');
    if (!res.ok) throw new Error('Status non disponibile');
    const data = await res.json();
    state.providers = data.providers || [];
    const liveProviders = state.providers.filter((p) => p.configured && p.id !== 'demo');

    if (liveProviders.length > 0) {
      providerStatusPill.className = 'status-pill live';
      providerStatusText.textContent = `${liveProviders.length} API live attive`;
    } else {
      providerStatusPill.className = 'status-pill demo';
      providerStatusText.textContent = 'Modalità Demo (nessuna API key)';
    }

    activeProvidersDetail.innerHTML = `
      <strong>Stato server attuale:</strong>
      ${state.providers
        .map((p) => `${p.name}: <strong>${p.configured ? 'Attivo' : 'Non configurato'}</strong>`)
        .join(' · ')}
    `;
  } catch {
    providerStatusPill.className = 'status-pill demo';
    providerStatusText.textContent = 'Solo frontend statico';
  }
}

function formatMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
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
    .map(
      (name) => `
      <label><input type="checkbox" name="airlineFilter" value="${name}" checked /> ${name}</label>`
    )
    .join('');

  const sources = [...new Set(flights.map((f) => f.providerName))];
  sourcesFilterList.innerHTML = sources
    .map(
      (src) => `
      <label><input type="checkbox" name="sourceFilter" value="${src}" checked /> ${src}</label>`
    )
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
  const activeWindows = new Set(
    [...document.querySelectorAll('input[name="timeWindow"]:checked')].map((el) => el.value)
  );
  const activeAirlines = new Set(
    [...document.querySelectorAll('input[name="airlineFilter"]:checked')].map((el) => el.value)
  );
  const activeSources = new Set(
    [...document.querySelectorAll('input[name="sourceFilter"]:checked')].map((el) => el.value)
  );
  const maxPrice = Number(maxPriceRange.value);

  let list = state.allFlights.filter((f) => {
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
  const stopsText =
    leg.stops === 0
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
    flightsList.innerHTML = `
      <div class="empty-state">
        <strong>Nessun volo corrisponde ai filtri selezionati.</strong>
        <p>Prova ad aumentare il prezzo massimo o a includere voli con scalo.</p>
      </div>`;
    return;
  }

  flightsList.innerHTML = flights
    .map((f, idx) => {
      const badgeClass = f.isDemo ? 'demo' : 'live';
      const returnLegHtml = f.inbound ? renderLeg(f.inbound, 'Ritorno') : '';
      const quickLinks = state.metaLinks.slice(0, 3);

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
            ${returnLegHtml}
          </div>

          <div class="price-col">
            <div class="price-tag">€ ${Math.round(f.price)}</div>
            <span class="source-badge ${badgeClass}">${f.providerName}</span>
            <button type="button" class="btn-outline btn-sm toggle-drawer-btn">Confronta</button>
          </div>
        </div>

        <div class="flight-drawer" hidden>
          <div class="drawer-meta">
            Classe: <strong>${f.cabinLabel || 'Economy'}</strong> · Bagaglio a mano incluso · Tariffa per ${state.lastQuery?.passengers || 1} passeggero/i
          </div>
          <div class="drawer-links">
            ${quickLinks
              .map(
                (l) =>
                  `<a class="meta-pill-link" href="${l.url}" target="_blank" rel="noopener noreferrer">Verifica su ${l.name} ↗</a>`
              )
              .join('')}
          </div>
        </div>
      </article>`;
    })
    .join('');

  flightsList.querySelectorAll('.toggle-drawer-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const drawer = btn.closest('.flight-card')?.querySelector('.flight-drawer');
      if (!drawer) return;
      drawer.hidden = !drawer.hidden;
      btn.textContent = drawer.hidden ? 'Confronta' : 'Chiudi';
    });
  });
}

async function handleSearch(e) {
  e.preventDefault();
  const origin = extractIata(originInput.value, originInput.dataset.iata);
  const destination = extractIata(destinationInput.value, destinationInput.dataset.iata);
  const tripType = document.querySelector('input[name="tripType"]:checked')?.value || 'roundtrip';
  const departureDate = departureDateInput.value;
  const returnDate = tripType === 'roundtrip' ? returnDateInput.value : '';
  const passengers = passengersInput.value;
  const cabin = cabinInput.value;

  if (!origin || !destination) {
    alert('Seleziona un aeroporto di partenza e destinazione valido (codice IATA a 3 lettere).');
    return;
  }
  if (origin === destination) {
    alert('Partenza e destinazione non possono coincidere.');
    return;
  }

  const query = {
    origin,
    destination,
    originLabel: originInput.value,
    destinationLabel: destinationInput.value,
    departureDate,
    returnDate,
    tripType,
    passengers,
    cabin
  };

  state.lastQuery = query;
  state.metaLinks = buildMetaSearchLinks(query);
  renderMetaLinks(state.metaLinks);
  saveRecentSearch(query);

  resultsSection.hidden = false;
  loadingState.hidden = false;
  errorState.hidden = true;
  flightsList.innerHTML = '';
  searchSubmitBtn.disabled = true;

  try {
    const params = new URLSearchParams({
      origin,
      destination,
      departureDate,
      passengers,
      cabin,
      ...(returnDate ? { returnDate } : {})
    });

    const res = await fetch(`/api/search?${params.toString()}`);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Errore HTTP ${res.status}`);
    }
    const data = await res.json();
    state.allFlights = data.flights || [];
    demoNoticeBanner.hidden = !data.demoMode;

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

// Event Listeners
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
    .forEach((cb) => {
      cb.checked = true;
    });
  maxPriceRange.value = maxPriceRange.max;
  maxPriceValue.textContent = `€ ${maxPriceRange.value}`;
  applyFiltersAndSort();
});

openApiModalBtn.addEventListener('click', () => apiModal.showModal());
bannerConfigBtn.addEventListener('click', () => apiModal.showModal());
closeApiModalBtn.addEventListener('click', () => apiModal.close());
apiModal.addEventListener('click', (e) => {
  if (e.target === apiModal) apiModal.close();
});

searchForm.addEventListener('submit', handleSearch);

// Init
initDates();
setupTripToggle();
setupAutocomplete(originInput, originSuggestions);
setupAutocomplete(destinationInput, destinationSuggestions);
renderRecentSearches();
fetchProviderStatus();
