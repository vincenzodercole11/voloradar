// Treni, bus e auto tra due tappe. Orari pubblici da Transitous (https://transitous.org/sources/), senza chiave.
// Al servizio arrivano solo le due città e la data. Gli orari non includono i prezzi.
import { isoOf, stripAccents } from './airports.js';
import { countryNamed } from './countries.js';
import { addDaysIso } from './italianCalendar.js';
import { daysBetween, todayIso } from './core/trip.js';

const API = 'https://api.transitous.org/api/';
const TRAINS = ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN'];
const MAIN = { train: TRAINS, bus: ['BUS', 'COACH'] };
const ASK = { train: 'RAIL,SUBWAY,TRAM,FERRY', bus: 'BUS,COACH,SUBWAY,TRAM' };
export const DAY_PARTS = { 8: 'Mattina', 13: 'Pomeriggio', 18: 'Sera' };

const TRAIN_NAMES = {
  のぞみ: 'Nozomi', ひかり: 'Hikari', こだま: 'Kodama', みずほ: 'Mizuho', さくら: 'Sakura', つばめ: 'Tsubame', はやぶさ: 'Hayabusa',
  はやて: 'Hayate', やまびこ: 'Yamabiko', なすの: 'Nasuno', こまち: 'Komachi', つばさ: 'Tsubasa', とき: 'Toki', たにがわ: 'Tanigawa',
  かがやき: 'Kagayaki', はくたか: 'Hakutaka', あさま: 'Asama', つるぎ: 'Tsurugi', かもめ: 'Kamome', サンダーバード: 'Thunderbird',
  はるか: 'Haruka', しらさぎ: 'Shirasagi', ひだ: 'Hida', くろしお: 'Kuroshio', あずさ: 'Azusa', かいじ: 'Kaiji'
};
const MODE_NAMES = {
  HIGHSPEED_RAIL: 'Treno veloce', LONG_DISTANCE: 'Treno', NIGHT_RAIL: 'Treno notturno', REGIONAL_FAST_RAIL: 'Treno regionale veloce',
  REGIONAL_RAIL: 'Treno regionale', SUBURBAN: 'Treno suburbano', BUS: 'Bus', COACH: 'Pullman'
};
function rideName(leg) {
  const raw = String(leg.displayName || leg.routeShortName || '').trim();
  const jp = raw.match(/^(\p{L}+?)(\d+)号?$/u);
  if (jp && TRAIN_NAMES[jp[1]]) return `${TRAIN_NAMES[jp[1]]} ${jp[2]}`;
  const agency = leg.agencyName || '';
  const latin = /^[\x20-\u024f]+$/;
  const mode = MODE_NAMES[leg.mode] || 'Treno';
  if (/[a-z]/i.test(raw) && latin.test(raw) && /\d/.test(raw)) return raw;
  if (!latin.test(agency)) return mode;
  return /bus/i.test(agency) ? agency : `${mode} ${agency}`;
}

// Prezzi indicativi di sola andata per adulto, in yen: tariffe normali viste a gennaio 2027. Bambini 6–11 metà, sotto i 6 gratis.
const YEN = 173;
const FARES = [
  ['Tokyo', 'Kyoto', 14170, true], ['Tokyo', 'Osaka', 14720, true], ['Tokyo', 'Hiroshima', 19000, true], ['Kyoto', 'Hiroshima', 11400, true],
  ['Kyoto', 'Osaka', 580, false], ['Kyoto', 'Nara', 720, false]
];
const english = (stop) => stop.query.split(',')[0];
// Gli espressi locali (Haruka, Thunderbird…) hanno un supplemento che non conosciamo: niente stima
export function estimate(from, to, ride, group) {
  if (!ride.fast && !ride.name.startsWith(MODE_NAMES.REGIONAL_RAIL)) return null;
  const pair = [english(from), english(to)];
  const fare = FARES.find(([a, b, , f]) => pair.includes(a) && pair.includes(b) && a !== b && f === ride.fast);
  if (!fare || !/, Japan$/.test(from.query) || !/, Japan$/.test(to.query)) return null;
  const heads = group.adults + group.childrenAges.reduce((n, age) => n + (age < 6 ? 0 : age < 12 ? 0.5 : 1), 0);
  return Math.round((fare[2] * heads) / YEN);
}

const clock = (iso, tz) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};

