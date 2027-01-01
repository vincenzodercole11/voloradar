import 'package:material_ui/material_ui.dart';
import '../trip/trip_view_model.dart';
import 'activities_view_model.dart';

class ActivitiesView extends StatefulWidget {
  const ActivitiesView({
    super.key,
    required this.viewModel,
    required this.tripViewModel,
  });

  final ActivitiesViewModel viewModel;
  final TripViewModel tripViewModel;

  @override
  State<ActivitiesView> createState() => _ActivitiesViewState();
}

class _ActivitiesViewState extends State<ActivitiesView> {
  final _cityCtrl = TextEditingController(text: 'Paris');

  @override
  void dispose() {
    _cityCtrl.dispose();
    super.dispose();
  }

  void _runSearch() {
    final city = _cityCtrl.text.trim();
    widget.viewModel.search(
      cityCode: city.length >= 3 ? city.substring(0, 3) : city,
      cityName: city,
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
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _cityCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Città per attrazioni e tour',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        FilledButton.icon(
                          onPressed: vm.isLoading ? null : _runSearch,
                          icon: const Icon(Icons.explore),
                          label: const Text('Cerca'),
                        ),
                      ],
                    ),
                  ),
                ),
                if (vm.isLoading)
                  const Expanded(child: Center(child: CircularProgressIndicator()))
                else if (vm.activities.isEmpty)
                  const Expanded(
                    child: Center(
                      child: Text('Cerca una città per scoprire attività ed esperienze.'),
                    ),
                  )
                else
                  Expanded(
                    child: GridView.builder(
                      padding: const EdgeInsets.all(16),
                      gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                        maxCrossAxisExtent: 420,
                        mainAxisExtent: 140,
                        crossAxisSpacing: 12,
                        mainAxisSpacing: 12,
                      ),
                      itemCount: vm.activities.length,
                      itemBuilder: (context, index) {
                        final a = vm.activities[index];
                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  a.title,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: theme.textTheme.titleSmall?.copyWith(
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '${a.category} · ${a.durationHours}h · ★ ${a.rating}',
                                  style: theme.textTheme.bodySmall,
                                ),
                                const Spacer(),
                                Row(
                                  children: [
                                    Text(
                                      '€ ${a.price}',
                                      style: theme.textTheme.titleMedium?.copyWith(
                                        fontWeight: FontWeight.bold,
                                        color: theme.colorScheme.primary,
                                      ),
                                    ),
                                    const Spacer(),
                                    FilledButton.tonal(
                                      onPressed: () {
                                        widget.tripViewModel.addActivity(a);
                                        ScaffoldMessenger.of(context).showSnackBar(
                                          SnackBar(content: Text('${a.title} aggiunta!')),
                                        );
                                      },
                                      child: const Text('Aggiungi'),
                                    ),
                                  ],
                                ),
                              ],
                            ),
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
