import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ROUTESTACK_BASE = Deno.env.get("ROUTESTACK_BASE_URL") || "https://mcp.routestack.ai";
// Prices arrive in US dollars. The rate is the European Central Bank's daily reference rate;
// if it cannot be read, the last known one (or this default) is used.
let USD_TO_EUR = 0.92;
let rateAtMs = 0;
let rateDay = "";
async function refreshRate() {
  if (Date.now() - rateAtMs < 6 * 60 * 60 * 1000) return;
  rateAtMs = Date.now();
  try {
    const res = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", { signal: AbortSignal.timeout(4000) });
    const xml = await res.text();
    const usdPerEur = Number(xml.match(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/)?.[1]);
    if (res.ok && usdPerEur > 0.5 && usdPerEur < 2) {
      USD_TO_EUR = 1 / usdPerEur;
      rateDay = xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1] || "";
    }
  } catch (err) {
    console.warn("exchange rate not updated:", err instanceof Error ? err.message : err);
  }
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

let cachedToken: { token: string; expiresAtMs: number } | null = null;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function computeHmacBase64Url(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toBase64Url(new Uint8Array(sig));
}

async function getPartnerToken(apiKey: string, apiSecret: string): Promise<string> {
  const nowMs = Date.now();
  if (cachedToken && cachedToken.expiresAtMs > nowMs + 60_000) {
    return cachedToken.token;
  }

  const timestamp = Math.floor(nowMs / 1000);
  const nonce = crypto.randomUUID();
  const hmac = await computeHmacBase64Url(apiSecret, `${apiKey}:${timestamp}:${nonce}`);

  const res = await fetch(`${ROUTESTACK_BASE}/mcp/auth/partner-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ apiKey, timestamp, nonce, hmac }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.token) {
    throw new Error(data?.message || `RouteStack auth failed (${res.status})`);
  }

  cachedToken = {
    token: data.token,
    expiresAtMs: nowMs + 20 * 60 * 60 * 1000,
  };
  return data.token;
}

async function rsPost(path: string, token: string, body: unknown, currency = "USD") {
  const res = await fetch(`${ROUTESTACK_BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      currency,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || `RouteStack ${path} failed (${res.status})`);
  }
  // Failures also arrive as HTTP 200 with success: false; only "no data" is a real empty result
  if (json?.success === false && !/^no .*found/i.test(String(json.message || ""))) {
    throw new Error(json.message || `RouteStack ${path} failed (${json.code})`);
  }
  return json;
}

// The flight search normally answers in 15-60 s, or gives up with an error after a while.
// If a request is slow or fails, start another one and use whichever succeeds first.
// The app waits 90 s, so no request starts after the first 45 s.
function withBackup<T>(run: () => Promise<T>, delayMs: number): Promise<T> {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    let started = 0;
    let pending = 0;
    let done = false;
    const attempt = () => {
      if (done) return;
      const n = ++started;
      pending++;
      run().then((value) => {
        done = true;
        clearTimeout(timer);
        resolve(value);
      }, (err) => {
        pending--;
        const ms = Date.now() - t0;
        console.warn(`flight search ${n} failed after ${ms} ms:`, err?.message);
        if (started < 3 && ms < 45_000) {
          clearTimeout(timer);
          pending++;
          setTimeout(() => { pending--; attempt(); }, 1500);
        } else if (!pending && !done) {
          done = true;
          reject(err);
        }
      });
    };
    const timer = setTimeout(attempt, delayMs);
    attempt();
  });
}

function mapCabin(cabin: string): string {
  switch (String(cabin || "ECONOMY").toUpperCase()) {
    case "FIRST":
      return "First";
    case "BUSINESS":
      return "Business";
    case "PREMIUM_ECONOMY":
      return "PremiumEconomy";
    default:
      return "Economy";
  }
}

