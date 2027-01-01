import 'package:flutter/foundation.dart';
import '../../../data/models/travel_models.dart';
import '../../../data/repositories/travel_repository.dart';

class FlightsViewModel extends ChangeNotifier {
  FlightsViewModel({required this._repository});

  final TravelRepository _repository;

  List<FlightOffer> _flights = const [];
  List<FlightOffer> get flights => _flights;

  bool _isLoading = false;
  bool get isLoading => _isLoading;

  bool _isLive = false;
  bool get isLive => _isLive;

  String? _error;
  String? get error => _error;

  Future<void> search({
    required String origin,
    required String destination,
    required String departureDate,
    String? returnDate,
    int passengers = 1,
    int children = 0,
    String cabin = 'ECONOMY',
  }) async {
    _isLoading = true;
    _error = null;
    notifyListeners();

    try {
      final result = await _repository.searchFlights(
        origin: origin.trim().toUpperCase(),
        destination: destination.trim().toUpperCase(),
        departureDate: departureDate,
        returnDate: returnDate,
        passengers: passengers,
        children: children,
        cabin: cabin,
      );
      _flights = result.items;
      _isLive = result.isLive;
    } catch (e) {
      _error = e.toString();
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }
}
