import assert from 'node:assert/strict';
import {
  AIRPORTS,
  findAirports,
  extractIata,
  getAirportByIata,
  resolveRouteStackDestinationQuery
} from '../public/js/airports.js';
import {
  searchFlightsLocal,
  searchHotelsLocal,
  searchActivitiesLocal,
  searchGroundTransport
} from '../public/js/travelEngine.js';

async function runTests() {
  // 1. Worldwide airport catalog (4000+ IATA airports), Bora Bora, accent-insensitive search & RouteStack hotel query
  assert.ok(AIRPORTS.length >= 4000, `Expected 4000+ worldwide airports, got ${AIRPORTS.length}`);
  const romeMatches = findAirports('Roma');
  assert.ok(romeMatches.some((a) => a.iata === 'FCO'), 'Should find FCO for Roma');
  const boraMatches = findAirports('bora bora');
  assert.equal(boraMatches[0]?.iata, 'BOB', 'Searching "bora bora" must return Bora Bora (BOB) first');
  const maleMatches = findAirports('male');
  assert.ok(maleMatches.some((a) => a.iata === 'MLE'), 'Accent-insensitive search "male" must match Malé (MLE)');
  const ushuaiaMatches = findAirports('ushuaia');
  assert.ok(ushuaiaMatches.some((a) => a.iata === 'USH'), 'Worldwide catalog must include Ushuaia (USH)');
  assert.equal(extractIata('Roma (FCO)', ''), 'FCO');
  assert.equal(extractIata('Bora Bora (BOB)', ''), 'BOB');
  assert.equal(extractIata('Londra', 'LHR'), 'LHR');
  assert.equal(resolveRouteStackDestinationQuery('PAR'), 'Paris, France');
  assert.equal(resolveRouteStackDestinationQuery('BOB'), 'Bora Bora, French Polynesia');

  // 1b. Overland Train & Car transport feasibility vs ocean/island destinations
  const bariToRomeTrain = searchGroundTransport({
    mode: 'train',
    originAirport: getAirportByIata('BRI'),
    destAirport: getAirportByIata('ROM'),
    returnDate: '2027-03-14',
    passengers: 2
  });
  assert.equal(bariToRomeTrain.feasible, true, 'Bari -> Roma by train must be feasible');
  assert.ok(bariToRomeTrain.items.length >= 2);

  const romeToBoraTrain = searchGroundTransport({
    mode: 'train',
    originAirport: getAirportByIata('ROM'),
    destAirport: getAirportByIata('BOB'),
    passengers: 2
  });
  assert.equal(romeToBoraTrain.feasible, false, 'Roma -> Bora Bora by train must be rejected cleanly');

  const boraActs = searchActivitiesLocal({ cityCode: 'BOB', cityName: 'Bora Bora', isoCountry: 'PF' });
  assert.ok(boraActs.some((a) => a.category === 'Mare & Natura'), 'Island destinations must return lagoon/sea activities');

  // 2. Client-side Flight search (round-trip + children)
  const flights = searchFlightsLocal({
    origin: 'FCO',
    destination: 'LHR',
    departureDate: '2027-02-10',
    returnDate: '2027-02-14',
    passengers: 2,
    children: 0,
    cabin: 'ECONOMY'
  });
  assert.ok(flights.length >= 6, 'Should return flights');
  assert.ok(flights[0].inbound !== null, 'Round-trip should include inbound leg');
  for (let i = 1; i < flights.length; i++) {
    assert.ok(flights[i].price >= flights[i - 1].price, 'Flights should be sorted by price');
  }

  const flightsWithKids = searchFlightsLocal({
    origin: 'FCO',
    destination: 'LHR',
    departureDate: '2027-02-10',
    returnDate: '2027-02-14',
    passengers: 2,
    children: 2,
    cabin: 'ECONOMY'
  });
  assert.ok(flightsWithKids[0].price > flights[0].price, 'Adding children should increase flight price');

  // 3. Client-side Hotel search (children + nights)
  const hotels = searchHotelsLocal({
    cityCode: 'LHR',
    cityName: 'Londra',
    checkIn: '2027-02-10',
    checkOut: '2027-02-14',
    children: 0,
    rooms: 1
  });
  assert.ok(hotels.length >= 6, 'Should return hotels');
  assert.equal(hotels[0].nights, 4);

  const hotelsWithKids = searchHotelsLocal({
    cityCode: 'LHR',
    cityName: 'Londra',
    checkIn: '2027-02-10',
    checkOut: '2027-02-14',
    children: 2,
    rooms: 1
  });
  assert.ok(hotelsWithKids[0].totalPrice > hotels[0].totalPrice, 'Adding children should adjust hotel price');

  // 4. Client-side Activities search
  const activities = searchActivitiesLocal({ cityCode: 'LHR', cityName: 'Londra' });
  assert.ok(activities.length >= 5, 'Should return curated London activities');

  // 5. Italian holidays & red days
  const { getItalianHolidaysMap, getItalianRedDayInfo, addDaysIso } = await import('../public/js/italianCalendar.js');
  const holidays2027 = getItalianHolidaysMap(2027);
  assert.equal(holidays2027['2027-03-28'], 'Pasqua');
  assert.equal(holidays2027['2027-03-29'], "Lunedì dell'Angelo (Pasquetta)");
  assert.equal(holidays2027['2027-04-25'], 'Festa della Liberazione');
  assert.equal(getItalianRedDayInfo('2027-05-01').isRed, true);
  assert.equal(addDaysIso('2027-03-25', 3), '2027-03-28');

  // 6. HTML <-> app.js DOM ID integrity check (no unguarded null DOM references)
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const appJs = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const getByIdMatches = [...appJs.matchAll(/const\s+(\w+)\s*=\s*document\.getElementById\('([^']+)'\)/g)];

  for (const [, varName, domId] of getByIdMatches) {
    if (!htmlIds.has(domId)) {
      const unguardedUse = new RegExp(`\\b${varName}\\.(?!\\?)`, 'g');
      const lines = appJs.split('\n');
      lines.forEach((line, idx) => {
        if (unguardedUse.test(line) && !line.includes(`if (${varName}`) && !line.includes(`if (!${varName}`)) {
          throw new Error(`Missing DOM id="#${domId}" in index.html used unguarded via ${varName} at app.js:${idx + 1}`);
        }
      });
    }
  }

  // 7. Real Headless Chrome E2E Browser verification (zero runtime errors + login/reload/logout UI state)
  const { runBrowserE2ETests } = await import('./e2e-browser.mjs');
  await runBrowserE2ETests();

  console.log('All VoloRadar GitHub Pages + Travel Engine + Headless Chrome E2E tests passed!');
}

runTests();
