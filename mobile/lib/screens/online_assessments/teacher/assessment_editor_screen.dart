import 'package:flutter/material.dart';

import '../../../models/online_assessment.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../utils/formatters.dart';

class AssessmentEditorScreen extends StatefulWidget {
  const AssessmentEditorScreen({
    super.key,
    required this.repository,
    this.assessment,
  });

  final OnlineAssessmentRepository repository;
  final OnlineAssessment? assessment;

  @override
  State<AssessmentEditorScreen> createState() => _AssessmentEditorScreenState();
}

class _AssessmentEditorScreenState extends State<AssessmentEditorScreen> {
  final _formKey = GlobalKey<FormState>();
  final _scrollController = ScrollController();
  final _module = TextEditingController();
  final _className = TextEditingController();
  final _title = TextEditingController();
  final _description = TextEditingController();
  final _maximumMarks = TextEditingController();
  final _durationMinutes = TextEditingController();
  final _questions = <_QuestionDraft>[];
  final _allDrafts = <_QuestionDraft>[];

  String _assessmentType = 'CAT';
  String _term = 'Term 1';
  String _assessmentNumber = 'Assessment 1';
  String _latePolicy = 'reject';
  DateTime? _openAt;
  DateTime? _deadlineAt;
  Map<String, String> _errors = {};
  bool _saving = false;
  bool _dirty = false;

  bool get _editing => widget.assessment != null;

  @override
  void initState() {
    super.initState();
    final assessment = widget.assessment;
    if (assessment != null) {
      _module.text = assessment.module;
      _className.text = assessment.className;
      _title.text = assessment.title;
      _description.text = assessment.description;
      _maximumMarks.text = formatMarks(assessment.maximumMarks);
      _durationMinutes.text = '${assessment.durationMinutes ?? 60}';
      _assessmentType = assessment.assessmentType;
      _term = assessment.term;
      _assessmentNumber = assessment.assessmentNumber;
      _latePolicy = assessment.latePolicy;
      _openAt = assessment.openAt;
      _deadlineAt = assessment.deadlineAt;
      for (final question in assessment.questions) {
        _addQuestionDraft(_QuestionDraft.fromQuestion(question));
      }
    }
    if (_questions.isEmpty) _addQuestionDraft(_QuestionDraft.create());
    for (final controller in _metadataControllers) {
      controller.addListener(_markDirty);
    }
    _maximumMarks.addListener(_refreshTotal);
  }

  List<TextEditingController> get _metadataControllers => [
    _module,
    _className,
    _title,
    _description,
    _maximumMarks,
    _durationMinutes,
  ];

  @override
  void dispose() {
    _scrollController.dispose();
    for (final controller in _metadataControllers) {
      controller.dispose();
    }
    for (final draft in _allDrafts) {
      draft.dispose();
    }
    super.dispose();
  }

  void _markDirty() {
    if (!_dirty && mounted) setState(() => _dirty = true);
  }

  void _refreshTotal() {
    if (mounted) setState(() {});
  }

  double get _questionTotal => _questions.fold<double>(
    0,
    (sum, question) => sum + (double.tryParse(question.marks.text) ?? 0),
  );

  double get _maximum => double.tryParse(_maximumMarks.text) ?? 0;

  void _addQuestionDraft(_QuestionDraft draft) {
    draft.prompt.addListener(_markDirty);
    draft.marks.addListener(_markDirty);
    draft.marks.addListener(_refreshTotal);
    draft.rubric.addListener(_markDirty);
    draft.codeLanguage.addListener(_markDirty);
    draft.correctAnswerController.addListener(() {
      draft.correctAnswer = draft.correctAnswerController.text;
      _markDirty();
    });
    for (final option in draft.options) {
      option.text.addListener(_markDirty);
    }
    _questions.add(draft);
    _allDrafts.add(draft);
  }

