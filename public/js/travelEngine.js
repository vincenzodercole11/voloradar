const AIRLINE_NAMES = {
  AZ: 'ITA Airways',
  FR: 'Ryanair',
  U2: 'easyJet',
  LH: 'Lufthansa',
  BA: 'British Airways',
  AF: 'Air France',
  KL: 'KLM',
  IB: 'Iberia',
  VY: 'Vueling',
  W6: 'Wizz Air'
};

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function diffNights(checkIn, checkOut) {
  const start = new Date(checkIn);
  const end = new Date(checkOut);
  const ms = end.getTime() - start.getTime();
  const nights = Math.round(ms / (1000 * 60 * 60 * 24));
  return Math.max(1, Number.isFinite(nights) ? nights : 3);
}

export function searchFlightsLocal({ origin, destination, departureDate, returnDate, passengers = 1, children = 0, cabin = 'ECONOMY' }) {
  const seed = hashSeed(`${origin}-${destination}-${departureDate}-${cabin}`);
  const carriers = [
    { code: 'AZ', name: AIRLINE_NAMES.AZ, base: 118 },
    { code: 'FR', name: AIRLINE_NAMES.FR, base: 54 },
    { code: 'U2', name: AIRLINE_NAMES.U2, base: 68 },
    { code: 'LH', name: AIRLINE_NAMES.LH, base: 145 },
    { code: 'BA', name: AIRLINE_NAMES.BA, base: 132 },
    { code: 'AF', name: AIRLINE_NAMES.AF, base: 129 },
    { code: 'VY', name: AIRLINE_NAMES.VY, base: 79 },
    { code: 'KL', name: AIRLINE_NAMES.KL, base: 138 }
  ];

  const cabinMultiplier =
    cabin === 'FIRST' ? 4.2 : cabin === 'BUSINESS' ? 2.6 : cabin === 'PREMIUM_ECONOMY' ? 1.55 : 1;
  const rtMultiplier = returnDate ? 1.82 : 1;
  const passengerFactor = Number(passengers) + Number(children) * 0.75;
  const layoverHubs = ['FRA', 'MUC', 'CDG', 'AMS', 'ZRH', 'MAD'];

  const flights = carriers.map((c, idx) => {
    const depHour = 6 + ((seed + idx * 3) % 16);
    const depMin = ((seed + idx * 15) % 4) * 15;
    const isStop = idx >= 5;
    const baseDur = 115 + ((seed + idx * 17) % 75) + (isStop ? 95 : 0);
    const arrTotalMins = depHour * 60 + depMin + baseDur;
    const arrHour = Math.floor(arrTotalMins / 60) % 24;
    const arrMin = arrTotalMins % 60;

    const depStr = `${String(depHour).padStart(2, '0')}:${String(depMin).padStart(2, '0')}`;
    const arrStr = `${String(arrHour).padStart(2, '0')}:${String(arrMin).padStart(2, '0')}`;

    const hub = layoverHubs[(seed + idx) % layoverHubs.length];
    const priceJitter = ((seed + idx * 19) % 35) - 10;
    const price = Math.max(
      29,
      Math.round((c.base + priceJitter) * cabinMultiplier * rtMultiplier * passengerFactor)
    );

    const outbound = {
      origin,
      destination,
      departureTime: depStr,
      arrivalTime: arrStr,
      nextDay: arrTotalMins >= 24 * 60,
      durationMinutes: baseDur,
      stops: isStop ? 1 : 0,
      layovers: isStop && hub !== origin && hub !== destination ? [hub] : []
    };

    let inbound = null;
    if (returnDate) {
      const retHour = 8 + ((seed + idx * 5) % 14);
      const retMin = ((seed + idx * 20) % 4) * 15;
      const retDur = baseDur + 10;
      const retArrMins = retHour * 60 + retMin + retDur;
      inbound = {
        origin: destination,
        destination: origin,
        departureTime: `${String(retHour).padStart(2, '0')}:${String(retMin).padStart(2, '0')}`,
        arrivalTime: `${String(Math.floor(retArrMins / 60) % 24).padStart(2, '0')}:${String(retArrMins % 60).padStart(2, '0')}`,
        nextDay: retArrMins >= 24 * 60,
        durationMinutes: retDur,
        stops: isStop ? 1 : 0,
        layovers: outbound.layovers
      };
    }

    return {
      id: `flight-${c.code}-${idx}-${origin}-${destination}`,
      providerName: 'Stima VoloRadar',
      isDemo: true,
      airlineCode: c.code,
      airlineName: c.name,
      flightNumber: `${c.code} ${100 + ((seed + idx * 37) % 899)}`,
      price,
      cabinLabel: cabin,
      outbound,
      inbound
    };
  });

  flights.sort((a, b) => a.price - b.price);
  return flights;
}