export function toOption(it, mode) {
  const rides = it.legs.filter((l) => l.mode !== 'WALK');
  if (!rides.length) return null;
  const main = rides.reduce((a, b) => (b.duration > a.duration ? b : a));
  if (!MAIN[mode].includes(main.mode)) return null;
  const first = rides[0];
  const last = rides.at(-1);
  const dep = clock(first.startTime, first.from.tz);
  const arr = clock(last.endTime, last.to.tz || first.from.tz);
  return {
    name: rideName(main),
    fast: main.mode === 'HIGHSPEED_RAIL',
    dep: dep.time,
    arr: arr.time,
    plus: daysBetween(dep.day, arr.day),
    minutes: Math.round((new Date(last.endTime) - new Date(first.startTime)) / 60000),
    changes: rides.length - 1,
    id: `${main.tripId || rideName(main)}|${main.startTime}`
  };
}

export function createGround(fetcher = (...a) => fetch(...a)) {
  const cache = new Map();
  // Una risposta buona si riusa, un errore no
  function once(key, run) {
    if (!cache.has(key)) cache.set(key, run().catch((err) => { cache.delete(key); throw err; }));
    return cache.get(key);
  }
  async function get(path, params) {
    const res = await fetcher(`${API}${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`Transitous ${res.status}`);
    return res.json();
  }
  // La stazione principale se porta il nome della città, altrimenti il centro
  const locate = (stop) => once(`geo:${stop.query}`, async () => {
    const iso = (stop.country && countryNamed(stop.country)?.iso) || isoOf(stop.gate?.iata);
    const name = stripAccents(english(stop));
    const list = (await get('v1/geocode', { text: english(stop), language: 'en' })).filter((x) => x.country === iso);
    return list.find((x) => x.type === 'STOP' && stripAccents(x.name) === name && x.modes?.some((m) => m === 'HIGHSPEED_RAIL' || m === 'LONG_DISTANCE')) ||
      list.find((x) => x.type === 'PLACE') || list[0] || null;
  });
  const at = (p) => `${p.lat},${p.lon}`;

  async function plan(from, to, mode, day, hour) {
    const time = new Date(Date.parse(`${day}T00:00:00Z`) + (hour - Math.round(from.lon / 15)) * 3600000).toISOString();
    const params = { fromPlace: at(from), toPlace: at(to), time, language: 'en' };
    if (mode === 'car') {
      const { direct = [] } = await get('v5/plan', { ...params, transitModes: '', directModes: 'CAR', maxDirectTime: 43200 });
      return direct.slice(0, 1).map((d) => ({
        name: 'Auto', minutes: Math.round(d.duration / 60), km: Math.round(d.legs.reduce((n, l) => n + (l.distance || 0), 0) / 1000)
      }));
    }
    // Tra città vicine i treni veloci non convengono
    const near = Math.hypot(from.lat - to.lat, (from.lon - to.lon) * Math.cos((from.lat * Math.PI) / 180)) * 111 < 60;
    const transitModes = mode === 'train' && near ? 'REGIONAL_RAIL,REGIONAL_FAST_RAIL,SUBURBAN,SUBWAY,TRAM' : ASK[mode];
    const { itineraries = [] } = await get('v5/plan', { ...params, transitModes, numItineraries: 6 });
    const list = itineraries.map((i) => toOption(i, mode)).filter(Boolean).sort((a, b) => a.minutes - b.minutes);
    // Una riga per corsa (la più rapida), senza giri assurdi
    const seen = new Set();
    return list.filter((o) => o.minutes <= Math.min(1440, list[0].minutes * 3) && !seen.has(o.id) && seen.add(o.id))
      .sort((a, b) => a.dep.localeCompare(b.dep)).slice(0, 8);
  }

  // { options, day }: "day" è diverso da quello chiesto se gli orari di quella data non sono ancora pubblicati
  const rides = (from, to, mode, day, hour = 8) => once([from.query, to.query, mode, day, mode === 'car' ? '' : hour].join('|'), async () => {
    const [a, b] = await Promise.all([locate(from), locate(to)]);
    if (!a || !b) return { options: [], day };
    const options = await plan(a, b, mode, day, hour);
    const ahead = daysBetween(todayIso(), day);
    if (options.length || mode === 'car' || ahead < 14) return { options, day };
    const near = addDaysIso(day, -7 * Math.floor((ahead - 7) / 7));
    return { options: await plan(a, b, mode, near, hour), day: near };
  });
  // Dove si trova una tappa: serve anche al meteo
  rides.locate = locate;
  return rides;
}
