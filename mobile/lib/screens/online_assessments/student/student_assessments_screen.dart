import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../models/online_assessment.dart';
import '../../../models/user_session.dart';
import '../../../services/online_assessment_repository.dart';
import '../../../state/auth_controller.dart';
import '../../../utils/formatters.dart';
import '../../../widgets/data_widgets.dart';
import 'student_attempt_screen.dart';
import 'student_result_screen.dart';
import '../widgets/assessment_widgets.dart';

class StudentAssessmentsScreen extends StatefulWidget {
  const StudentAssessmentsScreen({super.key, required this.session});

  final UserSession session;

  @override
  State<StudentAssessmentsScreen> createState() =>
      _StudentAssessmentsScreenState();
}

class _StudentAssessmentsScreenState extends State<StudentAssessmentsScreen> {
  late final OnlineAssessmentRepository _repository;
  List<OnlineAssessment> _assessments = [];
  bool _loading = true;
  String? _error;
  String _filter = 'all';
  String _search = '';
  int _tab = 0;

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
      final assessments = await _repository.studentAssessments();
      if (!mounted) return;
      setState(() => _assessments = assessments);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<OnlineAssessment> get _visible {
    final query = _search.trim().toLowerCase();
    return _assessments.where((assessment) {
      if (query.isNotEmpty &&
          !'${assessment.title} ${assessment.module} ${assessment.className}'
              .toLowerCase()
              .contains(query)) {
        return false;
      }
      final submitted = assessment.submission?.status == 'submitted';
      final published = assessment.hasPublishedResult;
      return switch (_filter) {
        'available' => !submitted && assessment.status == 'open',
        'submitted' => submitted,
        'results' => published,
        _ => true,
      };
    }).toList();
  }

  Future<void> _open(OnlineAssessment assessment) async {
    if (assessment.hasPublishedResult) {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => StudentResultScreen(
            assessmentId: assessment.id,
            title: assessment.title,
            repository: _repository,
          ),
        ),
      );
    } else {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          fullscreenDialog: true,
          builder: (_) => StudentAttemptScreen(
            assessmentId: assessment.id,
            repository: _repository,
          ),
        ),
      );
    }
    if (mounted) await _load();
  }

  void _logout() => context.read<AuthController>().logout();

  @override
  Widget build(BuildContext context) {
    final submitted = _assessments
        .where((item) => item.submission?.status == 'submitted')
        .length;
    final results = _assessments.where((item) => item.hasPublishedResult).length;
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
      body: SafeArea(
        child: Column(
          children: [
            _header(submitted, results),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                  ? DataErrorView(message: _error!, onRetry: _load)
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: _body(),
                    ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (index) => setState(() {
          _tab = index;
          _filter = index == 0 ? 'all' : 'submitted';
        }),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment_rounded),
            label: 'Assessments',
          ),
          NavigationDestination(
            icon: Icon(Icons.history_rounded),
            selectedIcon: Icon(Icons.history_toggle_off_rounded),
            label: 'History',
          ),
        ],
      ),
    );
  }

  Widget _header(int submitted, int results) {
    final theme = Theme.of(context);
    return Material(
      color: theme.colorScheme.surfaceContainerLow,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Welcome, ${widget.session.name}',
              style: theme.textTheme.headlineSmall,
            ),
            const SizedBox(height: 4),
            Text(
              '$submitted submitted · $results published result${results == 1 ? '' : 's'}',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 14),
            TextField(
              decoration: const InputDecoration(
                hintText: 'Search assessments',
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
                  'available': 'Available',
                  'submitted': 'Submitted',
                  'results': 'Results',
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
              title: _filter == 'results'
                  ? 'No published results yet'
                  : 'No assessments here',
              message: _filter == 'results'
                  ? 'Published results and teacher feedback will appear here.'
                  : 'New online assessments from your teachers will appear here.',
              icon: Icons.assignment_outlined,
            ),
          ),
        ],
      );
    }
    final width = MediaQuery.sizeOf(context).width;
    final columns = width >= 1050 ? 2 : 1;
    final cardWidth = columns == 1
        ? width
        : (width - 48) / columns;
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
                child: _AssessmentCard(
                  assessment: assessment,
                  onOpen: () => _open(assessment),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _AssessmentCard extends StatelessWidget {
  const _AssessmentCard({required this.assessment, required this.onOpen});

  final OnlineAssessment assessment;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final submission = assessment.submission;
    final submitted = submission?.status == 'submitted';
    final published = assessment.hasPublishedResult;
    final deadlinePassed = assessment.deadlineAt?.isBefore(DateTime.now()) ?? false;
    final canAttempt = assessment.status == 'open' &&
        !submitted &&
        !(deadlinePassed && assessment.latePolicy == 'reject');
    final actionLabel = published
        ? 'View result'
        : submitted
        ? 'View receipt'
        : canAttempt
        ? (submission?.status == 'draft' ? 'Resume assessment' : 'Start assessment')
        : assessment.status == 'draft'
        ? 'Not open yet'
        : deadlinePassed
        ? 'Deadline passed'
        : 'Opens ${formatDateTime(assessment.openAt)}';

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
                      Text(
                        assessment.title,
                        style: theme.textTheme.titleLarge,
                      ),
                    ],
                  ),
                ),
                AssessmentStatusPill(assessment.status),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              '${assessment.module} · ${assessment.className} · ${assessment.term}',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 12),
            AssessmentDescription(assessment.description, maxLines: 3),
            const SizedBox(height: 16),
            Wrap(
              spacing: 16,
              runSpacing: 8,
              children: [
                _Meta(icon: Icons.help_outline_rounded, text: '${assessment.questionCount} questions'),
                _Meta(icon: Icons.grade_outlined, text: '${assessment.maximumMarks} marks'),
                if (assessment.durationMinutes != null)
                  _Meta(icon: Icons.timer_outlined, text: '${assessment.durationMinutes} min'),
                _Meta(icon: Icons.event_outlined, text: 'Due ${formatDateTime(assessment.deadlineAt)}'),
              ],
            ),
            if (submitted) ...[
              const SizedBox(height: 14),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: theme.colorScheme.secondaryContainer.withValues(alpha: .55),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    Icon(Icons.lock_clock_rounded, color: theme.colorScheme.onSecondaryContainer),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        published
                            ? 'Result published${submission?.isLate == true ? ' · Late submission' : ''}'
                            : 'Submitted ${formatDateTime(submission?.submittedAt)} · Awaiting publication',
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.icon(
                onPressed: canAttempt || submitted || published ? onOpen : null,
                icon: Icon(published ? Icons.insights_rounded : submitted ? Icons.receipt_long_rounded : Icons.play_arrow_rounded),
                label: Text(actionLabel),
              ),
            ),
          ],
        ),
      ),
    );
  }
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