export function searchHotelsLocal({ cityCode, cityName, checkIn, checkOut, children = 0, rooms = 1 }) {
  const nights = diffNights(checkIn, checkOut);
  const seed = hashSeed(`${cityCode}-${checkIn}-${checkOut}`);
  const cityLabel = cityName || cityCode;

  const templates = [
    { prefix: 'Grand Hotel', area: 'Centro Storico', stars: 5, base: 215, rating: 9.3, breakfast: true, cancel: true, dist: 0.4 },
    { prefix: 'Boutique', area: 'Quartiere Centrale', stars: 4, base: 142, rating: 9.0, breakfast: true, cancel: true, dist: 0.8 },
    { prefix: 'Urban Suites', area: 'Zona Stazione / Metro', stars: 4, base: 118, rating: 8.7, breakfast: false, cancel: true, dist: 1.3 },
    { prefix: 'Hotel', area: 'Centro', stars: 3, base: 89, rating: 8.3, breakfast: true, cancel: true, dist: 1.1 },
    { prefix: 'City Residence', area: 'Quartiere Moderno', stars: 3, base: 76, rating: 8.1, breakfast: false, cancel: false, dist: 2.1 },
    { prefix: 'Design Loft & Stay', area: 'Distretto Creativo', stars: 4, base: 134, rating: 8.9, breakfast: false, cancel: true, dist: 1.6 },
    { prefix: 'Smart Hostel & Rooms', area: 'Zona Universitaria', stars: 2, base: 54, rating: 8.4, breakfast: false, cancel: true, dist: 2.4 },
    { prefix: 'Palazzo', area: 'Piazza Principale', stars: 5, base: 255, rating: 9.5, breakfast: true, cancel: true, dist: 0.2 }
  ];

  const suffixes = ['Aurora', 'Belvedere', 'Metropole', 'Navona', 'Vittoria', 'Horizon', 'Mercure', 'Mirador'];
  const amenityPool = ['Wi-Fi fibra', 'Colazione inclusa', 'Terrazza panoramica', 'Spa & Wellness', 'Palestra', 'Check-in rapido'];

  const hotels = templates.map((t, idx) => {
    const jitter = ((seed + idx * 13) % 28) - 10;
    const childFactor = 1 + Number(children) * 0.12;
    const pricePerNight = Math.max(42, Math.round((t.base + jitter) * (1 + (Number(rooms) - 1) * 0.85) * childFactor));
    const totalPrice = pricePerNight * nights;
    const suffix = suffixes[(seed + idx) % suffixes.length];

    return {
      id: `hotel-${cityCode}-${idx}`,
      providerName: 'Stima VoloRadar',
      isDemo: true,
      name: `${t.prefix} ${cityLabel} ${suffix}`,
      area: `${t.area} · ${cityLabel}`,
      stars: t.stars,
      rating: t.rating,
      reviewsCount: 180 + ((seed + idx * 97) % 1400),
      pricePerNight,
      totalPrice,
      nights,
      breakfastIncluded: t.breakfast,
      freeCancellation: t.cancel,
      distanceKm: t.dist,
      amenities: [amenityPool[0], t.breakfast ? amenityPool[1] : amenityPool[5], amenityPool[2 + (idx % 3)]]
    };
  });

  hotels.sort((a, b) => a.totalPrice - b.totalPrice);
  return hotels;
}

