import 'package:flutter/material.dart';

import '../../../models/online_assessment.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../utils/formatters.dart';
import '../../../widgets/data_widgets.dart';
import '../widgets/assessment_widgets.dart';

class SubmissionReviewScreen extends StatefulWidget {
  const SubmissionReviewScreen({
    super.key,
    required this.assessment,
    required this.submission,
    required this.repository,
  });

  final OnlineAssessment assessment;
  final TeacherSubmission submission;
  final OnlineAssessmentRepository repository;

  @override
  State<SubmissionReviewScreen> createState() => _SubmissionReviewScreenState();
}

class _SubmissionReviewScreenState extends State<SubmissionReviewScreen> {
  late TeacherSubmission _submission;
  final _score = TextEditingController();
  final _feedback = TextEditingController();
  bool _aiLoading = false;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _submission = widget.submission;
    _score.text = formatMarks(
      _submission.reviewScore ?? _submission.aiSuggestion.score,
    );
    _feedback.text = _submission.reviewFeedback.isNotEmpty
        ? _submission.reviewFeedback
        : _submission.aiSuggestion.feedback;
  }

  @override
  void dispose() {
    _score.dispose();
    _feedback.dispose();
    super.dispose();
  }

  Future<void> _aiReview() async {
    setState(() {
      _aiLoading = true;
      _error = null;
    });
    try {
      final submission = await widget.repository.requestAiReview(
        widget.assessment.id,
        _submission.id,
      );
      if (!mounted) return;
      setState(() {
        _submission = submission;
        _score.text = formatMarks(submission.aiSuggestion.score);
        _feedback.text = submission.aiSuggestion.feedback;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'AI suggestion ready. Review it before saving the final score.',
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _aiLoading = false);
    }
  }

  Future<void> _saveReview() async {
    final score = double.tryParse(_score.text.trim());
    if (score == null ||
        score < 0 ||
        score > widget.assessment.maximumMarks ||
        (score * 100 - (score * 100).round()).abs() > .000001) {
      setState(
        () => _error =
            'Enter a score from 0 to ${formatMarks(widget.assessment.maximumMarks)} with up to two decimals.',
      );
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final submission = await widget.repository.saveReview(
        assessmentId: widget.assessment.id,
        submissionId: _submission.id,
        score: score,
        feedback: _feedback.text.trim(),
      );
      if (!mounted) return;
      setState(() {
        _submission = submission;
        _saving = false;
      });
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Teacher review saved.')));
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = error.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 1000;
    final review = _reviewPanel();
    final answers = _answers();
    return Scaffold(
      appBar: AppBar(
        title: Text(_submission.studentName),
        actions: [
          TextButton.icon(
            onPressed: _saving || _submission.status != 'submitted'
                ? null
                : _saveReview,
            icon: _saving
                ? const SizedBox(
                    width: 17,
                    height: 17,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.save_rounded),
            label: Text(_saving ? 'Saving…' : 'Save review'),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: SafeArea(
        child: wide
            ? Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.all(24),
                      child: Center(
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 860),
                          child: answers,
                        ),
                      ),
                    ),
                  ),
                  Container(
                    width: 380,
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.surfaceContainerLow,
                      border: Border(
                        left: BorderSide(
                          color: Theme.of(context).colorScheme.outlineVariant,
                        ),
                      ),
                    ),
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.all(20),
                      child: review,
                    ),
                  ),
                ],
              )
            : SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [review, const SizedBox(height: 16), answers],
                ),
              ),
      ),
    );
  }

  Widget _reviewPanel() {
    final theme = Theme.of(context);
    final submitted = _submission.status == 'submitted';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            LearnerAvatar(_submission.studentName, size: 54),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _submission.studentName,
                    style: theme.textTheme.titleLarge,
                  ),
                  if (_submission.studentId.isNotEmpty)
                    Text(_submission.studentId),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        SubmissionStatePill(
          _submission.isReviewed
              ? 'reviewed'
              : _submission.aiSuggestion.status == 'processing'
              ? 'processing'
              : 'ready',
        ),
        const SizedBox(height: 12),
        _Detail(
          label: 'Submitted',
          value: formatDateTime(_submission.submittedAt),
        ),
        _Detail(label: 'Attempts', value: '${_submission.attemptCount}'),
        _Detail(
          label: 'Timing',
          value: _submission.isLate ? 'Late' : 'On time',
        ),
        const Divider(height: 28),
        Text('Teacher review', style: theme.textTheme.titleLarge),
        const SizedBox(height: 12),
        TextField(
          controller: _score,
          enabled: submitted && !_saving,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(
            labelText: 'Final score',
            helperText:
                'Maximum ${formatMarks(widget.assessment.maximumMarks)}',
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _feedback,
          enabled: submitted && !_saving,
          maxLines: 7,
          maxLength: 10000,
          decoration: const InputDecoration(
            labelText: 'Feedback to student',
            border: OutlineInputBorder(),
            alignLabelWithHint: true,
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: theme.colorScheme.errorContainer,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              _error!,
              style: TextStyle(color: theme.colorScheme.onErrorContainer),
            ),
          ),
        ],
        const SizedBox(height: 14),
        FilledButton.icon(
          onPressed: !submitted || _saving ? null : _saveReview,
          icon: const Icon(Icons.save_rounded),
          label: const Text('Save score and feedback'),
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed:
              !submitted ||
                  _aiLoading ||
                  _saving ||
                  _submission.aiSuggestion.status == 'processing'
              ? null
              : _aiReview,
          icon: _aiLoading
              ? const SizedBox(
                  width: 17,
                  height: 17,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.auto_awesome_outlined),
          label: Text(
            _aiLoading
                ? 'Generating suggestion…'
                : _submission.aiSuggestion.status == 'ready'
                ? 'Regenerate AI suggestion'
                : 'AI review suggestion',
          ),
        ),
        const SizedBox(height: 8),
        Text(
          'AI output is assistance only. The teacher remains responsible for the final score and feedback.',
          style: theme.textTheme.bodySmall,
        ),
        if (_submission.aiSuggestion.criteria.isNotEmpty) ...[
          const SizedBox(height: 20),
          Text('AI criteria', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          for (final criterion in _submission.aiSuggestion.criteria)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Question ${_questionNumber(criterion.questionId)} · ${formatMarks(criterion.score)} / ${formatMarks(criterion.maximumMarks)}',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    if (criterion.feedback.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        criterion.feedback,
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ],
                ),
              ),
            ),
        ],
      ],
    );
  }

  Widget _answers() {
    final answers = <StudentAnswer>[
      for (final question in widget.assessment.questions)
        _submission.answers.firstWhere(
          (answer) => answer.questionId == question.id,
          orElse: () => StudentAnswer(questionId: question.id),
        ),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Student responses',
          style: Theme.of(context).textTheme.titleLarge,
        ),
        const SizedBox(height: 8),
        for (var index = 0; index < widget.assessment.questions.length; index++)
          _answerCard(
            index + 1,
            widget.assessment.questions[index],
            answers[index],
          ),
      ],
    );
  }

  Widget _answerCard(
    int number,
    AssessmentQuestion question,
    StudentAnswer answer,
  ) {
    final theme = Theme.of(context);
    final selectedText = question.options
        .where((option) => option.id == answer.selectedOption)
        .map((option) => option.text)
        .firstOrNull;
    final answerText = question.type == 'multiple_choice'
        ? (selectedText ?? answer.selectedOption)
        : question.type == 'true_false'
        ? (answer.selectedOption == 'true'
              ? 'True'
              : answer.selectedOption == 'false'
              ? 'False'
              : '')
        : plainAssessmentText(answer.text);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CircleAvatar(child: Text('$number')),
                const SizedBox(width: 12),
                Expanded(child: AssessmentDescription(question.prompt)),
                const SizedBox(width: 8),
                InfoPill('${formatMarks(question.marks)} marks'),
              ],
            ),
            const SizedBox(height: 10),
            InfoPill(
              questionTypeLabel(question.type),
              icon: Icons.category_outlined,
            ),
            const SizedBox(height: 12),
            Text('Response', style: theme.textTheme.labelLarge),
            const SizedBox(height: 4),
            SelectableText(
              answerText.isEmpty ? 'No response recorded.' : answerText,
            ),
            if (answer.attachment != null) ...[
              const SizedBox(height: 10),
              AssessmentAttachmentCard(
                attachment: answer.attachment!,
                repository: widget.repository,
                assessmentId: widget.assessment.id,
                role: 'teacher',
              ),
            ],
            if (plainAssessmentText(question.correctAnswer).isNotEmpty) ...[
              const SizedBox(height: 12),
              Text('Expected answer', style: theme.textTheme.labelLarge),
              const SizedBox(height: 4),
              AssessmentDescription(question.correctAnswer),
            ],
            if (plainAssessmentText(question.rubric).isNotEmpty) ...[
              const SizedBox(height: 12),
              Text('Rubric', style: theme.textTheme.labelLarge),
              const SizedBox(height: 4),
              AssessmentDescription(question.rubric),
            ],
          ],
        ),
      ),
    );
  }

  int _questionNumber(String id) {
    final index = widget.assessment.questions.indexWhere(
      (question) => question.id == id,
    );
    return index < 0 ? 0 : index + 1;
  }
}

class _Detail extends StatelessWidget {
  const _Detail({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 3),
    child: Row(
      children: [
        Expanded(
          child: Text(label, style: Theme.of(context).textTheme.bodySmall),
        ),
        Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
      ],
    ),
  );
}
