class FlightLeg {
  final String origin;
  final String destination;
  final String departureTime;
  final String arrivalTime;
  final int durationMinutes;
  final int stops;
  final List<String> layovers;

  const FlightLeg({
    required this.origin,
    required this.destination,
    required this.departureTime,
    required this.arrivalTime,
    required this.durationMinutes,
    required this.stops,
    required this.layovers,
  });

  factory FlightLeg.fromJson(Map<String, dynamic> json) {
    final rawLayovers = json['layovers'] as List<dynamic>? ?? const [];
    return FlightLeg(
      origin: (json['origin'] ?? '').toString(),
      destination: (json['destination'] ?? '').toString(),
      departureTime: (json['departureTime'] ?? '--:--').toString(),
      arrivalTime: (json['arrivalTime'] ?? '--:--').toString(),
      durationMinutes: (json['durationMinutes'] as num?)?.toInt() ?? 120,
      stops: (json['stops'] as num?)?.toInt() ?? 0,
      layovers: rawLayovers.map((e) => e.toString()).toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'origin': origin,
        'destination': destination,
        'departureTime': departureTime,
        'arrivalTime': arrivalTime,
        'durationMinutes': durationMinutes,
        'stops': stops,
        'layovers': layovers,
      };
}

class FlightOffer {
  final String id;
  final String providerName;
  final bool isDemo;
  final String airlineCode;
  final String airlineName;
  final String flightNumber;
  final int price;
  final String cabinLabel;
  final FlightLeg outbound;
  final FlightLeg? inbound;

  const FlightOffer({
    required this.id,
    required this.providerName,
    required this.isDemo,
    required this.airlineCode,
    required this.airlineName,
    required this.flightNumber,
    required this.price,
    required this.cabinLabel,
    required this.outbound,
    this.inbound,
  });

  factory FlightOffer.fromJson(Map<String, dynamic> json) {
    return FlightOffer(
      id: (json['id'] ?? '').toString(),
      providerName: (json['providerName'] ?? 'RouteStack Live').toString(),
      isDemo: json['isDemo'] == true,
      airlineCode: (json['airlineCode'] ?? 'XX').toString(),
      airlineName: (json['airlineName'] ?? 'Airline').toString(),
      flightNumber: (json['flightNumber'] ?? '').toString(),
      price: (json['price'] as num?)?.round() ?? 0,
      cabinLabel: (json['cabinLabel'] ?? 'ECONOMY').toString(),
      outbound: FlightLeg.fromJson(
        (json['outbound'] as Map<String, dynamic>?) ?? const {},
      ),
      inbound: json['inbound'] is Map<String, dynamic>
          ? FlightLeg.fromJson(json['inbound'] as Map<String, dynamic>)
          : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'providerName': providerName,
        'isDemo': isDemo,
        'airlineCode': airlineCode,
        'airlineName': airlineName,
        'flightNumber': flightNumber,
        'price': price,
        'cabinLabel': cabinLabel,
        'outbound': outbound.toJson(),
        'inbound': inbound?.toJson(),
      };
}

class HotelOffer {
  final String id;
  final String providerName;
  final bool isDemo;
  final String name;
  final String area;
  final int stars;
  final double rating;
  final int reviewsCount;
  final int pricePerNight;
  final int totalPrice;
  final int nights;
  final bool breakfastIncluded;
  final bool freeCancellation;
  final List<String> amenities;

  const HotelOffer({
    required this.id,
    required this.providerName,
    required this.isDemo,
    required this.name,
    required this.area,
    required this.stars,
    required this.rating,
    required this.reviewsCount,
    required this.pricePerNight,
    required this.totalPrice,
    required this.nights,
    required this.breakfastIncluded,
    required this.freeCancellation,
    required this.amenities,
  });

  factory HotelOffer.fromJson(Map<String, dynamic> json) {
    final rawAmenities = json['amenities'] as List<dynamic>? ?? const [];
    return HotelOffer(
      id: (json['id'] ?? '').toString(),
      providerName: (json['providerName'] ?? 'RouteStack Live').toString(),
      isDemo: json['isDemo'] == true,
      name: (json['name'] ?? 'Hotel').toString(),
      area: (json['area'] ?? '').toString(),
      stars: (json['stars'] as num?)?.toInt() ?? 4,
      rating: (json['rating'] as num?)?.toDouble() ?? 8.5,
      reviewsCount: (json['reviewsCount'] as num?)?.toInt() ?? 100,
      pricePerNight: (json['pricePerNight'] as num?)?.round() ?? 0,
      totalPrice: (json['totalPrice'] as num?)?.round() ?? 0,
      nights: (json['nights'] as num?)?.toInt() ?? 1,
      breakfastIncluded: json['breakfastIncluded'] == true,
      freeCancellation: json['freeCancellation'] == true,
      amenities: rawAmenities.map((e) => e.toString()).toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'providerName': providerName,
        'isDemo': isDemo,
        'name': name,
        'area': area,
        'stars': stars,
        'rating': rating,
        'reviewsCount': reviewsCount,
        'pricePerNight': pricePerNight,
        'totalPrice': totalPrice,
        'nights': nights,
        'breakfastIncluded': breakfastIncluded,
        'freeCancellation': freeCancellation,
        'amenities': amenities,
      };
}

class ActivityOffer {
  final String id;
  final String cityCode;
  final String cityName;
  final String providerName;
  final String title;
  final String category;
  final double durationHours;
  final int price;
  final double rating;
  final bool skipLine;

  const ActivityOffer({
    required this.id,
    required this.cityCode,
    required this.cityName,
    required this.providerName,
    required this.title,
    required this.category,
    required this.durationHours,
    required this.price,
    required this.rating,
    required this.skipLine,
  });

  factory ActivityOffer.fromJson(Map<String, dynamic> json) {
    return ActivityOffer(
      id: (json['id'] ?? '').toString(),
      cityCode: (json['cityCode'] ?? '').toString(),
      cityName: (json['cityName'] ?? '').toString(),
      providerName: (json['providerName'] ?? 'Selezione Curata').toString(),
      title: (json['title'] ?? '').toString(),
      category: (json['category'] ?? 'Tour guidati').toString(),
      durationHours: (json['durationHours'] as num?)?.toDouble() ?? 2.5,
      price: (json['price'] as num?)?.round() ?? 25,
      rating: (json['rating'] as num?)?.toDouble() ?? 4.8,
      skipLine: json['skipLine'] == true,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'cityCode': cityCode,
        'cityName': cityName,
        'providerName': providerName,
        'title': title,
        'category': category,
        'durationHours': durationHours,
        'price': price,
        'rating': rating,
        'skipLine': skipLine,
      };
}
