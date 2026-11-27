const test = require('node:test');
const assert = require('node:assert/strict');
const Assessment = require('./Assessment');
const ConductMark = require('./ConductMark');
const Mark = require('./Mark');

const userId = '507f1f77bcf86cd799439099';
const studentId = '507f1f77bcf86cd799439011';
const assessmentInput = {
  module: 'Software Development',
  className: 'L5 SOD',
  term: 'Term 1',
  maximumMarks: 100,
  assessmentNumber: 'Assessment 1',
  description: 'Class assessment',
  createdBy: userId
};

test('allows only CAT and COCA for new assessments while preserving legacy records', async () => {
  for (const assessmentType of ['CAT', 'COCA']) {
    const assessment = new Assessment({ ...assessmentInput, assessmentType });
    await assessment.validate();
    assert.equal(assessment.assessmentType, assessmentType);
  }
  await assert.rejects(
    new Assessment({ ...assessmentInput, assessmentType: 'Practical' }).validate(),
    /CAT or COCA/
  );
  const legacy = new Assessment({ ...assessmentInput, assessmentType: 'Examination' });
  legacy.isNew = false;
  await legacy.validate();
  assert.equal(legacy.assessmentType, 'Examination');
});

test('keeps original marks and reasoned adjustment history on mark records', async () => {
  const mark = new Mark({
    student: studentId,
    subject: 'Software Development',
    term: 'Term 1',
    testName: 'CAT Assessment 1',
    marks: 70,
    originalMarks: 65,
    totalMarks: 100,
    enteredBy: userId,
    markAdjustments: [{
      delta: 5,
      previousObtained: 65,
      adjustedObtained: 70,
      previousFinalMarks: 65,
      finalMarks: 70,
      reason: 'Corrected script review',
      adjustedBy: userId
    }]
  });
  await mark.validate();
  assert.equal(mark.originalMarks, 65);
  assert.equal(mark.markAdjustments[0].reason, 'Corrected script review');
});

test('links attendance deductions to their source and prevents duplicate idempotency keys', async () => {
  const mark = new Mark({
    student: studentId,
    subject: 'Software Development',
    term: 'Term 1',
    marks: 65,
    originalMarks: 70,
    totalMarks: 100,
    enteredBy: userId,
    disciplineDeductions: [{
      points: 5,
      reason: 'Late attendance',
      deductedBy: userId,
      source: 'attendance',
      attendance: '507f1f77bcf86cd799439044',
      attendanceDate: new Date('2026-11-27T00:00:00.000Z'),
      attendanceStatus: 'Late',
      idempotencyKey: 'attendance:507f1f77bcf86cd799439044:507f1f77bcf86cd799439055'
    }]
  });
  await mark.validate();
  assert.equal(mark.disciplineDeductions[0].source, 'attendance');
  assert.equal(mark.disciplineDeductions[0].attendanceStatus, 'Late');
  assert.ok(Mark.schema.indexes().some(([fields, options]) => (
    fields['disciplineDeductions.idempotencyKey'] === 1 && options.unique && options.sparse
  )));
});

test('stores conduct separately and enforces reasoned history and mark bounds', async () => {
  const input = {
    student: studentId,
    className: 'L5 SOD',
    term: 'Term 1',
    academicYear: '2026-2027',
    originalMarks: 90,
    maximumMarks: 100,
    marks: 85,
    initialReason: 'Initial term conduct assessment',
    enteredBy: userId,
    adjustments: [{
      delta: -5,
      previousMarks: 90,
      finalMarks: 85,
      reason: 'Late to class',
      adjustedBy: userId
    }]
  };
  const record = new ConductMark(input);
  await record.validate();
  assert.equal(record.originalMarks, 90);
  assert.equal(record.adjustments[0].reason, 'Late to class');
  assert.ok(ConductMark.schema.indexes().some(([fields, options]) => (
    fields.student === 1 && fields.term === 1 && fields.academicYear === 1 && options.unique
  )));

  await assert.rejects(new ConductMark({ ...input, marks: 101 }).validate(), /between zero and the maximum/);
  await assert.rejects(new ConductMark({
    ...input,
    adjustments: [{ delta: -5, previousMarks: 90, finalMarks: 85, adjustedBy: userId }]
  }).validate(), /reason/);
});
