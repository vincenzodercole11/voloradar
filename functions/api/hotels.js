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

async function fetchAmadeusHotels(params, env) {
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
  if (!tokenRes.ok) throw new Error(`Amadeus auth HTTP ${tokenRes.status}`);
  const { access_token } = await tokenRes.json();

  const listRes = await fetch(
    `${baseUrl}/v1/reference-data/locations/hotels/by-city?cityCode=${encodeURIComponent(params.cityCode)}&radius=8&radiusUnit=KM&hotelSource=ALL`,
    { headers: { Authorization: `Bearer ${access_token}` } }
  );
  if (!listRes.ok) throw new Error(`Amadeus hotel list HTTP ${listRes.status}`);
  const listData = await listRes.json();
  const hotelIds = (listData.data || []).slice(0, 12).map((h) => h.hotelId).filter(Boolean);
  if (!hotelIds.length) return [];

  const offersQuery = new URLSearchParams({
    hotelIds: hotelIds.join(','),
    adults: String(params.guests),
    checkInDate: params.checkIn,
    checkOutDate: params.checkOut,
    currency: 'EUR',
    bestRateOnly: 'true'
  });

  const offersRes = await fetch(`${baseUrl}/v3/shopping/hotel-offers?${offersQuery.toString()}`, {
    headers: { Authorization: `Bearer ${access_token}` }
  });
  if (!offersRes.ok) throw new Error(`Amadeus hotel offers HTTP ${offersRes.status}`);
  const offersData = await offersRes.json();

  const nights = diffNights(params.checkIn, params.checkOut);
  return (offersData.data || []).map((entry, idx) => {
    const offer = entry.offers?.[0] || {};
    const total = Number(offer.price?.total || 0);
    const perNight = Math.round(total / nights);
    return {
      id: `amadeus-hotel-${entry.hotel?.hotelId || idx}`,
      providerName: 'Amadeus Live',
      isDemo: false,
      name: entry.hotel?.name || 'Hotel Partner',
      area: params.cityName || params.cityCode,
      stars: Number(entry.hotel?.rating || 4),
      rating: 8.6,
      reviewsCount: 320 + idx * 45,
      pricePerNight: perNight || Math.round(120 + idx * 18),
      totalPrice: total || (120 + idx * 18) * nights,
      nights,
      breakfastIncluded: Boolean(offer.boardType && offer.boardType !== 'ROOM_ONLY'),
      freeCancellation: offer.policies?.cancellation?.type !== 'NON_REFUNDABLE',
      distanceKm: Number((0.6 + idx * 0.4).toFixed(1)),
      amenities: ['Wi-Fi gratuito', 'Aria condizionata', 'Reception 24h']
    };
  });
}

function generateDemoHotels(params) {
  const nights = diffNights(params.checkIn, params.checkOut);
  const seed = hashSeed(`${params.cityCode}-${params.checkIn}-${params.checkOut}`);
  const cityLabel = params.cityName || params.cityCode;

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

  return templates.map((t, idx) => {
    const jitter = ((seed + idx * 13) % 28) - 10;
    const childFactor = 1 + (params.children || 0) * 0.12;
    const pricePerNight = Math.max(42, Math.round((t.base + jitter) * (1 + (params.rooms - 1) * 0.85) * childFactor));
    const totalPrice = pricePerNight * nights;
    const suffix = suffixes[(seed + idx) % suffixes.length];

    return {
      id: `demo-hotel-${params.cityCode}-${idx}`,
      providerName: 'Dati Demo',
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
      amenities: [
        amenityPool[0],
        t.breakfast ? amenityPool[1] : amenityPool[5],
        amenityPool[2 + (idx % 3)]
      ]
    };
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const cityCode = (url.searchParams.get('cityCode') || '').toUpperCase().trim();
  const cityName = (url.searchParams.get('cityName') || cityCode).trim();
  const checkIn = (url.searchParams.get('checkIn') || '').trim();
  const checkOut = (url.searchParams.get('checkOut') || '').trim();
  const guests = Math.min(8, Math.max(1, Number(url.searchParams.get('guests') || 2)));
  const children = Math.min(6, Math.max(0, Number(url.searchParams.get('children') || 0)));
  const rooms = Math.min(4, Math.max(1, Number(url.searchParams.get('rooms') || 1)));

  if (!/^[A-Z]{3}$/.test(cityCode)) {
    return jsonResponse({ error: 'Codice città IATA non valido (es. FCO, LHR).' }, 400);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) {
    return jsonResponse({ error: 'Date check-in / check-out non valide.' }, 400);
  }

  const params = { cityCode, cityName, checkIn, checkOut, guests, children, rooms };
  let hotels = [];
  const errors = [];

  if (env.AMADEUS_CLIENT_ID && env.AMADEUS_CLIENT_SECRET) {
    try {
      hotels = await fetchAmadeusHotels(params, env);
    } catch (err) {
      errors.push(err.message);
    }
  }

  const demoMode = hotels.length === 0;
  if (demoMode) {
    hotels = generateDemoHotels(params);
  }

  hotels.sort((a, b) => a.totalPrice - b.totalPrice);

  return jsonResponse({
    ok: true,
    demoMode,
    count: hotels.length,
    errors,
    hotels
  });
}
