import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { onRequestGet } from '../functions/api/search.js';
import { findAirports, extractIata } from '../public/js/airports.js';

async function runTests() {
  // 1. Airport search & IATA extraction
  const romeMatches = findAirports('Roma');
  assert.ok(romeMatches.some((a) => a.iata === 'FCO'), 'Should find FCO for Roma');
  assert.equal(extractIata('Roma (FCO)', ''), 'FCO');
  assert.equal(extractIata('Londra', 'LHR'), 'LHR');

  // 2. Status endpoint
  const statusReq = new Request('https://example.com/api/search?status=1');
  const statusRes = await onRequestGet({ request: statusReq, env: {} });
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.ok, true);
  assert.equal(statusJson.providers.length, 3);
  assert.equal(statusJson.providers.every((p) => p.configured === false), true);

  // 3. Validation errors
  const badReq = new Request('https://example.com/api/search?origin=XX&destination=LHR&departureDate=2027-01-10');
  const badRes = await onRequestGet({ request: badReq, env: {} });
  assert.equal(badRes.status, 400);

  // 4. Demo fallback flight search (round-trip)
  const searchReq = new Request(
    'https://example.com/api/search?origin=FCO&destination=LHR&departureDate=2027-02-10&returnDate=2027-02-14&passengers=2&cabin=ECONOMY'
  );
  const searchRes = await onRequestGet({ request: searchReq, env: {} });
  assert.equal(searchRes.status, 200);
  const searchJson = await searchRes.json();
  assert.equal(searchJson.ok, true);
  assert.equal(searchJson.demoMode, true);
  assert.ok(searchJson.flights.length >= 6, 'Should return demo flights');
  assert.ok(searchJson.flights[0].outbound.origin === 'FCO');
  assert.ok(searchJson.flights[0].inbound !== null, 'Round-trip should include inbound leg');

  // Verify sorted by price ascending
  for (let i = 1; i < searchJson.flights.length; i++) {
    assert.ok(searchJson.flights[i].price >= searchJson.flights[i - 1].price);
  }

  // 5. Worker entrypoint routing (/api/search, /api/hotels, /api/activities + static ASSETS)
  const workerApiRes = await worker.fetch(new Request('https://example.com/api/search?status=1'), {}, {});
  assert.equal(workerApiRes.status, 200);

  const hotelsRes = await worker.fetch(
    new Request('https://example.com/api/hotels?cityCode=LHR&cityName=Londra&checkIn=2027-02-10&checkOut=2027-02-14&guests=2&rooms=1'),
    {},
    {}
  );
  assert.equal(hotelsRes.status, 200);
  const hotelsJson = await hotelsRes.json();
  assert.equal(hotelsJson.ok, true);
  assert.ok(hotelsJson.hotels.length >= 6, 'Should return hotels');
  assert.equal(hotelsJson.hotels[0].nights, 4);

  const actsRes = await worker.fetch(
    new Request('https://example.com/api/activities?cityCode=LHR&cityName=Londra'),
    {},
    {}
  );
  assert.equal(actsRes.status, 200);
  const actsJson = await actsRes.json();
  assert.equal(actsJson.ok, true);
  assert.ok(actsJson.activities.length >= 5, 'Should return curated London activities');

  // 6. Children parameter support in flights & hotels
  const kidsFlightRes = await worker.fetch(
    new Request('https://example.com/api/search?origin=FCO&destination=LHR&departureDate=2027-02-10&returnDate=2027-02-14&passengers=2&children=2&cabin=ECONOMY'),
    {},
    {}
  );
  assert.equal(kidsFlightRes.status, 200);
  const kidsFlightJson = await kidsFlightRes.json();
  assert.ok(kidsFlightJson.flights[0].price > searchJson.flights[0].price, 'Adding children should increase total flight price');

  const kidsHotelRes = await worker.fetch(
    new Request('https://example.com/api/hotels?cityCode=LHR&cityName=Londra&checkIn=2027-02-10&checkOut=2027-02-14&guests=2&children=2&rooms=1'),
    {},
    {}
  );
  assert.equal(kidsHotelRes.status, 200);
  const kidsHotelJson = await kidsHotelRes.json();
  assert.ok(kidsHotelJson.hotels[0].totalPrice > hotelsJson.hotels[0].totalPrice, 'Adding children should adjust hotel price');

  const workerStaticRes = await worker.fetch(
    new Request('https://example.com/'),
    { ASSETS: { fetch: async () => new Response('<html></html>', { status: 200 }) } },
    {}
  );
  assert.equal(workerStaticRes.status, 200);

  console.log('All VoloRadar tests passed!');
}

runTests();
