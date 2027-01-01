import 'package:flutter/foundation.dart';
import '../../../data/models/travel_models.dart';

class TripViewModel extends ChangeNotifier {
  FlightOffer? _selectedFlight;
  HotelOffer? _selectedHotel;
  final List<ActivityOffer> _activities = [];

  FlightOffer? get selectedFlight => _selectedFlight;
  HotelOffer? get selectedHotel => _selectedHotel;
  List<ActivityOffer> get activities => List.unmodifiable(_activities);

  int get totalBudget {
    final flightCost = _selectedFlight?.price ?? 0;
    final hotelCost = _selectedHotel?.totalPrice ?? 0;
    final activitiesCost = _activities.fold<int>(0, (sum, a) => sum + a.price);
    return flightCost + hotelCost + activitiesCost;
  }

  int get totalItemsCount =>
      (_selectedFlight != null ? 1 : 0) +
      (_selectedHotel != null ? 1 : 0) +
      _activities.length;

  void selectFlight(FlightOffer flight) {
    _selectedFlight = flight;
    notifyListeners();
  }

  void clearFlight() {
    _selectedFlight = null;
    notifyListeners();
  }

  void selectHotel(HotelOffer hotel) {
    _selectedHotel = hotel;
    notifyListeners();
  }

  void clearHotel() {
    _selectedHotel = null;
    notifyListeners();
  }

  void addActivity(ActivityOffer activity) {
    if (!_activities.any((a) => a.id == activity.id)) {
      _activities.add(activity);
      notifyListeners();
    }
  }

  void removeActivity(String id) {
    _activities.removeWhere((a) => a.id == id);
    notifyListeners();
  }

  void resetTrip() {
    _selectedFlight = null;
    _selectedHotel = null;
    _activities.clear();
    notifyListeners();
  }
}
