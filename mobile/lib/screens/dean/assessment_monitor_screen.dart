import 'package:flutter/material.dart';

import '../../services/api_client.dart';
import '../../services/dean_repository.dart';
import '../../utils/formatters.dart';
import '../../utils/json_utils.dart';
import '../../widgets/data_widgets.dart';

class AssessmentMonitorScreen extends StatefulWidget {
  const AssessmentMonitorScreen({super.key, required this.repository});

  final DeanRepository repository;

  @override
  State<AssessmentMonitorScreen> createState() =>
      _AssessmentMonitorScreenState();
}

class _AssessmentMonitorScreenState extends State<AssessmentMonitorScreen> {
  final _searchController = TextEditingController();
  late Future<Map<String, dynamic>> _future;
  Map<String, dynamic> _options = const {};
  String _term = '';
  String _className = '';
  String _subject = '';
  String _status = '';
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
    final data = await widget.repository.assessmentMonitor(
      term: _term,
      className: _className,
      subject: _subject,
      status: _status,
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

  Future<void> _showLearners(Map<String, dynamic> assessment) =>
      showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (_) => _AssessmentLearnersSheet(
          repository: widget.repository,
          assessment: assessment,
        ),
      );

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(18),
      children: [
        Container(
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFF0F2B57), Color(0xFF2563EB)],
            ),
            borderRadius: BorderRadius.circular(20),
          ),
          child: const Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'ASSESSMENT COMPLETION',
                style: TextStyle(
                  color: Color(0xFFBFDBFE),
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.1,
                ),
              ),
              SizedBox(height: 8),
              Text(
                'Find every missing submission.',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 23,
                  fontWeight: FontWeight.w800,
                ),
              ),
              SizedBox(height: 8),
              Text(
                'Roster-based coverage using the learners assigned to each assessment.',
                style: TextStyle(color: Color(0xFFDBEAFE), height: 1.5),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                SearchBar(
                  controller: _searchController,
                  hintText: 'Search assessment, module, or class',
                  leading: const Icon(Icons.search_rounded),
                  trailing: [
                    if (_search.isNotEmpty)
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
                const SizedBox(height: 12),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final fields = [
                      _dropdown(
                        'Term',
                        _term,
                        asStringList(_options['terms']),
                        (value) => _changeFilter(() => _term = value),
                      ),
                      _dropdown(
                        'Class',
                        _className,
                        asStringList(_options['classes']),
                        (value) => _changeFilter(() => _className = value),
                      ),
                      _dropdown(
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
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  children: [
                    for (final entry in const {
                      '': 'All',
                      'not_started': 'Not started',
                      'in_progress': 'In progress',
                      'complete': 'Complete',
                    }.entries)
                      ChoiceChip(
                        label: Text(entry.value),
                        selected: _status == entry.key,
                        onSelected: (_) =>
                            _changeFilter(() => _status = entry.key),
                      ),
                  ],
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
            final summary = asMap(data['summary']);
            final assessments = asMapList(data['assessments']);
            return RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                children: [
                  Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: [
                      MetricCard(
                        label: 'Assessments',
                        value: asInt(summary['total']).toString(),
                        detail: 'Matching this selection',
                        icon: Icons.assignment_rounded,
                      ),
                      MetricCard(
                        label: 'Missing marks',
                        value: asInt(summary['missingStudents']).toString(),
                        detail:
                            '${asInt(summary['expectedStudents'])} expected',
                        icon: Icons.person_off_rounded,
                        color: const Color(0xFFEA580C),
                      ),
                      MetricCard(
                        label: 'Completion',
                        value: formatPercent(summary['completionPercentage']),
                        detail:
                            '${asInt(summary['submittedStudents'])} submitted',
                        icon: Icons.check_circle_rounded,
                        color: const Color(0xFF059669),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  if (asInt(summary['duplicateMarkRecords']) > 0)
                    Card(
                      color: Theme.of(context).colorScheme.errorContainer,
                      child: ListTile(
                        leading: const Icon(Icons.warning_amber_rounded),
                        title: Text(
                          '${asInt(summary['duplicateMarkRecords'])} duplicate mark records detected',
                        ),
                        subtitle: const Text(
                          'Each learner is counted once; the latest valid record is shown.',
                        ),
                      ),
                    ),
                  const SizedBox(height: 12),
                  if (assessments.isEmpty)
                    DataEmptyView(
                      title: 'No assessments found',
                      message: 'Try another filter or create an assessment in the teacher portal.',
                      icon: Icons.assignment_outlined,
                    )
                  else
                    ...assessments.map(_assessmentCard),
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

  Widget _dropdown(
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

  Widget _assessmentCard(Map<String, dynamic> assessment) {
    final expected = asInt(assessment['expectedStudents']);
    final submitted = asInt(assessment['submittedStudents']);
    final missing = asInt(assessment['missingStudents']);
    final percentage = asDouble(assessment['completionPercentage']) ?? 0;
    final complete = expected > 0 && missing == 0;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${asString(assessment['assessmentNumber'])} · ${asString(assessment['assessmentType'])}',
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                      Text(
                        '${asString(assessment['module'])} · ${asString(assessment['className'])} · ${asString(assessment['term'])}',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                InfoPill(
                  complete
                      ? 'Complete'
                      : submitted == 0
                      ? 'Not started'
                      : 'In progress',
                  color: complete
                      ? const Color(0xFF059669)
                      : submitted == 0
                      ? Theme.of(context).colorScheme.error
                      : const Color(0xFFB45309),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(child: Text('$submitted of $expected submitted')),
                Text(
                  formatPercent(percentage),
                  style: const TextStyle(fontWeight: FontWeight.w800),
                ),
              ],
            ),
            const SizedBox(height: 6),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(
                value: expected == 0 ? 0 : percentage / 100,
                minHeight: 8,
                backgroundColor: Theme.of(context)
                    .colorScheme
                    .surfaceContainerHighest,
                color: complete
                    ? const Color(0xFF059669)
                    : Theme.of(context).colorScheme.primary,
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 12,
              runSpacing: 6,
              children: [
                Text(
                  'Teacher: ${asString(asMap(assessment['createdBy'])['name'])}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                if (missing > 0)
                  InfoPill(
                    '$missing missing',
                    color: Theme.of(context).colorScheme.error,
                  ),
                if (asInt(assessment['duplicateMarkRecords']) > 0)
                  InfoPill(
                    '${asInt(assessment['duplicateMarkRecords'])} duplicates',
                    color: const Color(0xFFB45309),
                    icon: Icons.warning_amber_rounded,
                  ),
                if (asString(assessment['rosterSource']) == 'current_class')
                  const InfoPill(
                    'Legacy class roster',
                    color: Color(0xFFB45309),
                    icon: Icons.info_outline_rounded,
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: () => _showLearners(assessment),
                icon: const Icon(Icons.group_rounded),
                label: const Text('View learners'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _message(Object? error) => error is ApiException
      ? error.message
      : 'Unable to load assessment completion.';
}

class _AssessmentLearnersSheet extends StatefulWidget {
  const _AssessmentLearnersSheet({
    required this.repository,
    required this.assessment,
  });

  final DeanRepository repository;
  final Map<String, dynamic> assessment;

  @override
  State<_AssessmentLearnersSheet> createState() =>
      _AssessmentLearnersSheetState();
}

class _AssessmentLearnersSheetState extends State<_AssessmentLearnersSheet> {
  String _status = 'all';
  int _page = 1;
  late Future<Map<String, dynamic>> _future;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final future = widget.repository.assessmentStudents(
      asString(widget.assessment['_id']),
      status: _status,
      page: _page,
    );
    setState(() => _future = future);
    await future.catchError((_) => <String, dynamic>{});
  }

  void _change(void Function() update) {
    setState(() {
      update();
      _page = 1;
    });
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final height = MediaQuery.sizeOf(context).height * .88;
    return SizedBox(
      height: height,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 42,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.outlineVariant,
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  '${asString(widget.assessment['assessmentNumber'])} learners',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                Text(
                  '${asString(widget.assessment['module'])} · ${asString(widget.assessment['className'])}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'all', label: Text('All')),
                    ButtonSegment(value: 'submitted', label: Text('Submitted')),
                    ButtonSegment(value: 'missing', label: Text('Missing')),
                  ],
                  selected: {_status},
                  onSelectionChanged: (selection) =>
                      _change(() => _status = selection.first),
                ),
              ],
            ),
          ),
          Expanded(
            child: FutureBuilder<Map<String, dynamic>>(
              future: _future,
              builder: (context, snapshot) {
                if (snapshot.connectionState != ConnectionState.done) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (snapshot.hasError) {
                  return DataErrorView(
                    message: snapshot.error is ApiException
                        ? (snapshot.error as ApiException).message
                        : 'Unable to load learners.',
                    onRetry: _load,
                  );
                }
                final data = snapshot.data ?? {};
                final students = asMapList(data['students']);
                if (students.isEmpty) {
                  return const DataEmptyView(
                    title: 'No learners in this view',
                    message: 'Try another submission status.',
                    icon: Icons.group_outlined,
                  );
                }
                return ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 20),
                  itemCount: students.length + 1,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (_, index) {
                    if (index == students.length) {
                      return Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            OutlinedButton(
                              onPressed: _page <= 1
                                  ? null
                                  : () => _change(() => _page -= 1),
                              child: const Text('Previous'),
                            ),
                            const SizedBox(width: 8),
                            OutlinedButton(
                              onPressed: _page >= asInt(data['pages'])
                                  ? null
                                  : () => _change(() => _page += 1),
                              child: const Text('Next'),
                            ),
                          ],
                        ),
                      );
                    }
                    final item = students[index];
                    final student = asMap(item['student']);
                    final submitted = asString(item['status']) == 'submitted';
                    return ListTile(
                      leading: LearnerAvatar(asString(student['name'])),
                      title: Text(asString(student['name'])),
                      subtitle: Text(
                        '${asString(student['studentId'])} · ${asString(student['class'])}',
                      ),
                      trailing: submitted
                          ? Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  '${asString(item['marks'])} / ${asInt(item['totalMarks'])}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                Text(
                                  formatPercent(item['percentage']),
                                  style: TextStyle(fontSize: 11),
                                ),
                              ],
                            )
                          : const InfoPill(
                              'Not submitted',
                              color: Color(0xFFB91C1C),
                            ),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