function parseMinutes(dur: unknown, dep?: string, arr?: string): number {
  if (typeof dur === "number" && Number.isFinite(dur) && dur > 0) return Math.round(dur);
  if (typeof dur === "string") {
    const m = dur.match(/(\d+)\s*h\s*(\d+)?/i);
    if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
  }
  if (dep && arr) {
    const d1 = new Date(dep).getTime();
    const d2 = new Date(arr).getTime();
    if (Number.isFinite(d1) && Number.isFinite(d2) && d2 > d1) {
      return Math.round((d2 - d1) / 60000);
    }
  }
  return 0;
}

function formatTime(val: unknown): string {
  const s = String(val || "");
  const iso = s.match(/T(\d{2}:\d{2})/);
  if (iso) return iso[1];
  const hm = s.match(/(\d{2}:\d{2})/);
  return hm ? hm[1] : "--:--";
}

function normalizeFlightLeg(segs: any[], fallbackOrigin: string, fallbackDest: string) {
  const list = Array.isArray(segs) && segs.length > 0 ? segs : [{}];
  const first = list[0] || {};
  const last = list[list.length - 1] || first;
  const depRaw = first.departureTime || first.departureDateTime || first.departTime || "";
  const arrRaw = last.arrivalTime || last.arrivalDateTime || last.arriveTime || "";
  const segDep = (s: any) => String(s.departureTime || s.departureDateTime || s.departTime || "");
  const segArr = (s: any) => String(s.arrivalTime || s.arrivalDateTime || s.arriveTime || "");
  // Flight time plus time spent at layovers (both ends of a layover share the same local timezone)
  const totalDur = list.reduce((acc, s, i) => {
    const flying = parseMinutes(s.triptime ?? s.duration ?? s.journeyDuration, segDep(s), segArr(s));
    const waitMs = i > 0 ? new Date(segDep(s)).getTime() - new Date(segArr(list[i - 1])).getTime() : 0;
    return acc + flying + (waitMs > 0 ? Math.round(waitMs / 60000) : 0);
  }, 0);
  const isoDay = (v: unknown) => String(v).match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
  const depDay = isoDay(depRaw);
  const arrDay = isoDay(arrRaw);
  const layovers = list.length > 1
    ? list.slice(0, -1).map((s) => s.arrival || s.arrivalAirport || s.destination).filter(Boolean)
    : [];

  return {
    origin: first.departure || first.departureAirport || first.origin || fallbackOrigin,
    destination: last.arrival || last.arrivalAirport || last.destination || fallbackDest,
    departureTime: formatTime(depRaw),
    arrivalTime: formatTime(arrRaw),
    departureDate: depDay || null,
    arrivalDate: arrDay || null,
    nextDay: Boolean(depDay && arrDay && arrDay > depDay),
    durationMinutes: totalDur,
    stops: Math.max(0, list.length - 1),
    layovers,
    overnight: list.some((s) => {
      const [dep, arr] = [segDep(s), segArr(s)];
      return (isoDay(dep) && isoDay(arr) > isoDay(dep)) || formatTime(dep) < "05:00";
    }),
  };
}

// Open-jaw results come as one list of segments: the return starts on the return date
function splitLegs(segments: any[], returnDate?: string) {
  const back = (s: any) => s.legindicator === 1 || s.legIndicator === 1;
  if (!returnDate) return [segments, []];
  if (segments.some(back)) return [segments.filter((s) => !back(s)), segments.filter(back)];
  const day = (s: any) => String(s.departureTime || s.departureDateTime || s.departTime || "").slice(0, 10);
  const at = segments.findIndex((s, i) => i > 0 && day(s) >= returnDate);
  return at < 0 ? [segments, []] : [segments.slice(0, at), segments.slice(at)];
}

