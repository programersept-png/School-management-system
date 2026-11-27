import 'package:flutter/material.dart';

import '../../services/api_client.dart';
import '../../services/dean_repository.dart';
import '../../utils/json_utils.dart';
import '../../widgets/data_widgets.dart';

class StudentsScreen extends StatefulWidget {
  const StudentsScreen({super.key, required this.repository});

  final DeanRepository repository;

  @override
  State<StudentsScreen> createState() => _StudentsScreenState();
}

class _StudentsScreenState extends State<StudentsScreen> {
  final _searchController = TextEditingController();
  late Future<List<Map<String, dynamic>>> _studentsFuture;
  List<Map<String, dynamic>> _students = const [];
  List<String> _classes = const [];
  String _search = '';
  String _className = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final combinedFuture =
        Future.wait<List<Map<String, dynamic>>>([
          widget.repository.students(),
          widget.repository.classes(),
        ]).then((results) {
          if (!mounted) return results[0];
          setState(() {
            _students = results[0];
            _classes =
                results[1]
                    .map((item) => asString(item['name']))
                    .where((name) => name.isNotEmpty)
                    .toSet()
                    .toList()
                  ..sort();
          });
          return results[0];
        });
    setState(() => _studentsFuture = combinedFuture);
    await combinedFuture.catchError((_) => <Map<String, dynamic>>[]);
  }

  List<Map<String, dynamic>> get _filtered {
    final query = _search.trim().toLowerCase();
    return _students.where((student) {
      final matchesClass =
          _className.isEmpty || asString(student['class']) == _className;
      final matchesSearch =
          query.isEmpty ||
          asString(student['name']).toLowerCase().contains(query) ||
          asString(student['studentId']).toLowerCase().contains(query) ||
          asString(student['email']).toLowerCase().contains(query);
      return matchesClass && matchesSearch;
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: _studentsFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return DataErrorView(
            message: _message(snapshot.error),
            onRetry: _load,
          );
        }
        final students = _filtered;
        return RefreshIndicator(
          onRefresh: _load,
          child: ListView(
            padding: const EdgeInsets.all(18),
            children: [
              SearchBar(
                controller: _searchController,
                hintText: 'Search name, student ID, or email',
                leading: const Icon(Icons.search_rounded),
                trailing: [
                  if (_search.isNotEmpty)
                    IconButton(
                      tooltip: 'Clear search',
                      icon: const Icon(Icons.clear_rounded),
                      onPressed: () {
                        _searchController.clear();
                        setState(() => _search = '');
                      },
                    ),
                ],
                onChanged: (value) => setState(() => _search = value),
              ),
              const SizedBox(height: 12),
              SizedBox(
                height: 42,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: FilterChip(
                        label: const Text('All classes'),
                        selected: _className.isEmpty,
                        onSelected: (_) => setState(() => _className = ''),
                      ),
                    ),
                    ..._classes.map(
                      (className) => Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: FilterChip(
                          label: Text(className),
                          selected: _className == className,
                          onSelected: (_) =>
                              setState(() => _className = className),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Text(
                '${students.length} of ${_students.length} students',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              if (students.isEmpty)
                DataEmptyView(
                  title: 'No students found',
                  message: 'Try another search or class filter.',
                  icon: Icons.groups_outlined,
                )
              else
                LayoutBuilder(
                  builder: (context, constraints) {
                    final columns = constraints.maxWidth >= 1050 ? 2 : 1;
                    return GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: students.length,
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: columns,
                        crossAxisSpacing: 12,
                        mainAxisSpacing: 12,
                        childAspectRatio: columns == 1 ? 3.1 : 2.5,
                      ),
                      itemBuilder: (_, index) => _studentCard(students[index]),
                    );
                  },
                ),
            ],
          ),
        );
      },
    );
  }

  Widget _studentCard(Map<String, dynamic> student) {
    return Card(
      child: ListTile(
        leading: LearnerAvatar(asString(student['name'])),
        title: Text(asString(student['name'])),
        subtitle: Text(
          '${asString(student['studentId'])} · ${asString(student['email'])}',
        ),
        trailing: InfoPill(
          asString(student['class']).isEmpty
              ? 'Unassigned'
              : asString(student['class']),
          icon: Icons.class_rounded,
        ),
      ),
    );
  }

  String _message(Object? error) =>
      error is ApiException ? error.message : 'Unable to load student records.';
}
