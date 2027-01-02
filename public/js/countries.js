// Paesi e città per i viaggi a tappe. "Nome=Nome inglese@Aeroporto"; l'aeroporto è quello più comodo per la città.
import { AIRPORTS, isoOf, placeFrom, searchName, stripAccents } from './airports.js';

const CITIES = {
  JP: 'Tokyo@TYO,Kyoto@OSA,Osaka@OSA,Nara@OSA,Hiroshima@HIJ,Hakone@TYO,Kanazawa@KMQ,Nikko@TYO,Fukuoka@FUK,Sapporo@CTS,Okinawa=Naha@OKA',
  IT: 'Roma=Rome@ROM,Firenze=Florence@FLR,Venezia=Venice@VCE,Milano=Milan@MIL,Napoli=Naples@NAP,Bari@BRI,Lecce@BDS,Palermo@PMO,Catania@CTA,Torino=Turin@TRN,Bologna@BLQ,Verona@VRN,Cagliari@CAG',
  ES: 'Madrid@MAD,Barcellona=Barcelona@BCN,Siviglia=Seville@SVQ,Valencia@VLC,Granada@GRX,Malaga@AGP,Bilbao@BIO,Cordova=Cordoba@SVQ,San Sebastián=San Sebastian@EAS,Palma di Maiorca=Palma de Mallorca@PMI',
  PT: 'Lisbona=Lisbon@LIS,Porto@OPO,Sintra@LIS,Lagos@FAO,Faro@FAO,Coimbra@OPO,Évora=Evora@LIS,Funchal@FNC',
  FR: 'Parigi=Paris@PAR,Nizza=Nice@NCE,Lione=Lyon@LYS,Marsiglia=Marseille@MRS,Bordeaux@BOD,Strasburgo=Strasbourg@SXB,Avignone=Avignon@MRS,Tolosa=Toulouse@TLS,Annecy@GVA',
  GB: 'Londra=London@LON,Edimburgo=Edinburgh@EDI,Manchester@MAN,Liverpool@LPL,Bath@BRS,Oxford@LON,York@LBA,Glasgow@GLA,Inverness@INV',
  IE: 'Dublino=Dublin@DUB,Galway@SNN,Cork@ORK,Killarney@KIR,Limerick@SNN',
  DE: 'Berlino=Berlin@BER,Monaco di Baviera=Munich@MUC,Amburgo=Hamburg@HAM,Colonia=Cologne@CGN,Francoforte=Frankfurt@FRA,Dresda=Dresden@DRS,Norimberga=Nuremberg@NUE,Heidelberg@FRA',
  AT: 'Vienna@VIE,Salisburgo=Salzburg@SZG,Innsbruck@INN,Graz@GRZ,Hallstatt@SZG',
  CH: 'Zurigo=Zurich@ZRH,Lucerna=Lucerne@ZRH,Ginevra=Geneva@GVA,Interlaken@BRN,Berna=Bern@BRN,Zermatt@GVA',
  NL: 'Amsterdam@AMS,Rotterdam@RTM,Utrecht@AMS,L’Aia=The Hague@AMS,Maastricht@MST',
  BE: 'Bruxelles=Brussels@BRU,Bruges@BRU,Gand=Ghent@BRU,Anversa=Antwerp@BRU',
  GR: 'Atene=Athens@ATH,Santorini@JTR,Mykonos@JMK,Salonicco=Thessaloniki@SKG,Heraklion@HER,Chania@CHQ,Rodi=Rhodes@RHO,Corfù=Corfu@CFU,Naxos@JNX,Paros@PAS',
  HR: 'Zagabria=Zagreb@ZAG,Spalato=Split@SPU,Dubrovnik@DBV,Zara=Zadar@ZAD,Hvar@SPU,Rovigno=Rovinj@PUY',
  CZ: 'Praga=Prague@PRG,Český Krumlov=Cesky Krumlov@PRG,Brno@BRQ,Karlovy Vary@KLV',
  PL: 'Varsavia=Warsaw@WAW,Cracovia=Krakow@KRK,Danzica=Gdansk@GDN,Breslavia=Wroclaw@WRO',
  TR: 'Istanbul@IST,Cappadocia=Goreme@NAV,Antalya@AYT,Pamukkale@DNZ,Smirne=Izmir@ADB,Bodrum@BJV,Ankara@ESB',
  NO: 'Oslo@OSL,Bergen@BGO,Tromsø=Tromso@TOS,Ålesund=Alesund@AES,Stavanger@SVG',
  SE: 'Stoccolma=Stockholm@STO,Göteborg=Gothenburg@GOT,Malmö=Malmo@MMX,Kiruna@KRN',
  IS: 'Reykjavík=Reykjavik@KEF,Vík=Vik@KEF,Akureyri@AEY,Selfoss@KEF',
  MA: 'Marrakech@RAK,Fès=Fes@FEZ,Casablanca@CMN,Chefchaouen@TNG,Essaouira@ESU,Rabat@RBA,Tangeri=Tangier@TNG,Merzouga@ERH',
  EG: 'Il Cairo=Cairo@CAI,Luxor@LXR,Assuan=Aswan@ASW,Sharm el-Sheikh@SSH,Hurghada@HRG,Marsa Alam@RMF',
  JO: 'Amman@AMM,Petra=Wadi Musa@AMM,Aqaba@AQJ,Wadi Rum@AQJ',
  AE: 'Dubai@DXB,Abu Dhabi@AUH,Ras al-Khaimah=Ras Al Khaimah@RKT',
  US: 'New York@NYC,Los Angeles@LAX,San Francisco@SFO,Las Vegas@LAS,Miami@MIA,Chicago@CHI,Washington=Washington DC@WAS,Boston@BOS,New Orleans@MSY,San Diego@SAN,Seattle@SEA,Orlando@MCO,Honolulu@HNL',
  CA: 'Toronto@YTO,Montréal=Montreal@YMQ,Québec=Quebec City@YQB,Vancouver@YVR,Banff@YYC,Ottawa@YOW,Niagara Falls@YTO',
  MX: 'Città del Messico=Mexico City@MEX,Cancún=Cancun@CUN,Tulum@CUN,Playa del Carmen@CUN,Oaxaca@OAX,Mérida=Merida@MID,Valladolid@CUN,San Cristóbal=San Cristobal de las Casas@TGZ,Guadalajara@GDL',
  CU: 'L’Avana=Havana@HAV,Trinidad@SNU,Varadero@VRA,Viñales=Vinales@HAV',
  CR: 'San José=San Jose@SJO,La Fortuna@SJO,Tamarindo@LIR,Manuel Antonio@SJO,Monteverde@SJO',
  PE: 'Lima@LIM,Cusco=Cuzco@CUZ,Machu Picchu=Aguas Calientes@CUZ,Arequipa@AQP,Puno@JUL',
  BR: 'Rio de Janeiro@RIO,San Paolo=Sao Paulo@SAO,Salvador@SSA,Foz do Iguaçu=Foz do Iguacu@IGU,Florianópolis=Florianopolis@FLN,Fortaleza@FOR',
  AR: 'Buenos Aires@BUE,El Calafate@FTE,Ushuaia@USH,Mendoza@MDZ,Puerto Iguazú=Puerto Iguazu@IGR,Bariloche@BRC,Salta@SLA',
  CL: 'Santiago del Cile=Santiago@SCL,San Pedro de Atacama@CJC,Valparaíso=Valparaiso@SCL,Puerto Natales@PNT',
  TH: 'Bangkok@BKK,Chiang Mai@CNX,Phuket@HKT,Krabi@KBV,Koh Samui@USM,Ayutthaya@BKK,Chiang Rai@CEI,Koh Phangan@USM,Koh Phi Phi@HKT,Pattaya@BKK',
  VN: 'Hanoi@HAN,Ho Chi Minh=Ho Chi Minh City@SGN,Hoi An@DAD,Da Nang@DAD,Hue@HUI,Ha Long@HAN,Sapa@HAN,Ninh Binh@HAN,Phu Quoc@PQC',
  KH: 'Siem Reap@SAI,Phnom Penh@KTI,Sihanoukville@KOS',
  ID: 'Ubud@DPS,Seminyak@DPS,Canggu@DPS,Uluwatu@DPS,Giacarta=Jakarta@CGK,Yogyakarta@YIA,Lombok@LOP,Gili Trawangan@LOP,Labuan Bajo@LBJ',
  MY: 'Kuala Lumpur@KUL,Penang=George Town@PEN,Langkawi@LGK,Malacca=Melaka@KUL,Kota Kinabalu@BKI',
  PH: 'Manila@MNL,Cebu@CEB,El Nido@ENI,Coron@USU,Boracay@MPH,Puerto Princesa@PPS',
  KR: 'Seul=Seoul@SEL,Busan@PUS,Gyeongju@PUS,Jeju@CJU,Jeonju@SEL',
  CN: 'Pechino=Beijing@BJS,Shanghai@SHA,Xi’an=Xi\'an@XIY,Guilin@KWL,Chengdu@CTU,Hangzhou@HGH,Zhangjiajie@DYG,Suzhou@SHA',
  IN: 'Nuova Delhi=New Delhi@DEL,Agra@DEL,Jaipur@JAI,Udaipur@UDR,Jodhpur@JDH,Varanasi@VNS,Mumbai@BOM,Goa@GOI,Kochi@COK',
  LK: 'Colombo@CMB,Kandy@CMB,Ella@CMB,Galle@CMB,Sigiriya@CMB,Mirissa@CMB',
  NP: 'Kathmandu@KTM,Pokhara@PKR,Chitwan@BHR',
  UZ: 'Tashkent@TAS,Samarcanda=Samarkand@SKD,Bukhara@BHK,Khiva@UGC',
  ZA: 'Città del Capo=Cape Town@CPT,Johannesburg@JNB,Durban@DUR,Stellenbosch@CPT,Knysna@GRJ,Hoedspruit@HDS',
  TZ: 'Zanzibar@ZNZ,Arusha@JRO,Dar es Salaam@DAR',
  KE: 'Nairobi@NBO,Mombasa@MBA,Diani=Diani Beach@MBA',
  NA: 'Windhoek@WDH,Swakopmund@WVB',
  AU: 'Sydney@SYD,Melbourne@MEL,Cairns@CNS,Brisbane@BNE,Perth@PER,Adelaide@ADL,Uluru@AYQ,Hobart@HBA',
  NZ: 'Auckland@AKL,Queenstown@ZQN,Wellington@WLG,Christchurch@CHC,Rotorua@ROT'
};

