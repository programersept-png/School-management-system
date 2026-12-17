const test = require('node:test');
const assert = require('node:assert/strict');
const {
  REPORT_MODES,
  buildLearnerReport,
  getAcademicYear,
  validateClassReportRequest,
  validateReportRequest
} = require('./learnerAssessmentReport');

const students = [
  { _id: 'student-1', studentId: 'STU001', name: 'Alice', class: 'L5 SOD', stream: 'A' },
  { _id: 'student-2', studentId: 'STU002', name: 'Bob', class: 'L5 SOD', stream: 'A' }
];
const curriculumModules = [
  { _id: 'module-1', code: 'MAT101', name: 'Mathematics' },
  { _id: 'module-2', code: 'ENG101', name: 'English' }
];
const marks = [
  { student: 'student-1', subject: 'Mathematics', term: 'Term 1', marks: 40, totalMarks: 100 },
  { student: 'student-1', subject: 'Mathematics', term: 'Term 1', marks: 80, totalMarks: 100 },
  { student: 'student-1', subject: 'Mathematics', term: 'Term 2', marks: 90, totalMarks: 100 },
  { student: 'student-1', subject: 'Mathematics', term: 'Annual', marks: 100, totalMarks: 100 },
  { student: 'student-1', subject: 'Mathematics', term: 'Term 2', marks: 20, totalMarks: 0 },
  { student: 'student-2', subject: 'Mathematics', term: 'Term 1', marks: 75, totalMarks: 100 }
];

const buildReport = (term = 'Annual', studentId = 'student-1') => buildLearnerReport({
  students,
  curriculumModules,
  marks,
  studentId,
  term,
  academicYear: '2026-2027',
  generatedAt: new Date('2026-11-25T12:00:00.000Z')
});

test('exposes fixed term cards and annual mode', () => {
  assert.deepEqual(REPORT_MODES, ['Term 1', 'Term 2', 'Term 3', 'Annual']);
});

test('falls back to the current academic year for an invalid mark timestamp', () => {
  assert.match(getAcademicYear(new Date('invalid')), /^\d{4}-\d{4}$/);
  assert.match(getAcademicYear('invalid'), /^\d{4}-\d{4}$/);
});

test('averages assessments within a term without treating missing terms as zero', () => {
  const report = buildReport('Term 1');
  const mathematics = report.modules.find((module) => module.name === 'Mathematics');
  const english = report.modules.find((module) => module.name === 'English');

  assert.equal(mathematics.selected.percentage, 60);
  assert.equal(mathematics.selected.assessmentCount, 2);
  assert.equal(mathematics.terms['Term 2'].percentage, 90);
  assert.equal(mathematics.terms['Term 3'], null);
  assert.equal(english.selected, null);
  assert.equal(report.summary.percentage, 60);
  assert.equal(report.summary.totalWeights, 10);
  assert.equal(report.summary.maximumMarks, 100);
  assert.equal(report.summary.assessedModules, 1);
  assert.equal(report.summary.totalModules, 2);
  assert.equal(report.summary.complete, false);
});

test('calculates annual results only from Terms 1 to 3', () => {
  const report = buildReport();
  const mathematics = report.modules.find((module) => module.name === 'Mathematics');

  assert.equal(mathematics.terms['Term 1'].percentage, 60);
  assert.equal(mathematics.terms['Term 2'].percentage, 90);
  assert.equal(mathematics.annual.percentage, 75);
  assert.deepEqual(mathematics.annual.assessedTerms, ['Term 1', 'Term 2']);
  assert.equal(report.summary.percentage, 75);
  assert.equal(report.summary.status, 'Pass');
  assert.equal(report.summary.position, null);
  assert.equal(report.summary.classSize, 2);
});

test('ranks complete annual results using the average of assessed terms', () => {
  const report = buildLearnerReport({
    students,
    curriculumModules: [curriculumModules[0]],
    marks: [
      { student: 'student-1', subject: 'Mathematics', term: 'Term 1', marks: 90, totalMarks: 100 },
      { student: 'student-1', subject: 'Mathematics', term: 'Term 2', marks: 80, totalMarks: 100 },
      { student: 'student-2', subject: 'Mathematics', term: 'Term 1', marks: 80, totalMarks: 100 },
      { student: 'student-2', subject: 'Mathematics', term: 'Term 2', marks: 80, totalMarks: 100 }
    ],
    studentId: 'student-1',
    term: 'Annual',
    academicYear: '2026-2027'
  });

  assert.equal(report.summary.percentage, 85);
  assert.equal(report.summary.position, 1);
  assert.equal(report.summary.classSize, 2);
});

