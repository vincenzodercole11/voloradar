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
    { title: 'Colosseo, Foro Romano e Palatino: ingresso prioritario', category: 'Cultura', durationHours: 3, price: 34, rating: 4.9 },
    { title: 'Musei Vaticani e Cappella Sistina con guida', category: 'Cultura', durationHours: 3.5, price: 58, rating: 4.8 },
    { title: 'Tour gastronomico serale a Trastevere', category: 'Gastronomia', durationHours: 3, price: 69, rating: 4.9 },
    { title: 'Pantheon, Piazza Navona e Fontana di Trevi a piedi', category: 'Tour', durationHours: 2.5, price: 24, rating: 4.7 },
    { title: 'Galleria Borghese: biglietto prenotato + guida', category: 'Cultura', durationHours: 2, price: 42, rating: 4.8 },
    { title: "Escursione a Tivoli: Villa d'Este e Villa Adriana", category: 'Mare & Natura', durationHours: 7, price: 85, rating: 4.7 }
  ],
  LON: [
    { title: 'Torre di Londra e Gioielli della Corona', category: 'Cultura', durationHours: 3, price: 39, rating: 4.8 },
    { title: 'Crociera panoramica sul Tamigi da Westminster', category: 'Tour', durationHours: 1.5, price: 22, rating: 4.6 },
    { title: 'British Museum: visita guidata dei capolavori', category: 'Cultura', durationHours: 2.5, price: 29, rating: 4.9 },
    { title: 'Borough Market Food Tour con degustazioni', category: 'Gastronomia', durationHours: 3, price: 64, rating: 4.9 },
    { title: 'London Eye: ingresso prioritario panoramico', category: 'Tour', durationHours: 1, price: 46, rating: 4.7 },
    { title: 'Escursione a Stonehenge, Windsor e Bath', category: 'Mare & Natura', durationHours: 10, price: 98, rating: 4.8 }
  ],
  PAR: [
    { title: 'Museo del Louvre: ingresso a orario riservato', category: 'Cultura', durationHours: 3, price: 26, rating: 4.8 },
    { title: 'Torre Eiffel: salita in ascensore', category: 'Tour', durationHours: 2, price: 49, rating: 4.7 },
    { title: 'Crociera serale sulla Senna', category: 'Tour', durationHours: 1.5, price: 19, rating: 4.7 },
    { title: 'Degustazione vini, formaggi e boulangerie a Le Marais', category: 'Gastronomia', durationHours: 3, price: 74, rating: 4.9 },
    { title: 'Reggia di Versailles e Giardini', category: 'Cultura', durationHours: 5, price: 38, rating: 4.8 },
    { title: 'Montmartre e Sacré-Cœur: tour a piedi', category: 'Tour', durationHours: 2.5, price: 25, rating: 4.8 }
  ],
  BCN: [
    { title: 'Sagrada Família: ingresso prioritario', category: 'Cultura', durationHours: 2, price: 36, rating: 4.9 },
    { title: 'Park Güell: accesso monumentale', category: 'Mare & Natura', durationHours: 1.5, price: 18, rating: 4.7 },
    { title: 'Tapas & Mercato della Boqueria: tour gastronomico', category: 'Gastronomia', durationHours: 3, price: 59, rating: 4.9 },
    { title: 'Casa Batlló di Gaudí: visita immersiva', category: 'Cultura', durationHours: 1.5, price: 35, rating: 4.8 },
    { title: 'Escursione a Montserrat con cremagliera', category: 'Mare & Natura', durationHours: 6, price: 62, rating: 4.8 }
  ],
  NYC: [
    { title: 'Top of the Rock / Empire State: osservatorio', category: 'Tour', durationHours: 1.5, price: 44, rating: 4.8 },
    { title: 'Statua della Libertà ed Ellis Island in battello', category: 'Tour', durationHours: 4, price: 32, rating: 4.8 },
    { title: 'Food Tour tra SoHo, Little Italy e Chinatown', category: 'Gastronomia', durationHours: 3, price: 68, rating: 4.9 },
    { title: 'The Met (Metropolitan Museum): visita guidata', category: 'Cultura', durationHours: 2.5, price: 48, rating: 4.9 },
    { title: 'Central Park in e-bike con guida', category: 'Mare & Natura', durationHours: 2, price: 35, rating: 4.7 }
  ],
  TYO: [
    { title: 'Shibuya Sky & Tokyo Tower: vista panoramica', category: 'Tour', durationHours: 2, price: 28, rating: 4.9 },
    { title: 'teamLab Planets Tokyo: ingresso digitale immersivo', category: 'Cultura', durationHours: 2.5, price: 32, rating: 4.9 },
    { title: 'Mercato di Tsukiji e izakaya a Shinjuku: food tour', category: 'Gastronomia', durationHours: 3.5, price: 78, rating: 4.9 },
    { title: 'Asakusa, Tempio Senso-ji e Meiji Jingu con guida', category: 'Cultura', durationHours: 3, price: 39, rating: 4.8 },
    { title: 'Escursione giornaliera al Monte Fuji e Lago Kawaguchi', category: 'Mare & Natura', durationHours: 9, price: 92, rating: 4.8 }
  ]
};

