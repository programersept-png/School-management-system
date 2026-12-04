import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/user_session.dart';
import '../../services/teacher_repository.dart';
import '../../state/auth_controller.dart';
import '../../utils/formatters.dart';
import '../../utils/json_utils.dart';
import '../../widgets/data_widgets.dart';
import '../online_assessments/teacher/teacher_assessments_screen.dart';

class TeacherShell extends StatefulWidget {
  const TeacherShell({super.key, required this.session});

  final UserSession session;

  @override
  State<TeacherShell> createState() => _TeacherShellState();
}

class _TeacherShellState extends State<TeacherShell> {
  late final TeacherRepository _repository;
  Map<String, dynamic> _dashboard = {};
  List<Map<String, dynamic>> _modules = [];
  List<Map<String, dynamic>> _attendance = [];
  bool _loading = true;
  bool _attendanceLoading = false;
  bool _saving = false;
  bool _sectionLoading = false;
  String? _error;
  String _activeSection = 'Dashboard';
  Map<String, dynamic> _sectionData = {};
  List<Map<String, dynamic>> _sectionRows = [];
  List<Map<String, dynamic>> _assessmentRows = [];
  bool _assessmentsLoading = false;
  bool _profileSaving = false;
  String? _profileError;
  String _themePreference = 'system';
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  String _className = '';
  String _conductTerm = 'Term 1';
  DateTime _attendanceDate = DateTime.now();

  List<String> get _classes => asStringList(_dashboard['classes']);
  List<Map<String, dynamic>> get _students => asMapList(_dashboard['students']);
  List<Map<String, dynamic>> get _marks => asMapList(_dashboard['marks']);

