import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/user_session.dart';
import '../../services/dean_repository.dart';
import '../../state/auth_controller.dart';
import '../../widgets/data_widgets.dart';
import 'assessment_monitor_screen.dart';
import 'marks_screen.dart';
import 'overview_screen.dart';
import 'performance_screen.dart';
import 'students_screen.dart';
import 'support_plans_screen.dart';

class DeanShell extends StatefulWidget {
  const DeanShell({super.key, required this.session});

  final UserSession session;

  @override
  State<DeanShell> createState() => _DeanShellState();
}

class _DeanShellState extends State<DeanShell> {
  late final DeanRepository _repository;
  int _index = 0;

  @override
  void initState() {
    super.initState();
    _repository = DeanRepository(context.read<AuthController>().api);
  }

  void _navigate(int index) => setState(() => _index = index);

  @override
  Widget build(BuildContext context) {
    const destinations = [
      NavigationDestination(
        icon: Icon(Icons.dashboard_outlined),
        selectedIcon: Icon(Icons.dashboard_rounded),
        label: 'Overview',
      ),
      NavigationDestination(
        icon: Icon(Icons.analytics_outlined),
        selectedIcon: Icon(Icons.analytics_rounded),
        label: 'Performance',
      ),
      NavigationDestination(
        icon: Icon(Icons.fact_check_outlined),
        selectedIcon: Icon(Icons.fact_check_rounded),
        label: 'Marks',
      ),
      NavigationDestination(
        icon: Icon(Icons.groups_outlined),
        selectedIcon: Icon(Icons.groups_rounded),
        label: 'Students',
      ),
      NavigationDestination(
        icon: Icon(Icons.support_agent_outlined),
        selectedIcon: Icon(Icons.support_agent_rounded),
        label: 'Support',
      ),
      NavigationDestination(
        icon: Icon(Icons.assignment_outlined),
        selectedIcon: Icon(Icons.assignment_rounded),
        label: 'Assessments',
      ),
    ];
    const titles = [
      'Dean of Studies Portal',
      'Performance Analysis',
      'Marks Management',
      'Student Records',
      'Student Support',
      'Assessment Completion',
    ];
    final wide = MediaQuery.sizeOf(context).width >= 900;
    return Scaffold(
      body: Row(
        children: [
          if (wide)
            NavigationRail(
              extended: MediaQuery.sizeOf(context).width >= 1200,
              minWidth: 76,
              minExtendedWidth: 220,
              selectedIndex: _index,
              onDestinationSelected: _navigate,
              labelType: NavigationRailLabelType.all,
              destinations: destinations
                  .map(
                    (destination) => NavigationRailDestination(
                      icon: destination.icon,
                      selectedIcon: destination.selectedIcon,
                      label: Text(destination.label),
                    ),
                  )
                  .toList(),
              leading: Padding(
                padding: const EdgeInsets.symmetric(vertical: 18),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Theme.of(context).colorScheme.primary,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Icon(
                        Icons.school_rounded,
                        color: Colors.white,
                      ),
                    ),
                    if (MediaQuery.sizeOf(context).width >= 1200) ...[
                      const SizedBox(width: 10),
                      const Text(
                        'MUBUGA SMS',
                        style: TextStyle(fontWeight: FontWeight.w800),
                      ),
                    ],
                  ],
                ),
              ),
              trailing: IconButton(
                tooltip: 'Log out',
                onPressed: _logout,
                icon: const Icon(Icons.logout_rounded),
              ),
            ),
          Expanded(
            child: Column(
              children: [
                _header(titles[_index], wide),
                Expanded(child: _screen()),
              ],
            ),
          ),
        ],
      ),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: _index,
              onDestinationSelected: _navigate,
              destinations: destinations,
            ),
    );
  }

  Widget _header(String title, bool wide) {
    return Material(
      color: Theme.of(context).colorScheme.surface,
      elevation: 1,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: wide ? 24 : 16, vertical: 12),
        child: Row(
          children: [
            if (!wide) ...[
              Container(
                padding: const EdgeInsets.all(9),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primary,
                  borderRadius: BorderRadius.circular(11),
                ),
                child: const Icon(
                  Icons.school_rounded,
                  color: Colors.white,
                  size: 21,
                ),
              ),
              const SizedBox(width: 10),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: Theme.of(context).textTheme.titleLarge,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Text(
                    'Mubuga Technical Secondary School · Live database',
                    style: Theme.of(context).textTheme.bodySmall,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            if (wide) ...[
              const SizedBox(width: 12),
              LearnerAvatar(widget.session.name),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    widget.session.name,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  Text(
                    widget.session.roleLabel,
                    style: TextStyle(fontSize: 11),
                  ),
                ],
              ),
              const SizedBox(width: 8),
            ],
            PopupMenuButton<String>(
              tooltip: 'Account menu',
              onSelected: (value) => value == 'logout' ? _logout() : null,
              itemBuilder: (_) => [
                PopupMenuItem(
                  value: 'profile',
                  enabled: false,
                  child: Text(
                    '${widget.session.name}\n${widget.session.email}',
                  ),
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
      ),
    );
  }

  Widget _screen() {
    return switch (_index) {
      1 => PerformanceScreen(repository: _repository),
      2 => MarksScreen(repository: _repository),
      3 => StudentsScreen(repository: _repository),
      4 => SupportPlansScreen(repository: _repository),
      5 => AssessmentMonitorScreen(repository: _repository),
      _ => OverviewScreen(repository: _repository, onNavigate: _navigate),
    };
  }

  void _logout() => context.read<AuthController>().logout();
}
