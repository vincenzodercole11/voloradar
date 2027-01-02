import { WORLD_AIRPORTS_RAW } from './worldAirportsData.js?v=20270102u';

const CITY_COORD_DEFAULTS = {
  ROM: { isoCountry: 'IT', continent: 'EU', lat: 41.9, lon: 12.5, enCity: 'Rome' },
  MIL: { isoCountry: 'IT', continent: 'EU', lat: 45.46, lon: 9.19, enCity: 'Milan' },
  LON: { isoCountry: 'GB', continent: 'EU', lat: 51.51, lon: -0.13, enCity: 'London' },
  PAR: { isoCountry: 'FR', continent: 'EU', lat: 48.86, lon: 2.35, enCity: 'Paris' },
  NYC: { isoCountry: 'US', continent: 'NA', lat: 40.71, lon: -74.01, enCity: 'New York' },
  TYO: { isoCountry: 'JP', continent: 'AS', lat: 35.68, lon: 139.65, enCity: 'Tokyo' },
  STO: { isoCountry: 'SE', continent: 'EU', lat: 59.33, lon: 18.07, enCity: 'Stockholm' },
  BUE: { isoCountry: 'AR', continent: 'SA', lat: -34.6, lon: -58.38, enCity: 'Buenos Aires' },
  SAO: { isoCountry: 'BR', continent: 'SA', lat: -23.55, lon: -46.63, enCity: 'Sao Paulo' },
  RIO: { isoCountry: 'BR', continent: 'SA', lat: -22.91, lon: -43.17, enCity: 'Rio de Janeiro' },
  CHI: { isoCountry: 'US', continent: 'NA', lat: 41.88, lon: -87.63, enCity: 'Chicago' },
  WAS: { isoCountry: 'US', continent: 'NA', lat: 38.91, lon: -77.04, enCity: 'Washington' },
  YTO: { isoCountry: 'CA', continent: 'NA', lat: 43.65, lon: -79.38, enCity: 'Toronto' },
  YMQ: { isoCountry: 'CA', continent: 'NA', lat: 45.5, lon: -73.57, enCity: 'Montreal' },
  SEL: { isoCountry: 'KR', continent: 'AS', lat: 37.57, lon: 126.98, enCity: 'Seoul' },
  OSA: { isoCountry: 'JP', continent: 'AS', lat: 34.69, lon: 135.5, enCity: 'Osaka' },
  BJS: { isoCountry: 'CN', continent: 'AS', lat: 39.9, lon: 116.41, enCity: 'Beijing' },
  SHA: { isoCountry: 'CN', continent: 'AS', lat: 31.23, lon: 121.47, enCity: 'Shanghai' }
};

const IT_TO_EN_CITY = {
  roma: 'Rome',
  milano: 'Milan',
  venezia: 'Venice',
  napoli: 'Naples',
  firenze: 'Florence',
  torino: 'Turin',
  genova: 'Genoa',
  londra: 'London',
  parigi: 'Paris',
  nizza: 'Nice',
  lione: 'Lyon',
  marsiglia: 'Marseille',
  barcellona: 'Barcelona',
  siviglia: 'Seville',
  palma: 'Palma de Mallorca',
  minorca: 'Menorca',
  lisbona: 'Lisbon',
  francoforte: 'Frankfurt',
  'monaco di baviera': 'Munich',
  berlino: 'Berlin',
  amburgo: 'Hamburg',
  stoccarda: 'Stuttgart',
  colonia: 'Cologne',
  bruxelles: 'Brussels',
  zurigo: 'Zurich',
  ginevra: 'Geneva',
  basilea: 'Basel',
  vienna: 'Vienna',
  praga: 'Prague',
  varsavia: 'Warsaw',
  cracovia: 'Krakow',
  atene: 'Athens',
  rodi: 'Rhodes',
  corfu: 'Corfu',
  zante: 'Zakynthos',
  creta: 'Heraklion',
  cefalonia: 'Kefalonia',
  dublino: 'Dublin',
  edimburgo: 'Edinburgh',
  copenaghen: 'Copenhagen',
  stoccolma: 'Stockholm',
  spalato: 'Split',
  bucarest: 'Bucharest',
  pechino: 'Beijing',
  seul: 'Seoul',
  'nuova delhi': 'New Delhi',
  'il cairo': 'Cairo',
  'citta del capo': 'Cape Town',
  'citta del messico': 'Mexico City',
  "l'avana": 'Havana',
  'san paolo': 'Sao Paulo',
  'santiago del cile': 'Santiago',
  'isola di pasqua': 'Easter Island',
  'isola di sal': 'Sal',
  giacarta: 'Jakarta'
};

