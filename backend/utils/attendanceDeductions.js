const {
  getAdjustedMarks,
  getDeductionTotal,
  getFinalMarks,
  getOriginalMarks,
  roundMark
} = require('./markCalculations');

const ATTENDANCE_SOURCE = 'attendance';

const getDateKey = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const buildAttendanceDeductionKey = (attendanceId, assessmentId) => (
  `attendance:${String(attendanceId)}:${String(assessmentId)}`
);

const getAttendanceDeduction = (mark, key) => (
  (mark?.disciplineDeductions || []).find((deduction) => (
    deduction.source === ATTENDANCE_SOURCE && deduction.idempotencyKey === key
  )) || null
);

const getAvailableAttendanceDeduction = (mark, existingDeduction = null) => {
  const existingPoints = existingDeduction && !existingDeduction.reversedAt
    ? Number(existingDeduction.points) || 0
    : 0;
  const otherDeductions = Math.max(0, getDeductionTotal(mark) - existingPoints);
  const maximumMarks = Math.max(0, Number(mark?.totalMarks ?? 100));
  const adjustedMarks = Math.min(maximumMarks, Math.max(0, getAdjustedMarks(mark)));
  return roundMark(Math.max(0, adjustedMarks - otherDeductions));
};

const reconcileAttendanceMark = (mark, {
  status,
  attendanceId,
  attendanceDate,
  assessmentId,
  points,
  actorId,
  reason,
  deductionId,
  now = new Date()
}) => {
  const originalMarks = getOriginalMarks(mark);
  const deductions = [...(mark.disciplineDeductions || [])];
  const dateKey = getDateKey(attendanceDate);

  if (status === 'Present') {
    deductions.forEach((deduction, index) => {
      if (deduction.source === ATTENDANCE_SOURCE
        && getDateKey(deduction.attendanceDate) === dateKey
        && !deduction.reversedAt) {
        deductions[index] = {
          ...deduction,
          reversedAt: now,
          reversedBy: actorId,
          reversalReason: reason
        };
      }
    });
  } else {
    const idempotencyKey = buildAttendanceDeductionKey(attendanceId, assessmentId);
    const existingIndex = deductions.findIndex((deduction) => deduction.idempotencyKey === idempotencyKey);
    const existing = existingIndex >= 0 ? deductions[existingIndex] : null;
    const deduction = {
      ...(existing || {}),
      _id: existing?._id || deductionId,
      points: roundMark(points),
      reason,
      deductedBy: actorId,
      deductedAt: existing?.deductedAt || now,
      source: ATTENDANCE_SOURCE,
      attendance: attendanceId,
      attendanceDate: new Date(attendanceDate),
      attendanceStatus: status,
      idempotencyKey,
      reversedAt: null,
      reversedBy: null,
      reversalReason: ''
    };
    if (existingIndex >= 0) deductions[existingIndex] = deduction;
    else deductions.push(deduction);
  }

  const reconciled = { ...mark, originalMarks, disciplineDeductions: deductions };
  return { ...reconciled, marks: getFinalMarks(reconciled) };
};

module.exports = {
  ATTENDANCE_SOURCE,
  buildAttendanceDeductionKey,
  getAttendanceDeduction,
  getAvailableAttendanceDeduction,
  reconcileAttendanceMark
};