test('ranks complete students within their class using competition ranking', () => {
  const classStudents = [
    ...students,
    { _id: 'student-3', studentId: 'STU003', name: 'Carol', class: 'L5 SOD', stream: 'A' },
    { _id: 'student-4', studentId: 'STU004', name: 'Dora', class: 'L5 SOD', stream: 'A' },
    { _id: 'other-class', studentId: 'STU005', name: 'Eve', class: 'L5 ICT', stream: 'A' }
  ];
  const reportInput = {
    students: classStudents,
    curriculumModules: [curriculumModules[0]],
    marks: [
      { student: 'student-1', subject: 'Mathematics', term: 'Term 1', marks: 90, totalMarks: 100 },
      { student: 'student-2', subject: 'Mathematics', term: 'Term 1', marks: 90, totalMarks: 100 },
      { student: 'student-3', subject: 'Mathematics', term: 'Term 1', marks: 75, totalMarks: 100 },
      { student: 'other-class', subject: 'Mathematics', term: 'Term 1', marks: 100, totalMarks: 100 }
    ],
    term: 'Term 1',
    academicYear: '2026-2027'
  };
  const first = buildLearnerReport({ ...reportInput, studentId: 'student-1' });
  const tied = buildLearnerReport({ ...reportInput, studentId: 'student-2' });
  const third = buildLearnerReport({ ...reportInput, studentId: 'student-3' });
  const incomplete = buildLearnerReport({ ...reportInput, studentId: 'student-4' });

  assert.equal(first.summary.position, 1);
  assert.equal(tied.summary.position, 1);
  assert.equal(third.summary.position, 3);
  assert.equal(first.summary.classSize, 4);
  assert.equal(first.summary.rankedStudentCount, 3);
  assert.equal(incomplete.summary.position, null);
  assert.equal(incomplete.summary.rankedStudentCount, 3);

  const otherClass = buildLearnerReport({ ...reportInput, studentId: 'other-class' });
  assert.equal(otherClass.summary.position, 1);
  assert.equal(otherClass.summary.classSize, 1);
});

test('builds every class report card from one shared report calculation', () => {
  const report = buildLearnerReport({
    students,
    curriculumModules,
    marks,
    studentId: 'student-1',
    term: 'Term 1',
    academicYear: '2026-2027',
    includeAllReports: true
  });

  assert.deepEqual(report.reports.map((item) => item.student._id), ['student-1', 'student-2']);
  assert.equal(report.reports[0].student.name, 'Alice');
  assert.equal(report.reports[1].student.name, 'Bob');
  assert.equal(report.reports[0].summary.classSize, 2);
});

test('includes observed mark subjects that are not in the class curriculum', () => {
  const report = buildLearnerReport({
    students,
    curriculumModules: [],
    marks: [{ student: 'student-1', subject: 'Physics', term: 'Term 3', marks: 55, totalMarks: 100 }],
    studentId: 'student-1',
    term: 'Term 3',
    academicYear: '2026-2027'
  });

  assert.equal(report.modules[0].name, 'Physics');
  assert.equal(report.modules[0].code, '—');
  assert.equal(report.summary.percentage, 55);
});

test('includes CAT, COCA, and selected-term or annual conduct without mixing them', () => {
  const input = {
    students,
    curriculumModules,
    marks: [
      { student: 'student-1', subject: 'Mathematics', term: 'Term 1', marks: 40, totalMarks: 100, assessment: { assessmentType: 'CAT' } },
      { student: 'student-1', subject: 'Mathematics', term: 'Term 1', marks: 80, totalMarks: 100, assessment: { assessmentType: 'COCA' } },
      { student: 'student-1', subject: 'Mathematics', term: 'Term 2', marks: 90, totalMarks: 100, assessment: { assessmentType: 'CAT' } }
    ],
    studentId: 'student-1',
    academicYear: '2026-2027',
    conductMarks: [
      { student: 'student-1', term: 'Term 1', marks: 80, maximumMarks: 100, conductRemark: 'Good', teacherRemarks: 'Term one remark', adjustments: [] },
      { student: 'student-1', term: 'Term 2', marks: 90, maximumMarks: 100, conductRemark: 'Excellent', teacherRemarks: 'Term two remark', adjustments: [{ delta: 10 }] }
    ]
  };
  const termReport = buildLearnerReport({ ...input, term: 'Term 1' });
  const mathematics = termReport.modules.find((module) => module.name === 'Mathematics');
  assert.equal(mathematics.selected.catPercentage, 40);
  assert.equal(mathematics.selected.cocaPercentage, 80);
  assert.equal(termReport.conduct.obtainedMarks, 80);
  assert.equal(termReport.conduct.maximumMarks, 100);
  assert.equal(termReport.conduct.teacherRemarks, 'Term one remark');

  const annualReport = buildLearnerReport({ ...input, term: 'Annual' });
  assert.equal(annualReport.modules.find((module) => module.name === 'Mathematics').annual.catPercentage, 65);
  assert.equal(annualReport.conduct.obtainedMarks, 170);
  assert.equal(annualReport.conduct.maximumMarks, 200);
  assert.equal(annualReport.conduct.percentage, 85);
  assert.equal(annualReport.conduct.adjustmentCount, 1);
  assert.equal(annualReport.conduct.teacherRemarks, 'Term two remark');
});

