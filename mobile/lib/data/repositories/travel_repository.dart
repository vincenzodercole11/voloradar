import '../models/travel_models.dart';
import '../services/routestack_service.dart';

class SearchResult<T> {
  final List<T> items;
  final bool isLive;

  const SearchResult({required this.items, required this.isLive});
}

class TravelRepository {
  TravelRepository({required this._service});

  final RouteStackService _service;

  Future<SearchResult<FlightOffer>> searchFlights({
    required String origin,
    required String destination,
    required String departureDate,
    String? returnDate,
    int passengers = 1,
    int children = 0,
    String cabin = 'ECONOMY',
  }) async {
    try {
      final live = await _service.searchFlights(
        origin: origin,
        destination: destination,
        departureDate: departureDate,
        returnDate: returnDate,
        passengers: passengers,
        children: children,
        cabin: cabin,
      );
      if (live.isNotEmpty) {
        live.sort((a, b) => a.price.compareTo(b.price));
        return SearchResult(items: live, isLive: true);
      }
    } catch (_) {
      // Fallback to local estimates if offline or API unavailable
    }

    return SearchResult(
      items: _fallbackFlights(
        origin: origin,
        destination: destination,
        returnDate: returnDate,
        passengers: passengers,
        children: children,
        cabin: cabin,
      ),
      isLive: false,
    );
  }

  Future<SearchResult<HotelOffer>> searchHotels({
    required String cityCode,
    required String cityName,
    required String checkIn,
    required String checkOut,
    int guests = 2,
    int children = 0,
    int rooms = 1,
  }) async {
    try {
      final live = await _service.searchHotels(
        cityCode: cityCode,
        cityName: cityName,
        checkIn: checkIn,
        checkOut: checkOut,
        guests: guests,
        children: children,
        rooms: rooms,
      );
      if (live.isNotEmpty) {
        live.sort((a, b) => a.totalPrice.compareTo(b.totalPrice));
        return SearchResult(items: live, isLive: true);
      }
    } catch (_) {
      // Fallback to local estimates
    }

    return SearchResult(
      items: _fallbackHotels(
        cityCode: cityCode,
        cityName: cityName,
        checkIn: checkIn,
        checkOut: checkOut,
        rooms: rooms,
      ),
      isLive: false,
    );
  }

  Future<SearchResult<ActivityOffer>> searchActivities({
    required String cityCode,
    required String cityName,
    String? startDate,
  }) async {
    try {
      final live = await _service.searchActivities(
        cityCode: cityCode,
        cityName: cityName,
        startDate: startDate,
      );
      if (live.isNotEmpty) {
        return SearchResult(items: live, isLive: true);
      }
    } catch (_) {
      // Fallback to curated catalog
    }

    return SearchResult(
      items: _fallbackActivities(cityCode: cityCode, cityName: cityName),
      isLive: false,
    );
  }

  List<FlightOffer> _fallbackFlights({
    required String origin,
    required String destination,
    String? returnDate,
    required int passengers,
    required int children,
    required String cabin,
  }) {
    final factor = (passengers + children * 0.75) * (returnDate != null ? 1.8 : 1.0);
    final carriers = [
      ('FR', 'Ryanair', 58, '07:15', '09:30', 135, 0),
      ('AZ', 'ITA Airways', 112, '10:20', '12:35', 135, 0),
      ('AF', 'Air France', 129, '14:40', '16:55', 135, 0),
      ('LH', 'Lufthansa', 148, '08:10', '12:25', 255, 1),
    ];

    return carriers.map((c) {
      return FlightOffer(
        id: 'demo-${c.$1}-$origin-$destination',
        providerName: 'Stima VoloRadar',
        isDemo: true,
        airlineCode: c.$1,
        airlineName: c.$2,
        flightNumber: '${c.$1} 204',
        price: (c.$3 * factor).round(),
        cabinLabel: cabin,
        outbound: FlightLeg(
          origin: origin,
          destination: destination,
          departureTime: c.$4,
          arrivalTime: c.$5,
          durationMinutes: c.$6,
          stops: c.$7,
          layovers: c.$7 > 0 ? const ['FRA'] : const [],
        ),
        inbound: returnDate != null
            ? FlightLeg(
                origin: destination,
                destination: origin,
                departureTime: '18:10',
                arrivalTime: '20:25',
                durationMinutes: c.$6,
                stops: c.$7,
                layovers: c.$7 > 0 ? const ['FRA'] : const [],
              )
            : null,
      );
    }).toList();
  }

  List<HotelOffer> _fallbackHotels({
    required String cityCode,
    required String cityName,
    required String checkIn,
    required String checkOut,
    required int rooms,
  }) {
    final start = DateTime.tryParse(checkIn);
    final end = DateTime.tryParse(checkOut);
    final nights = (start != null && end != null)
        ? end.difference(start).inDays.clamp(1, 30)
        : 3;

    final templates = [
      ('Boutique $cityName Centrale', 4, 8.9, 132, true, true),
      ('Urban Suites $cityName', 4, 8.6, 108, false, true),
      ('Grand Hotel $cityName', 5, 9.3, 210, true, true),
    ];

    return templates.asMap().entries.map((entry) {
      final t = entry.value;
      final perNight = t.$4 * rooms;
      return HotelOffer(
        id: 'demo-hotel-$cityCode-${entry.key}',
        providerName: 'Stima VoloRadar',
        isDemo: true,
        name: t.$1,
        area: cityName,
        stars: t.$2,
        rating: t.$3,
        reviewsCount: 340 + entry.key * 95,
        pricePerNight: perNight,
        totalPrice: perNight * nights,
        nights: nights,
        breakfastIncluded: t.$5,
        freeCancellation: t.$6,
        amenities: [
          'Wi-Fi fibra',
          t.$5 ? 'Colazione inclusa' : 'Check-in rapido',
          t.$6 ? 'Cancellazione gratuita' : 'Tariffa standard',
        ],
      );
    }).toList();
  }

  List<ActivityOffer> _fallbackActivities({
    required String cityCode,
    required String cityName,
  }) {
    return [
      ActivityOffer(
        id: 'act-$cityCode-1',
        cityCode: cityCode,
        cityName: cityName,
        providerName: 'Selezione Curata',
        title: '$cityName: tour panoramico del centro storico',
        category: 'Tour guidati',
        durationHours: 2.5,
        price: 24,
        rating: 4.8,
        skipLine: false,
      ),
      ActivityOffer(
        id: 'act-$cityCode-2',
        cityCode: cityCode,
        cityName: cityName,
        providerName: 'Selezione Curata',
        title: 'Museo principale di $cityName (salta-fila)',
        category: 'Musei & Cultura',
        durationHours: 3.0,
        price: 34,
        rating: 4.9,
        skipLine: true,
      ),
      ActivityOffer(
        id: 'act-$cityCode-3',
        cityCode: cityCode,
        cityName: cityName,
        providerName: 'Selezione Curata',
        title: 'Tour gastronomico serale a $cityName',
        category: 'Gastronomia',
        durationHours: 3.0,
        price: 58,
        rating: 4.9,
        skipLine: false,
      ),
    ];
  }
}
