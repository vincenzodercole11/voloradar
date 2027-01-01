import 'package:flutter/foundation.dart';
import '../../../data/models/travel_models.dart';
import '../../../data/repositories/travel_repository.dart';

class HotelsViewModel extends ChangeNotifier {
  HotelsViewModel({required this._repository});

  final TravelRepository _repository;

  List<HotelOffer> _hotels = const [];
  List<HotelOffer> get hotels => _hotels;

  bool _isLoading = false;
  bool get isLoading => _isLoading;

  bool _isLive = false;
  bool get isLive => _isLive;

  String? _error;
  String? get error => _error;

  Future<void> search({
    required String cityCode,
    required String cityName,
    required String checkIn,
    required String checkOut,
    int guests = 2,
    int children = 0,
    int rooms = 1,
  }) async {
    _isLoading = true;
    _error = null;
    notifyListeners();

    try {
      final result = await _repository.searchHotels(
        cityCode: cityCode.trim().toUpperCase(),
        cityName: cityName.trim(),
        checkIn: checkIn,
        checkOut: checkOut,
        guests: guests,
        children: children,
        rooms: rooms,
      );
      _hotels = result.items;
      _isLive = result.isLive;
    } catch (e) {
      _error = e.toString();
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }
}
