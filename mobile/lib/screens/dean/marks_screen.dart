import 'package:flutter/material.dart';

import '../../services/api_client.dart';
import '../../services/dean_repository.dart';
import '../../utils/formatters.dart';
import '../../utils/json_utils.dart';
import '../../widgets/data_widgets.dart';

class MarksScreen extends StatefulWidget {
  const MarksScreen({super.key, required this.repository});

  final DeanRepository repository;

  @override
  State<MarksScreen> createState() => _MarksScreenState();
}

class _MarksScreenState extends State<MarksScreen> {
  final _searchController = TextEditingController();
  late Future<Map<String, dynamic>> _future;
  Map<String, dynamic> _options = const {};
  String _term = '';
  String _className = '';
  String _subject = '';
  String _search = '';
  int _page = 1;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final future = _fetch();
    setState(() => _future = future);
    await future.catchError((_) => <String, dynamic>{});
  }

  Future<Map<String, dynamic>> _fetch() async {
    final data = await widget.repository.marks(
      term: _term,
      className: _className,
      subject: _subject,
      search: _search,
      page: _page,
    );
    if (!mounted) return {};
    _options = asMap(data['options']);
    return data;
  }

  void _changeFilter(void Function() update) {
    setState(() {
      update();
      _page = 1;
    });
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(18),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              children: [
                SearchBar(
                  controller: _searchController,
                  hintText: 'Search student name or ID',
                  leading: const Icon(Icons.search_rounded),
                  trailing: [
                    if (_searchController.text.isNotEmpty)
                      IconButton(
                        tooltip: 'Clear search',
                        icon: const Icon(Icons.clear_rounded),
                        onPressed: () {
                          _searchController.clear();
                          _changeFilter(() => _search = '');
                        },
                      ),
                  ],
                  onSubmitted: (value) =>
                      _changeFilter(() => _search = value.trim()),
                ),
                const SizedBox(height: 14),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final fields = [
                      _filter(
                        'Term',
                        _term,
                        asStringList(_options['terms']),
                        (value) => _changeFilter(() => _term = value),
                      ),
                      _filter(
                        'Class',
                        _className,
                        asStringList(_options['classes']),
                        (value) => _changeFilter(() => _className = value),
                      ),
                      _filter(
                        'Subject',
                        _subject,
                        asStringList(_options['subjects']),
                        (value) => _changeFilter(() => _subject = value),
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
                    _subject.isNotEmpty ||
                    _search.isNotEmpty)
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: () {
                        _searchController.clear();
                        setState(() {
                          _term = '';
                          _className = '';
                          _subject = '';
                          _search = '';
                          _page = 1;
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
            final marks = asMapList(data['marks']);
            return RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${asInt(data['total'])} recorded marks',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                      if (_page > 1)
                        Text(
                          'Page $_page',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (marks.isEmpty)
                    const DataEmptyView(
                      title: 'No matching marks',
                      message: 'Try another student, term, class, or subject.',
                      icon: Icons.fact_check_outlined,
                    )
                  else
                    ...marks.map(_markCard),
                  if (asInt(data['total']) > 0)
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        OutlinedButton.icon(
                          onPressed: _page <= 1
                              ? null
                              : () => _changeFilter(() => _page -= 1),
                          icon: const Icon(Icons.chevron_left_rounded),
                          label: const Text('Previous'),
                        ),
                        const SizedBox(width: 8),
                        OutlinedButton.icon(
                          onPressed: _page >= asInt(data['pages'])
                              ? null
                              : () => _changeFilter(() => _page += 1),
                          icon: const Icon(Icons.chevron_right_rounded),
                          label: const Text('Next'),
                        ),
                      ],
                    ),
                ],
              ),
            );
          },
        ),
      ],
    );
  }

  Widget _filter(
    String label,
    String value,
    List<String> options,
    ValueChanged<String> onChanged,
  ) => DropdownButtonFormField<String>(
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
    onChanged: (next) => onChanged(next ?? ''),
  );

  Widget _markCard(Map<String, dynamic> mark) {
    final student = asMap(mark['student']);
    final teacher = asMap(mark['teacher']);
    final percentage = asDouble(mark['percentage']);
    final low = percentage != null && percentage < 50;
    return Card(
      child: ListTile(
        leading: LearnerAvatar(asString(student['name'])),
        title: Text(asString(student['name'])),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${asString(mark['subject'])} · ${asString(mark['assessmentName'])}',
            ),
            Text(
              '${asString(student['class'])} · ${asString(mark['term'])} · ${asString(teacher['name'])}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            Text(
              formatDateTime(mark['recordedAt']),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
        trailing: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Text(
              formatPercent(percentage),
              style: TextStyle(
                fontWeight: FontWeight.w800,
                color: low
                    ? Theme.of(context).colorScheme.error
                    : Theme.of(context).colorScheme.primary,
              ),
            ),
            Text(
              '${asString(mark['marks'])} / ${asInt(mark['totalMarks'])}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }

  String _message(Object? error) =>
      error is ApiException ? error.message : 'Unable to load recorded marks.';
}
