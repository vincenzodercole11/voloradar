import 'package:material_ui/material_ui.dart';
import '../trip/trip_view_model.dart';
import 'hotels_view_model.dart';

class HotelsView extends StatefulWidget {
  const HotelsView({
    super.key,
    required this.viewModel,
    required this.tripViewModel,
  });

  final HotelsViewModel viewModel;
  final TripViewModel tripViewModel;

  @override
  State<HotelsView> createState() => _HotelsViewState();
}

class _HotelsViewState extends State<HotelsView> {
  final _cityCtrl = TextEditingController(text: 'Paris');
  final _checkInCtrl = TextEditingController(text: '2027-02-15');
  final _checkOutCtrl = TextEditingController(text: '2027-02-18');
  int _guests = 2;

  @override
  void dispose() {
    _cityCtrl.dispose();
    _checkInCtrl.dispose();
    _checkOutCtrl.dispose();
    super.dispose();
  }

  void _runSearch() {
    final city = _cityCtrl.text.trim();
    widget.viewModel.search(
      cityCode: city.length >= 3 ? city.substring(0, 3) : city,
      cityName: city,
      checkIn: _checkInCtrl.text.trim(),
      checkOut: _checkOutCtrl.text.trim(),
      guests: _guests,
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
                          'Cerca Hotel Live',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _cityCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Destinazione (es. Paris, Rome)',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _checkInCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Check-in',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: TextField(
                                controller: _checkOutCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Check-out',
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
                                initialValue: _guests,
                                decoration: const InputDecoration(
                                  labelText: 'Ospiti',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                                items: [1, 2, 3, 4]
                                    .map((v) => DropdownMenuItem(value: v, child: Text('$v')))
                                    .toList(),
                                onChanged: (v) => setState(() => _guests = v ?? 2),
                              ),
                            ),
                            const SizedBox(width: 12),
                            FilledButton.icon(
                              onPressed: vm.isLoading ? null : _runSearch,
                              icon: const Icon(Icons.hotel),
                              label: const Text('Cerca Hotel'),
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
                else if (vm.hotels.isEmpty)
                  const Expanded(
                    child: Center(
                      child: Text('Inserisci città e date per cercare gli hotel.'),
                    ),
                  )
                else
                  Expanded(
                    child: ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: vm.hotels.length,
                      itemBuilder: (context, index) {
                        final h = vm.hotels[index];
                        return Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          child: ListTile(
                            leading: CircleAvatar(
                              child: Text('${h.stars}★'),
                            ),
                            title: Text(h.name),
                            subtitle: Text(
                              '${h.area} · ${h.nights} notti · € ${h.pricePerNight}/notte\n'
                              '${h.amenities.take(2).join(" · ")}',
                            ),
                            trailing: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  '€ ${h.totalPrice}',
                                  style: theme.textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.bold,
                                    color: theme.colorScheme.primary,
                                  ),
                                ),
                                Text(
                                  'totale',
                                  style: theme.textTheme.labelSmall,
                                ),
                              ],
                            ),
                            onTap: () {
                              widget.tripViewModel.selectHotel(h);
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text('${h.name} aggiunto al viaggio!')),
                              );
                            },
                          ),
                        );
                      },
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