const CURATED_AIRPORTS = [
  // Città multi-aeroporto (qualsiasi scalo della città)
  { iata: 'ROM', city: 'Roma', name: 'Tutti gli aeroporti (FCO, CIA)', country: 'Italia', isCity: true },
  { iata: 'MIL', city: 'Milano', name: 'Tutti gli aeroporti (MXP, LIN, BGY)', country: 'Italia', isCity: true },
  { iata: 'LON', city: 'Londra', name: 'Tutti gli aeroporti (LHR, LGW, STN, LTN, LCY)', country: 'Regno Unito', isCity: true },
  { iata: 'PAR', city: 'Parigi', name: 'Tutti gli aeroporti (CDG, ORY, BVA)', country: 'Francia', isCity: true },
  { iata: 'NYC', city: 'New York', name: 'Tutti gli aeroporti (JFK, EWR, LGA)', country: 'Stati Uniti', isCity: true },
  { iata: 'TYO', city: 'Tokyo', name: 'Tutti gli aeroporti (HND, NRT)', country: 'Giappone', isCity: true },
  { iata: 'STO', city: 'Stoccolma', name: 'Tutti gli aeroporti (ARN, BMA, NYO)', country: 'Svezia', isCity: true },
  { iata: 'BUE', city: 'Buenos Aires', name: 'Tutti gli aeroporti (EZE, AEP)', country: 'Argentina', isCity: true },
  { iata: 'SAO', city: 'San Paolo', name: 'Tutti gli aeroporti (GRU, CGH, VCP)', country: 'Brasile', isCity: true },
  { iata: 'RIO', city: 'Rio de Janeiro', name: 'Tutti gli aeroporti (GIG, SDU)', country: 'Brasile', isCity: true },
  { iata: 'CHI', city: 'Chicago', name: 'Tutti gli aeroporti (ORD, MDW)', country: 'Stati Uniti', isCity: true },
  { iata: 'WAS', city: 'Washington', name: 'Tutti gli aeroporti (IAD, DCA, BWI)', country: 'Stati Uniti', isCity: true },
  { iata: 'YTO', city: 'Toronto', name: 'Tutti gli aeroporti (YYZ, YTZ)', country: 'Canada', isCity: true },
  { iata: 'YMQ', city: 'Montreal', name: 'Tutti gli aeroporti (YUL, YHU)', country: 'Canada', isCity: true },
  { iata: 'SEL', city: 'Seul', name: 'Tutti gli aeroporti (ICN, GMP)', country: 'Corea del Sud', isCity: true },
  { iata: 'OSA', city: 'Osaka', name: 'Tutti gli aeroporti (KIX, ITM)', country: 'Giappone', isCity: true },
  { iata: 'BJS', city: 'Pechino', name: 'Tutti gli aeroporti (PEK, PKX)', country: 'Cina', isCity: true },
  { iata: 'SHA', city: 'Shanghai', name: 'Tutti gli aeroporti (PVG, SHA)', country: 'Cina', isCity: true },

  // Italia
  { iata: 'FCO', city: 'Roma', name: 'Leonardo da Vinci - Fiumicino', country: 'Italia' },
  { iata: 'CIA', city: 'Roma', name: 'Ciampino', country: 'Italia' },
  { iata: 'MXP', city: 'Milano', name: 'Malpensa', country: 'Italia' },
  { iata: 'LIN', city: 'Milano', name: 'Linate', country: 'Italia' },
  { iata: 'BGY', city: 'Milano / Bergamo', name: 'Orio al Serio', country: 'Italia' },
  { iata: 'VCE', city: 'Venezia', name: 'Marco Polo', country: 'Italia' },
  { iata: 'TSF', city: 'Venezia / Treviso', name: 'Antonio Canova', country: 'Italia' },
  { iata: 'NAP', city: 'Napoli', name: 'Capodichino', country: 'Italia' },
  { iata: 'BLQ', city: 'Bologna', name: 'Guglielmo Marconi', country: 'Italia' },
  { iata: 'BRI', city: 'Bari', name: 'Karol Wojtyla', country: 'Italia' },
  { iata: 'BDS', city: 'Brindisi', name: 'Aeroporto del Salento', country: 'Italia' },
  { iata: 'CTA', city: 'Catania', name: 'Fontanarossa', country: 'Italia' },
  { iata: 'PMO', city: 'Palermo', name: 'Falcone e Borsellino', country: 'Italia' },
  { iata: 'TPS', city: 'Trapani', name: 'Vincenzo Florio - Birgi', country: 'Italia' },
  { iata: 'CIY', city: 'Comiso / Ragusa', name: 'Pio La Torre', country: 'Italia' },
  { iata: 'LMP', city: 'Lampedusa', name: 'Aeroporto di Lampedusa', country: 'Italia' },
  { iata: 'PNL', city: 'Pantelleria', name: 'Aeroporto di Pantelleria', country: 'Italia' },
  { iata: 'CAG', city: 'Cagliari', name: 'Elmas', country: 'Italia' },
  { iata: 'OLB', city: 'Olbia', name: 'Costa Smeralda', country: 'Italia' },
  { iata: 'AHO', city: 'Alghero', name: 'Fertilia', country: 'Italia' },
  { iata: 'TRN', city: 'Torino', name: 'Caselle', country: 'Italia' },
  { iata: 'CUF', city: 'Cuneo', name: 'Levaldigi', country: 'Italia' },
  { iata: 'FLR', city: 'Firenze', name: 'Peretola - Amerigo Vespucci', country: 'Italia' },
  { iata: 'PSA', city: 'Pisa', name: 'Galileo Galilei', country: 'Italia' },
  { iata: 'VRN', city: 'Verona', name: 'Valerio Catullo', country: 'Italia' },
  { iata: 'GOA', city: 'Genova', name: 'Cristoforo Colombo', country: 'Italia' },
  { iata: 'TRS', city: 'Trieste', name: 'Ronchi dei Legionari', country: 'Italia' },
  { iata: 'BZO', city: 'Bolzano', name: 'Dolomiti', country: 'Italia' },
  { iata: 'AOI', city: 'Ancona', name: 'Aeroporto delle Marche', country: 'Italia' },
  { iata: 'PEG', city: 'Perugia', name: "San Francesco d'Assisi", country: 'Italia' },
  { iata: 'PSR', city: 'Pescara', name: "Aeroporto d'Abruzzo", country: 'Italia' },
  { iata: 'QSR', city: "Salerno / Costa d'Amalfi", name: 'Pontecagnano', country: 'Italia' },
  { iata: 'SUF', city: 'Lamezia Terme', name: "Sant'Eufemia", country: 'Italia' },
  { iata: 'REG', city: 'Reggio Calabria', name: 'Tito Minniti', country: 'Italia' },
  { iata: 'CRV', city: 'Crotone', name: "Sant'Anna", country: 'Italia' },
  { iata: 'RMI', city: 'Rimini', name: 'Federico Fellini', country: 'Italia' },
  { iata: 'FRL', city: 'Forlì', name: 'Luigi Ridolfi', country: 'Italia' },
  { iata: 'PMF', city: 'Parma', name: 'Giuseppe Verdi', country: 'Italia' },

  // Europa principali & isole
  { iata: 'LHR', city: 'Londra', name: 'Heathrow', country: 'Regno Unito' },
  { iata: 'LGW', city: 'Londra', name: 'Gatwick', country: 'Regno Unito' },
  { iata: 'STN', city: 'Londra', name: 'Stansted', country: 'Regno Unito' },
  { iata: 'LTN', city: 'Londra', name: 'Luton', country: 'Regno Unito' },
  { iata: 'LCY', city: 'Londra', name: 'City Airport', country: 'Regno Unito' },
  { iata: 'CDG', city: 'Parigi', name: 'Charles de Gaulle', country: 'Francia' },
  { iata: 'ORY', city: 'Parigi', name: 'Orly', country: 'Francia' },
  { iata: 'BVA', city: 'Parigi / Beauvais', name: 'Tillé', country: 'Francia' },
  { iata: 'NCE', city: 'Nizza', name: "Côte d'Azur", country: 'Francia' },
  { iata: 'LYS', city: 'Lione', name: 'Saint-Exupéry', country: 'Francia' },
  { iata: 'MRS', city: 'Marsiglia', name: 'Provence', country: 'Francia' },
  { iata: 'MAD', city: 'Madrid', name: 'Adolfo Suárez Barajas', country: 'Spagna' },
  { iata: 'BCN', city: 'Barcellona', name: 'El Prat', country: 'Spagna' },
  { iata: 'AGP', city: 'Malaga', name: 'Costa del Sol', country: 'Spagna' },
  { iata: 'VLC', city: 'Valencia', name: 'Manises', country: 'Spagna' },
  { iata: 'SVQ', city: 'Siviglia', name: 'San Pablo', country: 'Spagna' },
  { iata: 'PMI', city: 'Palma di Maiorca', name: 'Son Sant Joan', country: 'Spagna', kw: 'Maiorca Baleari' },
  { iata: 'IBZ', city: 'Ibiza', name: 'Aeroporto di Ibiza', country: 'Spagna', kw: 'Baleari' },
  { iata: 'MAH', city: 'Minorca', name: 'Mahón', country: 'Spagna', kw: 'Menorca Baleari' },
  { iata: 'TFS', city: 'Tenerife Sud', name: 'Reina Sofía', country: 'Spagna', kw: 'Canarie' },
  { iata: 'TFN', city: 'Tenerife Nord', name: 'Ciudad de La Laguna', country: 'Spagna', kw: 'Canarie' },
  { iata: 'LPA', city: 'Gran Canaria', name: 'Las Palmas', country: 'Spagna', kw: 'Canarie' },
  { iata: 'ACE', city: 'Lanzarote', name: 'César Manrique - Arrecife', country: 'Spagna', kw: 'Canarie' },
  { iata: 'FUE', city: 'Fuerteventura', name: 'El Matorral', country: 'Spagna', kw: 'Canarie' },
  { iata: 'LIS', city: 'Lisbona', name: 'Humberto Delgado', country: 'Portogallo' },
  { iata: 'OPO', city: 'Porto', name: 'Francisco Sá Carneiro', country: 'Portogallo' },
  { iata: 'FNC', city: 'Madeira / Funchal', name: 'Cristiano Ronaldo', country: 'Portogallo' },
  { iata: 'PDL', city: 'Azzorre / Ponta Delgada', name: 'João Paulo II', country: 'Portogallo' },
  { iata: 'FRA', city: 'Francoforte', name: 'Frankfurt am Main', country: 'Germania' },
  { iata: 'MUC', city: 'Monaco di Baviera', name: 'Franz Josef Strauss', country: 'Germania', kw: 'Munich' },
  { iata: 'BER', city: 'Berlino', name: 'Brandenburg', country: 'Germania' },
  { iata: 'DUS', city: 'Düsseldorf', name: 'International', country: 'Germania' },
  { iata: 'HAM', city: 'Amburgo', name: 'Hamburg Airport', country: 'Germania' },
  { iata: 'STR', city: 'Stoccarda', name: 'Stuttgart Airport', country: 'Germania' },
  { iata: 'CGN', city: 'Colonia / Bonn', name: 'Köln Bonn', country: 'Germania' },
  { iata: 'AMS', city: 'Amsterdam', name: 'Schiphol', country: 'Paesi Bassi', kw: 'Olanda' },
  { iata: 'BRU', city: 'Bruxelles', name: 'Zaventem', country: 'Belgio' },
  { iata: 'CRL', city: 'Bruxelles / Charleroi', name: 'Brussels South', country: 'Belgio' },
  { iata: 'ZRH', city: 'Zurigo', name: 'Kloten', country: 'Svizzera' },
  { iata: 'GVA', city: 'Ginevra', name: 'Cointrin', country: 'Svizzera' },
  { iata: 'BSL', city: 'Basilea', name: 'EuroAirport', country: 'Svizzera' },
  { iata: 'VIE', city: 'Vienna', name: 'Schwechat', country: 'Austria' },
  { iata: 'PRG', city: 'Praga', name: 'Václav Havel', country: 'Cechia' },
  { iata: 'BUD', city: 'Budapest', name: 'Ferenc Liszt', country: 'Ungheria' },
  { iata: 'WAW', city: 'Varsavia', name: 'Chopin', country: 'Polonia' },
  { iata: 'KRK', city: 'Cracovia', name: 'Giovanni Paolo II', country: 'Polonia' },
  { iata: 'ATH', city: 'Atene', name: 'Eleftherios Venizelos', country: 'Grecia' },
  { iata: 'JTR', city: 'Santorini', name: 'Thira', country: 'Grecia', kw: 'Cicladi' },
  { iata: 'JMK', city: 'Mykonos', name: 'Mykonos Airport', country: 'Grecia', kw: 'Cicladi' },
  { iata: 'HER', city: 'Creta / Heraklion', name: 'Nikos Kazantzakis', country: 'Grecia', kw: 'Candia' },
  { iata: 'CHQ', city: 'Creta / Chania', name: 'Ioannis Daskalogiannis', country: 'Grecia', kw: 'La Canea' },
  { iata: 'RHO', city: 'Rodi', name: 'Diagoras', country: 'Grecia', kw: 'Rhodes Dodecaneso' },
  { iata: 'CFU', city: 'Corfù', name: 'Ioannis Kapodistrias', country: 'Grecia', kw: 'Corfu Kerkyra' },
  { iata: 'ZTH', city: 'Zante', name: 'Dionysios Solomos', country: 'Grecia', kw: 'Zakynthos' },
  { iata: 'KGS', city: 'Kos', name: 'Ippocrate', country: 'Grecia' },
  { iata: 'EFL', city: 'Cefalonia', name: 'Anna Pollatou', country: 'Grecia', kw: 'Kefalonia' },
  { iata: 'JSI', city: 'Skiathos', name: 'Alexandros Papadiamantis', country: 'Grecia' },
  { iata: 'DUB', city: 'Dublino', name: 'Dublin Airport', country: 'Irlanda' },
  { iata: 'EDI', city: 'Edimburgo', name: 'Edinburgh Airport', country: 'Regno Unito', kw: 'Scozia' },
  { iata: 'CPH', city: 'Copenaghen', name: 'Kastrup', country: 'Danimarca' },
  { iata: 'ARN', city: 'Stoccolma', name: 'Arlanda', country: 'Svezia' },
  { iata: 'OSL', city: 'Oslo', name: 'Gardermoen', country: 'Norvegia' },
  { iata: 'HEL', city: 'Helsinki', name: 'Vantaa', country: 'Finlandia' },
  { iata: 'KEF', city: 'Reykjavík', name: 'Keflavík Intl', country: 'Islanda' },
  { iata: 'IST', city: 'Istanbul', name: 'Istanbul Airport', country: 'Turchia' },
  { iata: 'SAW', city: 'Istanbul', name: 'Sabiha Gökçen', country: 'Turchia' },
  { iata: 'MLA', city: 'Malta', name: 'Luqa', country: 'Malta' },
  { iata: 'TIA', city: 'Tirana', name: 'Madre Teresa', country: 'Albania' },
  { iata: 'SPU', city: 'Spalato', name: 'Split Airport', country: 'Croazia' },
  { iata: 'DBV', city: 'Dubrovnik', name: 'Ragusa - Čilipi', country: 'Croazia' },
  { iata: 'OTP', city: 'Bucarest', name: 'Henri Coandă - Otopeni', country: 'Romania' },
  { iata: 'SOF', city: 'Sofia', name: 'Sofia Airport', country: 'Bulgaria' },

  // Polinesia, Oceano Indiano, Caraibi, Asia, Africa & Americhe
  { iata: 'BOB', city: 'Bora Bora', name: 'Motu Mute Airport', country: 'Polinesia Francese', kw: 'Tahiti Oceania' },
  { iata: 'PPT', city: 'Tahiti / Papeete', name: "Fa'a'ā Intl", country: 'Polinesia Francese', kw: 'Oceania' },
  { iata: 'MOZ', city: 'Moorea', name: 'Temae Airport', country: 'Polinesia Francese', kw: 'Tahiti' },
  { iata: 'HUH', city: 'Huahine', name: 'Fare Airport', country: 'Polinesia Francese' },
  { iata: 'RFP', city: 'Raiatea', name: 'Uturoa Airport', country: 'Polinesia Francese' },
  { iata: 'RGI', city: 'Rangiroa', name: 'Rangiroa Airport', country: 'Polinesia Francese' },
  { iata: 'TIH', city: 'Tikehau', name: 'Tuherahera Airport', country: 'Polinesia Francese' },
  { iata: 'FAV', city: 'Fakarava', name: 'Fakarava Airport', country: 'Polinesia Francese' },
  { iata: 'MAU', city: 'Maupiti', name: 'Maupiti Airport', country: 'Polinesia Francese' },
  { iata: 'NAN', city: 'Fiji / Nadi', name: 'Nadi Intl', country: 'Figi' },
  { iata: 'RAR', city: 'Rarotonga', name: 'Rarotonga Intl', country: 'Isole Cook' },
  { iata: 'NOU', city: 'Nouméa', name: 'La Tontouta Intl', country: 'Nuova Caledonia' },
  { iata: 'MLE', city: 'Malé (Maldive)', name: 'Velana Intl', country: 'Maldive', kw: 'Male Maldives' },
  { iata: 'SEZ', city: 'Mahé (Seychelles)', name: 'Seychelles Intl - Victoria', country: 'Seychelles' },
  { iata: 'PRI', city: 'Praslin (Seychelles)', name: 'Praslin Island Airport', country: 'Seychelles' },
  { iata: 'MRU', city: 'Mauritius', name: 'Sir Seewoosagur Ramgoolam Intl', country: 'Mauritius' },
  { iata: 'RUN', city: 'La Réunion', name: 'Roland Garros - Saint-Denis', country: 'Riunione' },
  { iata: 'ZNZ', city: 'Zanzibar', name: 'Abeid Amani Karume Intl', country: 'Tanzania' },
  { iata: 'NOS', city: 'Nosy Be', name: 'Fascene Airport', country: 'Madagascar' },
  { iata: 'DPS', city: 'Bali / Denpasar', name: 'I Gusti Ngurah Rai Intl', country: 'Indonesia', kw: 'Kuta Ubud' },
  { iata: 'CGK', city: 'Giacarta', name: 'Soekarno-Hatta Intl', country: 'Indonesia', kw: 'Jakarta' },
  { iata: 'HKT', city: 'Phuket', name: 'Phuket Intl', country: 'Thailandia' },
  { iata: 'USM', city: 'Koh Samui', name: 'Samui Intl', country: 'Thailandia' },
  { iata: 'BKK', city: 'Bangkok', name: 'Suvarnabhumi', country: 'Thailandia' },
  { iata: 'DMK', city: 'Bangkok', name: 'Don Mueang', country: 'Thailandia' },
  { iata: 'SIN', city: 'Singapore', name: 'Changi', country: 'Singapore' },
  { iata: 'KUL', city: 'Kuala Lumpur', name: 'KLIA Intl', country: 'Malaysia' },
  { iata: 'HND', city: 'Tokyo', name: 'Haneda', country: 'Giappone' },
  { iata: 'NRT', city: 'Tokyo', name: 'Narita', country: 'Giappone' },
  { iata: 'KIX', city: 'Osaka', name: 'Kansai Intl', country: 'Giappone', kw: 'Kyoto' },
  { iata: 'ICN', city: 'Seul', name: 'Incheon Intl', country: 'Corea del Sud', kw: 'Seoul' },
  { iata: 'HKG', city: 'Hong Kong', name: 'Hong Kong Intl', country: 'Hong Kong' },
  { iata: 'PEK', city: 'Pechino', name: 'Capital Intl', country: 'Cina', kw: 'Beijing' },
  { iata: 'PKX', city: 'Pechino', name: 'Daxing Intl', country: 'Cina', kw: 'Beijing' },
  { iata: 'PVG', city: 'Shanghai', name: 'Pudong Intl', country: 'Cina' },
  { iata: 'DEL', city: 'Nuova Delhi', name: 'Indira Gandhi Intl', country: 'India', kw: 'New Delhi' },
  { iata: 'BOM', city: 'Mumbai', name: 'Chhatrapati Shivaji Intl', country: 'India', kw: 'Bombay' },
  { iata: 'CMB', city: 'Colombo', name: 'Bandaranaike Intl', country: 'Sri Lanka' },
  { iata: 'DXB', city: 'Dubai', name: 'Dubai Intl', country: 'Emirati Arabi Uniti' },
  { iata: 'AUH', city: 'Abu Dhabi', name: 'Zayed Intl', country: 'Emirati Arabi Uniti' },
  { iata: 'DOH', city: 'Doha', name: 'Hamad Intl', country: 'Qatar' },
  { iata: 'CAI', city: 'Il Cairo', name: 'Cairo Intl', country: 'Egitto' },
  { iata: 'SSH', city: 'Sharm El Sheikh', name: 'Sharm El Sheikh Intl', country: 'Egitto', kw: 'Mar Rosso' },
  { iata: 'RMF', city: 'Marsa Alam', name: 'Marsa Alam Intl', country: 'Egitto', kw: 'Mar Rosso' },
  { iata: 'HRG', city: 'Hurghada', name: 'Hurghada Intl', country: 'Egitto', kw: 'Mar Rosso' },
  { iata: 'RAK', city: 'Marrakech', name: 'Menara', country: 'Marocco' },
  { iata: 'CMN', city: 'Casablanca', name: 'Mohammed V', country: 'Marocco' },
  { iata: 'TUN', city: 'Tunisi', name: 'Carthage', country: 'Tunisia' },
  { iata: 'SID', city: 'Isola di Sal', name: 'Amílcar Cabral Intl', country: 'Capo Verde' },
  { iata: 'BVC', city: 'Boa Vista', name: 'Aristides Pereira Intl', country: 'Capo Verde' },
  { iata: 'CPT', city: 'Città del Capo', name: 'Cape Town Intl', country: 'Sudafrica' },
  { iata: 'JNB', city: 'Johannesburg', name: 'O.R. Tambo Intl', country: 'Sudafrica' },
  { iata: 'NBO', city: 'Nairobi', name: 'Jomo Kenyatta Intl', country: 'Kenya' },
  { iata: 'MBA', city: 'Mombasa', name: 'Moi Intl', country: 'Kenya' },
  { iata: 'JFK', city: 'New York', name: 'John F. Kennedy', country: 'Stati Uniti' },
  { iata: 'EWR', city: 'New York / Newark', name: 'Newark Liberty', country: 'Stati Uniti' },
  { iata: 'LGA', city: 'New York', name: 'LaGuardia', country: 'Stati Uniti' },
  { iata: 'LAX', city: 'Los Angeles', name: 'LAX Intl', country: 'Stati Uniti' },
  { iata: 'MIA', city: 'Miami', name: 'Miami Intl', country: 'Stati Uniti' },
  { iata: 'SFO', city: 'San Francisco', name: 'SFO Intl', country: 'Stati Uniti' },
  { iata: 'ORD', city: 'Chicago', name: "O'Hare Intl", country: 'Stati Uniti' },
  { iata: 'BOS', city: 'Boston', name: 'Logan Intl', country: 'Stati Uniti' },
  { iata: 'LAS', city: 'Las Vegas', name: 'Harry Reid Intl', country: 'Stati Uniti' },
  { iata: 'MCO', city: 'Orlando', name: 'Orlando Intl', country: 'Stati Uniti' },
  { iata: 'HNL', city: 'Honolulu (Hawaii)', name: 'Daniel K. Inouye Intl', country: 'Stati Uniti', kw: 'Oahu' },
  { iata: 'OGG', city: 'Maui (Hawaii)', name: 'Kahului Airport', country: 'Stati Uniti' },
  { iata: 'YYZ', city: 'Toronto', name: 'Pearson Intl', country: 'Canada' },
  { iata: 'YUL', city: 'Montreal', name: 'Pierre Elliott Trudeau', country: 'Canada' },
  { iata: 'YVR', city: 'Vancouver', name: 'Vancouver Intl', country: 'Canada' },
  { iata: 'CUN', city: 'Cancún', name: 'Cancún Intl', country: 'Messico', kw: 'Riviera Maya' },
  { iata: 'MEX', city: 'Città del Messico', name: 'Benito Juárez Intl', country: 'Messico' },
  { iata: 'HAV', city: "L'Avana", name: 'José Martí Intl', country: 'Cuba', kw: 'Havana' },
  { iata: 'PUJ', city: 'Punta Cana', name: 'Punta Cana Intl', country: 'Repubblica Dominicana', kw: 'Santo Domingo' },
  { iata: 'LRM', city: 'La Romana', name: 'Casa de Campo Intl', country: 'Repubblica Dominicana' },
  { iata: 'SDQ', city: 'Santo Domingo', name: 'Las Américas Intl', country: 'Repubblica Dominicana' },
  { iata: 'MBJ', city: 'Montego Bay', name: 'Sangster Intl', country: 'Giamaica' },
  { iata: 'AUA', city: 'Aruba', name: 'Queen Beatrix Intl', country: 'Aruba' },
  { iata: 'NAS', city: 'Nassau', name: 'Lynden Pindling Intl', country: 'Bahamas' },
  { iata: 'GRU', city: 'San Paolo', name: 'Guarulhos Intl', country: 'Brasile', kw: 'Sao Paulo' },
  { iata: 'GIG', city: 'Rio de Janeiro', name: 'Galeão Intl', country: 'Brasile' },
  { iata: 'EZE', city: 'Buenos Aires', name: 'Ministro Pistarini - Ezeiza', country: 'Argentina' },
  { iata: 'LIM', city: 'Lima', name: 'Jorge Chávez Intl', country: 'Perù' },
  { iata: 'BOG', city: 'Bogotà', name: 'El Dorado Intl', country: 'Colombia' },
  { iata: 'SCL', city: 'Santiago del Cile', name: 'Arturo Merino Benítez', country: 'Cile' },
  { iata: 'IPC', city: 'Isola di Pasqua', name: 'Mataveri Intl', country: 'Cile', kw: 'Rapa Nui Easter Island' },
  { iata: 'SYD', city: 'Sydney', name: 'Kingsford Smith', country: 'Australia' },
  { iata: 'MEL', city: 'Melbourne', name: 'Tullamarine', country: 'Australia' },
  { iata: 'AKL', city: 'Auckland', name: 'Auckland Intl', country: 'Nuova Zelanda' }
];

