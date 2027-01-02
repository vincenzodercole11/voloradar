export const AIRPORTS = [
  // Città (tutti gli aeroporti)
  { iata: 'ROM', city: 'Roma', name: 'Tutti gli aeroporti (FCO, CIA)', country: 'Italia', isCity: true },
  { iata: 'MIL', city: 'Milano', name: 'Tutti gli aeroporti (MXP, LIN, BGY)', country: 'Italia', isCity: true },
  { iata: 'VCE', city: 'Venezia', name: 'Tutti gli aeroporti (VCE, TSF)', country: 'Italia', isCity: true },
  { iata: 'PAR', city: 'Parigi', name: 'Tutti gli aeroporti (CDG, ORY, BVA)', country: 'Francia', isCity: true },
  { iata: 'LON', city: 'Londra', name: 'Tutti gli aeroporti (LHR, LGW, STN, LTN)', country: 'Regno Unito', isCity: true },
  { iata: 'NYC', city: 'New York', name: 'Tutti gli aeroporti (JFK, EWR, LGA)', country: 'USA', isCity: true },
  { iata: 'TYO', city: 'Tokyo', name: 'Tutti gli aeroporti (HND, NRT)', country: 'Giappone', isCity: true },
  { iata: 'STO', city: 'Stoccolma', name: 'Tutti gli aeroporti (ARN, BMA)', country: 'Svezia', isCity: true },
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
  { iata: 'CTA', city: 'Catania', name: 'Fontanarossa', country: 'Italia' },
  { iata: 'PMO', city: 'Palermo', name: 'Falcone e Borsellino', country: 'Italia' },
  { iata: 'TRN', city: 'Torino', name: 'Caselle', country: 'Italia' },
  { iata: 'BRI', city: 'Bari', name: 'Karol Wojtyla', country: 'Italia' },
  { iata: 'BDS', city: 'Brindisi', name: 'Salento', country: 'Italia' },
  { iata: 'CAG', city: 'Cagliari', name: 'Elmas', country: 'Italia' },
  { iata: 'OLB', city: 'Olbia', name: 'Costa Smeralda', country: 'Italia' },
  { iata: 'AHO', city: 'Alghero', name: 'Fertilia', country: 'Italia' },
  { iata: 'FLR', city: 'Firenze', name: 'Peretola', country: 'Italia' },
  { iata: 'PSA', city: 'Pisa', name: 'Galileo Galilei', country: 'Italia' },
  { iata: 'VRN', city: 'Verona', name: 'Valerio Catullo', country: 'Italia' },
  { iata: 'GOA', city: 'Genova', name: 'Cristoforo Colombo', country: 'Italia' },
  { iata: 'SUF', city: 'Lamezia Terme', name: 'Sant\'Eufemia', country: 'Italia' },
  { iata: 'TRS', city: 'Trieste', name: 'Ronchi dei Legionari', country: 'Italia' },
  // Europa
  { iata: 'LHR', city: 'Londra', name: 'Heathrow', country: 'Regno Unito' },
  { iata: 'LGW', city: 'Londra', name: 'Gatwick', country: 'Regno Unito' },
  { iata: 'STN', city: 'Londra', name: 'Stansted', country: 'Regno Unito' },
  { iata: 'LTN', city: 'Londra', name: 'Luton', country: 'Regno Unito' },
  { iata: 'CDG', city: 'Parigi', name: 'Charles de Gaulle', country: 'Francia' },
  { iata: 'ORY', city: 'Parigi', name: 'Orly', country: 'Francia' },
  { iata: 'BVA', city: 'Parigi', name: 'Beauvais', country: 'Francia' },
  { iata: 'NCE', city: 'Nizza', name: 'Côte d\'Azur', country: 'Francia' },
  { iata: 'LYS', city: 'Lione', name: 'Saint-Exupéry', country: 'Francia' },
  { iata: 'MRS', city: 'Marsiglia', name: 'Provence', country: 'Francia' },
  { iata: 'MAD', city: 'Madrid', name: 'Adolfo Suárez Barajas', country: 'Spagna' },
  { iata: 'BCN', city: 'Barcellona', name: 'El Prat', country: 'Spagna' },
  { iata: 'AGP', city: 'Malaga', name: 'Costa del Sol', country: 'Spagna' },
  { iata: 'PMI', city: 'Palma di Maiorca', name: 'Son Sant Joan', country: 'Spagna' },
  { iata: 'IBZ', city: 'Ibiza', name: 'Ibiza Airport', country: 'Spagna' },
  { iata: 'SVQ', city: 'Siviglia', name: 'San Pablo', country: 'Spagna' },
  { iata: 'VLC', city: 'Valencia', name: 'Manises', country: 'Spagna' },
  { iata: 'LIS', city: 'Lisbona', name: 'Humberto Delgado', country: 'Portogallo' },
  { iata: 'OPO', city: 'Porto', name: 'Francisco Sá Carneiro', country: 'Portogallo' },
  { iata: 'FRA', city: 'Francoforte', name: 'Frankfurt am Main', country: 'Germania' },
  { iata: 'MUC', city: 'Monaco di Baviera', name: 'Franz Josef Strauss', country: 'Germania' },
  { iata: 'BER', city: 'Berlino', name: 'Brandenburg', country: 'Germania' },
  { iata: 'DUS', city: 'Düsseldorf', name: 'International', country: 'Germania' },
  { iata: 'HAM', city: 'Amburgo', name: 'Hamburg Airport', country: 'Germania' },
  { iata: 'AMS', city: 'Amsterdam', name: 'Schiphol', country: 'Paesi Bassi' },
  { iata: 'BRU', city: 'Bruxelles', name: 'Zaventem', country: 'Belgio' },
  { iata: 'CRL', city: 'Bruxelles / Charleroi', name: 'Brussels South', country: 'Belgio' },
  { iata: 'ZRH', city: 'Zurigo', name: 'Kloten', country: 'Svizzera' },
  { iata: 'GVA', city: 'Ginevra', name: 'Cointrin', country: 'Svizzera' },
  { iata: 'VIE', city: 'Vienna', name: 'Schwechat', country: 'Austria' },
  { iata: 'PRG', city: 'Praga', name: 'Václav Havel', country: 'Rep. Ceca' },
  { iata: 'BUD', city: 'Budapest', name: 'Ferenc Liszt', country: 'Ungheria' },
  { iata: 'WAW', city: 'Varsavia', name: 'Chopin', country: 'Polonia' },
  { iata: 'KRK', city: 'Cracovia', name: 'John Paul II', country: 'Polonia' },
  { iata: 'ATH', city: 'Atene', name: 'Eleftherios Venizelos', country: 'Grecia' },
  { iata: 'HER', city: 'Heraklion', name: 'Nikos Kazantzakis', country: 'Grecia' },
  { iata: 'JMK', city: 'Mykonos', name: 'Mykonos Airport', country: 'Grecia' },
  { iata: 'JTR', city: 'Santorini', name: 'Thira', country: 'Grecia' },
  { iata: 'DUB', city: 'Dublino', name: 'Dublin Airport', country: 'Irlanda' },
  { iata: 'CPH', city: 'Copenaghen', name: 'Kastrup', country: 'Danimarca' },
  { iata: 'ARN', city: 'Stoccolma', name: 'Arlanda', country: 'Svezia' },
  { iata: 'OSL', city: 'Oslo', name: 'Gardermoen', country: 'Norvegia' },
  { iata: 'HEL', city: 'Helsinki', name: 'Vantaa', country: 'Finlandia' },
  { iata: 'IST', city: 'Istanbul', name: 'Istanbul Airport', country: 'Turchia' },
  { iata: 'SAW', city: 'Istanbul', name: 'Sabiha Gökçen', country: 'Turchia' },
  { iata: 'MLA', city: 'Malta', name: 'Luqa', country: 'Malta' },
  // Mondo
  { iata: 'JFK', city: 'New York', name: 'John F. Kennedy', country: 'USA' },
  { iata: 'EWR', city: 'New York / Newark', name: 'Newark Liberty', country: 'USA' },
  { iata: 'LAX', city: 'Los Angeles', name: 'International', country: 'USA' },
  { iata: 'MIA', city: 'Miami', name: 'International', country: 'USA' },
  { iata: 'ORD', city: 'Chicago', name: 'O\'Hare', country: 'USA' },
  { iata: 'SFO', city: 'San Francisco', name: 'International', country: 'USA' },
  { iata: 'BOS', city: 'Boston', name: 'Logan', country: 'USA' },
  { iata: 'YYZ', city: 'Toronto', name: 'Pearson', country: 'Canada' },
  { iata: 'YUL', city: 'Montreal', name: 'Trudeau', country: 'Canada' },
  { iata: 'DXB', city: 'Dubai', name: 'International', country: 'Emirati Arabi' },
  { iata: 'DOH', city: 'Doha', name: 'Hamad International', country: 'Qatar' },
  { iata: 'AUH', city: 'Abu Dhabi', name: 'Zayed International', country: 'Emirati Arabi' },
  { iata: 'HND', city: 'Tokyo', name: 'Haneda', country: 'Giappone' },
  { iata: 'NRT', city: 'Tokyo', name: 'Narita', country: 'Giappone' },
  { iata: 'SIN', city: 'Singapore', name: 'Changi', country: 'Singapore' },
  { iata: 'BKK', city: 'Bangkok', name: 'Suvarnabhumi', country: 'Thailandia' },
  { iata: 'GRU', city: 'San Paolo', name: 'Guarulhos', country: 'Brasile' },
  { iata: 'EZE', city: 'Buenos Aires', name: 'Ezeiza', country: 'Argentina' },
  { iata: 'CAI', city: 'Il Cairo', name: 'International', country: 'Egitto' },
  { iata: 'CMN', city: 'Casablanca', name: 'Mohammed V', country: 'Marocco' },
  { iata: 'RAK', city: 'Marrakech', name: 'Menara', country: 'Marocco' },
  { iata: 'SYD', city: 'Sydney', name: 'Kingsford Smith', country: 'Australia' }
];

export function findAirports(query) {
  const raw = (query || '').trim();
  const normalized = raw.replace(/\s*\([^)]*$/, '').trim();
  const q = (normalized || raw).toLowerCase();
  if (!q || /^[^()]+\([a-z]{3}\)$/i.test(raw)) {
    return AIRPORTS.slice(0, 10);
  }
  const matches = AIRPORTS.filter(
    (a) =>
      a.iata.toLowerCase().includes(q) ||
      a.city.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      a.country.toLowerCase().includes(q)
  );
  matches.sort((a, b) => {
    const score = (item) => {
      const iata = item.iata.toLowerCase();
      const city = item.city.toLowerCase();
      if (iata === q) return 0;
      if (city.startsWith(q)) return item.isCity ? 1 : 2;
      if (iata.startsWith(q)) return 3;
      if (city.includes(q)) return 4;
      return 5;
    };
    return score(a) - score(b);
  });
  return matches.slice(0, 10);
}

export function extractIata(inputVal, datasetIata) {
  if (datasetIata && /^[A-Z]{3}$/.test(datasetIata)) return datasetIata;
  const match = (inputVal || '').toUpperCase().match(/\b([A-Z]{3})\b/);
  return match ? match[1] : '';
}