  Future<void> _addQuestion() async {
    final type = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            const ListTile(
              title: Text('Add question'),
              subtitle: Text('Choose a response type'),
            ),
            for (final entry in questionTypeLabels.entries)
              ListTile(
                leading: const Icon(Icons.help_outline_rounded),
                title: Text(entry.value),
                onTap: () => Navigator.pop(context, entry.key),
              ),
          ],
        ),
      ),
    );
    if (type == null || !mounted) return;
    setState(() {
      _addQuestionDraft(_QuestionDraft.create(type: type));
      _dirty = true;
    });
    await Future<void>.delayed(const Duration(milliseconds: 100));
    if (mounted) {
      await _scrollController.animateTo(
        _scrollController.position.maxScrollExtent,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOut,
      );
    }
  }

  void _removeQuestion(int index) {
    setState(() {
      _questions.removeAt(index);
      if (_questions.isEmpty) _addQuestionDraft(_QuestionDraft.create());
      _dirty = true;
      _errors = {};
    });
  }

  void _duplicateQuestion(int index) {
    final copy = _questions[index].copy();
    setState(() {
      _questions.insert(index + 1, copy);
      _allDrafts.add(copy);
      copy.prompt.addListener(_markDirty);
      copy.marks.addListener(_markDirty);
      copy.marks.addListener(_refreshTotal);
      copy.rubric.addListener(_markDirty);
      copy.codeLanguage.addListener(_markDirty);
      copy.correctAnswerController.addListener(() {
        copy.correctAnswer = copy.correctAnswerController.text;
        _markDirty();
      });
      for (final option in copy.options) {
        option.text.addListener(_markDirty);
      }
      _dirty = true;
    });
  }

  Future<void> _pickDate({required bool opening}) async {
    final now = DateTime.now();
    final initial = opening ? _openAt : _deadlineAt;
    final date = await showDatePicker(
      context: context,
      initialDate: initial ?? now.add(const Duration(days: 1)),
      firstDate: DateTime(now.year, now.month, now.day),
      lastDate: DateTime(now.year + 2, 12, 31),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(
        initial ?? now.add(const Duration(hours: 1)),
      ),
    );
    if (time == null || !mounted) return;
    setState(() {
      final value = DateTime(
        date.year,
        date.month,
        date.day,
        time.hour,
        time.minute,
      );
      if (opening) {
        _openAt = value;
      } else {
        _deadlineAt = value;
      }
      _dirty = true;
      _errors.remove(opening ? 'openAt' : 'deadlineAt');
    });
  }

  Map<String, String> _validate() {
    final errors = <String, String>{};
    if (_module.text.trim().isEmpty)
      errors['module'] = 'Enter the module name.';
    if (_className.text.trim().isEmpty)
      errors['className'] = 'Enter the class name.';
    if (_title.text.trim().isEmpty)
      errors['title'] = 'Enter an assessment title.';
    if (_description.text.trim().isEmpty)
      errors['description'] = 'Enter student instructions.';
    final maximum = double.tryParse(_maximumMarks.text);
    if (maximum == null || maximum <= 0 || !_twoDecimals(maximum)) {
      errors['maximumMarks'] =
          'Enter maximum marks greater than zero with up to two decimals.';
    }
    final duration = int.tryParse(_durationMinutes.text);
    if (duration == null || duration < 1 || duration > 600) {
      errors['durationMinutes'] = 'Enter a duration from 1 to 600 minutes.';
    }
    if (_deadlineAt == null) {
      errors['deadlineAt'] = 'Choose a deadline.';
    } else if (!_deadlineAt!.isAfter(DateTime.now())) {
      errors['deadlineAt'] = 'The deadline must be in the future.';
    }
    if (_openAt != null &&
        _deadlineAt != null &&
        !_deadlineAt!.isAfter(_openAt!)) {
      errors['deadlineAt'] = 'The deadline must be after the opening time.';
    }
    if (_questions.isEmpty || _questions.length > 100) {
      errors['questions'] = 'Add between 1 and 100 questions.';
    }
    final ids = <String>{};
    for (var index = 0; index < _questions.length; index++) {
      final question = _questions[index];
      final prefix = 'questions.$index';
      if (question.prompt.text.trim().isEmpty)
        errors['$prefix.prompt'] = 'Enter the question prompt.';
      final marks = double.tryParse(question.marks.text);
      if (marks == null || marks <= 0 || !_twoDecimals(marks)) {
        errors['$prefix.marks'] =
            'Enter marks greater than zero with up to two decimals.';
      }
      if (!ids.add(question.id))
        errors['$prefix.id'] = 'Question identifiers must be unique.';
      if (question.type == 'multiple_choice') {
        if (question.options.length < 2 || question.options.length > 6) {
          errors['$prefix.options'] = 'Add between 2 and 6 options.';
        }
        final optionIds = <String>{};
        for (
          var optionIndex = 0;
          optionIndex < question.options.length;
          optionIndex++
        ) {
          final option = question.options[optionIndex];
          if (option.text.text.trim().isEmpty) {
            errors['$prefix.options.$optionIndex'] = 'Enter option text.';
          }
          if (!optionIds.add(option.id)) {
            errors['$prefix.options.$optionIndex'] =
                'Option identifiers must be unique.';
          }
        }
        if (!question.options.any(
          (option) => option.id == question.correctAnswer,
        )) {
          errors['$prefix.correctAnswer'] = 'Select the correct option.';
        }
      } else if (question.type == 'true_false') {
        if (!const ['true', 'false'].contains(question.correctAnswer)) {
          errors['$prefix.correctAnswer'] =
              'Select the correct true/false answer.';
        }
      }
    }
    if (maximum != null &&
        maximum > 0 &&
        (_questionTotal - maximum).abs() > .001) {
      errors['maximumMarks'] =
          'Question marks must add up to ${formatMarks(_questionTotal)}.';
    }
    return errors;
  }

  bool _twoDecimals(double value) =>
      (value * 100 - (value * 100).round()).abs() < .000001;

  Map<String, dynamic> _payload() => {
    'module': _module.text.trim(),
    'className': _className.text.trim(),
    'title': _title.text.trim(),
    'description': _description.text.trim(),
    'assessmentType': _assessmentType,
    'term': _term,
    'assessmentNumber': _assessmentNumber,
    'maximumMarks': double.parse(_maximumMarks.text),
    'durationMinutes': int.parse(_durationMinutes.text),
    'latePolicy': _latePolicy,
    if (_openAt != null) 'openAt': _openAt!.toUtc().toIso8601String(),
    'deadlineAt': _deadlineAt!.toUtc().toIso8601String(),
    'questions': _questions.map((question) => question.toJson()).toList(),
  };

  Future<void> _save() async {
    FocusScope.of(context).unfocus();
    final errors = _validate();
    setState(() => _errors = errors);
    if (errors.isNotEmpty) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(errors.values.first)));
      return;
    }
    setState(() => _saving = true);
    try {
      if (_editing) {
        await widget.repository.updateAssessment(
          widget.assessment!.id,
          _payload(),
        );
      } else {
        await widget.repository.createAssessment(_payload());
      }
      if (!mounted) return;
      setState(() {
        _saving = false;
        _dirty = false;
      });
      Navigator.pop(context, true);
    } catch (error) {
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  Future<bool> _confirmDiscard() async {
    if (!_dirty || _saving) return true;
    return await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Discard changes?'),
            content: const Text(
              'Your unsaved assessment changes will be lost.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Keep editing'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Discard'),
              ),
            ],
          ),
        ) ??
        false;
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !_dirty,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        if (await _confirmDiscard() && mounted) Navigator.pop(context);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(
            _editing ? 'Edit assessment draft' : 'Create online assessment',
          ),
          actions: [
            TextButton.icon(
              onPressed: _saving ? null : _save,
              icon: _saving
                  ? const SizedBox(
                      width: 17,
                      height: 17,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.save_rounded),
              label: Text(_saving ? 'Saving…' : 'Save draft'),
            ),
            const SizedBox(width: 8),
          ],
        ),
        body: Form(
          key: _formKey,
          child: LayoutBuilder(
            builder: (context, constraints) {
              final wide = constraints.maxWidth >= 1000;
              final form = ListView(
                controller: _scrollController,
                padding: EdgeInsets.all(wide ? 24 : 16),
                children: [
                  _detailsCard(),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Questions',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                      ),
                      Text(
                        '${_questions.length}',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  for (var index = 0; index < _questions.length; index++)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: _questionEditor(index),
                    ),
                  OutlinedButton.icon(
                    onPressed: _saving ? null : _addQuestion,
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('Add question'),
                  ),
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    onPressed: _saving ? null : _save,
                    icon: const Icon(Icons.save_rounded),
                    label: Text(_saving ? 'Saving…' : 'Save draft'),
                  ),
                ],
              );
              if (!wide) return form;
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: form),
                  SizedBox(width: 300, child: _summary()),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _detailsCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Assessment details',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 16),
            LayoutBuilder(
              builder: (context, constraints) {
                final two = constraints.maxWidth >= 620;
                Widget field(String key, Widget child) => Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: key.startsWith('questions.')
                      ? child
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            child,
                            if (_errors[key] != null)
                              Padding(
                                padding: const EdgeInsets.only(top: 4, left: 8),
                                child: Text(
                                  _errors[key]!,
                                  style: TextStyle(
                                    color: Theme.of(context).colorScheme.error,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                          ],
                        ),
                );
                final fields = <Widget>[
                  field(
                    'title',
                    TextFormField(
                      controller: _title,
                      maxLength: 120,
                      decoration: const InputDecoration(
                        labelText: 'Assessment title',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                  field(
                    'module',
                    TextFormField(
                      controller: _module,
                      maxLength: 80,
                      decoration: const InputDecoration(
                        labelText: 'Module',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                  field(
                    'className',
                    TextFormField(
                      controller: _className,
                      maxLength: 50,
                      decoration: const InputDecoration(
                        labelText: 'Class name',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                  field(
                    'assessmentType',
                    DropdownButtonFormField<String>(
                      initialValue: _assessmentType,
                      decoration: const InputDecoration(
                        labelText: 'Assessment type',
                        border: OutlineInputBorder(),
                      ),
                      items: const [
                        DropdownMenuItem(value: 'CAT', child: Text('CAT')),
                        DropdownMenuItem(value: 'COCA', child: Text('COCA')),
                      ],
                      onChanged: _saving
                          ? null
                          : (value) => setState(() {
                              _assessmentType = value!;
                              _dirty = true;
                            }),
                    ),
                  ),
                  field(
                    'term',
                    DropdownButtonFormField<String>(
                      initialValue: _term,
                      decoration: const InputDecoration(
                        labelText: 'Term',
                        border: OutlineInputBorder(),
                      ),
                      items: const [
                        DropdownMenuItem(
                          value: 'Term 1',
                          child: Text('Term 1'),
                        ),
                        DropdownMenuItem(
                          value: 'Term 2',
                          child: Text('Term 2'),
                        ),
                        DropdownMenuItem(
                          value: 'Term 3',
                          child: Text('Term 3'),
                        ),
                      ],
                      onChanged: _saving
                          ? null
                          : (value) => setState(() {
                              _term = value!;
                              _dirty = true;
                            }),
                    ),
                  ),
                  field(
                    'assessmentNumber',
                    DropdownButtonFormField<String>(
                      initialValue: _assessmentNumber,
                      decoration: const InputDecoration(
                        labelText: 'Assessment number',
                        border: OutlineInputBorder(),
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
                          : (value) => setState(() {
                              _assessmentNumber = value!;
                              _dirty = true;
                            }),
                    ),
                  ),
                  field(
                    'maximumMarks',
                    TextFormField(
                      controller: _maximumMarks,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(
                        labelText: 'Maximum marks',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                  field(
                    'durationMinutes',
                    TextFormField(
                      controller: _durationMinutes,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(
                        labelText: 'Duration (minutes)',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                  field(
                    'latePolicy',
                    DropdownButtonFormField<String>(
                      initialValue: _latePolicy,
                      decoration: const InputDecoration(
                        labelText: 'Late submissions',
                        border: OutlineInputBorder(),
                      ),
                      items: const [
                        DropdownMenuItem(
                          value: 'reject',
                          child: Text('Reject after deadline'),
                        ),
                        DropdownMenuItem(
                          value: 'allow',
                          child: Text('Allow and mark late'),
                        ),
                      ],
                      onChanged: _saving
                          ? null
                          : (value) => setState(() {
                              _latePolicy = value!;
                              _dirty = true;
                            }),
                    ),
                  ),
                ];
                return Wrap(
                  spacing: 12,
                  runSpacing: 0,
                  children: [
                    for (final child in fields)
                      SizedBox(
                        width: two
                            ? (constraints.maxWidth - 12) / 2
                            : constraints.maxWidth,
                        child: child,
                      ),
                    SizedBox(
                      width: two
                          ? (constraints.maxWidth - 12) / 2
                          : constraints.maxWidth,
                      child: field(
                        'description',
                        TextFormField(
                          controller: _description,
                          maxLines: 5,
                          maxLength: 5000,
                          decoration: const InputDecoration(
                            labelText: 'Student instructions',
                            border: OutlineInputBorder(),
                            alignLabelWithHint: true,
                          ),
                        ),
                      ),
                    ),
                    SizedBox(
                      width: two
                          ? (constraints.maxWidth - 12) / 2
                          : constraints.maxWidth,
                      child: field('openAt', _dateField(opening: true)),
                    ),
                    SizedBox(
                      width: two
                          ? (constraints.maxWidth - 12) / 2
                          : constraints.maxWidth,
                      child: field('deadlineAt', _dateField(opening: false)),
                    ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _dateField({required bool opening}) {
    final value = opening ? _openAt : _deadlineAt;
    final key = opening ? 'openAt' : 'deadlineAt';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        InkWell(
          onTap: _saving ? null : () => _pickDate(opening: opening),
          borderRadius: BorderRadius.circular(6),
          child: InputDecorator(
            decoration: InputDecoration(
              labelText: opening ? 'Opens at (optional)' : 'Deadline',
              border: const OutlineInputBorder(),
              suffixIcon: value == null
                  ? null
                  : IconButton(
                      tooltip: 'Clear',
                      onPressed: _saving
                          ? null
                          : () => setState(() {
                              if (opening) {
                                _openAt = null;
                              } else {
                                _deadlineAt = null;
                              }
                              _dirty = true;
                            }),
                      icon: const Icon(Icons.clear_rounded),
                    ),
            ),
            child: Text(
              value == null ? 'Choose date and time' : formatDateTime(value),
            ),
          ),
        ),
        if (_errors[key] != null)
          Padding(
            padding: const EdgeInsets.only(top: 4, left: 8),
            child: Text(
              _errors[key]!,
              style: TextStyle(
                color: Theme.of(context).colorScheme.error,
                fontSize: 12,
              ),
            ),
          ),
      ],
    );
  }

  Widget _questionEditor(int index) {
    final question = _questions[index];
    final prefix = 'questions.$index';
    return Card(
      key: PageStorageKey('${question.id}-$index'),
      child: ExpansionTile(
        initiallyExpanded: index == 0,
        maintainState: true,
        title: Text(
          'Question ${index + 1} · ${questionTypeLabel(question.type)}',
        ),
        subtitle: Text(
          question.prompt.text.trim().isEmpty
              ? 'Untitled question'
              : question.prompt.text.trim(),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: question.type,
                  decoration: const InputDecoration(
                    labelText: 'Question type',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    for (final entry in questionTypeLabels.entries)
                      DropdownMenuItem(
                        value: entry.key,
                        child: Text(entry.value),
                      ),
                  ],
                  onChanged: _saving
                      ? null
                      : (value) => setState(() {
                          question.changeType(value!);
                          for (final option in question.options) {
                            option.text.addListener(_markDirty);
                          }
                          _dirty = true;
                          _errors = {};
                        }),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: question.prompt,
                  maxLines: 5,
                  maxLength: 5000,
                  decoration: const InputDecoration(
                    labelText: 'Question prompt',
                    border: OutlineInputBorder(),
                    alignLabelWithHint: true,
                  ),
                ),
                _fieldError(_errors['$prefix.prompt']),
                const SizedBox(height: 12),
                TextFormField(
                  controller: question.marks,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Marks',
                    border: OutlineInputBorder(),
                  ),
                ),
                _fieldError(_errors['$prefix.marks']),
                if (question.type == 'multiple_choice') ...[
                  const SizedBox(height: 12),
                  Text(
                    'Options',
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  for (
                    var optionIndex = 0;
                    optionIndex < question.options.length;
                    optionIndex++
                  )
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Row(
                        children: [
                          Radio<String>(
                            value: question.options[optionIndex].id,
                            groupValue: question.correctAnswer,
                            onChanged: _saving
                                ? null
                                : (value) => setState(() {
                                    question.correctAnswer = value ?? '';
                                    _dirty = true;
                                  }),
                          ),
                          Expanded(
                            child: TextFormField(
                              controller: question.options[optionIndex].text,
                              maxLength: 500,
                              decoration: InputDecoration(
                                labelText: 'Option ${optionIndex + 1}',
                                border: const OutlineInputBorder(),
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: 'Remove option',
                            onPressed: question.options.length <= 2 || _saving
                                ? null
                                : () => setState(() {
                                    question.options.removeAt(optionIndex);
                                    _dirty = true;
                                  }),
                            icon: const Icon(
                              Icons.remove_circle_outline_rounded,
                            ),
                          ),
                        ],
                      ),
                    ),
                  _fieldError(_errors['$prefix.options']),
                  _fieldError(_errors['$prefix.correctAnswer']),
                  TextButton.icon(
                    onPressed: question.options.length >= 6 || _saving
                        ? null
                        : () => setState(() {
                            question.options.add(_OptionDraft.create());
                            question.options.last.text.addListener(_markDirty);
                            _dirty = true;
                          }),
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('Add option'),
                  ),
                ],
                if (question.type == 'true_false') ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: question.correctAnswer.isEmpty
                        ? null
                        : question.correctAnswer,
                    decoration: const InputDecoration(
                      labelText: 'Correct answer',
                      border: OutlineInputBorder(),
                    ),
                    items: const [
                      DropdownMenuItem(value: 'true', child: Text('True')),
                      DropdownMenuItem(value: 'false', child: Text('False')),
                    ],
                    onChanged: _saving
                        ? null
                        : (value) => setState(() {
                            question.correctAnswer = value ?? '';
                            _dirty = true;
                          }),
                  ),
                  _fieldError(_errors['$prefix.correctAnswer']),
                ],
                if (question.type == 'short_answer') ...[
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: question.correctAnswerController,
                    maxLines: 3,
                    decoration: const InputDecoration(
                      labelText: 'Expected answer (optional)',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ],
                if (question.type == 'programming') ...[
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: question.codeLanguage,
                    maxLength: 40,
                    decoration: const InputDecoration(
                      labelText: 'Programming language',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                TextFormField(
                  controller: question.rubric,
                  maxLines: 4,
                  maxLength: 5000,
                  decoration: const InputDecoration(
                    labelText: 'Rubric / marking guide (optional)',
                    border: OutlineInputBorder(),
                    alignLabelWithHint: true,
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton.icon(
                      onPressed: _saving
                          ? null
                          : () => _duplicateQuestion(index),
                      icon: const Icon(Icons.copy_rounded),
                      label: const Text('Duplicate'),
                    ),
                    TextButton.icon(
                      onPressed: _saving ? null : () => _removeQuestion(index),
                      icon: const Icon(Icons.delete_outline_rounded),
                      label: const Text('Remove'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _fieldError(String? error) => error == null
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 4, left: 8),
          child: Text(
            error,
            style: TextStyle(
              color: Theme.of(context).colorScheme.error,
              fontSize: 12,
            ),
          ),
        );

  Widget _summary() {
    final difference = _maximum - _questionTotal;
    return Material(
      color: Theme.of(context).colorScheme.surfaceContainerLow,
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Draft summary',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 16),
            _SummaryRow(label: 'Questions', value: '${_questions.length}'),
            _SummaryRow(
              label: 'Question marks',
              value: formatMarks(_questionTotal),
            ),
            _SummaryRow(label: 'Maximum marks', value: formatMarks(_maximum)),
            _SummaryRow(label: 'Difference', value: formatMarks(difference)),
            const SizedBox(height: 12),
            Text(
              'Question marks must equal the maximum marks before the draft can be opened.',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: _saving ? null : _save,
              icon: const Icon(Icons.save_rounded),
              label: const Text('Save draft'),
            ),
          ],
        ),
      ),
    );
  }
}

class _QuestionDraft {
  _QuestionDraft({
    required this.id,
    required this.type,
    this.correctAnswer = '',
    List<_OptionDraft>? options,
  }) : options = options ?? [];

  factory _QuestionDraft.create({String type = 'short_answer'}) {
    final stamp = DateTime.now().microsecondsSinceEpoch;
    return _QuestionDraft(
      id: 'q_${stamp}_${_questionSequence++}',
      type: type,
      options: type == 'multiple_choice'
          ? [_OptionDraft.create(), _OptionDraft.create()]
          : [],
    );
  }

  factory _QuestionDraft.fromQuestion(AssessmentQuestion question) =>
      _QuestionDraft(
          id: question.id,
          type: question.type,
          correctAnswer: question.correctAnswer,
          options: [
            for (final option in question.options)
              _OptionDraft(
                id: option.id,
                text: TextEditingController(text: option.text),
              ),
          ],
        )
        ..prompt.text = question.prompt
        ..marks.text = formatMarks(question.marks)
        ..rubric.text = question.rubric
        ..codeLanguage.text = question.codeLanguage
        ..correctAnswerController.text = question.correctAnswer;

  static int _questionSequence = 0;

  final String id;
  String type;
  String correctAnswer;
  final TextEditingController prompt = TextEditingController();
  final TextEditingController marks = TextEditingController(text: '1');
  final TextEditingController rubric = TextEditingController();
  final TextEditingController codeLanguage = TextEditingController();
  final TextEditingController correctAnswerController = TextEditingController();
  final List<_OptionDraft> options;

  void changeType(String type) {
    this.type = type;
    correctAnswer = '';
    correctAnswerController.clear();
    options.clear();
    if (type == 'multiple_choice') {
      options.addAll([_OptionDraft.create(), _OptionDraft.create()]);
    }
  }

  _QuestionDraft copy() {
    final copy = _QuestionDraft(
      id: '${id}_copy_${DateTime.now().microsecondsSinceEpoch}',
      type: type,
      correctAnswer: correctAnswer,
      options: [
        for (final option in options)
          _OptionDraft(
            id: '${option.id}_copy',
            text: TextEditingController(text: option.text.text),
          ),
      ],
    );
    copy.prompt.text = prompt.text;
    copy.marks.text = marks.text;
    copy.rubric.text = rubric.text;
    copy.codeLanguage.text = codeLanguage.text;
    copy.correctAnswerController.text = correctAnswerController.text;
    return copy;
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'type': type,
    'prompt': prompt.text.trim(),
    'marks': double.parse(marks.text),
    'options': options
        .map((option) => {'id': option.id, 'text': option.text.text.trim()})
        .toList(),
    'correctAnswer': type == 'short_answer'
        ? correctAnswerController.text.trim()
        : correctAnswer,
    'rubric': rubric.text.trim(),
    'codeLanguage': codeLanguage.text.trim(),
  };

  void dispose() {
    prompt.dispose();
    marks.dispose();
    rubric.dispose();
    codeLanguage.dispose();
    correctAnswerController.dispose();
    for (final option in options) {
      option.text.dispose();
    }
  }
}

class _OptionDraft {
  _OptionDraft({required this.id, required this.text});

  factory _OptionDraft.create() => _OptionDraft(
    id: 'option_${DateTime.now().microsecondsSinceEpoch}_${_optionSequence++}',
    text: TextEditingController(),
  );

  static int _optionSequence = 0;

  final String id;
  final TextEditingController text;
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 5),
    child: Row(
      children: [
        Expanded(child: Text(label)),
        Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
      ],
    ),
  );
}
