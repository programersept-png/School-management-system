import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state/auth_controller.dart';
import '../widgets/data_widgets.dart';

class RolePlaceholderScreen extends StatelessWidget {
  const RolePlaceholderScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final session = context.watch<AuthController>().session!;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mubuga SMS'),
        actions: [
          IconButton(
            tooltip: 'Log out',
            onPressed: () => context.read<AuthController>().logout(),
            icon: const Icon(Icons.logout_rounded),
          ),
        ],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 460),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const LearnerAvatar('School', size: 76),
                const SizedBox(height: 20),
                Text(
                  'Welcome, ${session.name}',
                  style: Theme.of(context).textTheme.headlineSmall,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                InfoPill(session.roleLabel, icon: Icons.badge_rounded),
                const SizedBox(height: 20),
                const DataEmptyView(
                  title: 'Use the web portal for this role',
                  message: 'This Flutter build includes the live Dean of Studies workspace. Other roles continue in the React web application using the same account and database.',
                  icon: Icons.language_rounded,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