const IATA_TO_CITY_KEY = {
  ROM: 'ROM', FCO: 'ROM', CIA: 'ROM',
  LON: 'LON', LHR: 'LON', LGW: 'LON', STN: 'LON', LTN: 'LON', LCY: 'LON',
  PAR: 'PAR', CDG: 'PAR', ORY: 'PAR', BVA: 'PAR',
  BCN: 'BCN',
  NYC: 'NYC', JFK: 'NYC', EWR: 'NYC', LGA: 'NYC',
  TYO: 'TYO', HND: 'TYO', NRT: 'TYO'
};

const ISLAND_CODES = new Set([
  'BOB', 'PPT', 'MOZ', 'HUH', 'RFP', 'RGI', 'TIH', 'FAV', 'MAU', 'NAN', 'RAR', 'NOU', 'IPC',
  'MLE', 'SEZ', 'PRI', 'MRU', 'RUN', 'ZNZ', 'NOS', 'DPS', 'HKT', 'USM', 'HNL', 'OGG',
  'SID', 'BVC', 'CUN', 'PUJ', 'LRM', 'MBJ', 'AUA', 'NAS', 'HAV',
  'JTR', 'JMK', 'HER', 'CHQ', 'RHO', 'CFU', 'ZTH', 'KGS', 'EFL', 'JSI',
  'PMI', 'IBZ', 'MAH', 'TFS', 'TFN', 'LPA', 'ACE', 'FUE', 'FNC', 'PDL',
  'CAG', 'OLB', 'AHO', 'LMP', 'PNL', 'MLA', 'SSH', 'RMF', 'HRG'
]);

const ISLAND_COUNTRIES = new Set([
  'PF', 'MV', 'SC', 'MU', 'FJ', 'CK', 'NC', 'CV', 'MT', 'CY', 'IS', 'CU', 'DO', 'JM', 'BS', 'BB', 'AW'
]);

function normalizeActivityCategory(cat = '') {
  const c = cat.toLowerCase();
  if (c.includes('gastro') || c.includes('food') || c.includes('cucina') || c.includes('wine')) return 'Gastronomia';
  if (c.includes('natura') || c.includes('mare') || c.includes('lagoon') || c.includes('beach') || c.includes('avventura')) return 'Mare & Natura';
  if (c.includes('muse') || c.includes('cultur') || c.includes('art')) return 'Cultura';
  return 'Tour';
}