const inItalian = new Intl.DisplayNames(['it'], { type: 'region' });
const inEnglish = new Intl.DisplayNames(['en'], { type: 'region' });

const gateOf = (iata) => {
  const p = placeFrom(iata);
  return p?.iata === iata ? { iata, city: cleanCity(p.city) } : null;
};
function cleanCity(city) {
  return city.split('/')[0].replace(/\s*\([^)]*\)/g, '').trim();
}

const cache = new Map();
// Città proposte per un Paese: quelle più visitate, poi quelle con un aeroporto
export function citiesOf(iso) {
  if (cache.has(iso)) return cache.get(iso);
  const country = inEnglish.of(iso);
  const list = (CITIES[iso] || '').split(',').filter(Boolean).map((entry) => {
    const [names, iata] = entry.split('@');
    const [city, en = city] = names.split('=');
    return { city, query: `${en}, ${country}`, gate: gateOf(iata), country: inItalian.of(iso) };
  });
  const seen = new Set(list.map((c) => stripAccents(c.city)));
  const airports = AIRPORTS.filter((a) => isoOf(a.iata) === iso).sort((a, b) => Boolean(b.isCity) - Boolean(a.isCity));
  for (const a of airports) {
    const city = cleanCity(a.city);
    const key = stripAccents(city);
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ city, query: searchName({ iata: a.iata, city }), gate: { iata: a.iata, city }, country: inItalian.of(iso) });
  }
  cache.set(iso, list);
  return list;
}

export const customCity = (iso, name) => ({ city: name, query: `${name}, ${inEnglish.of(iso)}`, gate: null, country: inItalian.of(iso) });

const country = (iso) => ({ iso, name: inItalian.of(iso) });
export const countryNamed = (name) => country([...new Set(AIRPORTS.map((a) => isoOf(a.iata)))].find((iso) => iso && inItalian.of(iso) === name));
export const countryOf = (iata) => (isoOf(iata) ? country(isoOf(iata)) : null);

const POPULAR = ['JP', 'ES', 'FR', 'PT', 'GR', 'GB', 'US', 'TH'].map(country);
let all = null;
export function findCountries(query) {
  if (!query.trim()) return POPULAR;
  const q = stripAccents(query.trim());
  if (q.length < 2) return [];
  all ||= [...new Set(AIRPORTS.map((a) => isoOf(a.iata)))].filter(Boolean).map(country)
    .map((c) => ({ ...c, keys: [stripAccents(c.name), stripAccents(inEnglish.of(c.iso))] }));
  return all
    .filter((c) => c.keys.some((k) => k.startsWith(q)) && citiesOf(c.iso).length > 1)
    .map(({ iso, name }) => ({ iso, name }))
    .slice(0, 3);
}
