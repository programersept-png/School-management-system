const test = require('node:test');
const assert = require('node:assert/strict');
const { selectAuthoritativeAttendance } = require('./attendanceRecords');

test('Dean of Studies attendance overrides later teacher records for the same day', () => {
  const records = [
    { _id: 'teacher', student: 'student-1', date: '2026-11-27T00:00:00.000Z', status: 'Present', source: 'teacher', updatedAt: '2026-11-27T12:00:00.000Z' },
    { _id: 'dean', student: 'student-1', date: '2026-11-27T00:00:00.000Z', status: 'Absent', source: 'dean_of_studies', updatedAt: '2026-11-27T08:00:00.000Z' }
  ];
  assert.deepEqual(selectAuthoritativeAttendance(records), [records[1]]);
});

test('uses the latest record when no Dean of Studies record exists', () => {
  const records = [
    { _id: 'first', student: 'student-1', date: '2026-11-27T00:00:00.000Z', status: 'Absent', updatedAt: '2026-11-27T08:00:00.000Z' },
    { _id: 'second', student: 'student-1', date: '2026-11-27T00:00:00.000Z', status: 'Late', updatedAt: '2026-11-27T09:00:00.000Z' },
    { _id: 'other-day', student: 'student-1', date: '2026-11-26T00:00:00.000Z', status: 'Present', updatedAt: '2026-11-26T09:00:00.000Z' }
  ];
  const selected = selectAuthoritativeAttendance(records);
  assert.equal(selected.length, 2);
  assert.equal(selected.find((record) => record.date.startsWith('2026-11-27'))._id, 'second');
});

test('supports populated student references and ignores invalid records', () => {
  const records = [
    { _id: 'valid', student: { _id: 'student-1' }, date: '2026-11-27T00:00:00.000Z', status: 'Present' },
    { _id: 'invalid', student: null, date: 'not-a-date', status: 'Absent' }
  ];
  assert.deepEqual(selectAuthoritativeAttendance(records), [records[0]]);
});