  @override
  void initState() {
    super.initState();
    _repository = TeacherRepository(context.read<AuthController>().api);
    _themePreference = widget.session.themePreference;
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        _repository.dashboard(),
        _repository.modules(),
      ]);
      if (!mounted) return;
      final dashboard = results[0] as Map<String, dynamic>;
      final modules = results[1] as List<Map<String, dynamic>>;
      setState(() {
        _dashboard = dashboard;
        _modules = modules;
        if (_className.isEmpty && _classes.isNotEmpty) {
          _className = _classes.first;
        }
        _loading = false;
      });
      if (_classes.isNotEmpty) await _loadAttendance();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<void> _loadAttendance() async {
    if (_className.isEmpty) return;
    setState(() {
      _attendanceLoading = true;
      _error = null;
    });
    try {
      final rows = await _repository.attendance(
        date: _attendanceDate,
        className: _className,
      );
      if (mounted)
        setState(() => _attendance = _repository.attendanceRows(rows));
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _attendanceLoading = false);
    }
  }

  Future<void> _openSection(String section) async {
    _scaffoldKey.currentState?.closeDrawer();
    if (section == 'Online Assessments') {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => TeacherAssessmentsScreen(session: widget.session),
        ),
      );
      return;
    }
    setState(() {
      _activeSection = section;
      _error = null;
    });
    switch (section) {
      case 'Take Attendance':
        await _loadAttendance();
      case 'Assignments':
        await _loadRows(_repository.homework);
      case 'Registration Codes':
        await _loadRows(_repository.registrationCodes);
      case 'Messages':
        await _loadWorkspace();
      case 'Conduct':
        await _loadConduct();
      case 'Manage Marks':
      case 'Assessments':
        await _loadAssessments();
      default:
        break;
    }
  }

  Future<void> _loadAssessments() async {
    setState(() {
      _assessmentsLoading = true;
      _error = null;
    });
    try {
      final rows = await _repository.assessments();
      if (mounted)
        setState(() {
          _assessmentRows = rows;
          _assessmentsLoading = false;
        });
    } catch (error) {
      if (mounted)
        setState(() {
          _error = error.toString();
          _assessmentsLoading = false;
        });
    }
  }

  Future<void> _loadRows(
    Future<List<Map<String, dynamic>>> Function() load,
  ) async {
    setState(() {
      _sectionLoading = true;
      _error = null;
    });
    try {
      final rows = await load();
      if (mounted)
        setState(() {
          _sectionRows = rows;
          _sectionLoading = false;
        });
    } catch (error) {
      if (mounted)
        setState(() {
          _error = error.toString();
          _sectionLoading = false;
        });
    }
  }

  Future<void> _loadWorkspace() async {
    setState(() {
      _sectionLoading = true;
      _error = null;
    });
    try {
      final data = await _repository.messages();
      if (mounted)
        setState(() {
          _sectionData = data;
          _sectionLoading = false;
        });
    } catch (error) {
      if (mounted)
        setState(() {
          _error = error.toString();
          _sectionLoading = false;
        });
    }
  }

  Future<void> _loadConduct() async {
    if (_classes.isEmpty) return;
    final now = DateTime.now();
    final year = now.month >= 8 ? now.year : now.year - 1;
    setState(() {
      _sectionLoading = true;
      _error = null;
    });
    try {
      final data = await _repository.conduct(
        className: _className.isEmpty ? _classes.first : _className,
        term: _conductTerm,
        academicYear: '$year-${year + 1}',
      );
      if (mounted)
        setState(() {
          _sectionData = data;
          _sectionLoading = false;
        });
    } catch (error) {
      if (mounted)
        setState(() {
          _error = error.toString();
          _sectionLoading = false;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    const sections = [
      'Dashboard',
      'Take Attendance',
      'Manage Marks',
      'Assessments',
      'Online Assessments',
      'Conduct',
      'Assignments',
      'My Classes',
      'Registration Codes',
      'Messages',
      'Student Records',
      'Settings',
    ];
    final pages = sections.map(_sectionPage).toList();
    return Scaffold(
      key: _scaffoldKey,
      appBar: AppBar(
        title: Text(
          _activeSection == 'Dashboard' ? 'Teacher Portal' : _activeSection,
        ),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: _refreshSection,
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
        selectedIndex: sections.indexOf(_activeSection),
        onDestinationSelected: (index) => _openSection(sections[index]),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(28, 20, 16, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _profilePhoto(size: 54),
                const SizedBox(height: 8),
                Text(
                  widget.session.name,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                Text(
                  'Teacher · Mubuga SMS',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
          ),
          const Divider(),
          for (var i = 0; i < sections.length; i++)
            NavigationDrawerDestination(
              icon: Icon(_sectionIcon(i)),
              label: Text(sections[i]),
            ),
        ],
      ),
      body: IndexedStack(
        index: sections.indexOf(_activeSection),
        children: pages,
      ),
    );
  }

  IconData _sectionIcon(int index) => const [
    Icons.dashboard_outlined,
    Icons.event_available_outlined,
    Icons.analytics_outlined,
    Icons.fact_check_outlined,
    Icons.assignment_outlined,
    Icons.verified_user_outlined,
    Icons.menu_book_outlined,
    Icons.groups_outlined,
    Icons.key_outlined,
    Icons.mail_outline,
    Icons.badge_outlined,
    Icons.settings_outlined,
  ][index];

  Widget _sectionPage(String section) => switch (section) {
    'Dashboard' => _home(),
    'Take Attendance' => _attendancePage(),
    'Manage Marks' || 'Assessments' => _marksPage(),
    'Online Assessments' => Center(
      child: FilledButton.icon(
        onPressed: () => _openSection(section),
        icon: const Icon(Icons.open_in_new),
        label: const Text('Open online assessments'),
      ),
    ),
    'My Classes' || 'Student Records' => _recordsPage(section == 'My Classes'),
    'Assignments' => _assignmentsPage(),
    'Registration Codes' => _registrationCodesPage(),
    'Messages' => _messagesPage(),
    'Conduct' => _conductPage(),
    'Settings' => _settingsPage(),
    _ => const SizedBox.shrink(),
  };

  Future<void> _refreshSection() async {
    switch (_activeSection) {
      case 'Dashboard':
      case 'My Classes':
      case 'Student Records':
        await _load();
      case 'Take Attendance':
        await _loadAttendance();
      case 'Assignments':
        await _loadRows(_repository.homework);
      case 'Registration Codes':
        await _loadRows(_repository.registrationCodes);
      case 'Messages':
        await _loadWorkspace();
      case 'Conduct':
        await _loadConduct();
      case 'Manage Marks':
      case 'Assessments':
        await _loadAssessments();
    }
  }

  Widget _recordsPage(bool classesOnly) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return DataErrorView(message: _error!, onRetry: _load);
    final visibleStudents = _students;
    if (classesOnly) {
      return RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              'Assigned modules and classes',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            if (_modules.isEmpty)
              const DataEmptyView(
                title: 'No classes assigned',
                message: 'Your class and module assignments appear here.',
              ),
            ..._modules.map(
              (module) => Card(
                child: ListTile(
                  leading: const Icon(Icons.menu_book_outlined),
                  title: Text(asString(module['name'])),
                  subtitle: Text(
                    '${asString(module['className'])} · ${asString(module['code'])}',
                  ),
                  trailing: Text(
                    '${visibleStudents.where((student) => asString(student['class']) == asString(module['className'])).length} learners',
                  ),
                ),
              ),
            ),
            const SizedBox(height: 18),
            Text(
              'Class rosters',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            ..._classes.map(
              (className) => Card(
                child: ExpansionTile(
                  title: Text(className),
                  subtitle: Text(
                    '${visibleStudents.where((student) => asString(student['class']) == className).length} learners',
                  ),
                  children: visibleStudents
                      .where(
                        (student) => asString(student['class']) == className,
                      )
                      .map(
                        (student) => ListTile(
                          leading: LearnerAvatar(
                            asString(student['name']),
                            size: 36,
                          ),
                          title: Text(asString(student['name'])),
                          subtitle: Text(asString(student['studentId'])),
                        ),
                      )
                      .toList(),
                ),
              ),
            ),
          ],
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Student records',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 8),
          if (visibleStudents.isEmpty)
            const DataEmptyView(
              title: 'No students found',
              message: 'Students in your assigned classes appear here.',
            ),
          ...visibleStudents.map(
            (student) => Card(
              child: ListTile(
                leading: LearnerAvatar(asString(student['name']), size: 38),
                title: Text(asString(student['name'])),
                subtitle: Text(
                  '${asString(student['studentId'])} · ${asString(student['class'])}${asString(student['stream']).isEmpty ? '' : ' · ${asString(student['stream'])}'}',
                ),
                trailing: IconButton(
                  tooltip: 'View marks',
                  icon: const Icon(Icons.grade_outlined),
                  onPressed: () =>
                      setState(() => _activeSection = 'Manage Marks'),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _assignmentsPage() {
    if (_sectionLoading)
      return const Center(child: CircularProgressIndicator());
    if (_error != null)
      return DataErrorView(message: _error!, onRetry: _refreshSection);
    return RefreshIndicator(
      onRefresh: _refreshSection,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Assignments',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              IconButton.filledTonal(
                onPressed: _showAssignmentDialog,
                tooltip: 'Create assignment',
                icon: const Icon(Icons.add),
              ),
            ],
          ),
          const SizedBox(height: 8),
          const Text('Your assigned homework and student submissions.'),
          if (_sectionRows.isEmpty)
            const DataEmptyView(
              title: 'No assignments yet',
              message: 'Homework you create for your classes will appear here.',
              icon: Icons.menu_book_outlined,
            ),
          ..._sectionRows.map((assignment) {
            final module = asMap(assignment['module']);
            final submissions = asMapList(assignment['submissions']);
            return Card(
              child: ExpansionTile(
                leading: const Icon(Icons.menu_book_outlined),
                title: Text(asString(assignment['title'])),
                subtitle: Text(
                  '${asString(module['name'])} · ${asString(assignment['className'])} · ${submissions.length} submissions',
                ),
                children: [
                  ListTile(
                    title: const Text('Instructions'),
                    subtitle: Text(
                      asString(assignment['instructions']).isEmpty
                          ? 'No extra instructions'
                          : asString(assignment['instructions']),
                    ),
                  ),
                  ...submissions.map((submission) {
                    final student = asMap(submission['student']);
                    return ListTile(
                      leading: const Icon(Icons.person_outline),
                      title: Text(
                        asString(student['name']).isEmpty
                            ? 'Student submission'
                            : asString(student['name']),
                      ),
                      subtitle: Text(asString(submission['answer'])),
                    );
                  }),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Future<void> _showAssignmentDialog() async {
    final title = TextEditingController();
    final instructions = TextEditingController();
    String? assignmentKey = _modules.isEmpty
        ? null
        : '${asString(_modules.first['moduleId'])}|${asString(_modules.first['className'])}';
    String? moduleId = _modules.isEmpty
        ? null
        : asString(_modules.first['moduleId']);
    String? className = _modules.isEmpty
        ? null
        : asString(_modules.first['className']);
    bool saving = false;
    String? error;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Create assignment'),
          content: SizedBox(
            width: 480,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: title,
                    decoration: const InputDecoration(labelText: 'Title'),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: assignmentKey,
                    decoration: const InputDecoration(labelText: 'Module'),
                    items: _modules
                        .map(
                          (module) => DropdownMenuItem(
                            value:
                                '${asString(module['moduleId'])}|${asString(module['className'])}',
                            child: Text(
                              '${asString(module['name'])} · ${asString(module['className'])}',
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: saving
                        ? null
                        : (value) => setDialogState(() {
                            assignmentKey = value;
                            final selected = _modules.firstWhere(
                              (module) =>
                                  '${asString(module['moduleId'])}|${asString(module['className'])}' ==
                                  value,
                            );
                            moduleId = asString(selected['moduleId']);
                            className = asString(selected['className']);
                          }),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: instructions,
                    maxLines: 5,
                    maxLength: 5000,
                    decoration: const InputDecoration(
                      labelText: 'Instructions',
                    ),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.pop(dialogContext),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: saving
                  ? null
                  : () async {
                      if (title.text.trim().isEmpty ||
                          instructions.text.trim().isEmpty ||
                          moduleId == null ||
                          className == null) {
                        setDialogState(
                          () => error =
                              'Enter a title, instructions, module, and class.',
                        );
                        return;
                      }
                      setDialogState(() {
                        saving = true;
                        error = null;
                      });
                      try {
                        await _repository.createHomework(
                          title: title.text.trim(),
                          moduleId: moduleId!,
                          className: className!,
                          instructions: instructions.text.trim(),
                        );
                        if (!dialogContext.mounted) return;
                        Navigator.pop(dialogContext);
                        await _loadRows(_repository.homework);
                      } catch (exception) {
                        setDialogState(() {
                          error = exception.toString();
                          saving = false;
                        });
                      }
                    },
              child: Text(saving ? 'Saving…' : 'Create'),
            ),
          ],
        ),
      ),
    );
    title.dispose();
    instructions.dispose();
  }

  Widget _registrationCodesPage() {
    if (_sectionLoading)
      return const Center(child: CircularProgressIndicator());
    if (_error != null)
      return DataErrorView(message: _error!, onRetry: _refreshSection);
    return RefreshIndicator(
      onRefresh: _refreshSection,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Student registration codes',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 6),
          const Text(
            'Generate a class code for learners to create their school accounts.',
          ),
          const SizedBox(height: 10),
          if (_sectionRows.isEmpty)
            const DataEmptyView(
              title: 'No assigned classes',
              message: 'Registration codes require an assigned class.',
            ),
          ..._sectionRows.map(
            (record) => Card(
              child: ListTile(
                leading: const Icon(Icons.key_outlined),
                title: Text(asString(record['className'])),
                subtitle: Text(
                  asString(record['code']).isEmpty
                      ? 'No active code'
                      : '${asString(record['code'])}\n${asInt(record['registrationCount'])} registrations',
                ),
                isThreeLine: true,
                trailing: IconButton(
                  tooltip: 'Generate or renew code',
                  onPressed: () => _createCode(asString(record['className'])),
                  icon: const Icon(Icons.refresh_rounded),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _createCode(String className) async {
    try {
      final record = await _repository.createRegistrationCode(className);
      if (!mounted) return;
      await _loadRows(_repository.registrationCodes);
      if (!mounted) return;
      showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('Code for $className'),
          content: SelectableText(asString(record['code'])),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Done'),
            ),
          ],
        ),
      );
    } catch (error) {
      if (mounted)
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  Widget _conductPage() {
    if (_sectionLoading)
      return const Center(child: CircularProgressIndicator());
    if (_error != null)
      return DataErrorView(message: _error!, onRetry: _loadConduct);
    final students = asMapList(_sectionData['students']);
    return RefreshIndicator(
      onRefresh: _loadConduct,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('Conduct', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 10),
          if (_classes.isNotEmpty)
            DropdownButtonFormField<String>(
              initialValue: _className.isEmpty ? _classes.first : _className,
              decoration: const InputDecoration(labelText: 'Class'),
              items: _classes
                  .map(
                    (value) =>
                        DropdownMenuItem(value: value, child: Text(value)),
                  )
                  .toList(),
              onChanged: (value) {
                if (value == null) return;
                setState(() => _className = value);
                _loadConduct();
              },
            ),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            initialValue: _conductTerm,
            decoration: const InputDecoration(labelText: 'Term'),
            items: const ['Term 1', 'Term 2', 'Term 3']
                .map((term) => DropdownMenuItem(value: term, child: Text(term)))
                .toList(),
            onChanged: (value) {
              if (value == null) return;
              setState(() => _conductTerm = value);
              _loadConduct();
            },
          ),
          const SizedBox(height: 8),
          const Text('Conduct marks for the current academic year.'),
          const SizedBox(height: 8),
          FilledButton.icon(
            onPressed:
                students.any((student) => asMap(student['conduct']).isEmpty)
                ? _showConductDialog
                : null,
            icon: const Icon(Icons.add_task_outlined),
            label: const Text('Enter conduct marks'),
          ),
          if (students.isEmpty)
            const DataEmptyView(
              title: 'No conduct records',
              message: 'No students are in the selected class.',
              icon: Icons.verified_user_outlined,
            ),
          ...students.map((student) {
            final conduct = asMap(student['conduct']);
            return Card(
              child: ListTile(
                leading: const Icon(Icons.verified_user_outlined),
                title: Text(asString(student['name'])),
                subtitle: Text(
                  '${asString(student['studentId'])} · ${asString(student['class'])}',
                ),
                trailing: Text(
                  conduct.isEmpty
                      ? 'Not entered'
                      : '${asString(conduct['marks'])}/${asString(conduct['maximumMarks'])}',
                ),
              ),
            );
          }),
        ],
      ),
    );
  }

  Future<void> _showConductDialog() async {
    final students = asMapList(_sectionData['students']);
    final pending = students
        .where((student) => asMap(student['conduct']).isEmpty)
        .toList();
    if (pending.isEmpty) return;
    final scores = {
      for (final student in pending)
        asString(student['_id']): TextEditingController(text: '100'),
    };
    final reason = TextEditingController();
    bool saving = false;
    String? error;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text('Conduct · ${asString(_sectionData['className'])}'),
          content: SizedBox(
            width: 500,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'Enter each learner’s score out of 100. Scores already recorded are left unchanged.',
                  ),
                  const SizedBox(height: 8),
                  ...pending.map(
                    (student) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Row(
                        children: [
                          Expanded(child: Text(asString(student['name']))),
                          SizedBox(
                            width: 90,
                            child: TextField(
                              controller: scores[asString(student['_id'])],
                              enabled: !saving,
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                    decimal: true,
                                  ),
                              decoration: const InputDecoration(
                                labelText: 'Score',
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  TextField(
                    controller: reason,
                    enabled: !saving,
                    maxLength: 500,
                    decoration: const InputDecoration(
                      labelText: 'Reason for conduct scores',
                    ),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.pop(dialogContext),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: saving
                  ? null
                  : () async {
                      if (reason.text.trim().isEmpty) {
                        setDialogState(
                          () => error = 'Enter a reason for these scores.',
                        );
                        return;
                      }
                      final records = <Map<String, dynamic>>[];
                      for (final student in pending) {
                        final id = asString(student['_id']);
                        final score = double.tryParse(scores[id]?.text ?? '');
                        if (score == null ||
                            !score.isFinite ||
                            score < 0 ||
                            score > 100) {
                          setDialogState(
                            () => error = 'Enter a valid score from 0 to 100 for every learner.',
                          );
                          return;
                        }
                        records.add({
                          'studentId': id,
                          'marks': score,
                          'reason': reason.text.trim(),
                        });
                      }
                      setDialogState(() {
                        saving = true;
                        error = null;
                      });
                      try {
                        await _repository.saveConduct(
                          className: asString(_sectionData['className']),
                          term: asString(_sectionData['term']),
                          academicYear: asString(_sectionData['academicYear']),
                          maximumMarks: 100,
                          records: records,
                        );
                        if (!dialogContext.mounted) return;
                        Navigator.pop(dialogContext);
                        await _loadConduct();
                      } catch (exception) {
                        setDialogState(() {
                          error = exception.toString();
                          saving = false;
                        });
                      }
                    },
              child: Text(saving ? 'Saving…' : 'Save scores'),
            ),
          ],
        ),
      ),
    );
    for (final controller in scores.values) {
      controller.dispose();
    }
    reason.dispose();
  }

  Widget _messagesPage() {
    if (_sectionLoading)
      return const Center(child: CircularProgressIndicator());
    if (_error != null)
      return DataErrorView(message: _error!, onRetry: _loadWorkspace);
    final messages = asMapList(_sectionData['messages']);
    return RefreshIndicator(
      onRefresh: _loadWorkspace,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Messages',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              IconButton.filledTonal(
                onPressed: _showMessageDialog,
                tooltip: 'New message',
                icon: const Icon(Icons.edit_outlined),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (messages.isEmpty)
            const DataEmptyView(
              title: 'No messages',
              message: 'Messages to and from school accounts will appear here.',
              icon: Icons.mail_outline,
            ),
          ...messages.map(
            (message) => Card(
              child: ListTile(
                leading: Icon(
                  asString(message['direction']) == 'inbox' &&
                          message['isRead'] != true
                      ? Icons.mark_email_unread_outlined
                      : Icons.mail_outline,
                ),
                title: Text(asString(message['subject'])),
                subtitle: Text(
                  '${asString(message['direction']) == 'sent' ? 'To' : 'From'} ${asString(message['direction']) == 'sent' ? asString(message['receiverName']) : asString(message['senderName'])}\n${asString(message['body'])}',
                ),
                isThreeLine: true,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _showMessageDialog() async {
    final recipients = asMapList(_sectionData['recipients']);
    final subject = TextEditingController();
    final body = TextEditingController();
    String? recipientId = recipients.isEmpty
        ? null
        : asString(recipients.first['id']);
    String? recipientModel = recipients.isEmpty
        ? null
        : asString(recipients.first['model']);
    bool sending = false;
    String? error;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('New message'),
          content: SizedBox(
            width: 480,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (recipients.isEmpty)
                    const Text('No message recipients are available.'),
                  DropdownButtonFormField<String>(
                    initialValue: recipientId,
                    decoration: const InputDecoration(labelText: 'Recipient'),
                    items: recipients
                        .map(
                          (recipient) => DropdownMenuItem(
                            value: asString(recipient['id']),
                            child: Text(
                              '${asString(recipient['name'])} · ${asString(recipient['role'])}',
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: sending
                        ? null
                        : (value) => setDialogState(() {
                            recipientId = value;
                            recipientModel = recipients
                                .where(
                                  (recipient) =>
                                      asString(recipient['id']) == value,
                                )
                                .map(
                                  (recipient) => asString(recipient['model']),
                                )
                                .firstOrNull;
                          }),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: subject,
                    decoration: const InputDecoration(labelText: 'Subject'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: body,
                    minLines: 3,
                    maxLines: 6,
                    maxLength: 5000,
                    decoration: const InputDecoration(labelText: 'Message'),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: sending ? null : () => Navigator.pop(dialogContext),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: sending || recipientId == null
                  ? null
                  : () async {
                      if (subject.text.trim().isEmpty ||
                          body.text.trim().isEmpty) {
                        setDialogState(
                          () => error = 'Enter a subject and message.',
                        );
                        return;
                      }
                      setDialogState(() {
                        sending = true;
                        error = null;
                      });
                      try {
                        await _repository.sendMessage(
                          receiverId: recipientId!,
                          receiverModel: recipientModel ?? 'User',
                          subject: subject.text.trim(),
                          body: body.text.trim(),
                        );
                        if (!dialogContext.mounted) return;
                        Navigator.pop(dialogContext);
                        await _loadWorkspace();
                      } catch (exception) {
                        setDialogState(() {
                          error = exception.toString();
                          sending = false;
                        });
                      }
                    },
              child: Text(sending ? 'Sending…' : 'Send'),
            ),
          ],
        ),
      ),
    );
    subject.dispose();
    body.dispose();
  }

  Widget _settingsPage() => ListView(
    padding: const EdgeInsets.all(16),
    children: [
      Text('Settings', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 12),
      DropdownButtonFormField<String>(
        initialValue: _themePreference,
        decoration: const InputDecoration(labelText: 'Theme preference'),
        items: const [
          DropdownMenuItem(value: 'system', child: Text('Use device setting')),
          DropdownMenuItem(value: 'light', child: Text('Light')),
          DropdownMenuItem(value: 'dark', child: Text('Dark')),
        ],
        onChanged: (value) async {
          if (value == null) return;
          setState(() => _themePreference = value);
          try {
            await context.read<AuthController>().updateThemePreference(value);
          } catch (error) {
            if (mounted)
              ScaffoldMessenger.of(context)
                  .showSnackBar(SnackBar(content: Text(error.toString())));
          }
        },
      ),
      const SizedBox(height: 18),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Profile photo',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 4),
              const Text(
                'Choose a square PNG, JPEG, or WebP photo for your school account.',
              ),
              const SizedBox(height: 16),
              Center(child: _profilePhoto(size: 88)),
              const SizedBox(height: 12),
              if (_profileError != null)
                Text(
                  _profileError!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: _profileSaving
                          ? null
                          : () => _changeProfilePicture(),
                      icon: _profileSaving
                          ? const SizedBox.square(
                              dimension: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.photo_camera_back_outlined),
                      label: Text(
                        _profileSaving ? 'Saving photo…' : 'Change photo',
                      ),
                    ),
                  ),
                  if (widget.session.profilePic.isNotEmpty) ...[
                    const SizedBox(width: 8),
                    IconButton.filledTonal(
                      tooltip: 'Remove photo',
                      onPressed: _profileSaving
                          ? null
                          : () => _changeProfilePicture(remove: true),
                      icon: const Icon(Icons.delete_outline_rounded),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 18),
      Card(
        child: ListTile(
          leading: const Icon(Icons.account_circle_outlined),
          title: Text(widget.session.name),
          subtitle: Text(
            '${widget.session.roleLabel} · ${widget.session.email}',
          ),
        ),
      ),
    ],
  );

  Widget _profilePhoto({double size = 48}) {
    final value = widget.session.profilePic;
    Widget image;
    if (value.startsWith('data:image/') && value.contains(',')) {
      image = Image.memory(
        base64Decode(value.substring(value.indexOf(',') + 1)),
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => Icon(Icons.person_rounded, size: size * .65),
      );
    } else if (value.startsWith('http')) {
      image = Image.network(
        value,
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => Icon(Icons.person_rounded, size: size * .65),
      );
    } else {
      image = Icon(Icons.person_rounded, size: size * .65);
    }
    return CircleAvatar(
      radius: size / 2,
      child: ClipOval(
        child: SizedBox(width: size, height: size, child: image),
      ),
    );
  }

  Widget _home() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return DataErrorView(message: _error!, onRetry: _load);
    final attendance = asMap(_dashboard['attendanceToday']);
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
          const Text('Your classes and learning progress, in one place.'),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: MetricCard(
                  label: 'Students',
                  value: '${asInt(_dashboard['totalStudents'])}',
                  icon: Icons.groups_outlined,
                  detail: '${_classes.length} assigned classes',
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: MetricCard(
                  label: 'Attendance today',
                  value: '${asInt(attendance['percentage'])}%',
                  icon: Icons.event_available_outlined,
                  detail:
                      '${asInt(attendance['present'])} of ${asInt(attendance['total'])} recorded',
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          MetricCard(
            label: 'Class average',
            value:
                '${asDouble(_dashboard['classAverage'])?.toStringAsFixed(1) ?? '0.0'}%',
            icon: Icons.trending_up_rounded,
            detail: 'Based on marks you entered',
          ),
          const SizedBox(height: 18),
          FilledButton.icon(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) =>
                    TeacherAssessmentsScreen(session: widget.session),
              ),
            ),
            icon: const Icon(Icons.assignment_outlined),
            label: const Text('Open online assessments'),
          ),
          const SizedBox(height: 18),
          Text('Your classes', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          if (_modules.isEmpty)
            const DataEmptyView(
              title: 'No classes assigned',
              message: 'Your module assignments will appear here.',
            )
          else
            ..._modules.map(
              (module) => Card(
                child: ListTile(
                  leading: const Icon(Icons.menu_book_outlined),
                  title: Text(asString(module['name'])),
                  subtitle: Text(
                    '${asString(module['className'])}${asString(module['code']).isNotEmpty ? ' · ${asString(module['code'])}' : ''}',
                  ),
                ),
              ),
            ),
          const SizedBox(height: 14),
          Text('Recent marks', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          if (_marks.isEmpty)
            const DataEmptyView(
              title: 'No marks recorded',
              message: 'Marks you enter for your students will appear here.',
              icon: Icons.grade_outlined,
            )
          else
            ..._marks.take(8).map((mark) {
              final student = asMap(mark['student']);
              return Card(
                child: ListTile(
                  leading: const Icon(Icons.grade_outlined),
                  title: Text(
                    asString(student['name']).isEmpty
                        ? asString(mark['subject'])
                        : asString(student['name']),
                  ),
                  subtitle: Text(
                    '${asString(mark['subject'])} · ${asString(mark['testName'])}',
                  ),
                  trailing: Text(
                    '${asString(mark['marks'])}/${asString(mark['totalMarks'])}',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _attendancePage() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null)
      return DataErrorView(message: _error!, onRetry: _loadAttendance);
    if (_classes.isEmpty)
      return const DataEmptyView(
        title: 'No classes assigned',
        message: 'Ask your administrator to assign a class to your account.',
      );
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            children: [
              DropdownButtonFormField<String>(
                initialValue: _className,
                decoration: const InputDecoration(labelText: 'Class'),
                items: _classes
                    .map(
                      (name) =>
                          DropdownMenuItem(value: name, child: Text(name)),
                    )
                    .toList(),
                onChanged: (value) {
                  if (value == null) return;
                  setState(() => _className = value);
                  _loadAttendance();
                },
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: () async {
                  final picked = await showDatePicker(
                    context: context,
                    initialDate: _attendanceDate,
                    firstDate: DateTime(2020),
                    lastDate: DateTime.now().add(const Duration(days: 365)),
                  );
                  if (picked == null || !mounted) return;
                  setState(() => _attendanceDate = picked);
                  await _loadAttendance();
                },
                icon: const Icon(Icons.calendar_today_outlined),
                label: Text(formatDate(_attendanceDate)),
              ),
            ],
          ),
        ),
        Expanded(
          child: _attendanceLoading
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _loadAttendance,
                  child: ListView.builder(
                    padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                    itemCount: _attendance.length,
                    itemBuilder: (context, index) {
                      final row = _attendance[index];
                      return Card(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: ListTile(
                            title: Text(asString(row['name'])),
                            subtitle: Text(
                              '${asString(row['studentId'])} · ${asString(row['class'])}',
                            ),
                            trailing: DropdownButton<String>(
                              value: asString(row['status']),
                              items: const ['Present', 'Absent', 'Late']
                                  .map(
                                    (status) => DropdownMenuItem(
                                      value: status,
                                      child: Text(status),
                                    ),
                                  )
                                  .toList(),
                              onChanged: (value) => setState(
                                () => row['status'] = value ?? 'Present',
                              ),
                            ),
                            isThreeLine: false,
                          ),
                        ),
                      );
                    },
                  ),
                ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: FilledButton.icon(
              onPressed: _attendance.isEmpty || _saving || _attendanceLoading
                  ? null
                  : _saveAttendance,
              icon: _saving
                  ? const SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.save_outlined),
              label: Text(_saving ? 'Saving…' : 'Save attendance'),
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _marksPage() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return DataErrorView(message: _error!, onRetry: _load);
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Manage marks & assessments',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              FilledButton.tonalIcon(
                onPressed: _modules.isEmpty
                    ? null
                    : _showCreateAssessmentDialog,
                icon: const Icon(Icons.add_task_rounded),
                label: const Text('New assessment'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          const SizedBox(height: 12),
          Text(
            'Previous assessments',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          if (_assessmentsLoading)
            const LinearProgressIndicator()
          else if (_assessmentRows.isEmpty)
            const DataEmptyView(
              title: 'No assessment records yet',
              message: 'Create an assessment or refresh to load existing class records.',
              icon: Icons.assignment_outlined,
            )
          else
            ..._assessmentRows.map((assessment) {
              final students = asMapList(assessment['students']);
              final saved = asInt(assessment['savedCount']);
              final complete = students.isNotEmpty && saved >= students.length;
              return Card(
                child: ListTile(
                  leading: CircleAvatar(
                    child: Icon(
                      complete ? Icons.check_rounded : Icons.play_arrow_rounded,
                    ),
                  ),
                  title: Text(
                    '${asString(assessment['assessmentType'])} ${asString(assessment['assessmentNumber'])} · ${asString(assessment['module'])}',
                  ),
                  subtitle: Text(
                    '${asString(assessment['className'])} · ${asString(assessment['term'])}\n$saved of ${students.length} marks saved',
                    maxLines: 2,
                  ),
                  isThreeLine: true,
                  trailing: Text(complete ? 'Review' : 'Resume'),
                  onTap: () => _resumeAssessment(assessment),
                ),
              );
            }),
          const SizedBox(height: 18),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Marks entered',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              IconButton.filledTonal(
                onPressed: _modules.isEmpty || _students.isEmpty
                    ? null
                    : _showMarkDialog,
                icon: const Icon(Icons.add),
                tooltip: 'Record a standalone mark',
              ),
            ],
          ),
          if (_marks.isEmpty)
            const DataEmptyView(
              title: 'No marks recorded',
              message: 'Tap + to record a mark for a student.',
              icon: Icons.grade_outlined,
            )
          else
            ..._marks.map((mark) {
              final student = asMap(mark['student']);
              return Card(
                child: ListTile(
                  leading: const Icon(Icons.grade_outlined),
                  title: Text(
                    asString(student['name']).isEmpty
                        ? 'Student'
                        : asString(student['name']),
                  ),
                  subtitle: Text(
                    '${asString(mark['subject'])} · ${asString(mark['term'])} · ${asString(mark['testName'])}',
                  ),
                  trailing: Text(
                    '${asString(mark['marks'])}/${asString(mark['totalMarks'])}',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Future<void> _saveAttendance() async {
    setState(() => _saving = true);
    try {
      final records = _attendance
          .map(
            (student) => {
              'studentId': asString(student['_id']),
              'status': asString(student['status']),
              'remarks': asString(student['remarks']),
            },
          )
          .toList();
      await _repository.saveAttendance(date: _attendanceDate, records: records);
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Attendance saved.')));
      await _load();
    } catch (error) {
      if (mounted)
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(error.toString())));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _showMarkDialog() async {
    final created = await showDialog<bool>(
      context: context,
      builder: (_) => _RecordMarkDialog(
        students: _students,
        modules: _modules,
        repository: _repository,
      ),
    );
    if (created == true && mounted) await _load();
  }

  Future<void> _showCreateAssessmentDialog() async {
    final created = await showDialog<bool>(
      context: context,
      builder: (_) => _CreateTeacherAssessmentDialog(
        modules: _modules,
        repository: _repository,
      ),
    );
    if (created == true && mounted) await _loadAssessments();
  }

  Future<void> _resumeAssessment(Map<String, dynamic> assessment) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _ResumeAssessmentDialog(
        assessment: assessment,
        repository: _repository,
      ),
    );
    if (saved == true && mounted) await _loadAssessments();
  }

  Future<void> _changeProfilePicture({bool remove = false}) async {
    final authController = context.read<AuthController>();
    setState(() {
      _profileSaving = true;
      _profileError = null;
    });
    try {
      var profilePic = '';
      if (!remove) {
        final file = await FilePicker.pickFile(
          type: FileType.custom,
          allowedExtensions: const ['png', 'jpg', 'jpeg', 'webp'],
        );
        if (file == null) return;
        final bytes = await file.readAsBytes();
        profilePic = await _profileDataUrl(bytes);
      }
      if (!mounted) return;
      await authController.updateProfilePicture(profilePic);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              remove ? 'Profile photo removed.' : 'Profile photo updated.',
            ),
          ),
        );
      }
    } catch (error) {
      if (mounted) setState(() => _profileError = error.toString());
    } finally {
      if (mounted) setState(() => _profileSaving = false);
    }
  }

  Future<String> _profileDataUrl(List<int> sourceBytes) async {
    if (sourceBytes.isEmpty) throw Exception('The selected image is empty.');
    for (final dimension in [512, 384, 256, 192, 128]) {
      final codec = await ui.instantiateImageCodec(
        Uint8List.fromList(sourceBytes),
        targetWidth: dimension,
        targetHeight: dimension,
      );
      final frame = await codec.getNextFrame();
      final image = frame.image;
      final side = math.min(image.width, image.height).toDouble();
      final source = ui.Rect.fromLTWH(
        (image.width - side) / 2,
        (image.height - side) / 2,
        side,
        side,
      );
      final recorder = ui.PictureRecorder();
      final canvas = ui.Canvas(recorder);
      canvas.drawImageRect(
        image,
        source,
        ui.Rect.fromLTWH(0, 0, dimension.toDouble(), dimension.toDouble()),
        ui.Paint()..filterQuality = ui.FilterQuality.high,
      );
      final cropped = await recorder.endRecording().toImage(
        dimension,
        dimension,
      );
      final data = await cropped.toByteData(format: ui.ImageByteFormat.png);
      image.dispose();
      cropped.dispose();
      codec.dispose();
      if (data == null) continue;
      final bytes = data.buffer.asUint8List();
      if (bytes.length <= 400 * 1024) {
        return 'data:image/png;base64,${base64Encode(bytes)}';
      }
    }
    throw Exception(
      'This image is too detailed to fit the 400 KB photo limit. Choose another image.',
    );
  }
}

class _RecordMarkDialog extends StatefulWidget {
  const _RecordMarkDialog({
    required this.students,
    required this.modules,
    required this.repository,
  });

  final List<Map<String, dynamic>> students;
  final List<Map<String, dynamic>> modules;
  final TeacherRepository repository;

  @override
  State<_RecordMarkDialog> createState() => _RecordMarkDialogState();
}

class _RecordMarkDialogState extends State<_RecordMarkDialog> {
  final _formKey = GlobalKey<FormState>();
  final _testController = TextEditingController();
  final _marksController = TextEditingController();
  final _maximumController = TextEditingController(text: '100');
  String? _studentId;
  String? _subject;
  String _term = 'Term 1';
  bool _saving = false;
  String? _error;

  List<Map<String, dynamic>> get _subjectModules => _studentId == null
      ? widget.modules
      : widget.modules.where((module) {
          final student = widget.students.firstWhere(
            (item) => asString(item['_id']) == _studentId,
          );
          return asString(module['className']) == asString(student['class']);
        }).toList();

  @override
  void initState() {
    super.initState();
    if (widget.students.isNotEmpty)
      _studentId = asString(widget.students.first['_id']);
    if (_subjectModules.isNotEmpty)
      _subject = asString(_subjectModules.first['name']);
  }

  @override
  void dispose() {
    _testController.dispose();
    _marksController.dispose();
    _maximumController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Record a mark'),
    content: SizedBox(
      width: 480,
      child: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: _studentId,
                decoration: const InputDecoration(labelText: 'Student'),
                items: widget.students
                    .map(
                      (student) => DropdownMenuItem(
                        value: asString(student['_id']),
                        child: Text(
                          '${asString(student['name'])} · ${asString(student['class'])}',
                        ),
                      ),
                    )
                    .toList(),
                onChanged: _saving
                    ? null
                    : (value) => setState(() {
                        _studentId = value;
                        final subjects = _subjectModules;
                        _subject = subjects.isEmpty
                            ? null
                            : asString(subjects.first['name']);
                      }),
                validator: (value) =>
                    value == null ? 'Choose a student.' : null,
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: _subject,
                decoration: const InputDecoration(labelText: 'Module'),
                items: _subjectModules
                    .map(
                      (module) => DropdownMenuItem(
                        value: asString(module['name']),
                        child: Text(
                          '${asString(module['name'])} · ${asString(module['className'])}',
                        ),
                      ),
                    )
                    .toList(),
                onChanged: _saving
                    ? null
                    : (value) => setState(() => _subject = value),
                validator: (value) => value == null
                    ? 'Choose a module assigned to this class.'
                    : null,
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: _term,
                decoration: const InputDecoration(labelText: 'Term'),
                items: const ['Term 1', 'Term 2', 'Term 3']
                    .map(
                      (term) =>
                          DropdownMenuItem(value: term, child: Text(term)),
                    )
                    .toList(),
                onChanged: _saving
                    ? null
                    : (value) => setState(() => _term = value ?? 'Term 1'),
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _testController,
                decoration: const InputDecoration(labelText: 'Assessment name'),
                validator: (value) => (value?.trim().isEmpty ?? true)
                    ? 'Enter an assessment name.'
                    : null,
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _marksController,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      decoration: const InputDecoration(labelText: 'Score'),
                      validator: (value) =>
                          _numberError(value, 'Enter a valid score.'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextFormField(
                      controller: _maximumController,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      decoration: const InputDecoration(labelText: 'Out of'),
                      validator: (value) =>
                          _numberError(value, 'Enter valid maximum marks.'),
                    ),
                  ),
                ],
              ),
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(
                  _error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ],
            ],
          ),
        ),
      ),
    ),
    actions: [
      TextButton(
        onPressed: _saving ? null : () => Navigator.pop(context, false),
        child: const Text('Cancel'),
      ),
      FilledButton(
        onPressed: _saving ? null : _submit,
        child: Text(_saving ? 'Saving…' : 'Save mark'),
      ),
    ],
  );

  String? _numberError(String? text, String message) {
    final number = double.tryParse(text ?? '');
    return number == null || !number.isFinite ? message : null;
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final mark = double.parse(_marksController.text);
    final maximum = double.parse(_maximumController.text);
    if (maximum <= 0 || mark < 0 || mark > maximum) {
      setState(
        () => _error = 'Score must be between zero and the maximum marks.',
      );
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.repository.recordMark(
        studentId: _studentId!,
        subject: _subject!,
        term: _term,
        testName: _testController.text.trim(),
        marks: mark,
        totalMarks: maximum,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted)
        setState(() {
          _error = error.toString();
          _saving = false;
        });
    }
  }
}

class _CreateTeacherAssessmentDialog extends StatefulWidget {
  const _CreateTeacherAssessmentDialog({
    required this.modules,
    required this.repository,
  });

  final List<Map<String, dynamic>> modules;
  final TeacherRepository repository;

  @override
  State<_CreateTeacherAssessmentDialog> createState() =>
      _CreateTeacherAssessmentDialogState();
}

class _CreateTeacherAssessmentDialogState
    extends State<_CreateTeacherAssessmentDialog> {
  final _formKey = GlobalKey<FormState>();
  final _maximum = TextEditingController(text: '100');
  final _description = TextEditingController();
  String? _moduleAssignmentId;
  String _type = 'CAT';
  String _category = 'Formative Assessment';
  String _term = 'Term 1';
  String _number = 'Assessment 1';
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.modules.isNotEmpty)
      _moduleAssignmentId = asString(widget.modules.first['_id']);
  }

  @override
  void dispose() {
    _maximum.dispose();
    _description.dispose();
    super.dispose();
  }

  Map<String, dynamic>? get _assignment =>
      widget.modules.cast<Map<String, dynamic>?>().firstWhere(
        (module) => asString(module?['_id']) == _moduleAssignmentId,
        orElse: () => null,
      );

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Create class assessment'),
    content: SizedBox(
      width: 460,
      child: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: _moduleAssignmentId,
                decoration: const InputDecoration(
                  labelText: 'Assigned module and class',
                ),
                items: widget.modules
                    .map(
                      (module) => DropdownMenuItem(
                        value: asString(module['_id']),
                        child: Text(
                          '${asString(module['name'])} · ${asString(module['className'])}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    )
                    .toList(),
                onChanged: _saving
                    ? null
                    : (value) => setState(() => _moduleAssignmentId = value),
                validator: (value) =>
                    value == null ? 'Choose an assigned module.' : null,
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: _type,
                decoration: const InputDecoration(labelText: 'Assessment type'),
                items: const [
                  DropdownMenuItem(value: 'CAT', child: Text('CAT')),
                  DropdownMenuItem(value: 'COCA', child: Text('COCA')),
                ],
                onChanged: _saving
                    ? null
                    : (value) {
                        if (value != null) setState(() => _type = value);
                      },
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: _category,
                decoration: const InputDecoration(labelText: 'Category'),
                items: const [
                  DropdownMenuItem(
                    value: 'Formative Assessment',
                    child: Text('Formative assessment'),
                  ),
                  DropdownMenuItem(
                    value: 'Integrated Assessment',
                    child: Text('Integrated assessment'),
                  ),
                  DropdownMenuItem(
                    value: 'Comprehensive Assessment',
                    child: Text('Comprehensive assessment'),
                  ),
                  DropdownMenuItem(
                    value: 'Re-assessment',
                    child: Text('Re-assessment'),
                  ),
                ],
                onChanged: _saving
                    ? null
                    : (value) {
                        if (value != null) setState(() => _category = value);
                      },
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: _term,
                decoration: const InputDecoration(labelText: 'Term'),
                items: const [
                  DropdownMenuItem(value: 'Term 1', child: Text('Term 1')),
                  DropdownMenuItem(value: 'Term 2', child: Text('Term 2')),
                  DropdownMenuItem(value: 'Term 3', child: Text('Term 3')),
                ],
                onChanged: _saving
                    ? null
                    : (value) {
                        if (value != null) setState(() => _term = value);
                      },
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: _number,
                decoration: const InputDecoration(
                  labelText: 'Assessment number',
                ),
                items: [
                  for (var i = 1; i <= 10; i++)
                    DropdownMenuItem(
                      value: 'Assessment $i',
                      child: Text('Assessment $i'),
                    ),
                ],
                onChanged: _saving
                    ? null
                    : (value) {
                        if (value != null) setState(() => _number = value);
                      },
              ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _maximum,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: const InputDecoration(labelText: 'Maximum marks'),
                validator: (value) {
                  final maximum = double.tryParse(value ?? '');
                  return maximum == null || maximum <= 0
                      ? 'Enter a maximum greater than zero.'
                      : null;
                },
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _description,
                maxLength: 5000,
                maxLines: 2,
                decoration: const InputDecoration(
                  labelText: 'Instructions (optional)',
                ),
              ),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    _error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    ),
    actions: [
      TextButton(
        onPressed: _saving ? null : () => Navigator.pop(context, false),
        child: const Text('Cancel'),
      ),
      FilledButton(
        onPressed: _saving ? null : _create,
        child: Text(_saving ? 'Creating…' : 'Create assessment'),
      ),
    ],
  );

  Future<void> _create() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final assignment = _assignment;
    if (assignment == null) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.repository.createAssessment(
        module: asString(assignment['name']),
        className: asString(assignment['className']),
        assessmentType: _type,
        assessmentCategory: _category,
        term: _term,
        maximumMarks: double.parse(_maximum.text),
        assessmentNumber: _number,
        description: _description.text.trim(),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted)
        setState(() {
          _error = error.toString();
          _saving = false;
        });
    }
  }
}

class _ResumeAssessmentDialog extends StatefulWidget {
  const _ResumeAssessmentDialog({
    required this.assessment,
    required this.repository,
  });

  final Map<String, dynamic> assessment;
  final TeacherRepository repository;

  @override
  State<_ResumeAssessmentDialog> createState() =>
      _ResumeAssessmentDialogState();
}

class _ResumeAssessmentDialogState extends State<_ResumeAssessmentDialog> {
  final Map<String, TextEditingController> _scores = {};
  final Set<String> _savedStudents = {};
  bool _saving = false;
  String? _error;

  List<Map<String, dynamic>> get _students =>
      asMapList(widget.assessment['students']);
  Map<String, dynamic> get _savedMarks {
    final result = <String, Map<String, dynamic>>{};
    for (final mark in asMapList(widget.assessment['marks'])) {
      result[asString(mark['student'])] = mark;
    }
    return result;
  }

  @override
  void initState() {
    super.initState();
    final marks = _savedMarks;
    for (final student in _students) {
      final id = asString(student['_id']);
      final mark = marks[id];
      final savedValue = mark?['originalMarks'] ?? mark?['marks'];
      _scores[id] = TextEditingController(text: savedValue?.toString() ?? '');
      if (mark != null) _savedStudents.add(id);
    }
  }

  @override
  void dispose() {
    for (final controller in _scores.values) {
      controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(
      'Resume ${asString(widget.assessment['assessmentType'])} ${asString(widget.assessment['assessmentNumber'])}',
    ),
    content: SizedBox(
      width: 520,
      height: math.min(560, MediaQuery.sizeOf(context).height * .65),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            '${asString(widget.assessment['module'])} · ${asString(widget.assessment['className'])} · ${asString(widget.assessment['term'])}  |  ${asString(widget.assessment['maximumMarks'])} marks',
          ),
          const SizedBox(height: 10),
          Flexible(
            child: ListView.builder(
              shrinkWrap: true,
              itemCount: _students.length,
              itemBuilder: (context, index) {
                final student = _students[index];
                final id = asString(student['_id']);
                final saved = _savedStudents.contains(id);
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 5),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          asString(student['name']),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      SizedBox(
                        width: 100,
                        child: TextField(
                          controller: _scores[id],
                          enabled: !saved && !_saving,
                          keyboardType: const TextInputType.numberWithOptions(
                            decimal: true,
                          ),
                          decoration: InputDecoration(
                            labelText: saved ? 'Saved' : 'Score',
                            suffixText:
                                '/${asString(widget.assessment['maximumMarks'])}',
                            isDense: true,
                          ),
                        ),
                      ),
                      if (saved)
                        const Padding(
                          padding: EdgeInsets.only(left: 8),
                          child: Icon(Icons.lock_outline, size: 18),
                        ),
                    ],
                  ),
                );
              },
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ),
        ],
      ),
    ),
    actions: [
      TextButton(
        onPressed: _saving ? null : () => Navigator.pop(context, false),
        child: const Text('Close'),
      ),
      FilledButton(
        onPressed: _saving ? null : _save,
        child: Text(_saving ? 'Saving…' : 'Save marks'),
      ),
    ],
  );

  Future<void> _save() async {
    final maximumMarks = asDouble(widget.assessment['maximumMarks']) ?? 0;
    final records = <Map<String, dynamic>>[];
    for (final student in _students) {
      final id = asString(student['_id']);
      if (_savedStudents.contains(id)) continue;
      final value = _scores[id]?.text.trim() ?? '';
      if (value.isEmpty) continue;
      final score = double.tryParse(value);
      if (score == null || score < 0 || score > maximumMarks) {
        setState(
          () => _error =
              'Enter a valid score from 0 to ${asString(widget.assessment['maximumMarks'])}.',
        );
        return;
      }
      records.add({'studentId': id, 'marks': score});
    }
    if (records.isEmpty) {
      setState(() => _error = 'Enter at least one new score before saving.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.repository.saveAssessmentMarks(
        assessmentId: asString(widget.assessment['_id']),
        term: asString(widget.assessment['term']),
        records: records,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted)
        setState(() {
          _error = error.toString();
          _saving = false;
        });
    }
  }
}