// Hundreds of offers come back. Keep the cheapest ones, plus every offer that could be the best
// for some combination of stops, duration and night flights, so the app can filter freely.
function pickOffers(offers: any[]) {
  const facts = (f: any) => {
    const legs = [f.outbound, f.inbound].filter(Boolean);
    return {
      stops: Math.max(...legs.map((l: any) => l.stops)),
      minutes: Math.max(...legs.map((l: any) => l.durationMinutes || Infinity)),
      night: legs.map((l: any) => l.overnight).join(),
    };
  };
  const best: any[] = [];
  for (const f of offers) {
    const x = facts(f);
    if (!best.some((b) => b.x.stops <= x.stops && b.x.minutes <= x.minutes && b.x.night === x.night)) best.push({ f, x });
  }
  const direct = offers.filter((f) => facts(f).stops === 0);
  return [...new Set([...offers.slice(0, 30), ...best.map((b) => b.f), ...direct.slice(0, 15)])]
    .sort((a, b) => a.price - b.price);
}

async function handleFlights(token: string, params: any) {
  const { origin, destination, departureDate, returnDate, returnOrigin, passengers = 1, children = 0, cabin = "ECONOMY" } = params;
  const openJaw = Boolean(returnDate && returnOrigin && returnOrigin !== destination);
  const payload: Record<string, unknown> = {
    type: openJaw ? "MultiCity" : returnDate ? "RoundTrip" : "OneWay",
    ...(openJaw
      ? {
        destinations: [
          { origin, destination, departureDate },
          { origin: returnOrigin, destination: origin, departureDate: returnDate },
        ],
      }
      : { origin, destination, departureDate }),
    adults: Number(passengers) || 1,
    children: Number(children) || 0,
    infants: 0,
    cabin: mapCabin(cabin),
    currency: "USD",
  };
  if (returnDate && !openJaw) payload.returnDate = returnDate;

  const data = await withBackup(() => rsPost("/mcp/flight/search", token, payload, "USD"), 26_000);
  const rawList = Array.isArray(data?.result)
    ? data.result
    : data?.result?.flights || data?.flights || [];
  const items = Array.isArray(rawList) ? rawList : [];

  const offers = items.map((item: any, idx: number) => {
    const segments = Array.isArray(item.flights)
      ? item.flights
      : Array.isArray(item.segments)
        ? item.segments
        : [];
    const [primaryOut, inboundSegs] = splitLegs(segments, returnDate);
    const firstSeg = primaryOut[0] || item;

    const airlineCode =
      firstSeg.flightCode ||
      firstSeg.marketingAirline ||
      firstSeg.airlineCode ||
      item.airlineCode ||
      "XX";
    const airlineName =
      firstSeg.airline ||
      firstSeg.marketingAirlineName ||
      firstSeg.airlineName ||
      item.airlineName ||
      airlineCode;
    const flightNumber = firstSeg.flightNumber
      ? `${airlineCode} ${String(firstSeg.flightNumber).replace(/^[A-Z0-9]{2}\s*/, "")}`
      : airlineCode;

    const rawUsd = Number(
      item?.ourprice ??
        item?.totalFare?.amount ??
        item?.totalFare ??
        item?.baseFare ??
        item?.price?.total ??
        item?.totalPrice ??
        0,
    );

    return {
      id: item.fareSourceCode || item.id || `rs-flight-${idx}`,
      providerName: "RouteStack Live",
      isDemo: false,
      airlineCode,
      airlineName,
      flightNumber,
      price: Math.round(rawUsd * USD_TO_EUR),
      cabinLabel: cabin,
      outbound: normalizeFlightLeg(primaryOut, origin, destination),
      inbound: returnDate && inboundSegs.length > 0 ? normalizeFlightLeg(inboundSegs, returnOrigin || destination, origin) : null,
    };
  }).filter((f: any) => f.price > 0 && (!returnDate || f.inbound)).sort((a: any, b: any) => a.price - b.price);
  return pickOffers(offers);
}