const CURATED_ACTIVITIES = {
  ROM: [
    { title: 'Colosseo, Foro Romano e Palatino: ingresso prioritario', category: 'Musei & Cultura', durationHours: 3, price: 34, rating: 4.9, skipLine: true },
    { title: 'Musei Vaticani e Cappella Sistina con guida esperta', category: 'Musei & Cultura', durationHours: 3.5, price: 58, rating: 4.8, skipLine: true },
    { title: 'Tour gastronomico serale a Trastevere con degustazioni', category: 'Gastronomia', durationHours: 3, price: 69, rating: 4.9, skipLine: false },
    { title: 'Passeggiata al tramonto: Pantheon, Piazza Navona e Fontana di Trevi', category: 'Tour guidati', durationHours: 2.5, price: 24, rating: 4.7, skipLine: false },
    { title: 'Galleria Borghese: biglietto prenotato + visita guidata', category: 'Musei & Cultura', durationHours: 2, price: 42, rating: 4.8, skipLine: true },
    { title: 'Escursione in giornata a Tivoli: Villa d\'Este e Villa Adriana', category: 'Natura & Avventura', durationHours: 7, price: 85, rating: 4.7, skipLine: false }
  ],
  LON: [
    { title: 'Torre di Londra e Gioielli della Corona: ingresso prioritario', category: 'Musei & Cultura', durationHours: 3, price: 39, rating: 4.8, skipLine: true },
    { title: 'Crociera panoramica sul Tamigi da Westminster a Greenwich', category: 'Tour guidati', durationHours: 1.5, price: 22, rating: 4.6, skipLine: false },
    { title: 'British Museum: tour guidato dei capolavori principali', category: 'Musei & Cultura', durationHours: 2.5, price: 29, rating: 4.9, skipLine: false },
    { title: 'Borough Market Food Tour: assaggi tipici londinesi', category: 'Gastronomia', durationHours: 3, price: 64, rating: 4.9, skipLine: false },
    { title: 'London Eye: biglietto Fast Track con vista a 360°', category: 'Biglietti salta-fila', durationHours: 1, price: 46, rating: 4.7, skipLine: true },
    { title: 'Gita giornaliera a Stonehenge, Windsor e Bath', category: 'Natura & Avventura', durationHours: 10, price: 98, rating: 4.8, skipLine: false }
  ],
  PAR: [
    { title: 'Museo del Louvre: ingresso a fascia oraria garantita', category: 'Biglietti salta-fila', durationHours: 3, price: 26, rating: 4.8, skipLine: true },
    { title: 'Torre Eiffel: salita in ascensore fino al 2° piano o cima', category: 'Biglietti salta-fila', durationHours: 2, price: 49, rating: 4.7, skipLine: true },
    { title: 'Crociera serale sulla Senna con audioguida', category: 'Tour guidati', durationHours: 1.5, price: 19, rating: 4.7, skipLine: false },
    { title: 'Degustazione di vini, formaggi e boulangerie a Le Marais', category: 'Gastronomia', durationHours: 3, price: 74, rating: 4.9, skipLine: false },
    { title: 'Reggia di Versailles e Giardini: biglietto completo', category: 'Musei & Cultura', durationHours: 5, price: 38, rating: 4.8, skipLine: true },
    { title: 'Montmartre e Sacré-Cœur: tour a piedi tra arte e bistrot', category: 'Tour guidati', durationHours: 2.5, price: 25, rating: 4.8, skipLine: false }
  ],
  BCN: [
    { title: 'Sagrada Família: ingresso prioritario + audioguida', category: 'Biglietti salta-fila', durationHours: 2, price: 36, rating: 4.9, skipLine: true },
    { title: 'Park Güell: biglietto d\'ingresso con accesso monumentale', category: 'Musei & Cultura', durationHours: 1.5, price: 18, rating: 4.7, skipLine: true },
    { title: 'Tapas & Mercato della Boqueria: tour gastronomico', category: 'Gastronomia', durationHours: 3, price: 59, rating: 4.9, skipLine: false },
    { title: 'Casa Batlló di Gaudí: visita immersiva', category: 'Musei & Cultura', durationHours: 1.5, price: 35, rating: 4.8, skipLine: true },
    { title: 'Escursione al Monastero di Montserrat con treno a cremagliera', category: 'Natura & Avventura', durationHours: 6, price: 62, rating: 4.8, skipLine: false }
  ],
  NYC: [
    { title: 'Empire State Building o Top of the Rock: osservatorio panoramico', category: 'Biglietti salta-fila', durationHours: 1.5, price: 44, rating: 4.8, skipLine: true },
    { title: 'Statua della Libertà ed Ellis Island: traghetto + accesso', category: 'Tour guidati', durationHours: 4, price: 32, rating: 4.8, skipLine: true },
    { title: 'Tour gastronomico a piedi tra SoHo, Little Italy e Chinatown', category: 'Gastronomia', durationHours: 3, price: 68, rating: 4.9, skipLine: false },
    { title: 'Metropolitan Museum of Art (The Met): visita guidata', category: 'Musei & Cultura', durationHours: 2.5, price: 48, rating: 4.9, skipLine: true },
    { title: 'Central Park in bici elettrica o tour guidato', category: 'Natura & Avventura', durationHours: 2, price: 35, rating: 4.7, skipLine: false }
  ]
};

