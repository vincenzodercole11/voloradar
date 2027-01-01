import 'package:material_ui/material_ui.dart';
import 'data/repositories/travel_repository.dart';
import 'data/services/routestack_service.dart';
import 'ui/features/activities/activities_view.dart';
import 'ui/features/activities/activities_view_model.dart';
import 'ui/features/flights/flights_view.dart';
import 'ui/features/flights/flights_view_model.dart';
import 'ui/features/hotels/hotels_view.dart';
import 'ui/features/hotels/hotels_view_model.dart';
import 'ui/features/trip/trip_view.dart';
import 'ui/features/trip/trip_view_model.dart';

void main() {
  final service = RouteStackService();
  final repository = TravelRepository(service: service);

  runApp(
    VoloRadarApp(
      flightsViewModel: FlightsViewModel(repository: repository),
      hotelsViewModel: HotelsViewModel(repository: repository),
      activitiesViewModel: ActivitiesViewModel(repository: repository),
      tripViewModel: TripViewModel(),
    ),
  );
}

class VoloRadarApp extends StatelessWidget {
  const VoloRadarApp({
    super.key,
    required this.flightsViewModel,
    required this.hotelsViewModel,
    required this.activitiesViewModel,
    required this.tripViewModel,
  });

  final FlightsViewModel flightsViewModel;
  final HotelsViewModel hotelsViewModel;
  final ActivitiesViewModel activitiesViewModel;
  final TripViewModel tripViewModel;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'VoloRadar',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0B5FFF),
          brightness: Brightness.light,
        ),
        useMaterial3: true,
      ),
      darkTheme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0B5FFF),
          brightness: Brightness.dark,
        ),
        useMaterial3: true,
      ),
      home: HomeShell(
        flightsViewModel: flightsViewModel,
        hotelsViewModel: hotelsViewModel,
        activitiesViewModel: activitiesViewModel,
        tripViewModel: tripViewModel,
      ),
    );
  }
}

class HomeShell extends StatefulWidget {
  const HomeShell({
    super.key,
    required this.flightsViewModel,
    required this.hotelsViewModel,
    required this.activitiesViewModel,
    required this.tripViewModel,
  });

  final FlightsViewModel flightsViewModel;
  final HotelsViewModel hotelsViewModel;
  final ActivitiesViewModel activitiesViewModel;
  final TripViewModel tripViewModel;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _selectedIndex = 0;

  static const double _largeScreenMinWidth = 600.0;

  @override
  Widget build(BuildContext context) {
    final pages = [
      FlightsView(
        viewModel: widget.flightsViewModel,
        tripViewModel: widget.tripViewModel,
      ),
      HotelsView(
        viewModel: widget.hotelsViewModel,
        tripViewModel: widget.tripViewModel,
      ),
      ActivitiesView(
        viewModel: widget.activitiesViewModel,
        tripViewModel: widget.tripViewModel,
      ),
      TripView(viewModel: widget.tripViewModel),
    ];

    return LayoutBuilder(
      builder: (context, constraints) {
        final isWide = constraints.maxWidth > _largeScreenMinWidth;
        return Scaffold(
          appBar: AppBar(
            title: const Text('VoloRadar'),
            actions: [
              ListenableBuilder(
                listenable: widget.tripViewModel,
                builder: (context, _) {
                  return Padding(
                    padding: const EdgeInsets.only(right: 16),
                    child: Chip(
                      avatar: const Icon(Icons.account_balance_wallet, size: 16),
                      label: Text('€ ${widget.tripViewModel.totalBudget}'),
                    ),
                  );
                },
              ),
            ],
          ),
          body: isWide
              ? Row(
                  children: [
                    NavigationRail(
                      selectedIndex: _selectedIndex,
                      onDestinationSelected: (i) => setState(() => _selectedIndex = i),
                      labelType: NavigationRailLabelType.all,
                      destinations: const [
                        NavigationRailDestination(
                          icon: Icon(Icons.flight_outlined),
                          selectedIcon: Icon(Icons.flight),
                          label: Text('Voli'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.hotel_outlined),
                          selectedIcon: Icon(Icons.hotel),
                          label: Text('Hotel'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.explore_outlined),
                          selectedIcon: Icon(Icons.explore),
                          label: Text('Attività'),
                        ),
                        NavigationRailDestination(
                          icon: Icon(Icons.luggage_outlined),
                          selectedIcon: Icon(Icons.luggage),
                          label: Text('Viaggio'),
                        ),
                      ],
                    ),
                    const VerticalDivider(width: 1),
                    Expanded(child: pages[_selectedIndex]),
                  ],
                )
              : pages[_selectedIndex],
          bottomNavigationBar: isWide
              ? null
              : NavigationBar(
                  selectedIndex: _selectedIndex,
                  onDestinationSelected: (i) => setState(() => _selectedIndex = i),
                  destinations: const [
                    NavigationDestination(
                      icon: Icon(Icons.flight_outlined),
                      selectedIcon: Icon(Icons.flight),
                      label: 'Voli',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.hotel_outlined),
                      selectedIcon: Icon(Icons.hotel),
                      label: 'Hotel',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.explore_outlined),
                      selectedIcon: Icon(Icons.explore),
                      label: 'Attività',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.luggage_outlined),
                      selectedIcon: Icon(Icons.luggage),
                      label: 'Viaggio',
                    ),
                  ],
                ),
        );
      },
    );
  }
}
