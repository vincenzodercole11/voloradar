function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    }
  });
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
  FCO: 'ROM',
  CIA: 'ROM',
  LHR: 'LON',
  LGW: 'LON',
  STN: 'LON',
  LTN: 'LON',
  CDG: 'PAR',
  ORY: 'PAR',
  BVA: 'PAR',
  BCN: 'BCN',
  JFK: 'NYC',
  EWR: 'NYC'
};

function buildGenericActivities(cityName, cityCode) {
  const label = cityName || cityCode;
  return [
    { title: `${label}: tour panoramico del centro storico a piedi`, category: 'Tour guidati', durationHours: 2.5, price: 22, rating: 4.8, skipLine: false },
    { title: `Museo principale di ${label}: biglietto ingresso prioritario`, category: 'Musei & Cultura', durationHours: 2.5, price: 28, rating: 4.7, skipLine: true },
    { title: `Street food & cucina locale di ${label}: tour con degustazione`, category: 'Gastronomia', durationHours: 3, price: 54, rating: 4.9, skipLine: false },
    { title: `Pass attrazioni ${label} 48h con trasporto incluso`, category: 'Biglietti salta-fila', durationHours: 4, price: 49, rating: 4.6, skipLine: true },
    { title: `Escursione naturalistica nei dintorni di ${label}`, category: 'Natura & Avventura', durationHours: 6, price: 72, rating: 4.8, skipLine: false },
    { title: `Crociera / tour serale panoramico a ${label}`, category: 'Tour guidati', durationHours: 2, price: 31, rating: 4.7, skipLine: false }
  ];
}

export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);

  const cityCode = (url.searchParams.get('cityCode') || '').toUpperCase().trim();
  const cityName = (url.searchParams.get('cityName') || cityCode).trim();

  if (!/^[A-Z]{3}$/.test(cityCode)) {
    return jsonResponse({ error: 'Codice città IATA non valido.' }, 400);
  }

  const key = IATA_TO_CITY_KEY[cityCode];
  const rawList = key && CURATED_ACTIVITIES[key]
    ? CURATED_ACTIVITIES[key]
    : buildGenericActivities(cityName, cityCode);

  const activities = rawList.map((item, idx) => ({
    id: `act-${cityCode}-${idx}`,
    cityCode,
    cityName,
    providerName: key ? 'Selezione Curata' : 'Catalogo Destinazione',
    isDemo: true,
    ...item
  }));

  return jsonResponse({
    ok: true,
    count: activities.length,
    activities
  });
}
