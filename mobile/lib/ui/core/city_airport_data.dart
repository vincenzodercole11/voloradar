class CityAirportOption {
  final String code;
  final String city;
  final String subtitle;
  final bool isCity;

  const CityAirportOption({
    required this.code,
    required this.city,
    required this.subtitle,
    this.isCity = false,
  });

  String get displayLabel => '$city ($code)';
}

const List<CityAirportOption> kCityAirportOptions = [
  CityAirportOption(code: 'ROM', city: 'Roma', subtitle: 'Tutti gli aeroporti (FCO, CIA)', isCity: true),
  CityAirportOption(code: 'MIL', city: 'Milano', subtitle: 'Tutti gli aeroporti (MXP, LIN, BGY)', isCity: true),
  CityAirportOption(code: 'PAR', city: 'Parigi', subtitle: 'Tutti gli aeroporti (CDG, ORY, BVA)', isCity: true),
  CityAirportOption(code: 'LON', city: 'Londra', subtitle: 'Tutti gli aeroporti (LHR, LGW, STN)', isCity: true),
  CityAirportOption(code: 'NYC', city: 'New York', subtitle: 'Tutti gli aeroporti (JFK, EWR, LGA)', isCity: true),
  CityAirportOption(code: 'TYO', city: 'Tokyo', subtitle: 'Tutti gli aeroporti (HND, NRT)', isCity: true),
  CityAirportOption(code: 'NAP', city: 'Napoli', subtitle: 'Capodichino'),
  CityAirportOption(code: 'VCE', city: 'Venezia', subtitle: 'Marco Polo / Treviso'),
  CityAirportOption(code: 'BLQ', city: 'Bologna', subtitle: 'Guglielmo Marconi'),
  CityAirportOption(code: 'FLR', city: 'Firenze', subtitle: 'Peretola'),
  CityAirportOption(code: 'CTA', city: 'Catania', subtitle: 'Fontanarossa'),
  CityAirportOption(code: 'PMO', city: 'Palermo', subtitle: 'Falcone e Borsellino'),
  CityAirportOption(code: 'BRI', city: 'Bari', subtitle: 'Karol Wojtyla'),
  CityAirportOption(code: 'TRN', city: 'Torino', subtitle: 'Caselle'),
  CityAirportOption(code: 'CAG', city: 'Cagliari', subtitle: 'Elmas'),
  CityAirportOption(code: 'MAD', city: 'Madrid', subtitle: 'Barajas'),
  CityAirportOption(code: 'BCN', city: 'Barcellona', subtitle: 'El Prat'),
  CityAirportOption(code: 'AMS', city: 'Amsterdam', subtitle: 'Schiphol'),
  CityAirportOption(code: 'BER', city: 'Berlino', subtitle: 'Brandenburg'),
  CityAirportOption(code: 'FRA', city: 'Francoforte', subtitle: 'Frankfurt am Main'),
  CityAirportOption(code: 'MUC', city: 'Monaco di Baviera', subtitle: 'Franz Josef Strauss'),
  CityAirportOption(code: 'LIS', city: 'Lisbona', subtitle: 'Humberto Delgado'),
  CityAirportOption(code: 'VIE', city: 'Vienna', subtitle: 'Schwechat'),
  CityAirportOption(code: 'ZRH', city: 'Zurigo', subtitle: 'Kloten'),
  CityAirportOption(code: 'ATH', city: 'Atene', subtitle: 'Eleftherios Venizelos'),
  CityAirportOption(code: 'IST', city: 'Istanbul', subtitle: 'Tutti gli aeroporti', isCity: true),
  CityAirportOption(code: 'DXB', city: 'Dubai', subtitle: 'International'),
  CityAirportOption(code: 'MIA', city: 'Miami', subtitle: 'International'),
  CityAirportOption(code: 'LAX', city: 'Los Angeles', subtitle: 'International'),
  CityAirportOption(code: 'FCO', city: 'Roma Fiumicino', subtitle: 'Aeroporto specifico'),
  CityAirportOption(code: 'CIA', city: 'Roma Ciampino', subtitle: 'Aeroporto specifico'),
  CityAirportOption(code: 'MXP', city: 'Milano Malpensa', subtitle: 'Aeroporto specifico'),
  CityAirportOption(code: 'BGY', city: 'Bergamo Orio al Serio', subtitle: 'Aeroporto specifico'),
  CityAirportOption(code: 'CDG', city: 'Parigi Charles de Gaulle', subtitle: 'Aeroporto specifico'),
];

List<CityAirportOption> filterCityAirports(String query) {
  final q = query.trim().toLowerCase();
  if (q.isEmpty) return kCityAirportOptions.take(10).toList();
  return kCityAirportOptions
      .where((o) =>
          o.city.toLowerCase().contains(q) ||
          o.code.toLowerCase().contains(q) ||
          o.subtitle.toLowerCase().contains(q))
      .toList();
}

String extractCityOrIataCode(String input) {
  final match = RegExp(r'\(([A-Za-z]{3})\)').firstMatch(input);
  if (match != null) return match.group(1)!.toUpperCase();
  final trimmed = input.trim();
  if (trimmed.length == 3 && RegExp(r'^[A-Za-z]{3}$').hasMatch(trimmed)) {
    return trimmed.toUpperCase();
  }
  final byCity = kCityAirportOptions.where(
    (o) => o.city.toLowerCase() == trimmed.toLowerCase(),
  );
  if (byCity.isNotEmpty) return byCity.first.code;
  return trimmed.toUpperCase();
}
