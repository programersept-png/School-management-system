import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'screens/dean/dean_shell.dart';
import 'screens/login_screen.dart';
import 'screens/leadership/leadership_shell.dart';
import 'screens/role_placeholder_screen.dart';
import 'screens/student/student_shell.dart';
import 'screens/teacher/teacher_shell.dart';
import 'state/auth_controller.dart';

void main() {
  runApp(const MubugaApp());
}

class MubugaApp extends StatelessWidget {
  const MubugaApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) => AuthController()..restore(),
      child: Consumer<AuthController>(
        builder: (context, auth, _) => MaterialApp(
          title: 'Mubuga SMS',
          debugShowCheckedModeBanner: false,
          theme: _theme(Brightness.light),
          darkTheme: _theme(Brightness.dark),
          themeMode: switch (auth.session?.themePreference) {
            'light' => ThemeMode.light,
            'dark' => ThemeMode.dark,
            _ => ThemeMode.system,
          },
          home: const AuthGate(),
        ),
      ),
    );
  }

  ThemeData _theme(Brightness brightness) {
    final scheme = ColorScheme.fromSeed(
      seedColor: const Color(0xFF2563EB),
      brightness: brightness,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: scheme.surface,
      cardTheme: CardThemeData(
        elevation: 0,
        color: scheme.surfaceContainerLow,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: BorderSide(color: scheme.outlineVariant.withValues(alpha: .7)),
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: scheme.surface,
        foregroundColor: scheme.onSurface,
        elevation: 0,
        centerTitle: false,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: scheme.surfaceContainerHighest.withValues(alpha: .45),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        elevation: 3,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      ),
    );
  }
}

class AuthGate extends StatelessWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthController>();
    if (auth.restoring) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    final session = auth.session;
    if (session == null) return const LoginScreen();
    if (session.role == 'dean_of_studies') return DeanShell(session: session);
    if (session.role == 'student') return StudentShell(session: session);
    if (session.role == 'teacher') return TeacherShell(session: session);
    if (session.role == 'headmaster' || session.role == 'dean_of_discipline') {
      return LeadershipShell(session: session);
    }
    return const RolePlaceholderScreen();
  }
}
