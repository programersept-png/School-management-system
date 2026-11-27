import 'package:flutter/material.dart';

import '../../../models/online_assessment.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../utils/formatters.dart';
import '../../../widgets/data_widgets.dart';
import '../widgets/assessment_widgets.dart';

class StudentResultScreen extends StatefulWidget {
  const StudentResultScreen({
    super.key,
    required this.assessmentId,
    required this.title,
    required this.repository,
  });

  final String assessmentId;
  final String title;
  final OnlineAssessmentRepository repository;

  @override
  State<StudentResultScreen> createState() => _StudentResultScreenState();
}

class _StudentResultScreenState extends State<StudentResultScreen> {
  late Future<AssessmentResult> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.repository.result(widget.assessmentId);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title)),
    body: FutureBuilder<AssessmentResult>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return DataErrorView(
            message: snapshot.error.toString(),
            onRetry: () => setState(() {
              _future = widget.repository.result(widget.assessmentId);
            }),
          );
        }
        if (!snapshot.hasData) {
          return const Center(child: CircularProgressIndicator());
        }
        return StudentResultView(
          result: snapshot.data!,
          title: widget.title,
          assessmentId: widget.assessmentId,
          repository: widget.repository,
        );
      },
    ),
  );
}

class StudentResultView extends StatelessWidget {
  const StudentResultView({
    super.key,
    required this.result,
    required this.title,
    required this.assessmentId,
    required this.repository,
    this.onDone,
  });

  final AssessmentResult result;
  final String title;
  final String assessmentId;
  final OnlineAssessmentRepository repository;
  final VoidCallback? onDone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final percentage = result.maximumMarks == 0
        ? 0
        : (result.score / result.maximumMarks * 100).clamp(0, 100);
    return SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 920),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                color: theme.colorScheme.primaryContainer,
                child: Padding(
                  padding: const EdgeInsets.all(22),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.verified_rounded, color: theme.colorScheme.onPrimaryContainer),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Published result',
                              style: theme.textTheme.titleMedium?.copyWith(
                                color: theme.colorScheme.onPrimaryContainer,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Text(title, style: theme.textTheme.headlineSmall),
                      const SizedBox(height: 12),
                      Text(
                        '${formatMarks(result.score)} / ${formatMarks(result.maximumMarks)}',
                        style: theme.textTheme.displaySmall?.copyWith(
                          color: theme.colorScheme.onPrimaryContainer,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        '${percentage.toStringAsFixed(1)}% · Published ${formatDateTime(result.publishedAt)}',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.onPrimaryContainer,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              if (plainAssessmentText(result.feedback).isNotEmpty) ...[
                const SizedBox(height: 16),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Teacher feedback', style: theme.textTheme.titleMedium),
                        const SizedBox(height: 8),
                        AssessmentDescription(result.feedback),
                      ],
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 16),
              Text('Question feedback', style: theme.textTheme.titleLarge),
              const SizedBox(height: 8),
              for (var index = 0; index < result.questions.length; index++)
                _ResultQuestionCard(
                  number: index + 1,
                  question: result.questions[index],
                  assessmentId: assessmentId,
                  repository: repository,
                ),
              if (onDone != null) ...[
                const SizedBox(height: 20),
                FilledButton.icon(
                  onPressed: onDone,
                  icon: const Icon(Icons.done_rounded),
                  label: const Text('Done'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _ResultQuestionCard extends StatelessWidget {
  const _ResultQuestionCard({
    required this.number,
    required this.question,
    required this.assessmentId,
    required this.repository,
  });

  final int number;
  final ResultQuestion question;
  final String assessmentId;
  final OnlineAssessmentRepository repository;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final answer = question.answer;
    final answerText = answer?.selectedOption.isNotEmpty == true
        ? answer!.selectedOption
        : plainAssessmentText(answer?.text ?? '');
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
                Expanded(
                  child: AssessmentDescription(
                    question.prompt,
                    maxLines: null,
                  ),
                ),
                const SizedBox(width: 8),
                InfoPill('${formatMarks(question.marks)} marks'),
              ],
            ),
            const SizedBox(height: 14),
            Text('Your answer', style: theme.textTheme.labelLarge),
            const SizedBox(height: 4),
            Text(answerText.isEmpty ? 'No answer recorded.' : answerText),
            if (answer?.attachment != null) ...[
              const SizedBox(height: 10),
              AssessmentAttachmentCard(
                attachment: answer!.attachment!,
                repository: repository,
                assessmentId: assessmentId,
                role: 'student',
              ),
            ],
            if (plainAssessmentText(question.correctAnswer).isNotEmpty) ...[
              const SizedBox(height: 12),
              Text('Correct answer / marking guide', style: theme.textTheme.labelLarge),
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
}
