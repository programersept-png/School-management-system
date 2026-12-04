class UserSession {
  const UserSession({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    required this.token,
    this.profilePic = '',
    this.themePreference = 'system',
  });

  final String id;
  final String name;
  final String email;
  final String role;
  final String token;
  final String profilePic;
  final String themePreference;

  UserSession copyWith({String? themePreference, String? profilePic}) =>
      UserSession(
        id: id,
        name: name,
        email: email,
        role: role,
        token: token,
        profilePic: profilePic ?? this.profilePic,
        themePreference: themePreference ?? this.themePreference,
      );

  String get roleLabel => switch (role) {
    'dean_of_studies' => 'Dean of Studies',
    'dean_of_discipline' => 'Dean of Discipline',
    'headmaster' => 'Headmaster',
    'teacher' => 'Teacher',
    'student' => 'Student',
    _ => role,
  };

  factory UserSession.fromJson(Map<String, dynamic> json) {
    final token = json['token']?.toString() ?? '';
    final role = json['role']?.toString() ?? '';
    final name = json['name']?.toString() ?? '';
    if (token.isEmpty || role.isEmpty || name.isEmpty) {
      throw const FormatException('The server returned an incomplete session.');
    }
    return UserSession(
      id: json['_id']?.toString() ?? '',
      name: name,
      email: json['email']?.toString() ?? '',
      role: role,
      token: token,
      profilePic: json['profilePic']?.toString() ?? '',
      themePreference: json['themePreference']?.toString() ?? 'system',
    );
  }

  Map<String, dynamic> toJson() => {
    '_id': id,
    'name': name,
    'email': email,
    'role': role,
    'token': token,
    'profilePic': profilePic,
    'themePreference': themePreference,
  };
}
