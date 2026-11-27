import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/user_session.dart';
import '../../services/api_client.dart';
import '../../state/auth_controller.dart';
import '../../utils/json_utils.dart';
import '../../widgets/data_widgets.dart';

class LeadershipShell extends StatefulWidget {
  const LeadershipShell({super.key, required this.session});

  final UserSession session;

  @override
  State<LeadershipShell> createState() => _LeadershipShellState();
}

class _LeadershipShellState extends State<LeadershipShell> {
  late final ApiClient _api;
  Map<String, dynamic> _overview = {};
  List<Map<String, dynamic>> _incidents = [];
  bool _loading = true;
  String? _error;
  int _index = 0;

  bool get _isHeadmaster => widget.session.role == 'headmaster';
  String get _base => _isHeadmaster ? '/headmaster' : '/dean-discipline';
  String get _title =>
      _isHeadmaster ? 'Headmaster Portal' : 'Dean of Discipline';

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
      final results = await Future.wait([
        _api.get('$_base/overview'),
        _api.getList('$_base/incidents'),
      ]);
      if (!mounted) return;
      setState(() {
        _overview = results[0] as Map<String, dynamic>;
        _incidents = results[1] as List<Map<String, dynamic>>;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(_title),
        actions: [
          PopupMenuButton<String>(
            icon: const Icon(Icons.account_circle_outlined),
            onSelected: (value) {
              if (value == 'logout') context.read<AuthController>().logout();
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
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? DataErrorView(message: _error!, onRetry: _load)
          : IndexedStack(
              index: _index,
              children: [_dashboard(), _incidentList()],
            ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (value) => setState(() => _index = value),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard),
            label: 'Overview',
          ),
          NavigationDestination(
            icon: Icon(Icons.warning_amber_outlined),
            selectedIcon: Icon(Icons.warning_rounded),
            label: 'Incidents',
          ),
        ],
      ),
    );
  }

  Widget _dashboard() {
    final totalStudents = asInt(_overview['totalStudents']);
    final totalIncidents = asInt(
      _overview['totalIncidents'] ?? _overview['incidents'],
    );
    final metrics = _isHeadmaster
        ? [
            (
              label: 'Students',
              value: '$totalStudents',
              icon: Icons.groups_outlined,
            ),
            (
              label: 'Staff',
              value: '${asInt(_overview['totalStaff'])}',
              icon: Icons.badge_outlined,
            ),
            (
              label: 'Overall average',
              value: '${asInt(_overview['overallAverage'])}%',
              icon: Icons.trending_up_rounded,
            ),
            (
              label: 'Attendance today',
              value:
                  '${asInt(asMap(_overview['attendanceToday'])['percentage'])}%',
              icon: Icons.event_available_outlined,
            ),
          ]
        : [
            (
              label: 'Students',
              value: '$totalStudents',
              icon: Icons.groups_outlined,
            ),
            (
              label: 'At risk',
              value: '${asInt(_overview['atRiskCount'])}',
              icon: Icons.support_agent_outlined,
            ),
            (
              label: 'Good behaviour',
              value: '${asInt(_overview['goodBehaviourRate'])}%',
              icon: Icons.verified_outlined,
            ),
            (
              label: 'Incidents',
              value: '$totalIncidents',
              icon: Icons.warning_amber_outlined,
            ),
          ];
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
            _isHeadmaster
                ? 'School performance and activity at a glance.'
                : 'Learner wellbeing and behaviour at a glance.',
          ),
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (context, constraints) {
              final columns = constraints.maxWidth > 700 ? 4 : 2;
              final cardWidth =
                  (constraints.maxWidth - (columns - 1) * 10) / columns;
              return Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  for (final metric in metrics)
                    SizedBox(
                      width: cardWidth,
                      child: MetricCard(
                        label: metric.label,
                        value: metric.value,
                        icon: metric.icon,
                      ),
                    ),
                ],
              );
            },
          ),
          const SizedBox(height: 18),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Recent incidents',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              TextButton(
                onPressed: () => setState(() => _index = 1),
                child: const Text('View all'),
              ),
            ],
          ),
          if (_incidents.isEmpty)
            const DataEmptyView(
              title: 'No incidents recorded',
              message: 'New incident records will appear here.',
              icon: Icons.check_circle_outline,
            )
          else
            ..._incidents.take(8).map(_incidentTile),
          if (_isHeadmaster) ...[
            const SizedBox(height: 18),
            Text(
              'Recent school activity',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            ...asMapList(_overview['recentActivity']).map(
              (activity) => Card(
                child: ListTile(
                  leading: const Icon(Icons.history_rounded),
                  title: Text(
                    asString(activity['action']).isEmpty
                        ? 'School activity'
                        : asString(activity['action']),
                  ),
                  subtitle: Text(asString(activity['details'])),
                ),
              ),
            ),
          ] else ...[
            const SizedBox(height: 18),
            Text(
              'Learners needing support',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            ...asMapList(_overview['atRiskStudents'])
                .take(8)
                .map(
                  (student) => Card(
                    child: ListTile(
                      leading: const Icon(Icons.support_agent_rounded),
                      title: Text(asString(student['name'])),
                      subtitle: Text(
                        '${asString(student['class'])} · ${asString(student['behaviorStatus'])}',
                      ),
                    ),
                  ),
                ),
          ],
        ],
      ),
    );
  }

  Widget _incidentList() {
    if (_incidents.isEmpty) {
      return const DataEmptyView(
        title: 'No incidents recorded',
        message: 'Incident records will appear here.',
        icon: Icons.check_circle_outline,
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(12),
        children: _incidents.map(_incidentTile).toList(),
      ),
    );
  }

  Widget _incidentTile(Map<String, dynamic> incident) {
    final student = asMap(incident['student']);
    return Card(
      child: ListTile(
        leading: Icon(
          Icons.warning_amber_rounded,
          color: asString(incident['severity']).toLowerCase() == 'serious'
              ? Theme.of(context).colorScheme.error
              : Theme.of(context).colorScheme.primary,
        ),
        title: Text(
          asString(student['name']).isEmpty
              ? 'Student incident'
              : asString(student['name']),
        ),
        subtitle: Text(
          '${asString(incident['severity'])} · ${asString(incident['description'] ?? incident['type'])}',
        ),
        trailing: Text(asString(student['class'])),
        isThreeLine: true,
      ),
    );
  }
}
