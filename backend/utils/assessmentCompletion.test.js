const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildAssessmentCompletion,
  summarizeCompletion
} = require('./assessmentCompletion');

const assessment = (overrides = {}) => ({
  _id: 'assessment-1',
  module: 'Mathematics',
  className: 'S1A',
  assessmentType: 'CAT',
  term: 'Term 1',
  maximumMarks: 20,
  assessmentNumber: 'CAT 1',
  description: 'Algebra',
  createdBy: { _id: 'teacher-1', name: 'Teacher One' },
  assignedStudents: ['student-1', 'student-2'],
  ...overrides
});

const student = (overrides = {}) => ({
  _id: 'student-1',
  studentId: 'STU001',
  name: 'Alice',
  email: 'alice@school.test',
  password: 'secret',
  class: 'S1B',
  stream: 'Science',
  ...overrides
});

test('uses assigned roster snapshots even when a student changes class', () => {
  const [result] = buildAssessmentCompletion(
    [assessment()],
    [student(), student({ _id: 'student-2', studentId: 'STU002', name: 'Bob', class: 'S1B' })],
    []
  );

  assert.equal(result.assessment.rosterSource, 'assigned_students');
  assert.equal(result.expectedStudents, 2);
  assert.equal(result.missingStudents, 2);
  assert.deepEqual(result.students.map((row) => row.student.studentId), ['STU001', 'STU002']);
});

test('falls back to the current class only when an assigned roster is empty', () => {
  const [result] = buildAssessmentCompletion(
    [assessment({ assignedStudents: [] })],
    [student({ class: 'S1A' }), student({ _id: 'student-3', studentId: 'STU003', name: 'Carol', class: 'S2B' })],
    []
  );

  assert.equal(result.assessment.rosterSource, 'current_class');
  assert.equal(result.expectedStudents, 1);
});

test('zero is a submitted mark and zero original marks override adjusted marks', () => {
  const [result] = buildAssessmentCompletion(
    [assessment()],
    [student(), student({ _id: 'student-2', studentId: 'STU002', name: 'Bob', class: 'S1B' })],
    [
      { _id: 'mark-1', assessment: 'assessment-1', student: 'student-1', originalMarks: 0, marks: 18, totalMarks: 20 },
      { _id: 'mark-2', assessment: 'assessment-1', student: 'student-2', marks: 0, totalMarks: 20 }
    ]
  );

  assert.equal(result.status, 'complete');
  assert.equal(result.completionPercentage, 100);
  assert.equal(result.students[0].mark.marks, 0);
  assert.equal(result.students[1].mark.percentage, 0);
});

test('keeps the latest valid record deterministically and counts duplicates', () => {
  const [result] = buildAssessmentCompletion(
    [assessment({ assignedStudents: ['student-1'] })],
    [student()],
    [
      { _id: 'mark-a', assessment: 'assessment-1', student: 'student-1', originalMarks: 5, totalMarks: 20, createdAt: '2026-01-01' },
      { _id: 'mark-c', assessment: 'assessment-1', student: 'student-1', originalMarks: 15, totalMarks: 20, createdAt: '2026-01-02' },
      { _id: 'mark-b', assessment: 'assessment-1', student: 'student-1', originalMarks: 10, totalMarks: 20, createdAt: '2026-01-02' },
      { _id: 'mark-invalid', assessment: 'assessment-1', student: 'student-1', originalMarks: 'invalid', totalMarks: 20, createdAt: '2026-01-03' }
    ]
  );

  assert.equal(result.students[0].mark._id, 'mark-c');
  assert.equal(result.duplicateMarkRecords, 2);
});

test('ignores marks outside the roster and never exposes private student fields', () => {
  const [result] = buildAssessmentCompletion(
    [assessment({ assignedStudents: ['student-1'] })],
    [student()],
    [
      { _id: 'mark-1', assessment: 'assessment-1', student: 'outsider', marks: 20, totalMarks: 20 },
      { _id: 'mark-2', assessment: 'assessment-1', student: 'outsider', marks: 10, totalMarks: 20 }
    ]
  );

  assert.equal(result.submittedStudents, 0);
  assert.equal(result.duplicateMarkRecords, 0);
  assert.deepEqual(Object.keys(result.students[0].student).sort(), ['_id', 'class', 'name', 'stream', 'studentId']);
});

test('summary totals reflect all matching assessments', () => {
  assert.deepEqual(summarizeCompletion([
    { expectedStudents: 10, submittedStudents: 7, missingStudents: 3, duplicateMarkRecords: 1 },
    { expectedStudents: 5, submittedStudents: 5, missingStudents: 0, duplicateMarkRecords: 0 }
  ]), {
    total: 2,
    expectedStudents: 15,
    submittedStudents: 12,
    missingStudents: 3,
    duplicateMarkRecords: 1
  });
});
