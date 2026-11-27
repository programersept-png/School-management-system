const test = require('node:test');
const assert = require('node:assert/strict');
const { buildClassRoster } = require('./classRoster');

test('groups every student under their stored class and keeps empty classes', () => {
  const schoolClasses = [
    { _id: 'class-1', name: 'S1A' },
    { _id: 'class-2', name: 'S2B' }
  ];
  const students = [
    { _id: 'student-1', studentId: 'STU003', name: 'Carol', class: 'S3C', stream: 'Science' },
    { _id: 'student-2', studentId: 'STU002', name: 'Bob', class: 's1a', stream: 'Arts' },
    { _id: 'student-3', studentId: 'STU001', name: 'Alice', class: 'S1A', stream: 'Arts' },
    { _id: 'student-4', studentId: 'STU004', name: 'Eve', class: '   ' },
    { _id: 'student-5', studentId: 'STU005', name: 'Dave', class: null }
  ];

  assert.deepEqual(buildClassRoster(schoolClasses, students), [
    {
      _id: 'class-1',
      name: 'S1A',
      students: [
        { _id: 'student-3', studentId: 'STU001', name: 'Alice', stream: 'Arts' },
        { _id: 'student-2', studentId: 'STU002', name: 'Bob', stream: 'Arts' }
      ]
    },
    { _id: 'class-2', name: 'S2B', students: [] },
    {
      name: 'S3C',
      students: [
        { _id: 'student-1', studentId: 'STU003', name: 'Carol', stream: 'Science' }
      ]
    },
    {
      name: 'Unassigned',
      students: [
        { _id: 'student-5', studentId: 'STU005', name: 'Dave', stream: '' },
        { _id: 'student-4', studentId: 'STU004', name: 'Eve', stream: '' }
      ]
    }
  ]);
});

test('returns an empty roster when the school has no classes or students', () => {
  assert.deepEqual(buildClassRoster(), []);
});
