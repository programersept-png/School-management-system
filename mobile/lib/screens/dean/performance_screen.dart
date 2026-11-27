import 'package:flutter/material.dart';

import '../../services/api_client.dart';
import '../../services/dean_repository.dart';
import '../../utils/formatters.dart';
import '../../utils/json_utils.dart';
import '../../widgets/data_widgets.dart';

class PerformanceScreen extends StatefulWidget {
  const PerformanceScreen({super.key, required this.repository});

  final DeanRepository repository;

  @override
  State<PerformanceScreen> createState() => _PerformanceScreenState();
}

class _PerformanceScreenState extends State<PerformanceScreen> {
  late Future<Map<String, dynamic>> _future;
  Map<String, dynamic> _options = const {};
  String _term = '';
  String _className = '';
  String _subject = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final future = _fetch();
    setState(() => _future = future);
    await future.catchError((_) => <String, dynamic>{});
  }

  Future<Map<String, dynamic>> _fetch() async {
    final results = await Future.wait([
      widget.repository.performance(
        term: _term,
        className: _className,
        subject: _subject,
      ),
      widget.repository.atRisk(
        term: _term,
        className: _className,
        subject: _subject,
      ),
    ]);
    if (!mounted) return {};
    _options = asMap(results[0]['options']);
    return {...results[0], 'riskStudents': asMapList(results[1]['students'])};
  }

  @override
  Widget build(BuildContext context) {
    final terms = asStringList(_options['terms']);
    final classes = asStringList(_options['classes']);
    final subjects = asStringList(_options['subjects']);
    return ListView(
      padding: const EdgeInsets.all(18),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Analysis filters',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 14),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final fields = [
                      _dropdown(
                        'Academic term',
                        _term,
                        terms,
                        (value) => _term = value ?? '',
                      ),
                      _dropdown(
                        'Current class',
                        _className,
                        classes,
                        (value) => _className = value ?? '',
                      ),
                      _dropdown(
                        'Subject',
                        _subject,
                        subjects,
                        (value) => _subject = value ?? '',
                      ),
                    ];
                    if (constraints.maxWidth < 700) {
                      return Column(
                        children: [
                          for (final field in fields) ...[
                            field,
                            const SizedBox(height: 12),
                          ],
                        ],
                      );
                    }
                    return Row(
                      children: [
                        for (final field in fields)
                          Expanded(
                            child: Padding(
                              padding: const EdgeInsets.only(right: 12),
                              child: field,
                            ),
                          ),
                      ],
                    );
                  },
                ),
                if (_term.isNotEmpty ||
                    _className.isNotEmpty ||
                    _subject.isNotEmpty)
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: () {
                        setState(() {
                          _term = '';
                          _className = '';
                          _subject = '';
                        });
                        _load();
                      },
                      icon: const Icon(Icons.clear_rounded),
                      label: const Text('Clear filters'),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        FutureBuilder<Map<String, dynamic>>(
          future: _future,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const Padding(
                padding: EdgeInsets.all(50),
                child: Center(child: CircularProgressIndicator()),
              );
            }
            if (snapshot.hasError) {
              return DataErrorView(
                message: _message(snapshot.error),
                onRetry: _load,
              );
            }
            final data = snapshot.data ?? {};
            return Column(
              children: [
                RefreshIndicator(onRefresh: _load, child: _content(data)),
              ],
            );
          },
        ),
      ],
    );
  }

  Widget _dropdown(
    String label,
    String value,
    List<String> options,
    ValueChanged<String?> onChanged,
  ) {
    return DropdownButtonFormField<String>(
      initialValue: value,
      isExpanded: true,
      decoration: InputDecoration(labelText: label),
      items: [
        const DropdownMenuItem(value: '', child: Text('All')),
        ...options.map(
          (option) => DropdownMenuItem(
            value: option,
            child: Text(option, overflow: TextOverflow.ellipsis),
          ),
        ),
      ],
      onChanged: (next) {
        onChanged(next);
        _load();
      },
    );
  }

  Widget _content(Map<String, dynamic> data) {
    final bySubject = asMapList(data['bySubject']);
    final byTerm = asMapList(data['byTerm']);
    final risk = asMapList(data['riskStudents']);
    final cards = [
      MetricCard(
        label: 'Average percentage',
        value: formatPercent(data['averagePercentage']),
        detail: '${asInt(data['markRecords'])} valid marks',
        icon: Icons.trending_up_rounded,
      ),
      MetricCard(
        label: 'Pass rate',
        value: formatPercent(data['passRate']),
        detail: 'Marks at 50% or above',
        icon: Icons.verified_rounded,
        color: const Color(0xFF059669),
      ),
      MetricCard(
        label: 'Students with marks',
        value: asInt(data['studentsWithMarks']).toString(),
        detail: 'Unique learners',
        icon: Icons.groups_rounded,
        color: const Color(0xFF7C3AED),
      ),
      MetricCard(
        label: 'Students at risk',
        value: asInt(data['atRiskStudents']).toString(),
        detail: 'Average below 50%',
        icon: Icons.warning_amber_rounded,
        color: const Color(0xFFEA580C),
      ),
    ];
    return ListView(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final columns = constraints.maxWidth < 380
                ? 1
                : constraints.maxWidth < 850
                ? 2
                : 4;
            return GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: cards.length,
              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: columns,
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
                childAspectRatio: columns == 1 ? 2.4 : 1.35,
              ),
              itemBuilder: (_, index) => cards[index],
            );
          },
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Subject comparison',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 14),
                if (bySubject.isEmpty)
                  const DataEmptyView(
                    title: 'No subject data',
                    message:
                        'Try another filter or record assessment marks first.',
                    icon: Icons.bar_chart_rounded,
                  )
                else
                  ...bySubject.map(
                    (item) => _comparisonRow(
                      asString(item['subject']),
                      asDouble(item['averagePercentage']),
                      asInt(item['studentsWithMarks']),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Term comparison',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 12),
                if (byTerm.isEmpty)
                  const DataEmptyView(
                    title: 'No term data',
                    message: 'Valid marks are required for term comparisons.',
                    icon: Icons.show_chart_rounded,
                  )
                else
                  Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: byTerm
                        .map(
                          (item) => Chip(
                            avatar: const Icon(Icons.calendar_month_rounded),
                            label: Text(
                              '${asString(item['term'])} · ${formatPercent(item['averagePercentage'])}',
                            ),
                          ),
                        )
                        .toList(),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Learners below 50%',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 10),
                if (risk.isEmpty)
                  const DataEmptyView(
                    title: 'No risk flags',
                    message: 'No learner in this selection is below 50%.',
                    icon: Icons.check_circle_outline_rounded,
                  )
                else
                  ...risk.map(
                    (student) => ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: LearnerAvatar(asString(student['name'])),
                      title: Text(asString(student['name'])),
                      subtitle: Text(
                        '${asString(student['class'])} · ${asStringList(student['subjects']).join(', ')}',
                      ),
                      trailing: InfoPill(
                        formatPercent(student['averagePercentage']),
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _comparisonRow(String label, double? average, int students) {
    final value = (average ?? 0).clamp(0, 100) / 100;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 9),
      child: Column(
        children: [
          Row(
            children: [
              Expanded(child: Text(label)),
              Text(
                '$students learners',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(width: 12),
              Text(
                formatPercent(average),
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
            ],
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: value,
              minHeight: 7,
              backgroundColor: Theme.of(context)
                  .colorScheme
                  .surfaceContainerHighest,
            ),
          ),
        ],
      ),
    );
  }

  String _message(Object? error) => error is ApiException
      ? error.message
      : 'Unable to load performance analysis.';
}
