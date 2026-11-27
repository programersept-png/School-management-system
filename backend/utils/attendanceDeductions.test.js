const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildAttendanceDeductionKey,
  getAvailableAttendanceDeduction,
  reconcileAttendanceMark
} = require('./attendanceDeductions');
const { getDeductionTotal, getFinalMarks } = require('./markCalculations');

const attendanceId = '507f1f77bcf86cd799439011';
const assessmentId = '507f1f77bcf86cd799439022';
const actorId = '507f1f77bcf86cd799439033';
const date = '2026-11-27T00:00:00.000Z';
const base = {
  originalMarks: 80,
  marks: 70,
  totalMarks: 100,
  markAdjustments: [],
  disciplineDeductions: [{ _id: 'manual', points: 10, reason: 'Manual discipline deduction', source: 'manual' }]
};
const options = {
  attendanceId,
  attendanceDate: date,
  assessmentId,
  actorId,
  deductionId: 'attendance-deduction'
};

test('updates one linked attendance deduction without losing original or manual deductions', () => {
  const key = buildAttendanceDeductionKey(attendanceId, assessmentId);
  const late = reconcileAttendanceMark(base, { ...options, status: 'Late', points: 5, reason: 'Late attendance' });
  assert.equal(late.originalMarks, 80);
  assert.equal(late.marks, 65);
  assert.equal(getDeductionTotal(late), 15);
  assert.equal(late.disciplineDeductions.length, 2);
  assert.equal(late.disciplineDeductions[1].idempotencyKey, key);
  assert.equal(late.disciplineDeductions[1].attendanceStatus, 'Late');

  const retried = reconcileAttendanceMark(late, { ...options, status: 'Late', points: 5, reason: 'Late attendance' });
  assert.equal(retried.disciplineDeductions.length, 2);
  assert.equal(retried.disciplineDeductions[1]._id, 'attendance-deduction');
  assert.equal(retried.marks, 65);

  const absent = reconcileAttendanceMark(late, { ...options, status: 'Absent', points: 70, reason: 'Absent attendance' });
  assert.equal(absent.disciplineDeductions.length, 2);
  assert.equal(absent.disciplineDeductions[1].points, 70);
  assert.equal(absent.disciplineDeductions[1].attendanceStatus, 'Absent');
  assert.equal(absent.marks, 0);
});

test('Present reverses only attendance deductions for that date and later lateness reactivates the same entry', () => {
  const late = reconcileAttendanceMark(base, { ...options, status: 'Late', points: 5, reason: 'Late attendance' });
  const withOtherDate = {
    ...late,
    disciplineDeductions: [
      ...late.disciplineDeductions,
      { _id: 'other-date', points: 3, reason: 'Another day', source: 'attendance', attendanceDate: '2026-11-26T00:00:00.000Z' }
    ]
  };
  const present = reconcileAttendanceMark(withOtherDate, { ...options, status: 'Present', reason: 'Corrected to Present' });
  assert.equal(present.disciplineDeductions[1].reversedAt instanceof Date, true);
  assert.equal(present.disciplineDeductions[2].reversedAt, undefined);
  assert.equal(getDeductionTotal(present), 13);
  assert.equal(getFinalMarks(present), 67);

  const lateAgain = reconcileAttendanceMark(present, { ...options, status: 'Late', points: 2, reason: 'Verified late' });
  assert.equal(lateAgain.disciplineDeductions.length, 3);
  assert.equal(lateAgain.disciplineDeductions[1]._id, 'attendance-deduction');
  assert.equal(lateAgain.disciplineDeductions[1].reversedAt, null);
  assert.equal(lateAgain.disciplineDeductions[1].points, 2);
  assert.equal(lateAgain.marks, 65);
});

test('calculates available marks after excluding the attendance deduction being edited', () => {
  const mark = {
    originalMarks: 80,
    marks: 65,
    totalMarks: 100,
    markAdjustments: [],
    disciplineDeductions: [
      { points: 10, source: 'manual' },
      { points: 5, source: 'attendance' }
    ]
  };
  assert.equal(getAvailableAttendanceDeduction(mark, mark.disciplineDeductions[1]), 70);
  assert.equal(getAvailableAttendanceDeduction(mark, null), 65);
});

test('preserves teacher adjustments when applying an attendance deduction', () => {
  const mark = {
    originalMarks: 65,
    marks: 70,
    totalMarks: 100,
    markAdjustments: [{ delta: 5 }],
    disciplineDeductions: []
  };
  const result = reconcileAttendanceMark(mark, { ...options, status: 'Late', points: 4, reason: 'Late attendance' });
  assert.equal(result.originalMarks, 65);
  assert.equal(result.marks, 66);
});
