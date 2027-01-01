import 'package:flutter/foundation.dart';
import '../../../data/models/travel_models.dart';
import '../../../data/repositories/travel_repository.dart';

class ActivitiesViewModel extends ChangeNotifier {
  ActivitiesViewModel({required this._repository});

  final TravelRepository _repository;

  List<ActivityOffer> _activities = const [];
  List<ActivityOffer> get activities => _activities;

  bool _isLoading = false;
  bool get isLoading => _isLoading;

  bool _isLive = false;
  bool get isLive => _isLive;

  String? _error;
  String? get error => _error;

  Future<void> search({
    required String cityCode,
    required String cityName,
    String? startDate,
  }) async {
    _isLoading = true;
    _error = null;
    notifyListeners();

    try {
      final result = await _repository.searchActivities(
        cityCode: cityCode.trim().toUpperCase(),
        cityName: cityName.trim(),
        startDate: startDate,
      );
      _activities = result.items;
      _isLive = result.isLive;
    } catch (e) {
      _error = e.toString();
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }
}
