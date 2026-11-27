import 'dart:async';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../../../models/online_assessment.dart';
import '../../../services/api_client.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../utils/formatters.dart';
import '../../../widgets/data_widgets.dart';
import '../widgets/assessment_widgets.dart';
import 'drawing_canvas.dart';
import 'student_result_screen.dart';

class StudentAttemptScreen extends StatefulWidget {
  const StudentAttemptScreen({
    super.key,
    required this.assessmentId,
    required this.repository,
  });

  final String assessmentId;
  final OnlineAssessmentRepository repository;

  @override
  State<StudentAttemptScreen> createState() => _StudentAttemptScreenState();
}

class _StudentAttemptScreenState extends State<StudentAttemptScreen> {
  static const _allowedExtensions = [
    'pdf',
    'doc',
    'docx',
    'ppt',
    'pptx',
    'xls',
    'xlsx',
    'txt',
    'csv',
    'png',
    'jpg',
    'jpeg',
    'webp',
  ];

  StudentAttempt? _attempt;
  StudentSubmission? _submission;
  AssessmentReceipt? _receipt;
  AssessmentResult? _result;
  final _controllers = <String, TextEditingController>{};
  final _selected = <String, String>{};
  final _attachments = <String, AssessmentAttachment>{};
  final _drawings = <String, DrawingDocument>{};
  final _canvasKeys = <String, GlobalKey>{};

  Timer? _debounce;
  Timer? _heartbeat;
  Timer? _clock;
  DateTime? _expiresAtLocal;
  bool _loading = true;
  bool _saving = false;
  bool _uploading = false;
  bool _submitting = false;
  bool _dirty = false;
  bool _conflict = false;
  bool _conflictDialogOpen = false;
  bool _expired = false;
  int _version = 0;
  int _editRevision = 0;
  int _index = 0;
  String? _error;
  String _saveLabel = 'Draft loaded';

