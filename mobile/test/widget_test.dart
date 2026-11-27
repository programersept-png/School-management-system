import 'package:flutter_test/flutter_test.dart';
import 'package:mubuga_sms/models/user_session.dart';
import 'package:mubuga_sms/utils/formatters.dart';
import 'package:mubuga_sms/utils/json_utils.dart';

void main() {
  test('session parses the shared backend account response', () {
    final session = UserSession.fromJson({
      '_id': '507f1f77bcf86cd799439011',
      'name': 'Dean Studies',
      'email': 'dean@school.test',
      'role': 'dean_of_studies',
      'token': 'test-token',
    });

    expect(session.roleLabel, 'Dean of Studies');
    expect(session.toJson()['token'], 'test-token');
  });

  test('session rejects an incomplete account response', () {
    expect(
      () => UserSession.fromJson({'role': 'student'}),
      throwsFormatException,
    );
  });

  test('zero marks remain a valid numeric value', () {
    expect(asDouble(0), 0);
    expect(asInt(0), 0);
  });

  test('percentage formatting preserves zero', () {
    expect(formatPercent(0), '0.0%');
    expect(formatPercent(0, compact: true), '0%');
  });

  test('initials support single and multiple names', () {
    expect(initials('Aimable'), 'A');
    expect(initials('Aimable Uwase'), 'AU');
  });
}
