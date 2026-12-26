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
  W6: 'Wizz Air',
  LX: 'SWISS',
  OS: 'Austrian Airlines',
  TK: 'Turkish Airlines',
  EK: 'Emirates',
  QR: 'Qatar Airways',
  TP: 'TAP Air Portugal',
  EI: 'Aer Lingus',
  SK: 'SAS',
  DY: 'Norwegian',
  AA: 'American Airlines',
  DL: 'Delta Air Lines',
  UA: 'United Airlines'
};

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

function parseIsoDurationMinutes(iso) {
  if (!iso || typeof iso !== 'string') return 120;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  if (!match) return 120;
  return (Number(match[1] || 0) * 60) + Number(match[2] || 0);
}

function formatTimeHHMM(isoDateTime) {
  if (!isoDateTime) return '00:00';
  const timePart = isoDateTime.split('T')[1] || '';
  return timePart.slice(0, 5) || '00:00';
}

function isNextDay(depIso, arrIso) {
  if (!depIso || !arrIso) return false;
  return depIso.slice(0, 10) !== arrIso.slice(0, 10);
}

function getProviderStatus(env) {
  return [
    {
      id: 'amadeus',
      name: 'Amadeus Self-Service',
      configured: Boolean(env.AMADEUS_CLIENT_ID && env.AMADEUS_CLIENT_SECRET)
    },
    {
      id: 'duffel',
      name: 'Duffel API',
      configured: Boolean(env.DUFFEL_API_TOKEN)
    },
    {
      id: 'serpapi',
      name: 'SerpApi (Google Flights)',
      configured: Boolean(env.SERPAPI_KEY)
    }
  ];
}

async function fetchAmadeusFlights(params, env) {
  const baseUrl =
    env.AMADEUS_ENV === 'production'
      ? 'https://api.amadeus.com'
      : 'https://test.api.amadeus.com';

  const tokenRes = await fetch(`${baseUrl}/v1/security/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: env.AMADEUS_CLIENT_ID,
      client_secret: env.AMADEUS_CLIENT_SECRET
    })
  });

  if (!tokenRes.ok) {
    throw new Error(`Amadeus auth HTTP ${tokenRes.status}`);
  }
  const tokenData = await tokenRes.json();

  const query = new URLSearchParams({
    originLocationCode: params.origin,
    destinationLocationCode: params.destination,
    departureDate: params.departureDate,
    adults: String(params.passengers),
    travelClass: params.cabin,
    currencyCode: 'EUR',
    max: '20'
  });
  if (params.children > 0) {
    query.set('children', String(params.children));
  }
  if (params.returnDate) {
    query.set('returnDate', params.returnDate);
  }

  const offersRes = await fetch(`${baseUrl}/v2/shopping/flight-offers?${query.toString()}`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` }
  });

  if (!offersRes.ok) {
    throw new Error(`Amadeus offers HTTP ${offersRes.status}`);
  }

  const payload = await offersRes.json();
  const carriers = payload.dictionaries?.carriers || {};

  return (payload.data || []).map((offer) => {
    const outItin = offer.itineraries[0];
    const inItin = offer.itineraries[1];
    const firstSeg = outItin.segments[0];
    const airlineCode = firstSeg.carrierCode;

    const mapItin = (itin) => {
      const segs = itin.segments;
      const first = segs[0];
      const last = segs[segs.length - 1];
      const layovers = segs.slice(0, -1).map((s) => s.arrival.iataCode);
      return {
        origin: first.departure.iataCode,
        destination: last.arrival.iataCode,
        departureTime: formatTimeHHMM(first.departure.at),
        arrivalTime: formatTimeHHMM(last.arrival.at),
        nextDay: isNextDay(first.departure.at, last.arrival.at),
        durationMinutes: parseIsoDurationMinutes(itin.duration),
        stops: Math.max(0, segs.length - 1),
        layovers
      };
    };

    return {
      id: `amadeus-${offer.id}`,
      providerName: 'Amadeus Live',
      isDemo: false,
      airlineCode,
      airlineName: carriers[airlineCode] || AIRLINE_NAMES[airlineCode] || airlineCode,
      flightNumber: `${airlineCode} ${firstSeg.number}`,
      price: Number(offer.price?.total || 0),
      cabinLabel: params.cabin,
      outbound: mapItin(outItin),
      inbound: inItin ? mapItin(inItin) : null
    };
  });
}