export function searchActivitiesLocal({ cityCode, cityName, isoCountry = '' }) {
  const code = (cityCode || '').toUpperCase();
  const key = IATA_TO_CITY_KEY[code];
  const label = (cityName || code).replace(/\s*\([A-Z]{3}\)\s*/g, '').trim() || code;
  const isIsland = ISLAND_CODES.has(code) || ISLAND_COUNTRIES.has((isoCountry || '').toUpperCase());

  let rawList;
  if (key && CURATED_ACTIVITIES[key]) {
    rawList = CURATED_ACTIVITIES[key];
  } else if (isIsland) {
    rawList = [
      { title: `Tour in laguna e snorkeling guidato a ${label}`, category: 'Mare & Natura', durationHours: 4, price: 89, rating: 4.9 },
      { title: `Crociera in catamarano al tramonto lungo la costa di ${label}`, category: 'Mare & Natura', durationHours: 2.5, price: 74, rating: 4.9 },
      { title: `Esplorazione panoramica in 4x4 dei punti belvedere di ${label}`, category: 'Tour', durationHours: 3.5, price: 68, rating: 4.8 },
      { title: `Escursione in barca tra baie nascoste con pranzo locale`, category: 'Gastronomia', durationHours: 6, price: 112, rating: 4.9 },
      { title: `Kayak trasparente / paddle nelle acque cristalline di ${label}`, category: 'Mare & Natura', durationHours: 2, price: 45, rating: 4.7 },
      { title: `Cena tradizionale e cultura locale a ${label}`, category: 'Gastronomia', durationHours: 3, price: 79, rating: 4.8 }
    ];
  } else {
    rawList = [
      { title: `${label}: walking tour guidato del centro storico`, category: 'Tour', durationHours: 2.5, price: 24, rating: 4.8 },
      { title: `Museo e monumenti principali di ${label}: ingresso prioritario`, category: 'Cultura', durationHours: 2.5, price: 29, rating: 4.7 },
      { title: `Cucina tipica e mercati di ${label}: tour con degustazioni`, category: 'Gastronomia', durationHours: 3, price: 56, rating: 4.9 },
      { title: `Escursione panoramica nei dintorni naturali di ${label}`, category: 'Mare & Natura', durationHours: 5.5, price: 68, rating: 4.8 },
      { title: `Tour serale dei quartieri storici di ${label}`, category: 'Tour', durationHours: 2, price: 28, rating: 4.7 }
    ];
  }

  return rawList.map((item, idx) => ({
    id: `act-${code}-${idx}`,
    cityCode: code,
    cityName: label,
    ...item,
    category: normalizeActivityCategory(item.category)
  }));
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const NO_RAIL_ISLANDS = new Set([
  'CAG', 'OLB', 'AHO', 'LMP', 'PNL', 'MLA', 'PMI', 'IBZ', 'MAH',
  'TFS', 'TFN', 'LPA', 'ACE', 'FUE', 'FNC', 'PDL',
  'JTR', 'JMK', 'HER', 'CHQ', 'RHO', 'CFU', 'ZTH', 'KGS', 'EFL', 'JSI'
]);

export function searchGroundTransport({
  mode,
  originAirport,
  destAirport,
  returnDate = '',
  passengers = 1,
  children = 0
}) {
  if (!originAirport || !destAirport || !originAirport.lat || !destAirport.lat) {
    return { feasible: false, reason: 'Coordinate non disponibili per calcolare il tragitto terrestre.', items: [] };
  }

  const sameContinent =
    originAirport.continent &&
    destAirport.continent &&
    originAirport.continent === destAirport.continent;

  const isOceanIsland =
    ISLAND_COUNTRIES.has(originAirport.isoCountry) ||
    ISLAND_COUNTRIES.has(destAirport.isoCountry) ||
    ['BOB', 'PPT', 'MOZ', 'HNL', 'OGG', 'MLE', 'SEZ', 'MRU', 'DPS'].includes(originAirport.iata) ||
    ['BOB', 'PPT', 'MOZ', 'HNL', 'OGG', 'MLE', 'SEZ', 'MRU', 'DPS'].includes(destAirport.iata);

  if (!sameContinent || isOceanIsland) {
    return {
      feasible: false,
      reason: `Tratta oltre mare/intercontinentale (${originAirport.city} → ${destAirport.city}): seleziona Aereo.`,
      items: []
    };
  }

  const airKm = haversineKm(originAirport.lat, originAirport.lon, destAirport.lat, destAirport.lon);
  const isRound = Boolean(returnDate);
  const mult = isRound ? 2 : 1;
  const origCity = originAirport.city.split('/')[0].trim();
  const destCity = destAirport.city.split('/')[0].trim();

  if (mode === 'train') {
    if (NO_RAIL_ISLANDS.has(originAirport.iata) || NO_RAIL_ISLANDS.has(destAirport.iata) || airKm > 1700) {
      return {
        feasible: false,
        reason: `Collegamento ferroviario diretto non disponibile tra ${origCity} e ${destCity}.`,
        items: []
      };
    }

    const railKm = Math.max(45, Math.round(airKm * 1.22));
    const hsMins = Math.max(40, Math.round((railKm / 155) * 60 + 20));
    const icMins = Math.max(55, Math.round((railKm / 98) * 60 + 30));
    const paxEq = Math.max(1, Number(passengers)) + Math.max(0, Number(children)) * 0.55;
    const hsPrice = Math.round(Math.max(19, railKm * 0.13) * paxEq * mult);
    const icPrice = Math.round(Math.max(12, railKm * 0.085) * paxEq * mult);
    const isDomesticIt = originAirport.isoCountry === 'IT' && destAirport.isoCountry === 'IT';
    const bookingUrl = isDomesticIt
      ? 'https://www.lefrecce.it/'
      : `https://www.thetrainline.com/it`;

    return {
      feasible: true,
      reason: null,
      items: [
        {
          id: `train-hs-${originAirport.iata}-${destAirport.iata}`,
          transportType: 'train',
          airlineCode: 'AV',
          airlineName: isDomesticIt ? 'Alta Velocità (Frecciarossa / Italo)' : 'Treno Alta Velocità Europeo',
          flightNumber: `${railKm} km · ${isRound ? 'A/R' : 'Solo andata'}`,
          price: hsPrice,
          bookingUrl,
          outbound: {
            origin: origCity,
            destination: destCity,
            departureTime: '08:30',
            arrivalTime: formatClockPlus(8 * 60 + 30, hsMins),
            durationMinutes: hsMins,
            stops: airKm > 650 ? 1 : 0,
            layovers: []
          },
          inbound: isRound
            ? {
                origin: destCity,
                destination: origCity,
                departureTime: '17:30',
                arrivalTime: formatClockPlus(17 * 60 + 30, hsMins),
                durationMinutes: hsMins,
                stops: airKm > 650 ? 1 : 0,
                layovers: []
              }
            : null
        },
        {
          id: `train-ic-${originAirport.iata}-${destAirport.iata}`,
          transportType: 'train',
          airlineCode: 'IC',
          airlineName: isDomesticIt ? 'Intercity / Regionale Veloce' : 'Intercity Ferroviario',
          flightNumber: `${railKm} km · Tariffa economy`,
          price: icPrice,
          bookingUrl,
          outbound: {
            origin: origCity,
            destination: destCity,
            departureTime: '09:45',
            arrivalTime: formatClockPlus(9 * 60 + 45, icMins),
            durationMinutes: icMins,
            stops: 1,
            layovers: []
          },
          inbound: isRound
            ? {
                origin: destCity,
                destination: origCity,
                departureTime: '16:15',
                arrivalTime: formatClockPlus(16 * 60 + 15, icMins),
                durationMinutes: icMins,
                stops: 1,
                layovers: []
              }
            : null
        }
      ]
    };
  }

  // Auto
  if (NO_RAIL_ISLANDS.has(originAirport.iata) || NO_RAIL_ISLANDS.has(destAirport.iata) || airKm > 2400) {
    return {
      feasible: false,
      reason: `Tratta non percorribile interamente in auto senza traghetto/volo (${origCity} → ${destCity}).`,
      items: []
    };
  }

  const roadKm = Math.max(35, Math.round(airKm * 1.26));
  const driveMins = Math.max(35, Math.round((roadKm / 96) * 60 + 15));
  const carsNeeded = Math.max(1, Math.ceil((Number(passengers) + Number(children)) / 5));
  // Stima carburante (~0.13€/km) + pedaggi (~0.07€/km)
  const highwayCost = Math.round(roadKm * 0.2 * mult * carsNeeded);
  const scenicCost = Math.round(roadKm * 0.13 * mult * carsNeeded);
  const scenicMins = Math.round(driveMins * 1.25);
  const mapsUrl = `https://www.google.com/maps/dir/${encodeURIComponent(origCity)}/${encodeURIComponent(destCity)}`;

  return {
    feasible: true,
    reason: null,
    items: [
      {
        id: `car-fast-${originAirport.iata}-${destAirport.iata}`,
        transportType: 'car',
        airlineCode: 'AUTO',
        airlineName: 'Auto · Percorso rapido autostradale',
        flightNumber: `${roadKm * mult} km totali · Carburante + pedaggi (${carsNeeded} auto)`,
        price: highwayCost,
        bookingUrl: mapsUrl,
        outbound: {
          origin: origCity,
          destination: destCity,
          departureTime: 'Partenza libera',
          arrivalTime: `~${Math.floor(driveMins / 60)}h ${String(driveMins % 60).padStart(2, '0')}m`,
          durationMinutes: driveMins,
          stops: 0,
          layovers: []
        },
        inbound: null
      },
      {
        id: `car-noped-${originAirport.iata}-${destAirport.iata}`,
        transportType: 'car',
        airlineCode: 'SS',
        airlineName: 'Auto · Percorso senza pedaggi',
        flightNumber: `${roadKm * mult} km totali · Solo carburante stimato`,
        price: scenicCost,
        bookingUrl: mapsUrl,
        outbound: {
          origin: origCity,
          destination: destCity,
          departureTime: 'Partenza libera',
          arrivalTime: `~${Math.floor(scenicMins / 60)}h ${String(scenicMins % 60).padStart(2, '0')}m`,
          durationMinutes: scenicMins,
          stops: 0,
          layovers: []
        },
        inbound: null
      }
    ]
  };
}

function formatClockPlus(startMins, deltaMins) {
  const total = (startMins + deltaMins) % (24 * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

async function callRouteStackProxy(supabaseStatus, action, params) {
  const envCfg = (typeof window !== 'undefined' && window.__VOLORADAR_ENV__) || {};
  const url = (supabaseStatus?.url || envCfg.SUPABASE_URL || '').trim();
  const anonKey = (supabaseStatus?.anonKey || envCfg.SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return { items: null, reason: 'Configurazione cloud mancante' };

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
    if (data?.ok && Array.isArray(data.items) && data.items.length > 0) {
      return { items: data.items, reason: null };
    }
    return { items: null, reason: data?.error || data?.reason || 'Nessun risultato disponibile' };
  } catch (err) {
    return { items: null, reason: err?.name === 'AbortError' ? 'Richiesta scaduta (60s)' : (err?.message || 'Errore di rete') };
  } finally {
    clearTimeout(timer);
  }
}

export async function searchFlightsWithFallback(params, supabaseStatus) {
  const { items, reason } = await callRouteStackProxy(supabaseStatus, 'flights', params);
  if (items) return { items, isLive: true, reason: null };
  return { items: [], isLive: false, reason };
}

export async function searchHotelsWithFallback(params, supabaseStatus) {
  const { items, reason } = await callRouteStackProxy(supabaseStatus, 'hotels', params);
  if (items) return { items, isLive: true, reason: null };
  return { items: [], isLive: false, reason };
}

export async function searchActivitiesWithFallback(params, supabaseStatus) {
  const { items, reason } = await callRouteStackProxy(supabaseStatus, 'activities', params);
  if (items && items.length > 0) {
    return {
      items: items.map((a) => ({ ...a, category: normalizeActivityCategory(a.category) })),
      isLive: true,
      reason: null
    };
  }
  return { items: searchActivitiesLocal(params), isLive: false, reason };
}