function stripAccents(str) {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const airportByIata = new Map();

function buildFullCatalog() {
  const rawByIata = new Map();
  const lines = WORLD_AIRPORTS_RAW.trim().split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const [iata, city, name, country, isoCountry, continent, lat, lon, kw] = line.split('|');
    if (!iata) continue;
    rawByIata.set(iata, {
      iata,
      city: city || name || iata,
      name: name || city || iata,
      country: country || '',
      isoCountry: isoCountry || '',
      continent: continent || '',
      lat: Number(lat) || 0,
      lon: Number(lon) || 0,
      kw: kw || ''
    });
  }

  const seen = new Set();
  const all = [];

  for (const item of CURATED_AIRPORTS) {
    const key = `${item.iata}:${item.isCity ? 'city' : 'apt'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!item.isCity) seen.add(`${item.iata}:apt`);

    const geo = rawByIata.get(item.iata) || CITY_COORD_DEFAULTS[item.iata] || {};
    const merged = {
      ...item,
      isoCountry: geo.isoCountry || '',
      continent: geo.continent || '',
      lat: Number(geo.lat) || 0,
      lon: Number(geo.lon) || 0,
      enCity: geo.enCity || '',
      _cityNorm: stripAccents(item.city),
      _nameNorm: stripAccents(item.name),
      _search: stripAccents(`${item.iata} ${item.city} ${item.name} ${item.country} ${item.kw || ''} ${geo.kw || ''}`)
    };
    all.push(merged);
    if (!airportByIata.has(item.iata)) airportByIata.set(item.iata, merged);
  }

  for (const geo of rawByIata.values()) {
    if (seen.has(`${geo.iata}:apt`)) continue;
    seen.add(`${geo.iata}:apt`);
    const entry = {
      ...geo,
      _cityNorm: stripAccents(geo.city),
      _nameNorm: stripAccents(geo.name),
      _search: stripAccents(`${geo.iata} ${geo.city} ${geo.name} ${geo.country} ${geo.kw}`)
    };
    all.push(entry);
    if (!airportByIata.has(geo.iata)) airportByIata.set(geo.iata, entry);
  }

  return all;
}

export const AIRPORTS = buildFullCatalog();

export function getAirportByIata(code) {
  return airportByIata.get((code || '').toUpperCase()) || null;
}

const enRegionNames = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    return null;
  }
})();

export function resolveRouteStackDestinationQuery(code, fallbackLabel = '') {
  const apt = getAirportByIata(code);
  const rawCity = (apt?.city || fallbackLabel || code || '')
    .replace(/\s*\([A-Z]{3}\)\s*/g, '')
    .split('/')[0]
    .replace(/\s*\([^)]*\)\s*/g, '')
    .trim();
  const norm = stripAccents(rawCity);
  const enCity = apt?.enCity || IT_TO_EN_CITY[norm] || rawCity;
  const enCountry = apt?.isoCountry && enRegionNames ? enRegionNames.of(apt.isoCountry) : '';
  return enCountry && !enCity.toLowerCase().includes(enCountry.toLowerCase())
    ? `${enCity}, ${enCountry}`
    : enCity;
}

export function findAirports(query) {
  const raw = (query || '').trim();
  const cleaned = raw.replace(/\s*\([^)]*$/, '').trim();
  const qNorm = stripAccents(cleaned || raw);

  if (!qNorm || /^[^()]+\([a-z]{3}\)$/i.test(raw)) {
    return AIRPORTS.slice(0, 12);
  }

  const tokens = qNorm.split(/\s+/).filter(Boolean);
  const matches = [];

  for (let i = 0; i < AIRPORTS.length; i++) {
    const a = AIRPORTS[i];
    let ok = true;
    for (let t = 0; t < tokens.length; t++) {
      if (!a._search.includes(tokens[t])) {
        ok = false;
        break;
      }
    }
    if (ok) matches.push(a);
  }

  matches.sort((a, b) => {
    const score = (item) => {
      const iata = item.iata.toLowerCase();
      if (iata === qNorm) return item.isCity ? 0 : 1;
      if (item._cityNorm === qNorm) return item.isCity ? 2 : 3;
      if (item._cityNorm.startsWith(qNorm)) return item.isCity ? 4 : 5;
      if (item._nameNorm.startsWith(qNorm)) return 6;
      if (iata.startsWith(qNorm)) return 7;
      if (item._cityNorm.includes(qNorm)) return 8;
      if (item._nameNorm.includes(qNorm)) return 9;
      return 10;
    };
    return score(a) - score(b);
  });

  return matches.slice(0, 12);
}

export function extractIata(inputVal, datasetIata) {
  if (datasetIata && /^[A-Z]{3}$/.test(datasetIata)) return datasetIata;
  const paren = (inputVal || '').toUpperCase().match(/\(([A-Z]{3})\)/);
  if (paren) return paren[1];
  const bare = (inputVal || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(bare)) return bare;
  const match = findAirports(inputVal)[0];
  return match ? match.iata : '';
}