async function fetchDuffelFlights(params, env) {
  const slices = [
    {
      origin: params.origin,
      destination: params.destination,
      departure_date: params.departureDate
    }
  ];
  if (params.returnDate) {
    slices.push({
      origin: params.destination,
      destination: params.origin,
      departure_date: params.returnDate
    });
  }

  const passengers = [
    ...Array.from({ length: params.passengers }, () => ({ type: 'adult' })),
    ...Array.from({ length: params.children }, () => ({ type: 'child', age: 8 }))
  ];
  const cabinMap = {
    ECONOMY: 'economy',
    PREMIUM_ECONOMY: 'premium_economy',
    BUSINESS: 'business',
    FIRST: 'first'
  };

  const res = await fetch('https://api.duffel.com/air/offer_requests?return_offers=true', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.DUFFEL_API_TOKEN}`,
      'Duffel-Version': 'v2',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      data: {
        slices,
        passengers,
        cabin_class: cabinMap[params.cabin] || 'economy'
      }
    })
  });

  if (!res.ok) {
    throw new Error(`Duffel HTTP ${res.status}`);
  }

  const payload = await res.json();
  const offers = (payload.data?.offers || []).slice(0, 20);

  return offers.map((offer) => {
    const mapSlice = (slice) => {
      const segs = slice.segments;
      const first = segs[0];
      const last = segs[segs.length - 1];
      const layovers = segs.slice(0, -1).map((s) => s.destination.iata_code);
      return {
        origin: first.origin.iata_code,
        destination: last.destination.iata_code,
        departureTime: formatTimeHHMM(first.departing_at),
        arrivalTime: formatTimeHHMM(last.arriving_at),
        nextDay: isNextDay(first.departing_at, last.arriving_at),
        durationMinutes: parseIsoDurationMinutes(slice.duration),
        stops: Math.max(0, segs.length - 1),
        layovers
      };
    };

    const firstSeg = offer.slices[0].segments[0];
    const airlineCode = offer.owner?.iata_code || firstSeg.marketing_carrier?.iata_code || 'XX';

    return {
      id: `duffel-${offer.id}`,
      providerName: 'Duffel Live',
      isDemo: false,
      airlineCode,
      airlineName: offer.owner?.name || AIRLINE_NAMES[airlineCode] || airlineCode,
      flightNumber: `${airlineCode} ${firstSeg.marketing_carrier_flight_number || ''}`.trim(),
      price: Number(offer.total_amount || 0),
      cabinLabel: params.cabin,
      outbound: mapSlice(offer.slices[0]),
      inbound: offer.slices[1] ? mapSlice(offer.slices[1]) : null
    };
  });
}

async function fetchSerpApiFlights(params, env) {
  const query = new URLSearchParams({
    engine: 'google_flights',
    departure_id: params.origin,
    arrival_id: params.destination,
    outbound_date: params.departureDate,
    currency: 'EUR',
    hl: 'it',
    adults: String(params.passengers),
    type: params.returnDate ? '1' : '2',
    api_key: env.SERPAPI_KEY
  });
  if (params.children > 0) {
    query.set('children', String(params.children));
  }
  if (params.returnDate) {
    query.set('return_date', params.returnDate);
  }

  const res = await fetch(`https://serpapi.com/search.json?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`SerpApi HTTP ${res.status}`);
  }
  const payload = await res.json();
  const combined = [...(payload.best_flights || []), ...(payload.other_flights || [])].slice(0, 15);

  return combined.map((entry, idx) => {
    const segs = entry.flights || [];
    const first = segs[0] || {};
    const last = segs[segs.length - 1] || first;
    const flightNum = first.flight_number || 'GF 100';
    const airlineCode = flightNum.split(' ')[0] || 'GF';

    return {
      id: `serpapi-${idx}`,
      providerName: 'Google Flights (SerpApi)',
      isDemo: false,
      airlineCode,
      airlineName: first.airline || AIRLINE_NAMES[airlineCode] || airlineCode,
      flightNumber: flightNum,
      price: Number(entry.price || 0),
      cabinLabel: params.cabin,
      outbound: {
        origin: first.departure_airport?.id || params.origin,
        destination: last.arrival_airport?.id || params.destination,
        departureTime: (first.departure_airport?.time || '09:00').slice(-5),
        arrivalTime: (last.arrival_airport?.time || '11:30').slice(-5),
        nextDay: false,
        durationMinutes: Number(entry.total_duration || 140),
        stops: Math.max(0, segs.length - 1),
        layovers: (entry.layovers || []).map((l) => l.id).filter(Boolean)
      },
      inbound: null
    };
  });
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function generateDemoFlights(params) {
  const seed = hashSeed(`${params.origin}-${params.destination}-${params.departureDate}-${params.cabin}`);
  const carriers = [
    { code: 'AZ', name: 'ITA Airways', base: 118 },
    { code: 'FR', name: 'Ryanair', base: 54 },
    { code: 'U2', name: 'easyJet', base: 68 },
    { code: 'LH', name: 'Lufthansa', base: 145 },
    { code: 'BA', name: 'British Airways', base: 132 },
    { code: 'AF', name: 'Air France', base: 129 },
    { code: 'VY', name: 'Vueling', base: 79 },
    { code: 'KL', name: 'KLM', base: 138 }
  ];

  const cabinMultiplier =
    params.cabin === 'FIRST'
      ? 4.2
      : params.cabin === 'BUSINESS'
      ? 2.6
      : params.cabin === 'PREMIUM_ECONOMY'
      ? 1.55
      : 1;

  const rtMultiplier = params.returnDate ? 1.82 : 1;
  const layoverHubs = ['FRA', 'MUC', 'CDG', 'AMS', 'ZRH', 'MAD'];

  return carriers.map((c, idx) => {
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
    const passengerFactor = params.passengers + (params.children * 0.75);
    const price = Math.max(
      29,
      Math.round((c.base + priceJitter) * cabinMultiplier * rtMultiplier * passengerFactor)
    );

    const outbound = {
      origin: params.origin,
      destination: params.destination,
      departureTime: depStr,
      arrivalTime: arrStr,
      nextDay: arrTotalMins >= 24 * 60,
      durationMinutes: baseDur,
      stops: isStop ? 1 : 0,
      layovers: isStop && hub !== params.origin && hub !== params.destination ? [hub] : []
    };

    let inbound = null;
    if (params.returnDate) {
      const retHour = 8 + ((seed + idx * 5) % 14);
      const retMin = ((seed + idx * 20) % 4) * 15;
      const retDur = baseDur + 10;
      const retArrMins = retHour * 60 + retMin + retDur;
      inbound = {
        origin: params.destination,
        destination: params.origin,
        departureTime: `${String(retHour).padStart(2, '0')}:${String(retMin).padStart(2, '0')}`,
        arrivalTime: `${String(Math.floor(retArrMins / 60) % 24).padStart(2, '0')}:${String(retArrMins % 60).padStart(2, '0')}`,
        nextDay: retArrMins >= 24 * 60,
        durationMinutes: retDur,
        stops: isStop ? 1 : 0,
        layovers: outbound.layovers
      };
    }

    return {
      id: `demo-${c.code}-${idx}`,
      providerName: 'Dati Demo',
      isDemo: true,
      airlineCode: c.code,
      airlineName: c.name,
      flightNumber: `${c.code} ${100 + ((seed + idx * 37) % 899)}`,
      price,
      cabinLabel: params.cabin,
      outbound,
      inbound
    };
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  if (url.searchParams.get('status') === '1') {
    return jsonResponse({
      ok: true,
      providers: getProviderStatus(env)
    });
  }

  const origin = (url.searchParams.get('origin') || '').toUpperCase().trim();
  const destination = (url.searchParams.get('destination') || '').toUpperCase().trim();
  const departureDate = (url.searchParams.get('departureDate') || '').trim();
  const returnDate = (url.searchParams.get('returnDate') || '').trim();
  const passengers = Math.min(9, Math.max(1, Number(url.searchParams.get('passengers') || 1)));
  const children = Math.min(6, Math.max(0, Number(url.searchParams.get('children') || 0)));
  const cabin = (url.searchParams.get('cabin') || 'ECONOMY').toUpperCase().trim();

  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) {
    return jsonResponse({ error: 'Codici aeroporto IATA non validi (es. FCO, LHR).' }, 400);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(departureDate)) {
    return jsonResponse({ error: 'Data di partenza non valida.' }, 400);
  }
  if (returnDate && !/^\d{4}-\d{2}-\d{2}$/.test(returnDate)) {
    return jsonResponse({ error: 'Data di ritorno non valida.' }, 400);
  }

  const params = { origin, destination, departureDate, returnDate, passengers, children, cabin };
  const tasks = [];

  if (env.AMADEUS_CLIENT_ID && env.AMADEUS_CLIENT_SECRET) {
    tasks.push(fetchAmadeusFlights(params, env));
  }
  if (env.DUFFEL_API_TOKEN) {
    tasks.push(fetchDuffelFlights(params, env));
  }
  if (env.SERPAPI_KEY) {
    tasks.push(fetchSerpApiFlights(params, env));
  }

  let flights = [];
  const errors = [];

  if (tasks.length > 0) {
    const settled = await Promise.allSettled(tasks);
    for (const res of settled) {
      if (res.status === 'fulfilled' && Array.isArray(res.value)) {
        flights.push(...res.value);
      } else if (res.status === 'rejected') {
        errors.push(res.reason?.message || 'Errore provider');
      }
    }
  }

  const demoMode = flights.length === 0;
  if (demoMode) {
    flights = generateDemoFlights(params);
  }

  flights.sort((a, b) => a.price - b.price);

  return jsonResponse({
    ok: true,
    demoMode,
    count: flights.length,
    providers: getProviderStatus(env),
    errors,
    flights
  });
}
