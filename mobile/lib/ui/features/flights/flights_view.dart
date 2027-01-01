import 'package:material_ui/material_ui.dart';
import '../../core/city_airport_data.dart';
import '../trip/trip_view_model.dart';
import 'flights_view_model.dart';

class FlightsView extends StatefulWidget {
  const FlightsView({
    super.key,
    required this.viewModel,
    required this.tripViewModel,
  });

  final FlightsViewModel viewModel;
  final TripViewModel tripViewModel;

  @override
  State<FlightsView> createState() => _FlightsViewState();
}

class _FlightsViewState extends State<FlightsView> {
  String _originInput = 'Roma (ROM)';
  String _destInput = 'Parigi (PAR)';
  final _depCtrl = TextEditingController(text: '2027-02-15');
  final _retCtrl = TextEditingController(text: '2027-02-18');
  int _adults = 1;
  int _children = 0;

  @override
  void dispose() {
    _depCtrl.dispose();
    _retCtrl.dispose();
    super.dispose();
  }

  void _runSearch() {
    widget.viewModel.search(
      origin: extractCityOrIataCode(_originInput),
      destination: extractCityOrIataCode(_destInput),
      departureDate: _depCtrl.text,
      returnDate: _retCtrl.text.trim().isEmpty ? null : _retCtrl.text.trim(),
      passengers: _adults,
      children: _children,
    );
  }

  Widget _buildCityField({
    required String label,
    required String initialValue,
    required ValueChanged<String> onChanged,
  }) {
    return Autocomplete<CityAirportOption>(
      initialValue: TextEditingValue(text: initialValue),
      displayStringForOption: (o) => o.displayLabel,
      optionsBuilder: (textEditingValue) => filterCityAirports(textEditingValue.text),
      onSelected: (option) => onChanged(option.displayLabel),
      fieldViewBuilder: (context, controller, focusNode, onFieldSubmitted) {
        return TextField(
          controller: controller,
          focusNode: focusNode,
          onChanged: onChanged,
          decoration: InputDecoration(
            labelText: label,
            hintText: 'Es. Roma, Milano, Parigi...',
            border: const OutlineInputBorder(),
            isDense: true,
          ),
        );
      },
      optionsViewBuilder: (context, onSelected, options) {
        return Align(
          alignment: Alignment.topLeft,
          child: Material(
            elevation: 4,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 240, maxWidth: 320),
              child: ListView.builder(
                padding: EdgeInsets.zero,
                shrinkWrap: true,
                itemCount: options.length,
                itemBuilder: (context, index) {
                  final o = options.elementAt(index);
                  return ListTile(
                    dense: true,
                    leading: Icon(o.isCity ? Icons.location_city : Icons.flight_takeoff, size: 18),
                    title: Text(o.displayLabel),
                    subtitle: Text(o.subtitle),
                    onTap: () => onSelected(o),
                  );
                },
              ),
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListenableBuilder(
      listenable: widget.viewModel,
      builder: (context, _) {
        final vm = widget.viewModel;
        return Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 900),
            child: Column(
              children: [
                Card(
                  margin: const EdgeInsets.all(16),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          'Cerca Voli Live',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: _buildCityField(
                                label: 'Da (Città o aeroporto)',
                                initialValue: _originInput,
                                onChanged: (v) => _originInput = v,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: _buildCityField(
                                label: 'A (Città o aeroporto)',
                                initialValue: _destInput,
                                onChanged: (v) => _destInput = v,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _depCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Andata (YYYY-MM-DD)',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: TextField(
                                controller: _retCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Ritorno (opz.)',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: DropdownButtonFormField<int>(
                                initialValue: _adults,
                                decoration: const InputDecoration(
                                  labelText: 'Adulti',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                                items: [1, 2, 3, 4]
                                    .map((v) => DropdownMenuItem(value: v, child: Text('$v')))
                                    .toList(),
                                onChanged: (v) => setState(() => _adults = v ?? 1),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: DropdownButtonFormField<int>(
                                initialValue: _children,
                                decoration: const InputDecoration(
                                  labelText: 'Bambini',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                                items: [0, 1, 2, 3]
                                    .map((v) => DropdownMenuItem(value: v, child: Text('$v')))
                                    .toList(),
                                onChanged: (v) => setState(() => _children = v ?? 0),
                              ),
                            ),
                            const SizedBox(width: 12),
                            FilledButton.icon(
                              onPressed: vm.isLoading ? null : _runSearch,
                              icon: const Icon(Icons.search),
                              label: const Text('Cerca'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                if (vm.isLoading)
                  const Expanded(child: Center(child: CircularProgressIndicator()))
                else if (vm.error != null)
                  Expanded(child: Center(child: Text('Errore: ${vm.error}')))
                else if (vm.flights.isEmpty)
                  const Expanded(
                    child: Center(
                      child: Text('Inserisci tratta e date per cercare i voli.'),
                    ),
                  )
                else ...[
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                    child: Row(
                      children: [
                        Chip(
                          avatar: Icon(
                            vm.isLive ? Icons.cloud_done : Icons.offline_bolt,
                            size: 16,
                          ),
                          label: Text(vm.isLive ? 'Dati Live RouteStack' : 'Stima Locale'),
                        ),
                        const Spacer(),
                        Text('${vm.flights.length} risultati'),
                      ],
                    ),
                  ),
                  Expanded(
                    child: ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: vm.flights.length,
                      itemBuilder: (context, index) {
                        final f = vm.flights[index];
                        return Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          child: ListTile(
                            leading: CircleAvatar(child: Text(f.airlineCode)),
                            title: Text('${f.airlineName} · ${f.flightNumber}'),
                            subtitle: Text(
                              '${f.outbound.origin} ${f.outbound.departureTime} → ${f.outbound.destination} ${f.outbound.arrivalTime} (${f.outbound.stops == 0 ? "Diretto" : "${f.outbound.stops} scali"})'
                              '${f.inbound != null ? "\nRitorno: ${f.inbound!.departureTime} → ${f.inbound!.arrivalTime}" : ""}',
                            ),
                            trailing: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  '€ ${f.price}',
                                  style: theme.textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.bold,
                                    color: theme.colorScheme.primary,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'Aggiungi',
                                  style: theme.textTheme.labelSmall,
                                ),
                              ],
                            ),
                            onTap: () {
                              widget.tripViewModel.selectFlight(f);
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text('Volo ${f.flightNumber} aggiunto al viaggio!')),
                              );
                            },
                          ),
                        );
                      },
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}