  bool get _readOnly =>
      _submitting ||
      _expired ||
      _submission?.status == 'submitted' ||
      _receipt != null;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _heartbeat?.cancel();
    _clock?.cancel();
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final attempt = await widget.repository.attempt(widget.assessmentId);
      if (!mounted) return;
      _applyAttempt(attempt, replaceLocal: true);
      setState(() => _loading = false);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.toString();
      });
    }
  }

  void _applyAttempt(StudentAttempt attempt, {required bool replaceLocal}) {
    _attempt = attempt;
    _submission = attempt.submission;
    _receipt = attempt.receipt;
    _result = attempt.result;
    _version = attempt.submission?.version ?? 0;
    if (attempt.expiresAt != null) {
      final remaining = attempt.expiresAt!.difference(attempt.serverTime);
      _expiresAtLocal = DateTime.now().add(remaining);
      _expired =
          remaining <= Duration.zero ||
          DateTime.now().isAfter(_expiresAtLocal!);
    } else {
      _expiresAtLocal = null;
      _expired = false;
    }
    _attachments
      ..clear()
      ..addEntries(
        (attempt.submission?.answers ?? const <StudentAnswer>[])
            .where((answer) => answer.attachment != null)
            .map((answer) => MapEntry(answer.questionId, answer.attachment!)),
      );
    if (replaceLocal) {
      for (final controller in _controllers.values) {
        controller.dispose();
      }
      _controllers.clear();
      _selected.clear();
      for (final question in attempt.questions) {
        final answer = _answerFor(question.id);
        if (question.isTextAnswer) {
          final controller = TextEditingController(text: answer?.text ?? '');
          controller.addListener(_markChanged);
          _controllers[question.id] = controller;
        } else if (question.type == 'multiple_choice' ||
            question.type == 'true_false') {
          _selected[question.id] = answer?.selectedOption ?? '';
        }
      }
      _index = _index.clamp(0, attempt.questions.length - 1);
    }
    _dirty = false;
    _conflict = false;
    _saveLabel = attempt.submission?.lastAutosavedAt != null
        ? 'Saved ${formatDateTime(attempt.submission!.lastAutosavedAt)}'
        : 'Draft loaded';
    _startTimers();
  }

  void _startTimers() {
    _heartbeat?.cancel();
    _clock?.cancel();
    if (_readOnly) return;
    _heartbeat = Timer.periodic(const Duration(seconds: 20), (_) {
      if (_dirty && !_saving && !_uploading && !_conflict && !_expired) {
        _saveDraft(silent: true);
      }
    });
    _clock = Timer.periodic(const Duration(seconds: 1), (_) {
      final expires = _expiresAtLocal;
      if (expires == null || _expired) return;
      if (DateTime.now().isAfter(expires)) {
        _debounce?.cancel();
        setState(() {
          _expired = true;
          _saveLabel = 'Time expired';
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Your assessment time has ended.')),
        );
        return;
      }
      setState(() {});
    });
  }

  StudentAnswer? _answerFor(String questionId) {
    for (final answer in _submission?.answers ?? const <StudentAnswer>[]) {
      if (answer.questionId == questionId) return answer;
    }
    return null;
  }

  List<StudentAnswer> _answers() {
    final questions = _attempt?.questions ?? const <AssessmentQuestion>[];
    return questions.map((question) {
      return StudentAnswer(
        questionId: question.id,
        text: _controllers[question.id]?.text ?? '',
        selectedOption: _selected[question.id] ?? '',
        attachment: _attachments[question.id],
      );
    }).toList();
  }

  void _markChanged() {
    if (_readOnly) return;
    _editRevision++;
    _dirty = true;
    if (mounted) setState(() => _saveLabel = 'Unsaved changes');
    _scheduleSave();
  }

  void _scheduleSave() {
    _debounce?.cancel();
    if (_readOnly || _saving || _uploading || _conflict || _expired) return;
    _debounce = Timer(const Duration(milliseconds: 1200), () {
      _saveDraft(silent: true);
    });
  }

  void _applySubmission(StudentSubmission submission) {
    _submission = submission;
    _version = submission.version;
    for (final answer in submission.answers) {
      if (answer.attachment != null) {
        _attachments[answer.questionId] = answer.attachment!;
      }
    }
  }

  Future<bool> _saveDraft({bool force = false, bool silent = false}) async {
    if (_readOnly || _saving || _uploading || _conflict || _expired)
      return false;
    if (!_dirty && !force) return true;
    final attempt = _attempt;
    if (attempt == null) return false;
    _debounce?.cancel();
    final revision = _editRevision;
    final version = _version;
    setState(() {
      _saving = true;
      _saveLabel = 'Saving…';
    });
    try {
      final submission = await widget.repository.saveDraft(
        attempt.assessment.id,
        version: version,
        answers: _answers(),
      );
      if (!mounted) return true;
      _applySubmission(submission);
      if (revision == _editRevision) _dirty = false;
      setState(() {
        _saveLabel = submission.lastAutosavedAt == null
            ? 'Draft saved'
            : 'Saved ${formatDateTime(submission.lastAutosavedAt)}';
      });
      return true;
    } on ApiException catch (error) {
      if (!mounted) return false;
      if (error.statusCode == 409) {
        setState(() {
          _conflict = true;
          _saveLabel = 'Version conflict';
        });
        if (!silent) _showConflictDialog();
      } else {
        setState(() => _saveLabel = 'Save failed');
        if (!silent) _snack(error.message);
      }
      return false;
    } catch (error) {
      if (!mounted) return false;
      setState(() => _saveLabel = 'Save failed');
      if (!silent) _snack(error.toString());
      return false;
    } finally {
      if (mounted) {
        setState(() => _saving = false);
        if (_dirty && !_conflict && !_readOnly) _scheduleSave();
      }
    }
  }

  Future<void> _showConflictDialog() async {
    if (_conflictDialogOpen) return;
    _conflictDialogOpen = true;
    final reload = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        title: const Text('Draft changed elsewhere'),
        content: const Text(
          'A newer version of this draft exists. Reload the server draft, or keep the answers currently on this device and retry the save.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep my answers'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Reload server draft'),
          ),
        ],
      ),
    );
    _conflictDialogOpen = false;
    if (!mounted || reload == null) return;
    if (reload) {
      await _reloadServerDraft();
    } else {
      await _retryLocalDraft();
    }
  }

  Future<void> _reloadServerDraft() async {
    final attempt = _attempt;
    if (attempt == null) return;
    setState(() => _saving = true);
    try {
      final latest = await widget.repository.attempt(attempt.assessment.id);
      if (!mounted) return;
      _applyAttempt(latest, replaceLocal: true);
      setState(() {
        _saving = false;
        _saveLabel = 'Latest server draft loaded';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _saving = false);
      _snack(error.toString());
    }
  }

  Future<void> _retryLocalDraft() async {
    final attempt = _attempt;
    if (attempt == null) return;
    setState(() => _saving = true);
    try {
      final latest = await widget.repository.attempt(attempt.assessment.id);
      if (!mounted) return;
      _version = latest.submission?.version ?? 0;
      _expiresAtLocal = latest.expiresAt == null
          ? null
          : DateTime.now().add(latest.expiresAt!.difference(latest.serverTime));
      setState(() {
        _saving = false;
        _conflict = false;
        _dirty = true;
      });
      await _saveDraft(force: true);
    } catch (error) {
      if (!mounted) return;
      setState(() => _saving = false);
      _snack(error.toString());
    }
  }

  Future<void> _uploadBytes({
    required String questionId,
    required Uint8List bytes,
    required String filename,
  }) async {
    final attempt = _attempt;
    if (attempt == null || _readOnly || _saving || _uploading) return;
    if (bytes.isEmpty || bytes.length > 10 * 1024 * 1024) {
      _snack('Choose a non-empty file of 10 MB or smaller.');
      return;
    }
    _debounce?.cancel();
    final revision = _editRevision;
    final version = _version;
    setState(() {
      _uploading = true;
      _saveLabel = 'Uploading attachment…';
    });
    try {
      final submission = await widget.repository.uploadAttachment(
        attempt.assessment.id,
        questionId: questionId,
        version: version,
        bytes: bytes,
        filename: filename,
      );
      if (!mounted) return;
      _applySubmission(submission);
      if (revision == _editRevision) _dirty = false;
      setState(() => _saveLabel = 'Attachment saved');
    } on ApiException catch (error) {
      if (!mounted) return;
      if (error.statusCode == 409) {
        setState(() {
          _conflict = true;
          _saveLabel = 'Version conflict';
        });
        _showConflictDialog();
      } else {
        setState(() => _saveLabel = 'Upload failed');
        _snack(error.message);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() => _saveLabel = 'Upload failed');
      _snack(error.toString());
    } finally {
      if (mounted) {
        setState(() => _uploading = false);
        if (_dirty && !_conflict && !_readOnly) _scheduleSave();
      }
    }
  }

  Future<void> _pickFile(AssessmentQuestion question) async {
    try {
      final file = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: _allowedExtensions,
      );
      if (file == null) return;
      final bytes = await file.readAsBytes();
      if (bytes.isEmpty) {
        _snack('This file could not be read. Please choose it again.');
        return;
      }
      await _uploadBytes(
        questionId: question.id,
        bytes: Uint8List.fromList(bytes),
        filename: file.name,
      );
    } catch (error) {
      _snack(error.toString());
    }
  }

  Future<void> _saveDrawing(AssessmentQuestion question) async {
    final key = _canvasKeys.putIfAbsent(question.id, GlobalKey.new);
    try {
      final bytes = await exportDrawingPng(key);
      await _uploadBytes(
        questionId: question.id,
        bytes: bytes,
        filename: 'diagram_${question.id}.png',
      );
    } catch (_) {
      _snack('Unable to export the drawing. Please try again.');
    }
  }

  Future<void> _submit() async {
    final attempt = _attempt;
    if (attempt == null || _readOnly || _saving || _uploading) return;
    final answers = _answers();
    final unanswered = <String>[];
    for (var index = 0; index < attempt.questions.length; index++) {
      final answer = answers.firstWhere(
        (item) => item.questionId == attempt.questions[index].id,
      );
      if (!answer.isAnswered) unanswered.add('${index + 1}');
    }
    if (unanswered.isNotEmpty) {
      _snack(
        'Answer every question before submitting. Missing: ${unanswered.join(', ')}.',
      );
      final firstMissing = attempt.questions.indexWhere(
        (question) => !answers
            .firstWhere((item) => item.questionId == question.id)
            .isAnswered,
      );
      if (firstMissing >= 0) setState(() => _index = firstMissing);
      return;
    }
    if (!await _saveDraft(force: true)) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Submit assessment?'),
        content: const Text(
          'After submission your answers are locked and cannot be changed. Make sure every answer and attachment is correct.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep working'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Submit and lock'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _submitting = true);
    try {
      final receipt = await widget.repository.submitAssessment(
        id: attempt.assessment.id,
        version: _version,
      );
      if (!mounted) return;
      setState(() {
        _receipt = receipt;
        _submitting = false;
        _saveLabel = 'Submitted and locked';
      });
      _debounce?.cancel();
      _heartbeat?.cancel();
      _clock?.cancel();
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _submitting = false);
      if (error.statusCode == 409) {
        setState(() => _conflict = true);
        _showConflictDialog();
      } else {
        _snack(error.message);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() => _submitting = false);
      _snack(error.toString());
    }
  }

  Future<bool> _confirmLeave() async {
    if (_submitting) return false;
    if (!_dirty && !_saving && !_uploading) return true;
    return await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Leave assessment?'),
            content: Text(
              _dirty
                  ? 'You have unsaved changes. Stay here until the draft save completes.'
                  : 'Your latest changes are still being saved.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Stay'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Leave'),
              ),
            ],
          ),
        ) ??
        false;
  }

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  void _goTo(int index) {
    setState(
      () => _index = index.clamp(0, (_attempt?.questions.length ?? 1) - 1),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return Scaffold(
        appBar: AppBar(title: const Text('Online assessment')),
        body: const Center(child: CircularProgressIndicator()),
      );
    }
    if (_error != null || _attempt == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Online assessment')),
        body: DataErrorView(
          message: _error ?? 'Assessment unavailable.',
          onRetry: _load,
        ),
      );
    }
    final attempt = _attempt!;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        if (await _confirmLeave() && mounted) Navigator.pop(context);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(attempt.assessment.title),
          bottom: _receipt == null && _result == null
              ? PreferredSize(
                  preferredSize: const Size.fromHeight(22),
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text(
                      _saveLabel,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                )
              : null,
        ),
        body: _result != null
            ? StudentResultView(
                result: _result!,
                title: attempt.assessment.title,
                assessmentId: attempt.assessment.id,
                repository: widget.repository,
                onDone: () => Navigator.pop(context),
              )
            : _receipt != null
            ? _ReceiptView(
                receipt: _receipt!,
                onDone: () => Navigator.pop(context),
              )
            : _buildForm(attempt),
        bottomNavigationBar: _receipt == null && _result == null
            ? _bottomBar()
            : null,
      ),
    );
  }

  Widget _buildForm(StudentAttempt attempt) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 900;
        final content = SingleChildScrollView(
          padding: EdgeInsets.all(wide ? 24 : 16),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 860),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (!wide) _questionNavigator(compact: true),
                  _metadata(attempt),
                  if (_conflict) _conflictBanner(),
                  if (_expired) _expiredBanner(),
                  const SizedBox(height: 16),
                  _questionCard(attempt.questions[_index]),
                ],
              ),
            ),
          ),
        );
        if (!wide) return content;
        return Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(child: content),
            Container(
              width: 300,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surfaceContainerLow,
                border: Border(
                  left: BorderSide(
                    color: Theme.of(context).colorScheme.outlineVariant,
                  ),
                ),
              ),
              child: _questionNavigator(compact: false),
            ),
          ],
        );
      },
    );
  }

  Widget _metadata(StudentAttempt attempt) {
    final assessment = attempt.assessment;
    final theme = Theme.of(context);
    final remaining =
        _expiresAtLocal?.difference(DateTime.now()) ?? Duration.zero;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(assessment.title, style: theme.textTheme.headlineSmall),
            const SizedBox(height: 6),
            Text(
              '${assessment.module} · ${assessment.className} · ${assessment.term}',
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 18,
              runSpacing: 10,
              children: [
                _Meta(
                  icon: Icons.grade_outlined,
                  text: '${formatMarks(assessment.maximumMarks)} marks',
                ),
                _Meta(
                  icon: Icons.help_outline_rounded,
                  text: '${attempt.questions.length} questions',
                ),
                _Meta(
                  icon: Icons.event_outlined,
                  text: 'Due ${formatDateTime(assessment.deadlineAt)}',
                ),
                _Meta(
                  icon: Icons.lock_clock_outlined,
                  text: assessment.latePolicy == 'allow'
                      ? 'Late submissions allowed'
                      : 'Late submissions rejected',
                ),
              ],
            ),
            if (assessment.durationMinutes != null) ...[
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color:
                      (_expired
                              ? theme.colorScheme.errorContainer
                              : theme.colorScheme.primaryContainer)
                          .withValues(alpha: .65),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    Icon(
                      _expired
                          ? Icons.timer_off_outlined
                          : Icons.timer_outlined,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        _expired
                            ? 'Time expired — answers are locked on this device.'
                            : 'Time remaining: ${_durationLabel(remaining)}',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (plainAssessmentText(assessment.description).isNotEmpty) ...[
              const SizedBox(height: 14),
              Text('Instructions', style: theme.textTheme.labelLarge),
              const SizedBox(height: 4),
              AssessmentDescription(assessment.description),
            ],
          ],
        ),
      ),
    );
  }

  Widget _conflictBanner() => Container(
    margin: const EdgeInsets.only(top: 12),
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color: Theme.of(context).colorScheme.errorContainer,
      borderRadius: BorderRadius.circular(12),
    ),
    child: Row(
      children: [
        const Icon(Icons.sync_problem_rounded),
        const SizedBox(width: 10),
        const Expanded(
          child: Text(
            'This draft changed elsewhere. Resolve the version conflict before continuing.',
          ),
        ),
        TextButton(
          onPressed: _showConflictDialog,
          child: const Text('Resolve'),
        ),
      ],
    ),
  );

  Widget _expiredBanner() => Container(
    margin: const EdgeInsets.only(top: 12),
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color: Theme.of(context).colorScheme.errorContainer,
      borderRadius: BorderRadius.circular(12),
    ),
    child: const Row(
      children: [
        Icon(Icons.timer_off_outlined),
        SizedBox(width: 10),
        Expanded(
          child: Text(
            'The server-controlled assessment time has ended. You can no longer edit or submit.',
          ),
        ),
      ],
    ),
  );

  Widget _questionCard(AssessmentQuestion question) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Text(
                    'Question ${_index + 1} of ${_attempt!.questions.length}',
                    style: theme.textTheme.labelLarge?.copyWith(
                      color: theme.colorScheme.primary,
                    ),
                  ),
                ),
                InfoPill('${formatMarks(question.marks)} marks'),
              ],
            ),
            const SizedBox(height: 8),
            AssessmentDescription(question.prompt),
            const SizedBox(height: 8),
            InfoPill(
              questionTypeLabel(question.type),
              icon: Icons.category_outlined,
            ),
            if (question.codeLanguage.isNotEmpty) ...[
              const SizedBox(height: 8),
              InfoPill(question.codeLanguage, icon: Icons.code_rounded),
            ],
            const SizedBox(height: 16),
            _answerInput(question),
            const SizedBox(height: 18),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                if (_index > 0)
                  TextButton.icon(
                    onPressed: () => _goTo(_index - 1),
                    icon: const Icon(Icons.arrow_back_rounded),
                    label: const Text('Previous'),
                  ),
                const SizedBox(width: 8),
                if (_index < _attempt!.questions.length - 1)
                  FilledButton.icon(
                    onPressed: () => _goTo(_index + 1),
                    icon: const Icon(Icons.arrow_forward_rounded),
                    label: const Text('Next'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _answerInput(AssessmentQuestion question) {
    switch (question.type) {
      case 'multiple_choice':
        return Column(
          children: [
            for (final option in question.options)
              RadioListTile<String>(
                contentPadding: EdgeInsets.zero,
                value: option.id,
                groupValue: _selected[question.id],
                onChanged: _readOnly
                    ? null
                    : (value) {
                        setState(() => _selected[question.id] = value ?? '');
                        _markChanged();
                      },
                title: Text(option.text),
              ),
          ],
        );
      case 'true_false':
        return Column(
          children: [
            for (final option in const [('true', 'True'), ('false', 'False')])
              RadioListTile<String>(
                contentPadding: EdgeInsets.zero,
                value: option.$1,
                groupValue: _selected[question.id],
                onChanged: _readOnly
                    ? null
                    : (value) {
                        setState(() => _selected[question.id] = value ?? '');
                        _markChanged();
                      },
                title: Text(option.$2),
              ),
          ],
        );
      case 'diagram':
      case 'file':
        return _attachmentInput(question);
      default:
        final controller = _controllers.putIfAbsent(
          question.id,
          () => TextEditingController(),
        );
        final programming = question.type == 'programming';
        final short = question.type == 'short_answer';
        return TextField(
          controller: controller,
          readOnly: _readOnly,
          minLines: short ? 2 : 6,
          maxLines: question.type == 'essay' ? 18 : (short ? 4 : 12),
          keyboardType: TextInputType.multiline,
          style: programming
              ? const TextStyle(fontFamily: 'monospace', fontSize: 14)
              : null,
          decoration: InputDecoration(
            labelText: programming ? 'Code answer' : 'Your answer',
            alignLabelWithHint: true,
          ),
        );
    }
  }

  Widget _attachmentInput(AssessmentQuestion question) {
    final attachment = _attachments[question.id];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (attachment != null) ...[
          AssessmentAttachmentCard(
            attachment: attachment,
            repository: widget.repository,
            assessmentId: _attempt!.assessment.id,
            role: 'student',
          ),
          const SizedBox(height: 12),
        ],
        if (question.type == 'file')
          FilledButton.icon(
            onPressed: _readOnly || _saving || _uploading
                ? null
                : () => _pickFile(question),
            icon: const Icon(Icons.attach_file_rounded),
            label: Text(attachment == null ? 'Choose file' : 'Replace file'),
          )
        else ...[
          DrawingCanvas(
            boundaryKey: _canvasKeys.putIfAbsent(question.id, GlobalKey.new),
            document: _drawings.putIfAbsent(question.id, DrawingDocument.new),
            enabled: !_readOnly,
            onChanged: _markChanged,
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: _readOnly || _saving || _uploading
                ? null
                : () => _saveDrawing(question),
            icon: _uploading
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.save_alt_rounded),
            label: Text(
              attachment == null
                  ? 'Save drawing as PNG'
                  : 'Replace with current drawing',
            ),
          ),
        ],
        const SizedBox(height: 8),
        Text(
          'Allowed: PDF, Word, PowerPoint, Excel, text, CSV, PNG, JPEG, WebP. Maximum 10 MB.',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    );
  }

  Widget _questionNavigator({required bool compact}) {
    final questions = _attempt?.questions ?? const <AssessmentQuestion>[];
    final answers = _answers();
    final theme = Theme.of(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: compact
            ? CrossAxisAlignment.start
            : CrossAxisAlignment.stretch,
        children: [
          Text('Question navigation', style: theme.textTheme.titleMedium),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (var index = 0; index < questions.length; index++)
                Tooltip(
                  message: 'Question ${index + 1}',
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(44, 44),
                      padding: const EdgeInsets.all(0),
                      backgroundColor: index == _index
                          ? theme.colorScheme.primary
                          : answers[index].isAnswered
                          ? theme.colorScheme.primaryContainer
                          : theme.colorScheme.surfaceContainerHighest,
                      foregroundColor: index == _index
                          ? theme.colorScheme.onPrimary
                          : answers[index].isAnswered
                          ? theme.colorScheme.onPrimaryContainer
                          : theme.colorScheme.onSurfaceVariant,
                    ),
                    onPressed: () => _goTo(index),
                    child: Text('${index + 1}'),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            'Filled buttons are answered. Your draft saves automatically.',
            style: theme.textTheme.bodySmall,
          ),
          if (!compact) ...[
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: _submitting ? null : _submit,
              icon: const Icon(Icons.send_rounded),
              label: Text(_submitting ? 'Submitting…' : 'Submit assessment'),
            ),
          ],
        ],
      ),
    );
  }

  Widget _bottomBar() {
    final count = _attempt?.questions.length ?? 0;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          children: [
            IconButton(
              tooltip: 'Previous question',
              onPressed: _index > 0 ? () => _goTo(_index - 1) : null,
              icon: const Icon(Icons.arrow_back_rounded),
            ),
            Expanded(
              child: Text(
                'Question ${_index + 1} of $count',
                textAlign: TextAlign.center,
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
            IconButton(
              tooltip: 'Next question',
              onPressed: _index < count - 1 ? () => _goTo(_index + 1) : null,
              icon: const Icon(Icons.arrow_forward_rounded),
            ),
            const SizedBox(width: 8),
            FilledButton.icon(
              onPressed: _submitting || _saving || _uploading || _expired
                  ? null
                  : _submit,
              icon: _submitting
                  ? const SizedBox(
                      width: 17,
                      height: 17,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.send_rounded),
              label: Text(_submitting ? 'Submitting…' : 'Submit'),
            ),
          ],
        ),
      ),
    );
  }
}

