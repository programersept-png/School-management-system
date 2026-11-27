import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../models/online_assessment.dart';
import '../../../models/user_session.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../state/auth_controller.dart';
import '../../../utils/formatters.dart';
import '../../../widgets/data_widgets.dart';
import 'assessment_actions.dart';
import 'assessment_editor_screen.dart';
import 'teacher_submissions_screen.dart';
import '../widgets/assessment_widgets.dart';

class TeacherAssessmentsScreen extends StatefulWidget {
  const TeacherAssessmentsScreen({super.key, required this.session});

  final UserSession session;

  @override
  State<TeacherAssessmentsScreen> createState() =>
      _TeacherAssessmentsScreenState();
}

class _TeacherAssessmentsScreenState extends State<TeacherAssessmentsScreen> {
  late final OnlineAssessmentRepository _repository;
  List<OnlineAssessment> _assessments = [];
  bool _loading = true;
  String? _error;
  String _filter = 'all';
  String _search = '';

  @override
  void initState() {
    super.initState();
    _repository = OnlineAssessmentRepository(context.read<AuthController>().api);
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await _repository.teacherAssessments();
      if (!mounted) return;
      setState(() => _assessments = rows);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<OnlineAssessment> get _visible => _assessments.where((assessment) {
    if (_filter != 'all' && assessment.status != _filter) return false;
    final query = _search.trim().toLowerCase();
    return query.isEmpty ||
        '${assessment.title} ${assessment.module} ${assessment.className}'
            .toLowerCase()
            .contains(query);
  }).toList();

  Future<void> _create() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => AssessmentEditorScreen(repository: _repository),
      ),
    );
    if (mounted) await _load();
  }

  Future<void> _edit(OnlineAssessment assessment) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => AssessmentEditorScreen(
          repository: _repository,
          assessment: assessment,
        ),
      ),
    );
    if (mounted) await _load();
  }

  Future<void> _submissions(OnlineAssessment assessment) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => TeacherSubmissionsScreen(
          assessment: assessment,
          repository: _repository,
        ),
      ),
    );
    if (mounted) await _load();
  }

  void _logout() => context.read<AuthController>().logout();

  @override
  Widget build(BuildContext context) {
    final drafts = _assessments.where((item) => item.isDraft).length;
    final open = _assessments.where((item) => item.status == 'open').length;
    final awaitingReview = _assessments.fold<int>(
      0,
      (sum, item) => sum + (item.counts.submitted - item.counts.reviewed).clamp(0, 1000),
    );
    return Scaffold(
      appBar: AppBar(
        title: const Text('Online Assessments'),
        actions: [
          PopupMenuButton<String>(
            tooltip: 'Account menu',
            onSelected: (value) => value == 'logout' ? _logout() : null,
            itemBuilder: (_) => [
              PopupMenuItem(
                enabled: false,
                child: Text('${widget.session.name}\n${widget.session.email}'),
              ),
              const PopupMenuItem(
                value: 'logout',
                child: ListTile(
                  leading: Icon(Icons.logout_rounded),
                  title: Text('Log out'),
                  contentPadding: EdgeInsets.zero,
                ),
              ),
            ],
            icon: const Icon(Icons.account_circle_rounded),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _create,
        icon: const Icon(Icons.add_rounded),
        label: const Text('Create assessment'),
      ),
      body: SafeArea(
        child: Column(
          children: [
            _header(drafts, open, awaitingReview),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                  ? DataErrorView(message: _error!, onRetry: _load)
                  : RefreshIndicator(onRefresh: _load, child: _body()),
            ),
          ],
        ),
      ),
    );
  }

  Widget _header(int drafts, int open, int awaitingReview) {
    final theme = Theme.of(context);
    return Material(
      color: theme.colorScheme.surfaceContainerLow,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Teacher workspace', style: theme.textTheme.headlineSmall),
            const SizedBox(height: 4),
            Text('$drafts draft(s) · $open open · $awaitingReview awaiting review'),
            const SizedBox(height: 14),
            TextField(
              decoration: const InputDecoration(
                hintText: 'Search by title, module, or class',
                prefixIcon: Icon(Icons.search_rounded),
                isDense: true,
              ),
              onChanged: (value) => setState(() => _search = value),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final entry in const {
                  'all': 'All',
                  'draft': 'Drafts',
                  'open': 'Open',
                  'closed': 'Closed',
                  'published': 'Published',
                }.entries)
                  ChoiceChip(
                    label: Text(entry.value),
                    selected: _filter == entry.key,
                    onSelected: (_) => setState(() => _filter = entry.key),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _body() {
    final items = _visible;
    if (items.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          SizedBox(
            height: MediaQuery.sizeOf(context).height * .55,
            child: DataEmptyView(
              title: 'No assessments found',
              message: 'Create a draft, add questions, then open it when the class is ready.',
              icon: Icons.assignment_outlined,
            ),
          ),
        ],
      );
    }
    final width = MediaQuery.sizeOf(context).width;
    final columns = width >= 1050 ? 2 : 1;
    final cardWidth = columns == 1 ? width : (width - 48) / columns;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(16),
      children: [
        Wrap(
          spacing: 16,
          runSpacing: 16,
          children: [
            for (final assessment in items)
              SizedBox(
                width: cardWidth.clamp(0, width - 32),
                child: _TeacherAssessmentCard(
                  assessment: assessment,
                  onEdit: () => _edit(assessment),
                  onSubmissions: () => _submissions(assessment),
                  onOpen: () => openAssessmentAction(context, _repository, assessment, _load),
                  onPublish: () => publishAssessmentAction(context, _repository, assessment, _load),
                  onReopen: () => reopenAssessmentAction(context, _repository, assessment, _load),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _TeacherAssessmentCard extends StatelessWidget {
  const _TeacherAssessmentCard({
    required this.assessment,
    required this.onEdit,
    required this.onSubmissions,
    required this.onOpen,
    required this.onPublish,
    required this.onReopen,
  });

  final OnlineAssessment assessment;
  final VoidCallback onEdit;
  final VoidCallback onSubmissions;
  final VoidCallback onOpen;
  final VoidCallback onPublish;
  final VoidCallback onReopen;

  @override
  Widget build(BuildContext context) {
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
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${assessment.assessmentType} ${assessment.assessmentNumber}',
                        style: theme.textTheme.labelMedium?.copyWith(
                          color: theme.colorScheme.primary,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(assessment.title, style: theme.textTheme.titleLarge),
                    ],
                  ),
                ),
                AssessmentStatusPill(assessment.status),
                PopupMenuButton<String>(
                  tooltip: 'Assessment actions',
                  onSelected: (value) => switch (value) {
                    'edit' => onEdit(),
                    'submissions' => onSubmissions(),
                    'open' => onOpen(),
                    'publish' => onPublish(),
                    'reopen' => onReopen(),
                    _ => null,
                  },
                  itemBuilder: (_) => [
                    if (assessment.isDraft)
                      const PopupMenuItem(value: 'edit', child: Text('Edit draft')),
                    const PopupMenuItem(value: 'submissions', child: Text('Submission dashboard')),
                    if (assessment.isDraft)
                      const PopupMenuItem(value: 'open', child: Text('Open assessment')),
                    if (assessment.status == 'open' || assessment.status == 'closed')
                      const PopupMenuItem(value: 'publish', child: Text('Publish results')),
                    if (assessment.status == 'published' || assessment.status == 'closed')
                      const PopupMenuItem(value: 'reopen', child: Text('Reopen assessment')),
                  ],
                  icon: const Icon(Icons.more_vert_rounded),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text('${assessment.module} · ${assessment.className} · ${assessment.term}'),
            const SizedBox(height: 12),
            AssessmentDescription(assessment.description, maxLines: 2),
            const SizedBox(height: 14),
            Wrap(
              spacing: 18,
              runSpacing: 8,
              children: [
                _Meta(icon: Icons.help_outline_rounded, text: '${assessment.questionCount} questions'),
                _Meta(icon: Icons.grade_outlined, text: '${formatMarks(assessment.maximumMarks)} marks'),
                _Meta(icon: Icons.timer_outlined, text: '${assessment.durationMinutes ?? '—'} min'),
                _Meta(icon: Icons.event_outlined, text: 'Due ${formatDateTime(assessment.deadlineAt)}'),
              ],
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: .5),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Expanded(child: _Count(label: 'Assigned', value: assessment.counts.assigned)),
                  Expanded(child: _Count(label: 'Submitted', value: assessment.counts.submitted)),
                  Expanded(child: _Count(label: 'Reviewed', value: assessment.counts.reviewed)),
                  if (assessment.counts.aiProcessing > 0)
                    Expanded(child: _Count(label: 'AI waiting', value: assessment.counts.aiProcessing)),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Wrap(
              alignment: WrapAlignment.end,
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  onPressed: onSubmissions,
                  icon: const Icon(Icons.dashboard_customize_outlined),
                  label: const Text('Submissions'),
                ),
                if (assessment.isDraft)
                  FilledButton.icon(
                    onPressed: onOpen,
                    icon: const Icon(Icons.play_arrow_rounded),
                    label: const Text('Open'),
                  ),
                if (assessment.status == 'open' || assessment.status == 'closed')
                  FilledButton.icon(
                    onPressed: onPublish,
                    icon: const Icon(Icons.publish_rounded),
                    label: const Text('Publish'),
                  ),
                if (assessment.status == 'published' || assessment.status == 'closed')
                  OutlinedButton.icon(
                    onPressed: onReopen,
                    icon: const Icon(Icons.restart_alt_rounded),
                    label: const Text('Reopen'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _Count extends StatelessWidget {
  const _Count({required this.label, required this.value});

  final String label;
  final int value;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      Text('$value', style: Theme.of(context).textTheme.titleLarge),
      Text(label, style: Theme.of(context).textTheme.bodySmall, textAlign: TextAlign.center),
    ],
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
