import 'package:flutter/material.dart';

import '../../services/api_client.dart';
import '../../services/dean_repository.dart';
import '../../utils/formatters.dart';
import '../../utils/json_utils.dart';
import '../../widgets/data_widgets.dart';

class OverviewScreen extends StatefulWidget {
  const OverviewScreen({
    super.key,
    required this.repository,
    required this.onNavigate,
  });

  final DeanRepository repository;
  final ValueChanged<int> onNavigate;

  @override
  State<OverviewScreen> createState() => _OverviewScreenState();
}

class _OverviewScreenState extends State<OverviewScreen> {
  late Future<Map<String, dynamic>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.repository.overview();
  }

  Future<void> _refresh() async {
    final future = widget.repository.overview();
    setState(() => _future = future);
    await future.catchError((_) => <String, dynamic>{});
  }

  void _open(int index) => widget.onNavigate(index);

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Map<String, dynamic>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return DataErrorView(
            message: _message(snapshot.error),
            onRetry: _refresh,
          );
        }
        final data = snapshot.data ?? const <String, dynamic>{};
        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            padding: const EdgeInsets.all(18),
            children: [
              _welcome(data),
              const SizedBox(height: 18),
              _metrics(data),
              const SizedBox(height: 18),
              LayoutBuilder(
                builder: (context, constraints) {
                  final wide = constraints.maxWidth >= 900;
                  if (wide) {
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: _attendance(data)),
                        const SizedBox(width: 16),
                        Expanded(child: _quickActions()),
                      ],
                    );
                  }
                  return Column(
                    children: [
                      _attendance(data),
                      const SizedBox(height: 16),
                      _quickActions(),
                    ],
                  );
                },
              ),
              const SizedBox(height: 18),
              _recentMarks(data),
              const SizedBox(height: 18),
              _atRisk(data),
            ],
          ),
        );
      },
    );
  }

  Widget _welcome(Map<String, dynamic> data) {
    final attendance = asMap(data['attendanceToday']);
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF0F2B57), Color(0xFF2563EB)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(22),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.insights_rounded, color: Color(0xFFBFDBFE)),
              const SizedBox(width: 8),
              const Text(
                'ACADEMIC COMMAND CENTRE',
                style: TextStyle(
                  color: Color(0xFFBFDBFE),
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.1,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          const Text(
            'Every learner gets a clear next step.',
            style: TextStyle(
              color: Colors.white,
              fontSize: 24,
              fontWeight: FontWeight.w800,
              height: 1.15,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Live academic performance and attendance for ${asInt(attendance['totalStudents'])} students.',
            style: const TextStyle(color: Color(0xFFDBEAFE), height: 1.5),
          ),
        ],
      ),
    );
  }

  Widget _metrics(Map<String, dynamic> data) {
    final totals = asMap(data['totals']);
    final academic = asMap(data['academic']);
    final cards = [
      MetricCard(
        label: 'Total students',
        value: asInt(totals['students']).toString(),
        detail: '${asInt(totals['classes'])} classes',
        icon: Icons.groups_rounded,
      ),
      MetricCard(
        label: 'Overall average',
        value: formatPercent(academic['averagePercentage']),
        detail: '${asInt(academic['studentsWithMarks'])} learners with marks',
        icon: Icons.trending_up_rounded,
        color: const Color(0xFF059669),
      ),
      MetricCard(
        label: 'Pass rate',
        value: formatPercent(academic['passRate']),
        detail: '${asInt(academic['markRecords'])} valid marks',
        icon: Icons.verified_rounded,
        color: const Color(0xFF7C3AED),
      ),
      MetricCard(
        label: 'Students at risk',
        value: asInt(academic['atRiskStudents']).toString(),
        detail: 'Average below 50%',
        icon: Icons.warning_amber_rounded,
        color: const Color(0xFFEA580C),
      ),
    ];
    return LayoutBuilder(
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
    );
  }

  Widget _attendance(Map<String, dynamic> data) {
    final attendance = asMap(data['attendanceToday']);
    final coverage = asDouble(attendance['coveragePercentage']) ?? 0;
    final presentRate = asDouble(attendance['presentRate']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Today’s academic pulse',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 18),
            Row(
              children: [
                SizedBox(
                  width: 108,
                  height: 108,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      SizedBox(
                        width: 108,
                        height: 108,
                        child: CircularProgressIndicator(
                          value: coverage / 100,
                          strokeWidth: 9,
                          backgroundColor: Theme.of(context)
                              .colorScheme
                              .surfaceContainerHighest,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                      ),
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            formatPercent(coverage, compact: true),
                            style: Theme.of(context).textTheme.titleLarge,
                          ),
                          const Text('marked', style: TextStyle(fontSize: 11)),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 22),
                Expanded(
                  child: Column(
                    children: [
                      _pulseRow(
                        'Students marked',
                        '${asInt(attendance['markedStudents'])} / ${asInt(attendance['totalStudents'])}',
                      ),
                      _pulseRow('Present rate', formatPercent(presentRate)),
                      _pulseRow(
                        'Not marked',
                        asInt(attendance['unmarkedStudents']).toString(),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _pulseRow(String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      children: [
        Expanded(child: Text(label)),
        Text(value, style: const TextStyle(fontWeight: FontWeight.w800)),
      ],
    ),
  );

  Widget _quickActions() {
    final actions = [
      (
        'Performance analysis',
        'Compare subjects and terms',
        Icons.analytics_rounded,
        1,
      ),
      (
        'Recorded marks',
        'Review teacher submissions',
        Icons.fact_check_rounded,
        2,
      ),
      (
        'Student support',
        'Create a focused plan',
        Icons.support_agent_rounded,
        4,
      ),
      (
        'Assessment monitor',
        'Find missing submissions',
        Icons.assignment_rounded,
        5,
      ),
    ];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Quick actions',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 10),
            ...actions.map(
              (action) => ListTile(
                contentPadding: EdgeInsets.zero,
                leading: CircleAvatar(child: Icon(action.$3)),
                title: Text(action.$1),
                subtitle: Text(action.$2),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _open(action.$4),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _recentMarks(Map<String, dynamic> data) {
    final marks = asMapList(data['recentMarks']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Recent marks',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                TextButton(
                  onPressed: () => _open(2),
                  child: const Text('View all'),
                ),
              ],
            ),
            if (marks.isEmpty)
              const DataEmptyView(
                title: 'No marks recorded',
                message: 'Teacher submissions will appear here.',
                icon: Icons.fact_check_outlined,
              )
            else
              ...marks.map((mark) {
                final student = asMap(mark['student']);
                final percentage = asDouble(mark['percentage']);
                return ListTile(
                  contentPadding: const EdgeInsets.symmetric(vertical: 4),
                  leading: LearnerAvatar(asString(student['name'])),
                  title: Text(asString(student['name'])),
                  subtitle: Text(
                    '${asString(mark['subject'])} · ${asString(mark['assessmentName'])}',
                  ),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        formatPercent(percentage),
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          color: percentage != null && percentage < 50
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
                );
              }),
          ],
        ),
      ),
    );
  }

  Widget _atRisk(Map<String, dynamic> data) {
    final students = asMapList(data['atRiskStudents']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Learners needing attention',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 10),
            if (students.isEmpty)
              const DataEmptyView(
                title: 'No current risk flags',
                message: 'No learner with valid marks is below 50%.',
                icon: Icons.check_circle_outline_rounded,
              )
            else
              ...students.map(
                (student) => ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: LearnerAvatar(asString(student['name'])),
                  title: Text(asString(student['name'])),
                  subtitle: Text(
                    '${asString(student['class'])} · ${asString(student['studentId'])}',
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
    );
  }

  String _message(Object? error) => error is ApiException
      ? error.message
      : 'Unable to load the Dean dashboard.';
}
