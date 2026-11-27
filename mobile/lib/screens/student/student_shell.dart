import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/user_session.dart';
import '../../services/api_client.dart';
import '../../state/auth_controller.dart';
import '../../utils/json_utils.dart';
import '../../utils/formatters.dart';
import '../../widgets/data_widgets.dart';
import '../online_assessments/student/student_assessments_screen.dart';

class StudentShell extends StatefulWidget {
  const StudentShell({super.key, required this.session});

  final UserSession session;

  @override
  State<StudentShell> createState() => _StudentShellState();
}

class _StudentShellState extends State<StudentShell> {
  late final ApiClient _api;
  Map<String, dynamic>? _dashboard;
  bool _loading = true;
  String? _error;
  int _index = 0;

  @override
  void initState() {
    super.initState();
    _api = context.read<AuthController>().api;
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await _api.get('/student/dashboard');
      if (mounted) setState(() => _dashboard = data);
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pages = [_overview(), _records('marks'), _records('attendance')];
    const destinations = [
      NavigationDestination(
        icon: Icon(Icons.dashboard_outlined),
        selectedIcon: Icon(Icons.dashboard),
        label: 'Home',
      ),
      NavigationDestination(
        icon: Icon(Icons.grade_outlined),
        selectedIcon: Icon(Icons.grade),
        label: 'Marks',
      ),
      NavigationDestination(
        icon: Icon(Icons.event_available_outlined),
        selectedIcon: Icon(Icons.event_available),
        label: 'Attendance',
      ),
    ];
    return Scaffold(
      appBar: AppBar(
        title: const Text('Student Portal'),
        actions: [
          PopupMenuButton<String>(
            icon: const Icon(Icons.account_circle_outlined),
            onSelected: (value) {
              if (value == 'logout') {
                context.read<AuthController>().logout();
              }
            },
            itemBuilder: (_) => [
              PopupMenuItem(
                enabled: false,
                child: Text('${widget.session.name}\n${widget.session.email}'),
              ),
              const PopupMenuItem(value: 'logout', child: Text('Log out')),
            ],
          ),
        ],
      ),
      body: IndexedStack(index: _index, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: destinations,
      ),
    );
  }

  Widget _overview() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return DataErrorView(message: _error!, onRetry: _load);
    final data = _dashboard ?? {};
    final profile = mapValue(data['profile'] ?? {});
    final marks = (data['marks'] as List? ?? []).map(mapValue).toList();
    final attendance = mapValue(data['attendance'] ?? {});
    final percent = data['average'] == null ? '—' : '${data['average']}%';
    final attendancePercent = attendance['percentage'] == null
        ? '—'
        : '${attendance['percentage']}%';
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Welcome, ${widget.session.name}',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 4),
          Text(
            [
              asString(profile['class']),
              asString(profile['studentId']),
            ].where((s) => s.isNotEmpty).join(' · '),
          ),
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) =>
                      StudentAssessmentsScreen(session: widget.session),
                ),
              ),
              icon: const Icon(Icons.assignment_outlined),
              label: const Text('Open online assessments'),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: MetricCard(
                  label: 'Average',
                  value: percent,
                  icon: Icons.trending_up_rounded,
                  detail: '${marks.length} visible marks',
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: MetricCard(
                  label: 'Attendance',
                  value: attendancePercent,
                  icon: Icons.event_available_rounded,
                  detail: '${asInt(attendance['total'])} recorded days',
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),
          Text('Recent marks', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          if (marks.isEmpty)
            const DataEmptyView(
              title: 'No marks available',
              message: 'Published marks from your teachers will appear here.',
              icon: Icons.grade_outlined,
            )
          else
            ...marks
                .take(8)
                .map(
                  (mark) => Card(
                    child: ListTile(
                      leading: const Icon(Icons.menu_book_outlined),
                      title: Text(
                        asString(mark['subject']).isEmpty
                            ? 'Subject'
                            : asString(mark['subject']),
                      ),
                      subtitle: Text(
                        [
                          asString(mark['term']),
                          asString(mark['assessmentType']),
                        ].where((s) => s.isNotEmpty).join(' · '),
                      ),
                      trailing: Text(
                        '${asString(mark['marks'])}/${asString(mark['totalMarks'])}',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
                ),
        ],
      ),
    );
  }

  Widget _records(String kind) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return DataErrorView(message: _error!, onRetry: _load);
    final data = _dashboard ?? {};
    final isMarks = kind == 'marks';
    final records = isMarks
        ? (data['marks'] as List? ?? []).map(mapValue).toList()
        : (mapValue(data['attendance'] ?? {})['records'] as List? ?? [])
              .map(mapValue)
              .toList();
    if (records.isEmpty)
      return DataEmptyView(
        title: isMarks ? 'No marks available' : 'No attendance records',
        message: isMarks
            ? 'Published marks will show here.'
            : 'Attendance records will show here.',
        icon: isMarks ? Icons.grade_outlined : Icons.event_available_outlined,
      );
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: records.length,
        itemBuilder: (context, i) {
          final record = records[i];
          final title = isMarks
              ? (asString(record['subject']).isEmpty
                    ? 'Subject'
                    : asString(record['subject']))
              : (asString(record['status']).isEmpty
                    ? 'Attendance'
                    : asString(record['status']));
          final subtitle = isMarks
              ? [
                  asString(record['term']),
                  asString(record['assessmentType']),
                  formatDate(record['recordedAt']),
                ].where((s) => s.isNotEmpty).join(' · ')
              : formatDate(record['date']);
          return Card(
            child: ListTile(
              leading: Icon(
                isMarks
                    ? Icons.menu_book_outlined
                    : Icons.event_available_outlined,
              ),
              title: Text(title),
              subtitle: Text(subtitle),
              trailing: isMarks
                  ? Text(
                      '${asString(record['marks'])}/${asString(record['totalMarks'])}',
                    )
                  : null,
            ),
          );
        },
      ),
    );
  }
}
