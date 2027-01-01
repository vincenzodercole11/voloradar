import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../models/travel_models.dart';

class SupabaseConfig {
  static const String url = 'https://rbmgccewdyskizzdspue.supabase.co';
  static const String publishableKey = 'sb_publishable_-svd86DVY_j9vo6EStdBag_hiEsMQMT';
}

List<FlightOffer> _parseFlights(String responseBody) {
  final decoded = jsonDecode(responseBody) as Map<String, dynamic>;
  if (decoded['ok'] != true) return const [];
  final raw = (decoded['items'] as List<dynamic>? ?? const [])
      .cast<Map<String, dynamic>>();
  return raw.map(FlightOffer.fromJson).toList();
}

List<HotelOffer> _parseHotels(String responseBody) {
  final decoded = jsonDecode(responseBody) as Map<String, dynamic>;
  if (decoded['ok'] != true) return const [];
  final raw = (decoded['items'] as List<dynamic>? ?? const [])
      .cast<Map<String, dynamic>>();
  return raw.map(HotelOffer.fromJson).toList();
}

List<ActivityOffer> _parseActivities(String responseBody) {
  final decoded = jsonDecode(responseBody) as Map<String, dynamic>;
  if (decoded['ok'] != true) return const [];
  final raw = (decoded['items'] as List<dynamic>? ?? const [])
      .cast<Map<String, dynamic>>();
  return raw.map(ActivityOffer.fromJson).toList();
}

class RouteStackService {
  RouteStackService({http.Client? client}) : _client = client ?? http.Client();

  final http.Client _client;

  Uri get _endpoint => Uri.parse('${SupabaseConfig.url}/functions/v1/routestack-proxy');

  Map<String, String> get _headers => const {
        'Content-Type': 'application/json; charset=UTF-8',
        'Accept': 'application/json',
        'apikey': SupabaseConfig.publishableKey,
        'Authorization': 'Bearer ${SupabaseConfig.publishableKey}',
      };

  Future<List<FlightOffer>> searchFlights({
    required String origin,
    required String destination,
    required String departureDate,
    String? returnDate,
    int passengers = 1,
    int children = 0,
    String cabin = 'ECONOMY',
  }) async {
    final response = await _client.post(
      _endpoint,
      headers: _headers,
      body: jsonEncode({
        'action': 'flights',
        'params': {
          'origin': origin,
          'destination': destination,
          'departureDate': departureDate,
          if (returnDate != null && returnDate.isNotEmpty) 'returnDate': returnDate,
          'passengers': passengers,
          'children': children,
          'cabin': cabin,
        },
      }),
    );

    if (response.statusCode != 200) {
      throw Exception('Errore ricerca voli (${response.statusCode})');
    }
    return compute(_parseFlights, response.body);
  }

  Future<List<HotelOffer>> searchHotels({
    required String cityCode,
    required String cityName,
    required String checkIn,
    required String checkOut,
    int guests = 2,
    int children = 0,
    int rooms = 1,
  }) async {
    final response = await _client.post(
      _endpoint,
      headers: _headers,
      body: jsonEncode({
        'action': 'hotels',
        'params': {
          'cityCode': cityCode,
          'cityName': cityName,
          'checkIn': checkIn,
          'checkOut': checkOut,
          'guests': guests,
          'children': children,
          'rooms': rooms,
        },
      }),
    );

    if (response.statusCode != 200) {
      throw Exception('Errore ricerca hotel (${response.statusCode})');
    }
    return compute(_parseHotels, response.body);
  }

  Future<List<ActivityOffer>> searchActivities({
    required String cityCode,
    required String cityName,
    String? startDate,
  }) async {
    final response = await _client.post(
      _endpoint,
      headers: _headers,
      body: jsonEncode({
        'action': 'activities',
        'params': {
          'cityCode': cityCode,
          'cityName': cityName,
          if (startDate != null && startDate.isNotEmpty) 'startDate': startDate,
        },
      }),
    );

    if (response.statusCode != 200) {
      throw Exception('Errore ricerca attività (${response.statusCode})');
    }
    return compute(_parseActivities, response.body);
  }
}
