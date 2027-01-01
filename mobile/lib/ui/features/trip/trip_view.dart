import 'package:material_ui/material_ui.dart';
import 'trip_view_model.dart';

class TripView extends StatelessWidget {
  const TripView({super.key, required this.viewModel});

  final TripViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) {
        final flight = viewModel.selectedFlight;
        final hotel = viewModel.selectedHotel;
        final activities = viewModel.activities;

        return Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 900),
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  color: theme.colorScheme.primaryContainer,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Row(
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Budget Totale Viaggio',
                              style: theme.textTheme.titleMedium,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '€ ${viewModel.totalBudget}',
                              style: theme.textTheme.headlineMedium?.copyWith(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ],
                        ),
                        const Spacer(),
                        if (viewModel.totalItemsCount > 0)
                          OutlinedButton.icon(
                            onPressed: viewModel.resetTrip,
                            icon: const Icon(Icons.delete_outline),
                            label: const Text('Svuota'),
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text('Volo Selezionato', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                if (flight == null)
                  const Card(
                    child: ListTile(
                      title: Text('Nessun volo selezionato'),
                      subtitle: Text('Vai nella tab Voli per sceglierne uno.'),
                    ),
                  )
                else
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.flight),
                      title: Text('${flight.airlineName} · ${flight.flightNumber}'),
                      subtitle: Text(
                        '${flight.outbound.origin} → ${flight.outbound.destination} (${flight.outbound.departureTime} - ${flight.outbound.arrivalTime})',
                      ),
                      trailing: IconButton(
                        icon: const Icon(Icons.close),
                        onPressed: viewModel.clearFlight,
                      ),
                    ),
                  ),
                const SizedBox(height: 16),
                Text('Hotel Selezionato', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                if (hotel == null)
                  const Card(
                    child: ListTile(
                      title: Text('Nessun hotel selezionato'),
                      subtitle: Text('Vai nella tab Hotel per sceglierne uno.'),
                    ),
                  )
                else
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.hotel),
                      title: Text(hotel.name),
                      subtitle: Text('${hotel.area} · ${hotel.nights} notti · € ${hotel.totalPrice}'),
                      trailing: IconButton(
                        icon: const Icon(Icons.close),
                        onPressed: viewModel.clearHotel,
                      ),
                    ),
                  ),
                const SizedBox(height: 16),
                Text('Attività (${activities.length})', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                if (activities.isEmpty)
                  const Card(
                    child: ListTile(
                      title: Text('Nessuna attività aggiunta'),
                      subtitle: Text('Vai nella tab Attività per pianificare il tuo itinerario.'),
                    ),
                  )
                else
                  ...activities.map(
                    (a) => Card(
                      child: ListTile(
                        leading: const Icon(Icons.local_activity),
                        title: Text(a.title),
                        subtitle: Text('${a.cityName} · € ${a.price}'),
                        trailing: IconButton(
                          icon: const Icon(Icons.close),
                          onPressed: () => viewModel.removeActivity(a.id),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }
}
