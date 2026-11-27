const test = require('node:test');
const assert = require('node:assert/strict');
const LearnerReportComment = require('../models/LearnerReportComment');
const {
  COMMENT_FIELDS,
  COMMENT_LIMITS,
  buildCommentContext,
  buildFallbackComments,
  getAcademicDateRange,
  normalizeComments,
  selectApprovedComment,
  serializeApprovedComment,
  validateApprovalRequest,
  validateCommentRequest
} = require('./reportComments');

const studentId = '507f1f77bcf86cd799439011';
const classmateId = '507f1f77bcf86cd799439012';
const teacherId = '507f1f77bcf86cd799439099';
const request = { studentId, academicYear: '2026-2027', term: 'Term 1' };
const comments = {
  strengths: 'Consistent effort in Mathematics.',
  improvements: 'Revise algebra examples.',
  practicalWork: 'No practical evidence is recorded.',
  conduct: 'Recorded conduct is satisfactory.',
  classTeacherRemarks: 'Keep practising and ask for help when needed.'
};

const contextFixture = () => buildCommentContext({
  student: { _id: studentId, studentId: 'PRIVATE-ID', name: 'Private Learner', class: 'L5 SOD' },
  roster: [{ _id: studentId }, { _id: classmateId }],
  academicYear: '2026-2027',
  term: 'Term 1',
  marks: [
    { student: studentId, subject: 'Mathematics', marks: 40, totalMarks: 50, assessment: { assessmentType: 'CAT' }, createdAt: '2026-09-10T10:00:00.000Z' },
    { student: classmateId, subject: 'Mathematics', marks: 30, totalMarks: 50, assessment: { assessmentType: 'CAT' }, createdAt: '2026-09-10T10:00:00.000Z' },
    { student: studentId, subject: 'Mathematics', marks: 90, totalMarks: 100, testName: 'Practical task', createdAt: '2026-10-10T10:00:00.000Z' },
    { student: studentId, subject: 'English', marks: 101, totalMarks: 100, createdAt: '2026-10-11T10:00:00.000Z' },
    { student: '507f1f77bcf86cd799439013', subject: 'Mathematics', marks: 100, totalMarks: 100, createdAt: '2026-10-11T10:00:00.000Z' }
  ],
  attendanceRecords: [
    { student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Absent', remarks: 'Private incident narrative', updatedAt: '2026-09-01T08:00:00.000Z' },
    { student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Present', updatedAt: '2026-09-01T09:00:00.000Z' },
    { student: studentId, date: '2026-09-02T00:00:00.000Z', status: 'Late', updatedAt: '2026-09-02T09:00:00.000Z' },
    { student: studentId, date: '2026-09-03T00:00:00.000Z', status: 'Absent', updatedAt: '2026-09-03T09:00:00.000Z' }
  ],
  conductRecord: { marks: 80, maximumMarks: 100, teacherRemarks: 'Private conduct narrative' }
});

test('validates every suggestion and approval field', () => {
  assert.equal(validateCommentRequest(request).error, undefined);
  assert.equal(validateCommentRequest({ ...request, academicYear: '2026-2028' }).error, 'Choose a valid academic year.');
  assert.equal(validateCommentRequest({ ...request, term: 'Annual' }).fields.term, 'Choose Term 1, Term 2, or Term 3.');
  assert.equal(validateCommentRequest({ ...request, studentId: 'invalid' }).fields.studentId, 'Choose a valid student.');
  assert.ok(validateCommentRequest({ ...request, studentName: 'Not accepted' }).fields._form);

  const approval = validateApprovalRequest({ ...request, comments });
  assert.equal(approval.error, undefined);
  assert.deepEqual(approval.value.comments, comments);
  assert.ok(validateApprovalRequest({ ...request, comments: { ...comments, strengths: undefined } }).fields.strengths);
  assert.ok(validateApprovalRequest({ ...request, comments: Object.fromEntries(COMMENT_FIELDS.map((field) => [field, ''])) }).fields.comments);
  assert.ok(validateApprovalRequest({ ...request, comments: { ...comments, strengths: 'x'.repeat(COMMENT_LIMITS.strengths + 1) } }).fields.strengths);
  assert.ok(validateApprovalRequest({ ...request, comments, source: 'ai' }).fields._form);
});

test('normalizes comment line endings and strips unsafe control characters', () => {
  const result = normalizeComments({ ...comments, strengths: '  First line\r\nSecond\u0000 line  ' });
  assert.equal(result.error, undefined);
  assert.equal(result.value.strengths, 'First line\nSecond line');
});

test('builds weighted, de-identified context with latest attendance and numeric conduct only', () => {
  const context = contextFixture();
  assert.equal(context.overall.percentage, 86.7);
  assert.equal(context.overall.classAverage, 80);
  assert.equal(context.overall.assessmentCount, 2);
  assert.equal(context.subjects.length, 1);
  assert.equal(context.subjects[0].latestPercentage, 90);
  assert.equal(context.subjects[0].previousPercentage, 80);
  assert.equal(context.subjects[0].change, 10);
  assert.equal(context.subjects[0].practicalAssessmentCount, 1);
  assert.deepEqual(context.attendance, { present: 1, absent: 1, late: 1, total: 3, percentage: 33.3 });
  assert.deepEqual(context.conduct, { obtainedMarks: 80, maximumMarks: 100, percentage: 80 });
  assert.equal(context.practical.assessmentCount, 1);

  const serialized = JSON.stringify(context);
  assert.doesNotMatch(serialized, /Private Learner|PRIVATE-ID|Private incident|Private conduct/);
  assert.doesNotMatch(serialized, /studentId|student_id|approvedBy/);
});

test('uses the documented academic term date boundaries', () => {
  assert.equal(getAcademicDateRange('2026-2027', 'Term 1').start.toISOString(), '2026-08-01T00:00:00.000Z');
  assert.equal(getAcademicDateRange('2026-2027', 'Term 1').end.toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(getAcademicDateRange('2026-2027', 'Term 2').start.toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(getAcademicDateRange('2026-2027', 'Term 3').end.toISOString(), '2027-08-01T00:00:00.000Z');
});

test('creates editable fallback comments without inventing missing evidence', () => {
  const context = contextFixture();
  const fallback = buildFallbackComments(context);
  assert.equal(normalizeComments(fallback, { requireContent: true }).error, undefined);
  assert.match(fallback.strengths, /Mathematics \(86\.7%\)/);
  assert.match(fallback.practicalWork, /Practical assessment evidence is recorded/);
  assert.match(fallback.conduct, /80\.0%/);
  assert.match(fallback.classTeacherRemarks, /1 present, 1 absent, and 1 late/);

  const empty = buildFallbackComments(buildCommentContext({
    student: { _id: studentId }, roster: [{ _id: studentId }], academicYear: '2026-2027', term: 'Term 2'
  }));
  assert.match(empty.strengths, /No valid assessment results/);
  assert.match(empty.improvements, /Missing results must not be treated as zero/);
  assert.match(empty.practicalWork, /do not infer practical skills from theory marks/);
  assert.match(empty.conduct, /Verify conduct evidence/);
  assert.match(empty.classTeacherRemarks, /No attendance records/);
});

test('selects term-specific comments and the most recently approved annual comment', () => {
  const records = [
    { student: studentId, term: 'Term 1', approvedAt: '2026-12-01T00:00:00.000Z' },
    { student: studentId, term: 'Term 2', approvedAt: '2027-04-01T00:00:00.000Z' },
    { student: classmateId, term: 'Term 3', approvedAt: '2027-07-01T00:00:00.000Z' }
  ];
  assert.equal(selectApprovedComment(records, studentId, 'Term 1'), records[0]);
  assert.equal(selectApprovedComment(records, studentId, 'Annual'), records[1]);
  assert.equal(selectApprovedComment(records, classmateId, 'Term 1'), null);
});

test('serializes approved comments and enforces model limits and teacher ownership', async () => {
  const record = new LearnerReportComment({
    student: studentId,
    className: 'L5 SOD',
    academicYear: '2026-2027',
    term: 'Term 1',
    ...comments,
    approvedBy: teacherId
  });
  await record.validate();
  const serialized = serializeApprovedComment(record, 'Teacher Name');
  assert.deepEqual(serialized.comments, comments);
  assert.equal(serialized.approvedByName, 'Teacher Name');
  assert.equal(serializeApprovedComment(null), null);
  assert.ok(LearnerReportComment.schema.indexes().some(([fields, options]) => (
    fields.student === 1 && fields.academicYear === 1 && fields.term === 1
    && fields.approvedBy === 1 && options.unique
  )));
  await assert.rejects(
    new LearnerReportComment({ ...record.toObject(), strengths: 'x'.repeat(COMMENT_LIMITS.strengths + 1) }).validate(),
    (error) => {
      assert.equal(error.name, 'ValidationError');
      assert.equal(error.errors.strengths.kind, 'maxlength');
      return true;
    }
  );
});