// Hundreds of hotels come back, sorted by price. Keep the cheapest ones, plus the cheapest
// for every combination of the app's filters (stars, guest rating, breakfast, free cancellation).
function pickHotels(hotels: any[]) {
  const keep = new Set<any>(hotels.slice(0, 60));
  for (const stars of [0, 3, 4, 5]) {
    for (const rating of [0, 4, 4.5]) {
      for (const breakfast of [false, true]) {
        for (const refund of [false, true]) {
          hotels.filter((h) =>
            (h.stars || 0) >= stars && (h.rating || 0) >= rating &&
            (!breakfast || h.breakfastIncluded) && (!refund || h.freeCancellation)
          ).slice(0, 5).forEach((h) => keep.add(h));
        }
      }
    }
  }
  return hotels.filter((h) => keep.has(h));
}

async function handleHotels(token: string, params: any) {
  const { cityName, cityCode, checkIn, checkOut, guests = 2, children = 0, rooms = 1, childrenAges = [] } = params;
  const query = cityName || cityCode;
  const destRes = await rsPost("/mcp/hotel/search-destinations", token, { query, type: "DESTINATION" }, "USD");
  const destList = Array.isArray(destRes?.result)
    ? destRes.result
    : destRes?.result?.destinations || destRes?.destinations || [];
  const firstDest = Array.isArray(destList) ? destList.find((d: any) => d.type !== "Hotel") || destList[0] : null;
  if (!firstDest?.destinationId && !firstDest?.id) {
    return [];
  }

  const destinationId = String(firstDest.destinationId || firstDest.id);
  const lat = Number(firstDest.coordinates?.lat ?? firstDest.lat ?? firstDest.latitude ?? 0);
  const long = Number(firstDest.coordinates?.long ?? firstDest.long ?? firstDest.lng ?? firstDest.longitude ?? 0);
  const roomCount = Math.max(1, Number(rooms) || 1);
  const totalAdults = Math.max(1, Number(guests) || 2);
  const totalKids = Math.max(0, Number(children) || 0);

  const roomsPayload = Array.from({ length: roomCount }, (_, idx) => ({
    adults: idx === 0 ? Math.max(1, Math.ceil(totalAdults / roomCount)) : Math.max(1, Math.floor(totalAdults / roomCount)),
    children: idx === 0 ? totalKids : 0,
    childAges: idx === 0
      ? Array.from({ length: totalKids }, (_, i) => Number(childrenAges[i] ?? 8))
      : [],
  }));

  const search = { destinationId, checkIn, checkOut, roomCount, rooms: roomsPayload, lat, long, currency: "USD", limit: 50 };
  const pageOf = (r: any): any[] => {
    const rows = Array.isArray(r?.result?.result) ? r.result.result : r?.result?.hotels || r?.hotels || [];
    return Array.isArray(rows) ? rows : [];
  };
  const t0 = Date.now();
  let hotelRes = await rsPost("/mcp/hotel/search-hotels", token, search, "USD");
  const list = pageOf(hotelRes);
  // The first page holds only some of the hotels, and not always the same ones: read a few more,
  // otherwise "the cheapest" changes from one search to the next
  for (let page = 1; page < 5 && hotelRes?.result?.nextResultsKey && Date.now() - t0 < 18_000; page++) {
    const { correlationId, token: listing, nextResultsKey } = hotelRes.result;
    try {
      hotelRes = await rsPost("/mcp/hotel/search-hotels", token, { ...search, correlationId, token: listing, nextResultsKey }, "USD");
    } catch (err) {
      console.warn(`hotel page ${page + 1} failed:`, err instanceof Error ? err.message : err);
      break;
    }
    const more = pageOf(hotelRes);
    if (!more.length) break;
    list.push(...more);
  }

  const nights = Math.max(
    1,
    Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / (1000 * 60 * 60 * 24)) || 1,
  );
  const hotels = list.map((h: any, idx: number) => {
    const totalUsd = Number(h.ourprice ?? h.totalRate ?? h.price ?? h.minPrice ?? 0);
    const totalPrice = Math.round(totalUsd * USD_TO_EUR);
    const pricePerNight = Math.max(1, Math.round(totalPrice / nights));
    const ratingRaw = Number(h.reviews?.rating ?? h.rating ?? NaN);
    const stars = Math.min(5, Math.round(Number(h.starRating ?? h.stars ?? 0))) || null;
    const facilities = Array.isArray(h.facilities) ? h.facilities.map((f: any) => f?.name).filter(Boolean) : [];
    // The facilities list also has "Breakfast available (surcharge)": only the rate options say what is included
    const freeCancel = Boolean(h.options?.freeCancellation);
    const breakfast = Boolean(h.options?.freeBreakfast || h.options?.halfBoard || h.options?.fullBoard);

    return {
      id: String(h.hotelId || h.id || `rs-hotel-${idx}`),
      providerName: "RouteStack Live",
      isDemo: false,
      name: h.name || h.hotelName || `Hotel ${query}`,
      area: String(
        h.contact?.address?.city?.name ||
          (typeof h.contact?.address?.city === "string" ? h.contact.address.city : "") ||
          h.address ||
          firstDest.fullName ||
          query,
      ),
      address: String(h.contact?.address?.line1 || "").slice(0, 120) || null,
      stars,
      rating: Number.isFinite(ratingRaw) ? Number(ratingRaw.toFixed(1)) : null,
      reviewsCount: Number(h.reviews?.count ?? h.reviewsCount ?? 0) || null,
      pricePerNight,
      totalPrice: totalPrice || pricePerNight * nights,
      nights,
      breakfastIncluded: breakfast,
      freeCancellation: freeCancel,
      distanceKm: Number(h.distancekm ?? h.distanceKm ?? 0) || null,
      payAtHotel: Boolean(h.payAtHotel),
      image: typeof h.heroImage === "string" && h.heroImage.startsWith("https://") ? h.heroImage : null,
      amenities: facilities.slice(0, 3),
    };
  }).filter((h: any) => h.totalPrice > 0).sort((a: any, b: any) => a.totalPrice - b.totalPrice);
  const seen = new Set<string>();
  const unique = hotels.filter((h: any) => !seen.has(h.id) && Boolean(seen.add(h.id)));
  // Results can include nearby cities (Osaka for Nara): prefer the requested one
  const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const city = plain(String(query).split(",")[0].trim());
  const inCity = unique.filter((h: any) => plain(h.area).includes(city));
  return pickHotels(inCity.length >= 3 ? inCity : unique);
}

