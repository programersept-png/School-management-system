import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../../../models/online_assessment.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../utils/formatters.dart';
import '../../../widgets/data_widgets.dart';

String assessmentStatusLabel(String status) => switch (status) {
  'draft' => 'Draft',
  'open' => 'Open',
  'closed' => 'Closed',
  'published' => 'Published',
  _ => status,
};

Color assessmentStatusColor(BuildContext context, String status) =>
    switch (status) {
      'draft' => Theme.of(context).colorScheme.outline,
      'open' => Colors.green.shade600,
      'closed' => Colors.orange.shade700,
      'published' => Theme.of(context).colorScheme.primary,
      _ => Theme.of(context).colorScheme.outline,
    };

class AssessmentStatusPill extends StatelessWidget {
  const AssessmentStatusPill(this.status, {super.key});

  final String status;

  @override
  Widget build(BuildContext context) => InfoPill(
    assessmentStatusLabel(status),
    color: assessmentStatusColor(context, status),
    icon: status == 'published'
        ? Icons.verified_rounded
        : status == 'open'
        ? Icons.play_circle_outline_rounded
        : Icons.edit_note_rounded,
  );
}

class SubmissionStatePill extends StatelessWidget {
  const SubmissionStatePill(this.state, {super.key});

  final String state;

  @override
  Widget build(BuildContext context) {
    final (label, color, icon) = switch (state) {
      'not_submitted' => (
        'Not submitted',
        Colors.orange.shade700,
        Icons.schedule_rounded,
      ),
      'processing' => (
        'Submitted · Processing / Wait',
        Colors.blue.shade600,
        Icons.hourglass_top_rounded,
      ),
      'ready' => (
        'Submitted · Ready / Review',
        Colors.teal.shade700,
        Icons.fact_check_rounded,
      ),
      'reviewed' => ('Reviewed', Colors.green.shade700, Icons.task_alt_rounded),
      _ => (
        state,
        Theme.of(context).colorScheme.outline,
        Icons.help_outline_rounded,
      ),
    };
    return InfoPill(label, color: color, icon: icon);
  }
}

String fileSizeLabel(int bytes) {
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}

class AssessmentAttachmentCard extends StatefulWidget {
  const AssessmentAttachmentCard({
    super.key,
    required this.attachment,
    required this.repository,
    required this.assessmentId,
    required this.role,
  });

  final AssessmentAttachment attachment;
  final OnlineAssessmentRepository repository;
  final String assessmentId;
  final String role;

  @override
  State<AssessmentAttachmentCard> createState() =>
      _AssessmentAttachmentCardState();
}

class _AssessmentAttachmentCardState extends State<AssessmentAttachmentCard> {
  Future<Uint8List>? _imageBytes;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    if (widget.attachment.isImage) _imageBytes = _loadBytes();
  }

  Future<Uint8List> _loadBytes() => widget.repository.attachment(
    role: widget.role,
    assessmentId: widget.assessmentId,
    attachmentId: widget.attachment.id,
  );

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      final bytes = await _loadBytes();
      if (!mounted) return;
      final uri = await FilePicker.saveFile(
        fileName: widget.attachment.originalName,
        bytes: bytes,
        mimeType: widget.attachment.mimeType,
        dialogTitle: 'Save assessment attachment',
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(uri == null ? 'Save cancelled.' : 'Attachment saved.'),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Unable to download this attachment.')),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _preview() {
    showDialog<void>(
      context: context,
      builder: (context) => Dialog.fullscreen(
        child: Scaffold(
          appBar: AppBar(title: Text(widget.attachment.originalName)),
          body: FutureBuilder<Uint8List>(
            future: _imageBytes,
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return const Center(child: Text('Unable to load image.'));
              }
              if (!snapshot.hasData) {
                return const Center(child: CircularProgressIndicator());
              }
              return InteractiveViewer(
                minScale: .5,
                maxScale: 5,
                child: Center(
                  child: Image.memory(snapshot.data!, fit: BoxFit.contain),
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  widget.attachment.isImage
                      ? Icons.image_outlined
                      : Icons.insert_drive_file_outlined,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.attachment.originalName,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      Text(
                        '${widget.attachment.mimeType} · ${fileSizeLabel(widget.attachment.size)}',
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Save attachment',
                  onPressed: _saving ? null : _save,
                  icon: _saving
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.download_rounded),
                ),
              ],
            ),
            if (widget.attachment.isImage) ...[
              const SizedBox(height: 10),
              InkWell(
                onTap: _preview,
                borderRadius: BorderRadius.circular(12),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 260),
                    child: FutureBuilder<Uint8List>(
                      future: _imageBytes,
                      builder: (context, snapshot) {
                        if (snapshot.hasError) {
                          return const Padding(
                            padding: EdgeInsets.all(16),
                            child: Text(
                              'Image preview unavailable. Use Save to download it.',
                            ),
                          );
                        }
                        if (!snapshot.hasData) {
                          return const SizedBox(
                            height: 140,
                            child: Center(child: CircularProgressIndicator()),
                          );
                        }
                        return Image.memory(
                          snapshot.data!,
                          fit: BoxFit.contain,
                        );
                      },
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class AssessmentDescription extends StatelessWidget {
  const AssessmentDescription(this.text, {super.key, this.maxLines});

  final String text;
  final int? maxLines;

  @override
  Widget build(BuildContext context) => Text(
    plainAssessmentText(text),
    maxLines: maxLines,
    overflow: maxLines == null ? TextOverflow.clip : TextOverflow.ellipsis,
    style: Theme.of(context).textTheme.bodyMedium,
  );
}

String deadlineLabel(DateTime? date) => formatDateTime(date);
