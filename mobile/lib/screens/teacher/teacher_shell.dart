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
  String? _error;
  String _className = '';
  DateTime _attendanceDate = DateTime.now();
  int _index = 0;

  List<String> get _classes => asStringList(_dashboard['classes']);
  List<Map<String, dynamic>> get _students => asMapList(_dashboard['students']);
  List<Map<String, dynamic>> get _marks => asMapList(_dashboard['marks']);

  @override
  void initState() {
    super.initState();
    _repository = TeacherRepository(context.read<AuthController>().api);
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

  @override
  Widget build(BuildContext context) {
    final pages = [_home(), _attendancePage(), _marksPage()];
    const destinations = [
      NavigationDestination(
        icon: Icon(Icons.dashboard_outlined),
        selectedIcon: Icon(Icons.dashboard),
        label: 'Home',
      ),
      NavigationDestination(
        icon: Icon(Icons.event_available_outlined),
        selectedIcon: Icon(Icons.event_available),
        label: 'Attendance',
      ),
      NavigationDestination(
        icon: Icon(Icons.grade_outlined),
        selectedIcon: Icon(Icons.grade),
        label: 'Marks',
      ),
    ];
    return Scaffold(
      appBar: AppBar(
        title: const Text('Teacher Portal'),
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
      body: IndexedStack(index: _index, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (index) => setState(() => _index = index),
        destinations: destinations,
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
                  'Marks entered',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              IconButton.filledTonal(
                onPressed: _modules.isEmpty || _students.isEmpty
                    ? null
                    : _showMarkDialog,
                icon: const Icon(Icons.add),
                tooltip: 'Record a mark',
              ),
            ],
          ),
          const SizedBox(height: 8),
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
