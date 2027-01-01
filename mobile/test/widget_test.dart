import 'package:flutter_test/flutter_test.dart';
import 'package:voloradar_mobile/data/models/travel_models.dart';
import 'package:voloradar_mobile/data/repositories/travel_repository.dart';
import 'package:voloradar_mobile/data/services/routestack_service.dart';
import 'package:voloradar_mobile/main.dart';
import 'package:voloradar_mobile/ui/features/activities/activities_view_model.dart';
import 'package:voloradar_mobile/ui/features/flights/flights_view_model.dart';
import 'package:voloradar_mobile/ui/features/hotels/hotels_view_model.dart';
import 'package:voloradar_mobile/ui/features/trip/trip_view_model.dart';

void main() {
  testWidgets('VoloRadarApp renders navigation and budget chip', (tester) async {
    final repo = TravelRepository(service: RouteStackService());
    await tester.pumpWidget(
      VoloRadarApp(
        flightsViewModel: FlightsViewModel(repository: repo),
        hotelsViewModel: HotelsViewModel(repository: repo),
        activitiesViewModel: ActivitiesViewModel(repository: repo),
        tripViewModel: TripViewModel(),
      ),
    );

    expect(find.text('VoloRadar'), findsOneWidget);
    expect(find.text('€ 0'), findsOneWidget);
    expect(find.text('Cerca Voli Live'), findsOneWidget);
  });

  test('FlightOffer JSON round-trip and TripViewModel budget', () {
    final json = {
      'id': 'f1',
      'providerName': 'RouteStack Live',
      'isDemo': false,
      'airlineCode': 'AZ',
      'airlineName': 'ITA Airways',
      'flightNumber': 'AZ 324',
      'price': 190,
      'cabinLabel': 'ECONOMY',
      'outbound': {
        'origin': 'FCO',
        'destination': 'CDG',
        'departureTime': '15:10',
        'arrivalTime': '17:25',
        'durationMinutes': 135,
        'stops': 0,
        'layovers': <String>[],
      },
    };

    final offer = FlightOffer.fromJson(json);
    expect(offer.airlineCode, 'AZ');
    expect(offer.price, 190);
    expect(offer.toJson()['flightNumber'], 'AZ 324');

    final tripVm = TripViewModel();
    tripVm.selectFlight(offer);
    expect(tripVm.totalBudget, 190);
    expect(tripVm.totalItemsCount, 1);
  });
}