test('uses only teacher-approved comments for the selected learner report', () => {
  const approvedComments = [
    {
      student: 'student-1', term: 'Term 1', academicYear: '2026-2027',
      strengths: 'Term one strength.', improvements: 'Term one improvement.',
      practicalWork: 'Term one practical.', conduct: 'Term one conduct.',
      classTeacherRemarks: 'Approved term-one remarks.', revision: 1,
      approvedAt: new Date('2026-11-20T00:00:00.000Z'), approvedBy: 'teacher-1'
    },
    {
      student: 'student-1', term: 'Term 2', academicYear: '2026-2027',
      strengths: 'Term two strength.', classTeacherRemarks: 'Approved term-two remarks.', revision: 1,
      approvedAt: new Date('2027-04-20T00:00:00.000Z'), approvedBy: 'teacher-1'
    },
    {
      student: 'student-2', term: 'Term 1', academicYear: '2026-2027',
      classTeacherRemarks: 'Another learner’s private remarks.', revision: 1,
      approvedAt: new Date('2026-11-21T00:00:00.000Z'), approvedBy: 'teacher-1'
    }
  ];
  const input = {
    students, curriculumModules, marks, studentId: 'student-1', academicYear: '2026-2027',
    school: { classTeacherRemarks: 'Default school remarks.' }, approvedComments
  };
  const termReport = buildLearnerReport({ ...input, term: 'Term 1' });
  assert.equal(termReport.classTeacherRemarks, 'Approved term-one remarks.');
  assert.equal(termReport.approvedComments.strengths, 'Term one strength.');
  assert.doesNotMatch(JSON.stringify(termReport.approvedComments), /Another learner/);

  const annualReport = buildLearnerReport({ ...input, term: 'Annual' });
  assert.equal(annualReport.approvedComment.term, 'Term 2');
  assert.equal(annualReport.classTeacherRemarks, 'Approved term-two remarks.');

  const termThree = buildLearnerReport({ ...input, term: 'Term 3' });
  assert.equal(termThree.approvedComment, null);
  assert.equal(termThree.classTeacherRemarks, 'Default school remarks.');
});

test('includes the current school branding in learner reports', () => {
  const school = {
    name: 'Updated Technical School',
    sector: 'ICT AND MULTIMEDIA',
    trade: 'SOFTWARE DEVELOPMENT',
    qualificationTitle: 'TVET CERTIFICATE IV',
    rqfLevel: 'Level 4',
    logoUrl: 'https://example.com/logo.png'
  };
  const report = buildLearnerReport({
    students,
    curriculumModules,
    marks,
    studentId: 'student-1',
    term: 'Term 1',
    academicYear: '2026-2027',
    school
  });

  assert.equal(report.school.name, school.name);
  assert.equal(report.school.logoUrl, school.logoUrl);
});

test('returns no report for a student outside the supplied class roster', () => {
  assert.equal(buildReport('Term 1', 'student-3'), null);
});

test('validates report mode, class, and student ID', () => {
  assert.equal(validateReportRequest({ term: 'Final', className: 'L5 SOD', studentId: '507f1f77bcf86cd799439011' }).error, 'Choose Term 1, Term 2, Term 3, or Annual.');
  assert.equal(validateReportRequest({ term: 'Annual', className: '', studentId: '507f1f77bcf86cd799439011' }).error, 'Choose a valid class.');
  assert.equal(validateReportRequest({ term: 'Annual', className: 'L5 SOD', studentId: 'invalid' }).error, 'Choose a valid student.');
  assert.equal(validateReportRequest({ term: 'Annual', className: 'L5 SOD', studentId: '507f1f77bcf86cd799439011' }).error, undefined);
  assert.deepEqual(validateClassReportRequest({ term: 'Term 1', className: ' L5 SOD ' }).value, {
    className: 'L5 SOD',
    term: 'Term 1'
  });
});
