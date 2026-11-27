import 'dart:async';

import 'package:flutter/material.dart';

import '../../../models/online_assessment.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../utils/formatters.dart';
import '../../../widgets/data_widgets.dart';
import 'assessment_actions.dart';
import 'submission_review_screen.dart';
import '../widgets/assessment_widgets.dart';

class TeacherSubmissionsScreen extends StatefulWidget {
  const TeacherSubmissionsScreen({
    super.key,
    required this.assessment,
    required this.repository,
  });

  final OnlineAssessment assessment;
  final OnlineAssessmentRepository repository;

  @override
  State<TeacherSubmissionsScreen> createState() =>
      _TeacherSubmissionsScreenState();
}

class _TeacherSubmissionsScreenState extends State<TeacherSubmissionsScreen> {
  TeacherSubmissionDashboard? _dashboard;
  bool _loading = true;
  String? _error;
  String _filter = 'all';
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final dashboard = await widget.repository.submissions(widget.assessment.id);
      if (!mounted) return;
      setState(() {
        _dashboard = dashboard;
        _error = null;
        _loading = false;
      });
      _schedulePoll();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  void _schedulePoll() {
    _poll?.cancel();
    final processing = _dashboard?.rows.any((row) => row.state == 'processing') ?? false;
    if (processing) {
      _poll = Timer(const Duration(seconds: 10), _load);
    }
  }

  List<TeacherSubmissionRow> get _rows {
    final all = _dashboard?.rows ?? const <TeacherSubmissionRow>[];
    return _filter == 'all'
        ? all
        : all.where((row) => row.state == _filter).toList();
  }

  int _count(String state) =>
      _dashboard?.rows.where((row) => row.state == state).length ?? 0;

  Future<void> _review(TeacherSubmissionRow row) async {
    final submission = row.submission;
    final dashboard = _dashboard;
    if (submission == null || dashboard == null) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => SubmissionReviewScreen(
          assessment: dashboard.assessment,
          submission: submission,
          repository: widget.repository,
        ),
      ),
    );
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final dashboard = _dashboard;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Submission dashboard'),
        actions: [
          IconButton(tooltip: 'Refresh', onPressed: _load, icon: const Icon(Icons.refresh_rounded)),
          if (dashboard != null && (dashboard.assessment.status == 'open' || dashboard.assessment.status == 'closed'))
            IconButton(
              tooltip: 'Publish results',
              onPressed: () => publishAssessmentAction(context, widget.repository, dashboard.assessment, _load),
              icon: const Icon(Icons.publish_rounded),
            ),
          if (dashboard != null && (dashboard.assessment.status == 'published' || dashboard.assessment.status == 'closed'))
            IconButton(
              tooltip: 'Reopen assessment',
              onPressed: () => reopenAssessmentAction(context, widget.repository, dashboard.assessment, _load),
              icon: const Icon(Icons.restart_alt_rounded),
            ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? DataErrorView(message: _error!, onRetry: _load)
          : dashboard == null
          ? const SizedBox.shrink()
          : RefreshIndicator(
              onRefresh: _load,
              child: CustomScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: [
                  SliverToBoxAdapter(child: _header(dashboard.assessment)),
                  SliverToBoxAdapter(child: _filters()),
                  if (_rows.isEmpty)
                    SliverFillRemaining(
                      hasScrollBody: false,
                      child: DataEmptyView(
                        title: 'No submissions in this view',
                        message: 'Student progress and review states will appear here.',
                        icon: Icons.people_outline_rounded,
                      ),
                    )
                  else if (MediaQuery.sizeOf(context).width >= 850)
                    _wideTable()
                  else
                    SliverList.separated(
                      itemCount: _rows.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 8),
                      itemBuilder: (context, index) => Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        child: _submissionCard(_rows[index]),
                      ),
                    ),
                ],
              ),
            ),
    );
  }

  Widget _header(OnlineAssessment assessment) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(assessment.title, style: theme.textTheme.headlineSmall)),
              AssessmentStatusPill(assessment.status),
            ],
          ),
          const SizedBox(height: 6),
          Text('${assessment.module} · ${assessment.className} · ${formatMarks(assessment.maximumMarks)} marks'),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              InfoPill('${assessment.counts.assigned} assigned', icon: Icons.groups_outlined),
              InfoPill('${_count('not_submitted')} not submitted', color: Colors.orange.shade700),
              InfoPill('${_count('processing')} processing', color: Colors.blue.shade600),
              InfoPill('${_count('ready')} ready for review', color: Colors.teal.shade700),
              InfoPill('${_count('reviewed')} reviewed', color: Colors.green.shade700),
            ],
          ),
        ],
      ),
    );
  }

  Widget _filters() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final entry in const {
            'all': 'All',
            'not_submitted': 'Not submitted',
            'processing': 'Processing / Wait',
            'ready': 'Ready / Review',
            'reviewed': 'Reviewed',
          }.entries)
            ChoiceChip(
              label: Text('${entry.value} (${entry.key == 'all' ? _dashboard?.rows.length ?? 0 : _count(entry.key)})'),
              selected: _filter == entry.key,
              onSelected: (_) => setState(() => _filter = entry.key),
            ),
        ],
      ),
    );
  }

  Widget _submissionCard(TeacherSubmissionRow row) {
    final submission = row.submission;
    return Card(
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: LearnerAvatar(row.studentName),
        title: Text(row.studentName),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (row.studentId.isNotEmpty) Text(row.studentId),
            const SizedBox(height: 6),
            SubmissionStatePill(row.state),
          ],
        ),
        trailing: submission == null
            ? const Icon(Icons.schedule_rounded)
            : const Icon(Icons.chevron_right_rounded),
        onTap: submission == null ? null : () => _review(row),
      ),
    );
  }

  Widget _wideTable() {
    final rows = _rows;
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
      sliver: SliverToBoxAdapter(
        child: Card(
          clipBehavior: Clip.antiAlias,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: DataTable(
              headingRowColor: WidgetStatePropertyAll(Theme.of(context).colorScheme.surfaceContainerHighest),
              columns: const [
                DataColumn(label: Text('Student')),
                DataColumn(label: Text('Status')),
                DataColumn(label: Text('Submitted')),
                DataColumn(label: Text('Score')),
                DataColumn(label: Text('Action')),
              ],
              rows: [for (final row in rows) _dataRow(row)],
            ),
          ),
        ),
      ),
    );
  }

  DataRow _dataRow(TeacherSubmissionRow row) {
    final submission = row.submission;
    return DataRow(
      onSelectChanged: submission == null ? null : (_) => _review(row),
      cells: [
        DataCell(Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [Text(row.studentName, style: const TextStyle(fontWeight: FontWeight.w700)), if (row.studentId.isNotEmpty) Text(row.studentId, style: const TextStyle(fontSize: 12))])),
        DataCell(SubmissionStatePill(row.state)),
        DataCell(Text(formatDateTime(submission?.submittedAt))),
        DataCell(Text(submission?.reviewScore == null ? '—' : '${formatMarks(submission!.reviewScore)} / ${formatMarks(_dashboard!.assessment.maximumMarks)}')),
        DataCell(TextButton(onPressed: submission == null ? null : () => _review(row), child: const Text('Open'))),
      ],
    );
  }
}
