import 'package:flutter/material.dart';

import '../../../models/online_assessment.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../utils/formatters.dart';

Future<void> openAssessmentAction(
  BuildContext context,
  OnlineAssessmentRepository repository,
  OnlineAssessment assessment,
  VoidCallback onCompleted,
) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: const Text('Open assessment?'),
      content: Text(
        'Students in ${assessment.className} will be able to start "${assessment.title}". The draft can no longer be edited after opening.',
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Open assessment')),
      ],
    ),
  );
  if (confirmed != true || !context.mounted) return;
  try {
    await repository.openAssessment(assessment.id);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Assessment opened for students.')),
    );
    onCompleted();
  } catch (error) {
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(error.toString())),
    );
  }
}

Future<void> publishAssessmentAction(
  BuildContext context,
  OnlineAssessmentRepository repository,
  OnlineAssessment assessment,
  VoidCallback onCompleted,
) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: const Text('Publish results?'),
      content: Text(
        'Publish reviewed results for "${assessment.title}"? Students will be notified and scores will be added to their marks. All submitted work must be reviewed first.',
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Publish results')),
      ],
    ),
  );
  if (confirmed != true || !context.mounted) return;
  try {
    final result = await repository.publishAssessment(assessment.id);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Published ${result.publishedCount} result(s), revision ${result.revision}.')),
    );
    onCompleted();
  } catch (error) {
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(error.toString())),
    );
  }
}

Future<void> reopenAssessmentAction(
  BuildContext context,
  OnlineAssessmentRepository repository,
  OnlineAssessment assessment,
  VoidCallback onCompleted,
) async {
  final reason = TextEditingController();
  DateTime? deadline;
  var submitting = false;
  String? error;
  final reopened = await showDialog<bool>(
    context: context,
    builder: (dialogContext) => StatefulBuilder(
      builder: (context, setDialogState) {
        Future<void> pickDeadline() async {
          final now = DateTime.now();
          final date = await showDatePicker(
            context: context,
            initialDate: deadline ?? now.add(const Duration(days: 1)),
            firstDate: DateTime(now.year, now.month, now.day),
            lastDate: DateTime(now.year + 2, 12, 31),
          );
          if (date == null || !context.mounted) return;
          final time = await showTimePicker(
            context: context,
            initialTime: TimeOfDay.fromDateTime(deadline ?? now.add(const Duration(hours: 1))),
          );
          if (time == null || !context.mounted) return;
          setDialogState(() => deadline = DateTime(date.year, date.month, date.day, time.hour, time.minute));
        }

        return AlertDialog(
          title: const Text('Reopen assessment'),
          content: SizedBox(
            width: 460,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Reopening hides published results, resets submitted work to draft, and preserves previous attempts. Enter a clear reason and a new deadline.',
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: reason,
                    maxLines: 4,
                    maxLength: 1000,
                    decoration: const InputDecoration(
                      labelText: 'Reason for reopening',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: submitting ? null : pickDeadline,
                    icon: const Icon(Icons.event_rounded),
                    label: Text(deadline == null ? 'Set new deadline' : formatDateTime(deadline)),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 12),
                    Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: submitting ? null : () => Navigator.pop(dialogContext, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: submitting
                  ? null
                  : () async {
                      if (reason.text.trim().isEmpty) {
                        setDialogState(() => error = 'Enter a reason for reopening.');
                        return;
                      }
                      if (deadline == null || !deadline!.isAfter(DateTime.now())) {
                        setDialogState(() => error = 'Choose a future deadline.');
                        return;
                      }
                      setDialogState(() {
                        submitting = true;
                        error = null;
                      });
                      try {
                        await repository.reopenAssessment(
                          assessment.id,
                          reason: reason.text.trim(),
                          newDeadlineAt: deadline!,
                        );
                        if (dialogContext.mounted) Navigator.pop(dialogContext, true);
                      } catch (requestError) {
                        setDialogState(() {
                          submitting = false;
                          error = requestError.toString();
                        });
                      }
                    },
              child: submitting
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Text('Reopen assessment'),
            ),
          ],
        );
      },
    ),
  );
  if (reopened != true || !context.mounted) return;
  ScaffoldMessenger.of(context).showSnackBar(
    const SnackBar(content: Text('Assessment reopened. Results are hidden until republication.')),
  );
  onCompleted();
}
