const test = require('node:test');
const assert = require('node:assert/strict');
const Assessment = require('../models/Assessment');
const ConductMark = require('../models/ConductMark');
const LearnerReportComment = require('../models/LearnerReportComment');
const Mark = require('../models/Mark');
const Module = require('../models/Module');
const ModuleAssignment = require('../models/ModuleAssignment');
const ReportSettings = require('../models/ReportSettings');
const Student = require('../models/Student');
const StudentAcademicPosition = require('../models/StudentAcademicPosition');
const { loadLearnerReport } = require('./learnerAssessmentReport');

const query = (value) => ({
  select() { return this; },
  sort() { return this; },
  populate() { return this; },
  lean: async () => value
});

test('loads a learner report with the resolved student mark visibility filter', async (t) => {
  const student = {
    _id: 'student-1',
    studentId: 'STU001',
    name: 'Alice',
    class: 'L5 SOD',
    stream: 'A'
  };
  const unpublishedAssessmentId = 'assessment-1';
  let markQuery;

  t.mock.method(Assessment, 'find', () => ({
    distinct: async () => [unpublishedAssessmentId]
  }));
  t.mock.method(Student, 'find', () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => [student]
  }));
  t.mock.method(ModuleAssignment, 'find', () => query([]));
  t.mock.method(Module, 'find', () => query([]));
  t.mock.method(Mark, 'find', (filter) => {
    markQuery = filter;
    return query([]);
  });
  t.mock.method(ConductMark, 'find', () => query([]));
  t.mock.method(LearnerReportComment, 'find', () => query([]));
  t.mock.method(ReportSettings, 'getSingleton', async () => ({}));
  t.mock.method(StudentAcademicPosition, 'find', () => query([]));

  const report = await loadLearnerReport({
    className: 'L5 SOD',
    studentId: student._id,
    term: 'Term 1',
    academicYear: '2026-2027',
    refreshPreviousRanking: false,
    persistRankings: false
  });

  assert.equal(report.student.name, 'Alice');
  assert.deepEqual(markQuery.$or, [
    { assessment: { $exists: false } },
    { assessment: null },
    { assessment: { $nin: [unpublishedAssessmentId] } }
  ]);
});