class _ReceiptView extends StatelessWidget {
  const _ReceiptView({required this.receipt, required this.onDone});

  final AssessmentReceipt receipt;
  final VoidCallback onDone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 640),
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Card(
              color: theme.colorScheme.primaryContainer,
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    Icon(
                      Icons.lock_clock_rounded,
                      size: 52,
                      color: theme.colorScheme.onPrimaryContainer,
                    ),
                    const SizedBox(height: 14),
                    Text(
                      'Submitted and locked',
                      style: theme.textTheme.headlineSmall,
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 8),
                    Text(receipt.title, textAlign: TextAlign.center),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Submission receipt',
                      style: theme.textTheme.titleLarge,
                    ),
                    const SizedBox(height: 14),
                    SelectableText(
                      receipt.receiptId,
                      style: theme.textTheme.bodySmall,
                    ),
                    const Divider(height: 28),
                    _ReceiptRow(
                      label: 'Submitted',
                      value: formatDateTime(receipt.submittedAt),
                    ),
                    _ReceiptRow(
                      label: 'Attempt',
                      value: '${receipt.attemptNumber}',
                    ),
                    _ReceiptRow(
                      label: 'Answers',
                      value: '${receipt.answerCount}',
                    ),
                    _ReceiptRow(
                      label: 'Maximum marks',
                      value: formatMarks(receipt.maximumMarks),
                    ),
                    _ReceiptRow(
                      label: 'Status',
                      value: receipt.isLate
                          ? 'Submitted late'
                          : 'Submitted on time',
                    ),
                    const SizedBox(height: 18),
                    Text(
                      'Keep this receipt for your records. Your teacher will review the submission and publish the result.',
                      style: theme.textTheme.bodyMedium,
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 18),
            FilledButton.icon(
              onPressed: onDone,
              icon: const Icon(Icons.done_rounded),
              label: const Text('Done'),
            ),
          ],
        ),
      ),
    );
  }
}

class _ReceiptRow extends StatelessWidget {
  const _ReceiptRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 5),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Text(label, style: Theme.of(context).textTheme.bodyMedium),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.right,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
        ),
      ],
    ),
  );
}

class _Meta extends StatelessWidget {
  const _Meta({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, size: 16, color: Theme.of(context).colorScheme.outline),
      const SizedBox(width: 5),
      Text(text, style: Theme.of(context).textTheme.bodySmall),
    ],
  );
}

String _durationLabel(Duration duration) {
  final safe = duration.isNegative ? Duration.zero : duration;
  final hours = safe.inHours.toString().padLeft(2, '0');
  final minutes = (safe.inMinutes % 60).toString().padLeft(2, '0');
  final seconds = (safe.inSeconds % 60).toString().padLeft(2, '0');
  return hours == '00' ? '$minutes:$seconds' : '$hours:$minutes:$seconds';
}
