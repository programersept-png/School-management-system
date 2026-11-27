import 'package:flutter/material.dart';

import '../../services/api_client.dart';
import '../../services/dean_repository.dart';
import '../../utils/formatters.dart';
import '../../utils/json_utils.dart';
import '../../widgets/data_widgets.dart';

class SupportPlansScreen extends StatefulWidget {
  const SupportPlansScreen({super.key, required this.repository});

  final DeanRepository repository;

  @override
  State<SupportPlansScreen> createState() => _SupportPlansScreenState();
}

class _SupportPlansScreenState extends State<SupportPlansScreen> {
  late Future<Map<String, dynamic>> _future;
  List<Map<String, dynamic>> _students = const [];
  List<Map<String, dynamic>> _teachers = const [];
  String _status = '';
  String _savingId = '';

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
    final results = await Future.wait<Object>([
      widget.repository.supportPlans(status: _status),
      widget.repository.students(),
      widget.repository.teachers(),
    ]);
    if (!mounted) return {};
    _students = asMapList(results[1]);
    _teachers = asMapList(results[2]);
    return asMap(results[0]);
  }

  Future<void> _create() async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _SupportPlanForm(
        students: _students,
        teachers: _teachers,
        onSave: widget.repository.createSupportPlan,
      ),
    );
    if (created == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Support plan created and teacher notified.'),
        ),
      );
      await _load();
    }
  }

  Future<void> _updateStatus(Map<String, dynamic> plan, String status) async {
    final id = asString(plan['_id']);
    setState(() => _savingId = id);
    try {
      await widget.repository.updateSupportStatus(id, status);
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(const SnackBar(content: Text('Plan status saved.')));
      }
      await _load();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(_message(error))));
      }
    } finally {
      if (mounted) setState(() => _savingId = '');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        FutureBuilder<Map<String, dynamic>>(
          future: _future,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError) {
              return DataErrorView(
                message: _message(snapshot.error),
                onRetry: _load,
              );
            }
            final data = snapshot.data ?? {};
            final summary = asMap(data['summary']);
            final plans = asMapList(data['plans']);
            return RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(18, 18, 18, 96),
                children: [
                  _header(data),
                  const SizedBox(height: 16),
                  Wrap(
                    spacing: 8,
                    children: [
                      for (final status in [
                        '',
                        'Open',
                        'In progress',
                        'Completed',
                      ])
                        ChoiceChip(
                          label: Text(status.isEmpty ? 'All plans' : status),
                          selected: _status == status,
                          onSelected: (_) {
                            setState(() => _status = status);
                            _load();
                          },
                        ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${plans.length} support plans',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                      Text(
                        '${asInt(summary['overdue'])} overdue',
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.error,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (plans.isEmpty)
                    DataEmptyView(
                      title: 'No support plans',
                      message: 'Create a focused academic intervention for a learner.',
                      icon: Icons.assignment_outlined,
                    )
                  else
                    ...plans.map((plan) => _planCard(plan)),
                ],
              ),
            );
          },
        ),
        Positioned(
          right: 18,
          bottom: 18,
          child: FloatingActionButton.extended(
            onPressed: _students.isEmpty || _teachers.isEmpty ? null : _create,
            icon: const Icon(Icons.add_rounded),
            label: const Text('New support plan'),
          ),
        ),
      ],
    );
  }

  Widget _header(Map<String, dynamic> data) {
    final summary = asMap(data['summary']);
    return Container(
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            Theme.of(context).colorScheme.primary,
            Theme.of(context).colorScheme.primaryContainer,
          ],
        ),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'ACADEMIC INTERVENTION',
            style: TextStyle(
              color: Colors.white70,
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: 1.1,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Clear next steps for every learner.',
            style: TextStyle(
              color: Colors.white,
              fontSize: 23,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 20,
            runSpacing: 10,
            children: [
              _headerMetric(
                'Active',
                asInt(summary['open']) + asInt(summary['inProgress']),
              ),
              _headerMetric('Overdue', asInt(summary['overdue'])),
              _headerMetric('Completed', asInt(summary['completed'])),
            ],
          ),
        ],
      ),
    );
  }

  Widget _headerMetric(String label, int value) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        value.toString(),
        style: const TextStyle(
          color: Colors.white,
          fontSize: 22,
          fontWeight: FontWeight.w800,
        ),
      ),
      Text(label, style: const TextStyle(color: Colors.white70, fontSize: 11)),
    ],
  );

  Widget _planCard(Map<String, dynamic> plan) {
    final student = asMap(plan['student']);
    final teacher = asMap(plan['assignedTo']);
    final status = asString(plan['status']);
    final overdue = status != 'Completed' && _isOverdue(plan['dueDate']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                LearnerAvatar(asString(student['name'])),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        asString(plan['title']),
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                      Text(
                        '${asString(student['name'])} · ${asString(student['class'])}',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                InfoPill(
                  asString(plan['priority']),
                  color: _priorityColor(asString(plan['priority'])),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              asString(plan['plan']),
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 12,
              runSpacing: 6,
              children: [
                Text(
                  'Teacher: ${asString(teacher['name'])}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                Text(
                  'Due: ${formatDate(plan['dueDate'])}',
                  style: TextStyle(
                    color: overdue ? Theme.of(context).colorScheme.error : null,
                    fontWeight: overdue ? FontWeight.w700 : null,
                  ),
                ),
                if (overdue)
                  InfoPill(
                    'Overdue',
                    color: Theme.of(context).colorScheme.error,
                    icon: Icons.warning_amber_rounded,
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                if (_savingId == asString(plan['_id'])) ...[
                  const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                  const SizedBox(width: 8),
                  const Text('Saving…'),
                ] else
                  DropdownButton<String>(
                    value: status,
                    items: const [
                      DropdownMenuItem(value: 'Open', child: Text('Open')),
                      DropdownMenuItem(
                        value: 'In progress',
                        child: Text('In progress'),
                      ),
                      DropdownMenuItem(
                        value: 'Completed',
                        child: Text('Completed'),
                      ),
                    ],
                    onChanged: (next) =>
                        next == null ? null : _updateStatus(plan, next),
                  ),
                const Spacer(),
                if (status == 'Completed')
                  Text(
                    'Closed ${formatDate(plan['resolvedAt'])}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Color _priorityColor(String priority) => switch (priority) {
    'High' => Theme.of(context).colorScheme.error,
    'Medium' => const Color(0xFFB45309),
    _ => Theme.of(context).colorScheme.primary,
  };

  bool _isOverdue(dynamic value) {
    final date = DateTime.tryParse(value?.toString() ?? '');
    if (date == null) return false;
    final today = DateTime.now();
    return date.isBefore(DateTime(today.year, today.month, today.day));
  }

  String _message(Object? error) =>
      error is ApiException ? error.message : 'Unable to load support plans.';
}

class _SupportPlanForm extends StatefulWidget {
  const _SupportPlanForm({
    required this.students,
    required this.teachers,
    required this.onSave,
  });

  final List<Map<String, dynamic>> students;
  final List<Map<String, dynamic>> teachers;
  final Future<Map<String, dynamic>> Function(Map<String, dynamic>) onSave;

  @override
  State<_SupportPlanForm> createState() => _SupportPlanFormState();
}

class _SupportPlanFormState extends State<_SupportPlanForm> {
  final _formKey = GlobalKey<FormState>();
  final _titleController = TextEditingController();
  final _planController = TextEditingController();
  String _studentId = '';
  String _teacherId = '';
  String _priority = 'Medium';
  late DateTime _dueDate;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _dueDate = DateTime.now().add(const Duration(days: 14));
  }

  @override
  void dispose() {
    _titleController.dispose();
    _planController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.onSave({
        'studentId': _studentId,
        'assignedTo': _teacherId,
        'title': _titleController.text.trim(),
        'plan': _planController.text.trim(),
        'priority': _priority,
        'dueDate': dateInputValue(_dueDate),
      });
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      setState(
        () => _error = error is ApiException
            ? error.message
            : 'Unable to create this support plan.',
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(22),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'Create a student support plan',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 6),
              const Text(
                'Set a clear action, responsible teacher, priority, and review date.',
              ),
              const SizedBox(height: 18),
              DropdownButtonFormField<String>(
                initialValue: _studentId.isEmpty ? null : _studentId,
                decoration: const InputDecoration(labelText: 'Student'),
                items: widget.students
                    .map(
                      (student) => DropdownMenuItem(
                        value: asString(student['_id']),
                        child: Text(
                          '${asString(student['name'])} · ${asString(student['studentId'])}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    )
                    .toList(),
                validator: (value) =>
                    value == null || value.isEmpty ? 'Select a student.' : null,
                onChanged: (value) => _studentId = value ?? '',
              ),
              const SizedBox(height: 14),
              DropdownButtonFormField<String>(
                initialValue: _teacherId.isEmpty ? null : _teacherId,
                decoration: const InputDecoration(
                  labelText: 'Assigned teacher',
                ),
                items: widget.teachers
                    .map(
                      (teacher) => DropdownMenuItem(
                        value: asString(teacher['_id']),
                        child: Text(
                          asString(teacher['name']),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    )
                    .toList(),
                validator: (value) =>
                    value == null || value.isEmpty ? 'Select a teacher.' : null,
                onChanged: (value) => _teacherId = value ?? '',
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _priority,
                      decoration: const InputDecoration(labelText: 'Priority'),
                      items: const [
                        DropdownMenuItem(value: 'Low', child: Text('Low')),
                        DropdownMenuItem(
                          value: 'Medium',
                          child: Text('Medium'),
                        ),
                        DropdownMenuItem(value: 'High', child: Text('High')),
                      ],
                      onChanged: (value) => _priority = value ?? 'Medium',
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: InkWell(
                      onTap: _saving
                          ? null
                          : () async {
                              final date = await showDatePicker(
                                context: context,
                                initialDate: _dueDate,
                                firstDate: DateTime.now(),
                                lastDate: DateTime.now().add(
                                  const Duration(days: 730),
                                ),
                              );
                              if (date != null) setState(() => _dueDate = date);
                            },
                      child: InputDecorator(
                        decoration: const InputDecoration(
                          labelText: 'Review due date',
                          prefixIcon: Icon(Icons.calendar_month_rounded),
                        ),
                        child: Text(formatDate(_dueDate)),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _titleController,
                maxLength: 120,
                decoration: const InputDecoration(labelText: 'Plan title'),
                validator: (value) =>
                    (value ?? '').trim().isEmpty ? 'Enter a plan title.' : null,
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _planController,
                maxLength: 4000,
                maxLines: 5,
                decoration: const InputDecoration(
                  labelText: 'Action plan',
                  hintText:
                      'Describe the support and how progress will be reviewed.',
                ),
                validator: (value) => (value ?? '').trim().isEmpty
                    ? 'Describe the action plan.'
                    : null,
              ),
              if (_error != null) ...[
                const SizedBox(height: 14),
                Text(
                  _error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ],
              const SizedBox(height: 20),
              FilledButton.icon(
                onPressed: _saving ? null : _save,
                icon: _saving
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.add_rounded),
                label: Text(_saving ? 'Creating plan…' : 'Create support plan'),
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
              ),
              TextButton(
                onPressed: _saving ? null : () => Navigator.pop(context),
                child: const Text('Cancel'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
