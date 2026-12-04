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
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  int _index = 0;
  String? _selectedClass;
  final Map<String, String> _attendanceStatus = {};

  bool get _isHeadmaster => widget.session.role == 'headmaster';
  String get _base => _isHeadmaster ? '/headmaster' : '/dean-discipline';
  String get _title =>
      _isHeadmaster ? 'Headmaster Portal' : 'Dean of Discipline';

  List<_Section> get _sections => _isHeadmaster
      ? const [
          _Section('Overview', Icons.dashboard_outlined, '/overview'),
          _Section('All reports', Icons.summarize_outlined, '/reports'),
          _Section(
            'Student performance',
            Icons.insights_outlined,
            '/performance',
          ),
          _Section(
            'Learner report options',
            Icons.description_outlined,
            '/learner-reports',
          ),
          _Section(
            'Academic performance',
            Icons.insights_outlined,
            '/academic-overview',
          ),
          _Section('Staff directory', Icons.badge_outlined, '/staff'),
          _Section(
            'Classes & learners',
            Icons.groups_outlined,
            '/classes/roster',
          ),
          _Section(
            'Attendance history',
            Icons.event_available_outlined,
            '/attendance-history',
          ),
          _Section(
            'Behaviour & incidents',
            Icons.shield_outlined,
            '/behaviour-overview',
          ),
          _Section(
            'Notifications',
            Icons.notifications_outlined,
            '/notifications',
          ),
          _Section('Messages', Icons.mail_outline, '/messages'),
          _Section('System logs', Icons.history_rounded, '/logs'),
          _Section('Account settings', Icons.settings_outlined, '/settings'),
          _Section('Help & support', Icons.help_outline_rounded, '/help'),
        ]
      : const [
          _Section('Overview', Icons.dashboard_outlined, '/overview'),
          _Section(
            'Take attendance',
            Icons.event_available_outlined,
            '/attendance',
          ),
          _Section(
            'Discipline records',
            Icons.fact_check_outlined,
            '/incidents',
          ),
          _Section('Conduct marks', Icons.balance_outlined, '/conduct'),
          _Section(
            'Mark deductions',
            Icons.remove_circle_outline,
            '/mark-deductions/history',
          ),
          _Section(
            'Students at risk',
            Icons.support_agent_outlined,
            '/at-risk',
          ),
          _Section(
            'Behaviour reports',
            Icons.analytics_outlined,
            '/behaviour-report',
          ),
          _Section('Students', Icons.groups_outlined, '/students'),
          _Section('Messages', Icons.mail_outline, '/messages'),
        ];

  _Section get _current => _sections[_index];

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
      final path = _current.path;
      if (_index == 0) {
        final results = await Future.wait([
          _api.get('$_base/overview'),
          _api.getList('$_base/incidents'),
        ]);
        if (!mounted) return;
        setState(() {
          _overview = results[0] as Map<String, dynamic>;
          _items = results[1] as List<Map<String, dynamic>>;
          _loading = false;
        });
      } else {
        List<Map<String, dynamic>> data;
        if (path == '/attendance' || path == '/conduct') {
          if (_selectedClass == null) {
            final endpoint = path == '/attendance'
                ? 'attendance/options'
                : 'conduct/options';
            final options = await _api.get('$_base/$endpoint');
            data = asStringList(options['classes'])
                .map((name) => {'title': name, 'class': name})
                .toList();
          } else if (path == '/attendance') {
            data = await _api.getList(
              '$_base/attendance',
              query: {'className': _selectedClass, 'date': _today},
            );
            _attendanceStatus
              ..clear()
              ..addEntries(
                data.map(
                  (student) => MapEntry(
                    asString(student['_id']),
                    asString(asMap(student['attendance'])['status']).isEmpty
                        ? 'Present'
                        : asString(asMap(student['attendance'])['status']),
                  ),
                ),
              );
          } else {
            final roster = await _api.get(
              '$_base/conduct/roster',
              query: {
                'className': _selectedClass,
                'term': 'Term 1',
                'academicYear': _academicYear,
              },
            );
            data = asMapList(roster['students']);
          }
        } else if (path == '/behaviour-overview' ||
            path == '/behaviour-report' ||
            path == '/reports' ||
            path == '/learner-reports' ||
            path == '/settings' ||
            path == '/help') {
          final summary = await _api.get('$_base$path');
          if (path == '/reports') {
            data = [
              ...asMapList(summary['academicBySubject']),
              ...asMapList(summary['studentsByClass']),
              ...asMapList(summary['attendanceByStatus']),
              ...asMapList(summary['staffByRole']),
              ...asMapList(summary['atRiskStudents']),
              ...asMapList(summary['recentIncidents']),
            ];
          } else if (path == '/learner-reports') {
            data = [
              ...asMapList(summary['classes']),
              ...asStringList(summary['terms'])
                  .map((term) => {'title': term, 'category': 'Report term'}),
              ...asStringList(summary['competencySections']).map(
                (section) => {
                  'title': section,
                  'category': 'Competency section',
                },
              ),
            ];
          } else if (path == '/settings') {
            data = summary.entries
                .where((entry) => entry.value != null)
                .map((entry) => {'title': entry.key, 'value': entry.value})
                .toList();
          } else if (path == '/help') {
            data = asMapList(summary['sections']);
          } else {
            data = [
              ...asMapList(summary['breakdown']),
              ...asMapList(summary['severityBreakdown']),
              ...asMapList(summary['behaviourBreakdown']),
              ...asMapList(summary['monthlyIncidents']),
              ...asMapList(summary['recentIncidents']),
            ];
          }
          if (data.isEmpty) data = [summary];
        } else {
          data = await _api.getList('$_base$path');
        }
        if (!mounted) return;
        setState(() {
          _items = data;
          _loading = false;
        });
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  void _select(int index) {
    Navigator.pop(context);
    _openSection(index);
  }

  void _openSection(int index) {
    setState(() {
      _index = index;
      _selectedClass = null;
    });
    _load();
  }

  String get _today {
    final date = DateTime.now();
    return '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
  }

  String get _academicYear {
    final year = DateTime.now().year;
    return '$year-${year + 1}';
  }

  Future<void> _saveAttendance() async {
    try {
      await _api.post(
        '$_base/attendance',
        body: {
          'className': _selectedClass,
          'date': _today,
          'records': _items
              .map(
                (student) => {
                  'studentId': asString(student['_id']),
                  'status':
                      _attendanceStatus[asString(student['_id'])] ?? 'Present',
                },
              )
              .toList(),
        },
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Attendance saved.')));
      await _load();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: Text(_current.title),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: _load,
            icon: const Icon(Icons.refresh_rounded),
          ),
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
      drawer: NavigationDrawer(
        selectedIndex: _index,
        onDestinationSelected: _select,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 24, 24, 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: scheme.primaryContainer,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Icon(
                    _isHeadmaster ? Icons.school_rounded : Icons.shield_rounded,
                    color: scheme.primary,
                  ),
                ),
                const SizedBox(height: 14),
                Text(_title, style: Theme.of(context).textTheme.titleLarge),
                Text(
                  widget.session.name,
                  style: Theme.of(context).textTheme.bodyMedium
                      ?.copyWith(color: scheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
          const Padding(
            padding: EdgeInsets.fromLTRB(28, 8, 16, 8),
            child: Text('SCHOOL MANAGEMENT'),
          ),
          for (var i = 0; i < _sections.length; i++)
            NavigationDrawerDestination(
              icon: Icon(_sections[i].icon),
              label: Text(_sections[i].title),
            ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? DataErrorView(message: _error!, onRetry: _load)
          : RefreshIndicator(
              onRefresh: _load,
              child: _index == 0 ? _dashboard() : _listPage(),
            ),
      floatingActionButton: !_isHeadmaster && _current.path == '/incidents'
          ? FloatingActionButton.extended(
              onPressed: _reportIncident,
              icon: const Icon(Icons.add_rounded),
              label: const Text('Report incident'),
            )
          : null,
    );
  }

  Future<void> _reportIncident() async {
    final messenger = ScaffoldMessenger.of(context);
    final students = await _api.getList('$_base/students');
    if (!mounted) return;
    if (students.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No student accounts are available.')),
      );
      return;
    }
    final issueController = TextEditingController();
    var studentId = asString(students.first['_id']);
    var category = 'Other';
    var severity = 'Minor';
    const categories = [
      'Bullying',
      'Disrespect',
      'Fighting',
      'Lateness',
      'Truancy',
      'Uniform',
      'Theft',
      'Property damage',
      'Other',
    ];
    final submitted = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Report a discipline incident'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: studentId,
                  decoration: const InputDecoration(labelText: 'Student'),
                  items: students.map((student) {
                    final id = asString(student['_id']);
                    final label =
                        '${asString(student['name'])} · ${asString(student['class'])}';
                    return DropdownMenuItem(
                      value: id,
                      child: Text(label, overflow: TextOverflow.ellipsis),
                    );
                  }).toList(),
                  onChanged: (value) {
                    if (value != null) setDialogState(() => studentId = value);
                  },
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: category,
                  decoration: const InputDecoration(labelText: 'Category'),
                  items: categories
                      .map(
                        (value) =>
                            DropdownMenuItem(value: value, child: Text(value)),
                      )
                      .toList(),
                  onChanged: (value) {
                    if (value != null) setDialogState(() => category = value);
                  },
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: severity,
                  decoration: const InputDecoration(labelText: 'Severity'),
                  items: const [
                    DropdownMenuItem(value: 'Minor', child: Text('Minor')),
                    DropdownMenuItem(value: 'Serious', child: Text('Serious')),
                  ],
                  onChanged: (value) {
                    if (value != null) setDialogState(() => severity = value);
                  },
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: issueController,
                  maxLength: 200,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'What happened?',
                    alignLabelWithHint: true,
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogContext, true),
              child: const Text('Save incident'),
            ),
          ],
        ),
      ),
    );
    if (submitted == true && issueController.text.trim().isNotEmpty) {
      try {
        await _api.post(
          '$_base/incident',
          body: {
            'studentId': studentId,
            'issue': issueController.text.trim(),
            'category': category,
            'severity': severity,
          },
        );
        if (!mounted) return;
        await _load();
        messenger.showSnackBar(
          const SnackBar(content: Text('Incident recorded successfully.')),
        );
      } catch (error) {
        if (!mounted) return;
        messenger.showSnackBar(SnackBar(content: Text(error.toString())));
      }
    }
    issueController.dispose();
  }

  Widget _dashboard() {
    final students = asInt(_overview['totalStudents']);
    final incidents = asInt(
      _overview['totalIncidents'] ?? _overview['incidents'],
    );
    final attendance = asInt(asMap(_overview['attendanceToday'])['percentage']);
    final metrics = _isHeadmaster
        ? [
            (
              'Students',
              '$students',
              Icons.groups_rounded,
              const Color(0xFF2563EB),
            ),
            (
              'Staff',
              '${asInt(_overview['totalStaff'])}',
              Icons.badge_rounded,
              const Color(0xFF7C3AED),
            ),
            (
              'School average',
              '${asInt(_overview['overallAverage'])}%',
              Icons.trending_up_rounded,
              const Color(0xFF0F9D78),
            ),
            (
              'Attendance today',
              '$attendance%',
              Icons.event_available_rounded,
              const Color(0xFFE08A19),
            ),
          ]
        : [
            (
              'Students',
              '$students',
              Icons.groups_rounded,
              const Color(0xFF2563EB),
            ),
            (
              'At risk',
              '${asInt(_overview['atRiskCount'])}',
              Icons.support_agent_rounded,
              const Color(0xFFE08A19),
            ),
            (
              'Positive behaviour',
              '${asInt(_overview['goodBehaviourRate'])}%',
              Icons.verified_rounded,
              const Color(0xFF0F9D78),
            ),
            (
              'Incidents',
              '$incidents',
              Icons.warning_amber_rounded,
              const Color(0xFFDC3F51),
            ),
          ];
    final recent = _isHeadmaster
        ? asMapList(_overview['recentActivity'])
        : asMapList(_overview['atRiskStudents']);
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
      children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [
                Theme.of(context).colorScheme.primary,
                Theme.of(context).colorScheme.tertiary,
              ],
            ),
            borderRadius: BorderRadius.circular(24),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'WELCOME BACK',
                style: Theme.of(context).textTheme.labelLarge
                    ?.copyWith(color: Colors.white70, letterSpacing: 1.3),
              ),
              const SizedBox(height: 8),
              Text(
                widget.session.name,
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 5),
              Text(
                _isHeadmaster
                    ? 'Your school at a glance, with live academic and operational updates.'
                    : 'Learner wellbeing and discipline updates, all in one place.',
                style: const TextStyle(color: Colors.white, height: 1.4),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        LayoutBuilder(
          builder: (context, constraints) {
            final columns = constraints.maxWidth >= 620 ? 4 : 2;
            final width = (constraints.maxWidth - 10 * (columns - 1)) / columns;
            return Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                for (final metric in metrics)
                  SizedBox(
                    width: width,
                    child: MetricCard(
                      label: metric.$1,
                      value: metric.$2,
                      icon: metric.$3,
                      color: metric.$4,
                    ),
                  ),
              ],
            );
          },
        ),
        const SizedBox(height: 20),
        _sectionHeading(
          _isHeadmaster ? 'Recent school activity' : 'Learners needing support',
        ),
        if (recent.isEmpty)
          const DataEmptyView(
            title: 'All caught up',
            message: 'New updates will appear here.',
            icon: Icons.check_circle_outline_rounded,
          )
        else ...[
          for (final row in recent.take(6))
            Card(
              child: ListTile(
                leading: LearnerAvatar(
                  asString(row['name']).isEmpty
                      ? asString(row['action'])
                      : asString(row['name']),
                  size: 42,
                ),
                title: Text(
                  _isHeadmaster
                      ? (asString(row['action']).isEmpty
                            ? 'School activity'
                            : asString(row['action']))
                      : asString(row['name']),
                ),
                subtitle: Text(
                  _isHeadmaster
                      ? asString(row['details'])
                      : '${asString(row['class'])} · ${asString(row['behaviorStatus'])}',
                ),
              ),
            ),
        ],
        const SizedBox(height: 8),
        _sectionHeading(
          'Latest discipline records',
          trailing: TextButton(
            onPressed: () => _openSection(
              _sections.indexWhere(
                (section) =>
                    section.path ==
                    (_isHeadmaster ? '/behaviour-overview' : '/incidents'),
              ),
            ),
            child: const Text('View all'),
          ),
        ),
        if (_items.isEmpty)
          const DataEmptyView(
            title: 'No incidents recorded',
            message: 'Incident records will appear here.',
            icon: Icons.check_circle_outline_rounded,
          )
        else
          ..._items.take(5).map(_incidentTile),
      ],
    );
  }

  Widget _listPage() {
    if (_items.isEmpty) {
      return ListView(
        children: [
          SizedBox(height: MediaQuery.sizeOf(context).height * .2),
          const DataEmptyView(
            title: 'Nothing to show yet',
            message: 'Records will appear here when available.',
          ),
        ],
      );
    }
    if ((_current.path == '/attendance' || _current.path == '/conduct') &&
        _selectedClass == null) {
      return ListView(
        padding: const EdgeInsets.all(12),
        children: [
          _pageIntro(_current.title, 'Choose a class to continue.'),
          for (final row in _items)
            Card(
              child: ListTile(
                leading: const Icon(Icons.class_outlined),
                title: Text(asString(row['title'])),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () {
                  setState(() => _selectedClass = asString(row['class']));
                  _load();
                },
              ),
            ),
        ],
      );
    }
    if (_current.path == '/attendance' && _selectedClass != null) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 96),
        children: [
          _pageIntro('Attendance · $_selectedClass', _today),
          for (final student in _items)
            Card(
              child: ListTile(
                leading: LearnerAvatar(asString(student['name'])),
                title: Text(asString(student['name'])),
                subtitle: Text(asString(student['studentId'])),
                trailing: DropdownButton<String>(
                  value:
                      _attendanceStatus[asString(student['_id'])] ?? 'Present',
                  items: const [
                    DropdownMenuItem(value: 'Present', child: Text('Present')),
                    DropdownMenuItem(value: 'Absent', child: Text('Absent')),
                    DropdownMenuItem(value: 'Late', child: Text('Late')),
                  ],
                  onChanged: (value) {
                    if (value != null) {
                      setState(
                        () =>
                            _attendanceStatus[asString(student['_id'])] = value,
                      );
                    }
                  },
                ),
              ),
            ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: _items.isEmpty ? null : _saveAttendance,
            icon: const Icon(Icons.save_rounded),
            label: const Text('Save attendance'),
          ),
        ],
      );
    }
    if (_current.path == '/conduct') {
      return ListView(
        padding: const EdgeInsets.all(12),
        children: [
          _pageIntro(
            'Conduct marks · $_selectedClass',
            'Term 1 · $_academicYear',
          ),
          for (final row in _items)
            Card(
              child: ListTile(
                leading: LearnerAvatar(asString(row['name'])),
                title: Text(asString(row['name'])),
                subtitle: Text(
                  '${asString(row['studentId'])} · ${asInt(asMap(row['conduct'])['marks'])}/${asInt(asMap(row['conduct'])['maximumMarks'])} marks',
                ),
                trailing: const Icon(Icons.balance_outlined),
              ),
            ),
        ],
      );
    }
    if (_current.path == '/academic-overview' ||
        _current.path == '/reports' ||
        _current.path == '/learner-reports' ||
        _current.path == '/behaviour-report' ||
        _current.path == '/behaviour-overview') {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _pageIntro(_current.title, 'A live summary from the school record.'),
          for (final item in _items)
            Card(
              child: ListTile(
                leading: Icon(
                  _current.path == '/academic-overview'
                      ? Icons.menu_book_rounded
                      : Icons.analytics_rounded,
                  color: Theme.of(context).colorScheme.primary,
                ),
                title: Text(
                  asString(item['subject']).isEmpty
                      ? asString(item['title']).isNotEmpty
                            ? asString(item['title'])
                            : asString(item['name']).isNotEmpty
                            ? asString(item['name'])
                            : asString(item['_id']).isNotEmpty
                            ? asString(item['_id'])
                            : asString(item['category']).isNotEmpty
                            ? asString(item['category'])
                            : 'Behaviour summary'
                      : asString(item['subject']),
                ),
                subtitle: Text(
                  [
                        asString(item['term']),
                        asString(item['class']),
                        asString(item['value']),
                        asString(item['average']).isNotEmpty
                            ? 'Average ${asString(item['average'])}%'
                            : '',
                        asString(item['passRate']).isNotEmpty
                            ? 'Pass rate ${asString(item['passRate'])}%'
                            : '',
                        '${asInt(item['assessments'])} assessments',
                      ]
                      .where(
                        (value) => value.isNotEmpty && value != '0 assessments',
                      )
                      .join(' · '),
                ),
                trailing: InfoPill(
                  '${asInt(item['average'] ?? item['count'] ?? item['percentage'])}${item.containsKey('average') || item.containsKey('passRate') ? '%' : ''}',
                  icon: Icons.insights_rounded,
                ),
              ),
            ),
        ],
      );
    }
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        _pageIntro(_current.title, '${_items.length} records'),
        for (final item in _items) _recordTile(item),
      ],
    );
  }

  Widget _recordTile(Map<String, dynamic> row) {
    final path = _current.path;
    if (path == '/incidents') return _incidentTile(row);
    final student = asMap(row['student']);
    final name = asString(row['name']).isNotEmpty
        ? asString(row['name'])
        : asString(student['name']);
    final title = name.isNotEmpty
        ? name
        : asString(row['subject']).isNotEmpty
        ? asString(row['subject'])
        : asString(row['title']).isNotEmpty
        ? asString(row['title'])
        : asString(row['_id']).isNotEmpty
        ? asString(row['_id'])
        : asString(row['class']).isNotEmpty
        ? asString(row['class'])
        : asString(row['email']).isNotEmpty
        ? asString(row['email'])
        : 'School record';
    final rosterCount = asMapList(row['students']).length;
    final subtitle = [
      asString(row['role']),
      asString(row['class']),
      rosterCount > 0 ? '$rosterCount learners' : '',
      asString(row['email']),
      asString(row['description']),
      asString(row['message']),
      asString(row['value']),
      asStringList(row['items']).join(' • '),
      asString(row['average']).isNotEmpty
          ? 'Average ${asString(row['average'])}%'
          : '',
      asString(row['date']),
      asString(row['count']).isNotEmpty ? '${asInt(row['count'])} records' : '',
    ].where((value) => value.isNotEmpty).join(' · ');
    final icon = path == '/staff'
        ? Icons.badge_outlined
        : path.contains('attendance')
        ? Icons.event_available_outlined
        : path.contains('message')
        ? Icons.mail_outline
        : path.contains('notification')
        ? Icons.notifications_outlined
        : Icons.person_outline_rounded;
    return Card(
      child: ListTile(
        leading: LearnerAvatar(title),
        title: Text(title),
        subtitle: subtitle.isEmpty
            ? null
            : Text(subtitle, maxLines: 2, overflow: TextOverflow.ellipsis),
        trailing: Icon(icon, color: Theme.of(context).colorScheme.primary),
      ),
    );
  }

  Widget _incidentTile(Map<String, dynamic> incident) {
    final student = asMap(incident['student']);
    final name = asString(student['name']).isEmpty
        ? 'Student incident'
        : asString(student['name']);
    final severity = asString(incident['severity']);
    final serious =
        severity.toLowerCase() == 'serious' || severity.toLowerCase() == 'high';
    return Card(
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor:
              (serious
                      ? Theme.of(context).colorScheme.error
                      : Theme.of(context).colorScheme.tertiary)
                  .withValues(alpha: .12),
          child: Icon(
            Icons.warning_amber_rounded,
            color: serious
                ? Theme.of(context).colorScheme.error
                : Theme.of(context).colorScheme.tertiary,
          ),
        ),
        title: Text(name),
        subtitle: Text(
          [
            severity,
            asString(incident['description']).isEmpty
                ? asString(incident['type'])
                : asString(incident['description']),
            asString(student['class']),
          ].where((value) => value.isNotEmpty).join(' · '),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
        isThreeLine: true,
      ),
    );
  }

  Widget _pageIntro(String title, String subtitle) => Padding(
    padding: const EdgeInsets.fromLTRB(8, 4, 8, 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: Theme.of(context).textTheme.headlineSmall
              ?.copyWith(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          subtitle,
          style: Theme.of(context).textTheme.bodyMedium
              ?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
        ),
      ],
    ),
  );

  Widget _sectionHeading(String title, {Widget? trailing}) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Row(
      children: [
        Expanded(
          child: Text(
            title,
            style: Theme.of(context).textTheme.titleLarge
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        ?trailing,
      ],
    ),
  );
}

class _Section {
  const _Section(this.title, this.icon, this.path);
  final String title;
  final IconData icon;
  final String path;
}