// Rental cars between two airports, priced for the whole period
async function handleCars(token: string, params: any) {
  const code = (v: unknown) => String(v || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
  const pickup = code(params.pickup);
  const res = await rsPost("/mcp/car/search", token, {
    pickupLocation: pickup,
    dropoffLocation: code(params.dropoff) || pickup,
    pickupDate: params.pickupDate,
    dropoffDate: params.dropoffDate,
    pickupTime: "10:00",
    dropoffTime: "10:00",
    driverAge: 35,
    currency: "USD",
  }, "USD");
  const cars = Array.isArray(res?.result?.cars) ? res.result.cars : [];
  return cars.map((c: any, idx: number) => {
    const rate = c.price_prepaid?.total ? c.price_prepaid : c.price_postpaid || {};
    return {
      id: `${c.partner?.code || "x"}-${c.vehicle_code || idx}-${c.hasAMT ? "a" : "m"}`,
      name: String(c.name || c.description || "").slice(0, 80),
      company: c.partner?.name ? String(c.partner.name).slice(0, 40) : null,
      seats: Number(c.passengers) || null,
      bags: Number(c.bags) || null,
      automatic: Boolean(c.hasAMT),
      price: Math.round(Number(c.display_price ?? rate.total ?? 0) * USD_TO_EUR),
      days: Number(rate.days) || null,
      freeCancellation: Boolean(rate.free_cancellation),
      image: typeof c.heroImage === "string" && c.heroImage.startsWith("https://") ? c.heroImage : null,
    };
  }).filter((c: any) => c.price > 0 && c.name).sort((a: any, b: any) => a.price - b.price);
}

// "1.5 Hours", "2 Hours 30 Minutes", "45 Minutes", "3 Days"
function parseHours(text: unknown): number | null {
  const s = String(text || "");
  const n = (unit: string) => Number(s.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${unit}`, "i"))?.[1] || 0);
  return n("day") * 24 + n("h(?:ou)?r") + n("min") / 60 || null;
}

async function handleActivities(token: string, params: any) {
  const name = String(params.cityName || params.cityCode || "").split(",")[0].trim();
  const country = String(params.cityName || "").split(",").slice(1).join(",").trim();
  const locRes = await rsPost("/mcp/activity/locations", token, { searchTerm: name }, "USD");
  const places = (Array.isArray(locRes?.result) ? locRes.result : []).filter((l: any) => l?.type === "destination" && l.destinationId);
  const same = places.filter((l: any) => String(l.name).toLowerCase() === name.toLowerCase());
  const place = same.find((l: any) => l.destinationName === country) || same[0] || places[0];
  if (!place) return [];

  // The older "/activity/search" always answers "no data found"
  const startDate = params.startDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const text = String(params.text || "").slice(0, 60).trim();
  const res = await rsPost("/mcp/activity/search-v2", token, {
    destination: Number(place.destinationId),
    startDate,
    endDate: params.endDate || startDate,
    page: Math.min(20, Math.max(1, Math.round(Number(params.page)) || 1)),
    limit: 24,
    ...(text ? { searchTerm: text } : {}),
  }, "USD");
  const list = Array.isArray(res?.result?.activities) ? res.result.activities : [];
  return list.filter((a: any) => a?.activityCode && a.title).map((a: any) => ({
    id: String(a.activityCode),
    title: String(a.title),
    description: String(a.shortDescription || "").replace(/<[^>]*>/g, " ").trim().slice(0, 2000) || null,
    price: Math.round(Number(a.ourPrice ?? a.pricing?.fromPrice ?? 0) * USD_TO_EUR) || null,
    durationHours: parseHours(a.duration),
    rating: Number(a.rating) || null,
    reviews: Number(a.reviewCount) || null,
    freeCancellation: Boolean(a.freeCancellation),
    image: a.thumbnailHiResURL || a.thumbnailURL || null,
  }));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const apiKey = Deno.env.get("ROUTESTACK_API_KEY") || "";
    const apiSecret = Deno.env.get("ROUTESTACK_API_SECRET") || "";
    if (!apiKey || !apiSecret) {
      return new Response(
        JSON.stringify({ ok: false, fallback: true, reason: "ROUTESTACK_NOT_CONFIGURED" }),
        { status: 200, headers: CORS_HEADERS },
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    const params = body?.params || {};

    await refreshRate();
    if (action === "rate") {
      return new Response(JSON.stringify({ ok: true, items: [{ usdToEur: USD_TO_EUR, day: rateDay || null }] }), { status: 200, headers: CORS_HEADERS });
    }
    const token = await getPartnerToken(apiKey, apiSecret);

    let items: unknown[] = [];
    if (action === "flights") {
      items = await handleFlights(token, params);
    } else if (action === "hotels") {
      items = await handleHotels(token, params);
    } else if (action === "activities") {
      items = await handleActivities(token, params);
    } else if (action === "cars") {
      items = await handleCars(token, params);
    } else {
      return new Response(
        JSON.stringify({ ok: false, error: "Unsupported action" }),
        { status: 400, headers: CORS_HEADERS },
      );
    }

    return new Response(JSON.stringify({ ok: true, items }), {
      status: 200,
      headers: CORS_HEADERS,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(
      JSON.stringify({ ok: false, fallback: true, error: message }),
      { status: 200, headers: CORS_HEADERS },
    );
  }
});