const IATA_TO_CITY_KEY = {
  FCO: 'ROM', CIA: 'ROM',
  LHR: 'LON', LGW: 'LON', STN: 'LON', LTN: 'LON',
  CDG: 'PAR', ORY: 'PAR', BVA: 'PAR',
  BCN: 'BCN',
  JFK: 'NYC', EWR: 'NYC'
};

export function searchActivitiesLocal({ cityCode, cityName }) {
  const key = IATA_TO_CITY_KEY[cityCode];
  const label = cityName || cityCode;
  const rawList = key && CURATED_ACTIVITIES[key]
    ? CURATED_ACTIVITIES[key]
    : [
        { title: `${label}: tour panoramico del centro storico a piedi`, category: 'Tour guidati', durationHours: 2.5, price: 22, rating: 4.8, skipLine: false },
        { title: `Museo principale di ${label}: biglietto ingresso prioritario`, category: 'Musei & Cultura', durationHours: 2.5, price: 28, rating: 4.7, skipLine: true },
        { title: `Street food & cucina locale di ${label}: tour con degustazione`, category: 'Gastronomia', durationHours: 3, price: 54, rating: 4.9, skipLine: false },
        { title: `Pass attrazioni ${label} 48h con trasporto incluso`, category: 'Biglietti salta-fila', durationHours: 4, price: 49, rating: 4.6, skipLine: true },
        { title: `Escursione naturalistica nei dintorni di ${label}`, category: 'Natura & Avventura', durationHours: 6, price: 72, rating: 4.8, skipLine: false },
        { title: `Crociera / tour serale panoramico a ${label}`, category: 'Tour guidati', durationHours: 2, price: 31, rating: 4.7, skipLine: false }
      ];

  return rawList.map((item, idx) => ({
    id: `act-${cityCode}-${idx}`,
    cityCode,
    cityName: label,
    providerName: key ? 'Selezione Curata' : 'Catalogo Destinazione',
    ...item
  }));
}

async function callRouteStackProxy(supabaseStatus, action, params) {
  const envCfg = (typeof window !== 'undefined' && window.__VOLORADAR_ENV__) || {};
  const url = (supabaseStatus?.url || envCfg.SUPABASE_URL || '').trim();
  const anonKey = (supabaseStatus?.anonKey || envCfg.SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return { items: null, reason: 'Configurazione Supabase mancante' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/functions/v1/routestack-proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`
      },
      body: JSON.stringify({ action, params }),
      signal: controller.signal
    });
    if (!res.ok) return { items: null, reason: `HTTP ${res.status}` };
    const data = await res.json();
    if (data?.ok && Array.isArray(data.items)) {
      return data.items.length > 0
        ? { items: data.items, reason: null }
        : { items: null, empty: true, reason: 'Nessun risultato disponibile' };
    }
    return { items: null, reason: data?.error || data?.reason || 'Nessun risultato disponibile' };
  } catch (err) {
    return { items: null, reason: err?.name === 'AbortError' ? 'Richiesta scaduta (60s)' : (err?.message || 'Errore di rete') };
  } finally {
    clearTimeout(timer);
  }
}

export async function searchFlightsWithFallback(params, supabaseStatus) {
  const { items, empty, reason } = await callRouteStackProxy(supabaseStatus, 'flights', params);
  if (items) return { items, isLive: true, failed: false, reason: null };
  // failed distingue un errore del servizio da una ricerca riuscita senza voli
  if (!empty) console.warn('Ricerca voli non riuscita:', reason);
  return { items: [], isLive: false, failed: !empty, reason };
}

export async function searchHotelsWithFallback(params, supabaseStatus) {
  const { items, reason } = await callRouteStackProxy(supabaseStatus, 'hotels', params);
  if (items) return { items, isLive: true, reason: null };
  return { items: [], isLive: false, reason };
}

export async function searchActivitiesWithFallback(params, supabaseStatus) {
  const { items, reason } = await callRouteStackProxy(supabaseStatus, 'activities', params);
  if (items) return { items, isLive: true, reason: null };
  return { items: searchActivitiesLocal(params), isLive: false, reason };
}
