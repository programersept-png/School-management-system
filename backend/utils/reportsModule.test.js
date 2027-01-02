const test = require('node:test');
const assert = require('node:assert/strict');
const GeneratedReport = require('../models/GeneratedReport');
const ReportSettings = require('../models/ReportSettings');
const {
  REPORT_CATEGORIES,
  REPORT_FORMATS,
  PUBLISHABLE_OPTIONS,
  TARGET_TYPES,
  REPORT_STATUSES,
  REPORT_TERMS,
  applyClassRanking,
  buildReportPayload,
  calculateStudentResults,
  deduplicateAttendance,
  getAcademicDateRange,
  getAcademicYear,
  getAcademicYears,
  getDeliveryNote,
  getGrade,
  getTermForDate,
  isExaminationMark,
  serializeGeneratedReport,
  summarizeAttendance,
  validateGenerateRequest,
  validatePublishRequest,
  validateSettings
} = require('./reportsModule');

const studentId = '507f1f77bcf86cd799439011';
const secondStudentId = '507f1f77bcf86cd799439012';
const thirdStudentId = '507f1f77bcf86cd799439013';
const userId = '507f1f77bcf86cd799439099';

const students = [
  { _id: studentId, studentId: 'STU001', name: 'Alice', class: 'L5 SOD', stream: 'A', behaviorStatus: 'Excellent' },
  { _id: secondStudentId, studentId: 'STU002', name: 'Bob', class: 'L5 SOD', stream: 'A', behaviorStatus: 'Very good' },
  { _id: thirdStudentId, studentId: 'STU003', name: 'Carol', class: 'L5 SOD', stream: 'A', behaviorStatus: 'Good' }
];

const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6nK0AAAAASUVORK5CYII=';

const settings = {
  ...ReportSettings.DEFAULT_SETTINGS,
  gradingScale: ReportSettings.DEFAULT_SETTINGS.gradingScale.map((entry) => ({ ...entry }))
};

const request = (overrides = {}) => ({
  category: 'periodic',
  reportType: 'student-periodic-report',
  format: 'PDF',
  publishable: 'Yes',
  targetType: 'Student',
  status: 'Pending',
  reportingDate: '2026-11-25',
  academicYear: '2026-2027',
  term: 'Term 1',
  className: 'L5 SOD',
  studentId,
  ...overrides
});

const settingsRequest = (overrides = {}) => ({
  schoolName: 'Mubuga Technical Secondary School',
  address: '',
  phone: '',
  email: '',
  motto: '',
  logoUrl: '',
  headteacherName: 'Head Teacher',
  classTeacherRemarks: '',
  gradingScale: settings.gradingScale.map((entry) => ({ ...entry })),
  ...overrides
});

test('exposes the exact shared report registry and option values', () => {
  assert.deepEqual(REPORT_CATEGORIES, [
    {
      value: 'attendance', label: 'Attendance', reports: [
        { value: 'student-attendance-reports', label: 'Student Attendance Reports', targetTypes: ['Student'] },
        { value: 'attendance-records', label: 'Attendance Records', targetTypes: ['Class'] },
        { value: 'attendance-overview', label: 'Attendance Overview', targetTypes: ['School', 'Class'] }
      ]
    },
    {
      value: 'periodic', label: 'Periodic', reports: [
        { value: 'periodic-reports', label: 'Periodic Reports', targetTypes: ['Class'] },
        { value: 'student-periodic-report', label: 'Student Periodic Report', targetTypes: ['Student', 'Class'] }
      ]
    },
    {
      value: 'termly', label: 'Termly', reports: [
        { value: 'termly-reports', label: 'Termly Reports', targetTypes: ['Class'] },
        { value: 'student-termly-report', label: 'Student Termly Report', targetTypes: ['Student', 'Class'] }
      ]
    },
    {
      value: 'assessment', label: 'Assessment', reports: [
        { value: 'assessment-performance-report', label: 'Assessment Performance Report', targetTypes: ['School', 'Class'] },
        { value: 'detailed-assessment-report', label: 'Detailed Assessment Report', targetTypes: ['Class'] }
      ]
    },
    {
      value: 'nesa', label: 'NESA', reports: [
        { value: 'nesa-comprehensive-assessment-report', label: 'NESA Comprehensive Assessment Report', targetTypes: ['Class'] },
        { value: 'detailed-nesa-report', label: 'Detailed NESA Report', targetTypes: ['Student', 'Class'] },
        { value: 'summarized-nesa-report', label: 'Summarized NESA Report', targetTypes: ['Class'] }
      ]
    },
    {
      value: 'reb', label: 'REB', reports: [
        { value: 'reb-annual-reports', label: 'REB Annual Reports', targetTypes: ['Class'] },
        { value: 'reb-annual-report-card', label: 'REB Annual Report Card', targetTypes: ['Student', 'Class'] }
      ]
    },
    {
      value: 'rtb', label: 'RTB', reports: [
        { value: 'rtb-reports', label: 'RTB Reports', targetTypes: ['Class'] },
        { value: 'rtb-report-card', label: 'RTB Report Card', targetTypes: ['Student', 'Class'] }
      ]
    },
    {
      value: 'annual', label: 'Annual', reports: [
        { value: 'annual-class-discipline-marks-report', label: 'Annual Class Discipline Marks Report', targetTypes: ['Class'] },
        { value: 'annual-class-proclamation', label: 'Annual Class Proclamation', targetTypes: ['Class'] }
      ]
    }
  ]);
  assert.deepEqual(REPORT_FORMATS, ['PDF', 'Excel', 'SMS', 'JSON']);
  assert.deepEqual(PUBLISHABLE_OPTIONS, ['Yes', 'No']);
  assert.deepEqual(TARGET_TYPES, ['Student', 'Class', 'School']);
  assert.deepEqual(REPORT_STATUSES, ['Pending', 'Processing', 'Successful', 'Failed']);
  assert.deepEqual(REPORT_TERMS, ['Term 1', 'Term 2', 'Term 3']);
  assert.deepEqual(getAcademicYears(new Date('2026-11-25T00:00:00.000Z')), [
    '2024-2025', '2025-2026', '2026-2027', '2027-2028', '2028-2029'
  ]);
});

test('validates every generation field and normalizes target-specific identifiers', () => {
  const validation = validateGenerateRequest(request());
  assert.equal(validation.error, undefined);
  assert.equal(validation.value.requestedStatus, 'Pending');
  assert.equal(validation.value.status, undefined);

  const schoolRequest = validateGenerateRequest(request({
    category: 'attendance',
    reportType: 'attendance-overview',
    targetType: 'School',
    className: 'Ignored class',
    studentId
  }));
  assert.equal(schoolRequest.error, undefined);
  assert.equal(schoolRequest.value.className, '');
  assert.equal(schoolRequest.value.studentId, '');

  const cases = [
    [{ category: 'unknown' }, 'category'],
    [{ reportType: 'unknown' }, 'reportType'],
    [{ reportType: 'student-termly-report' }, 'reportType'],
    [{ format: 'CSV' }, 'format'],
    [{ publishable: true }, 'publishable'],
    [{ targetType: 'School' }, 'targetType'],
    [{ status: 'Complete' }, 'status'],
    [{ reportingDate: '2026-02-30' }, 'reportingDate'],
    [{ reportingDate: '25-11-2026' }, 'reportingDate'],
    [{ reportingDate: '9999-12-31' }, 'reportingDate'],
    [{ academicYear: '2026-2028' }, 'academicYear'],
    [{ term: 'Annual' }, 'term'],
    [{ className: '' }, 'className'],
    [{ studentId: 'bad-id' }, 'studentId']
  ];
  cases.forEach(([overrides, field]) => {
    const result = validateGenerateRequest(request(overrides));
    assert.ok(result.fields[field], `${field} should produce a clear field error`);
    assert.equal(result.value, undefined);
  });

  const missing = request();
  delete missing.format;
  assert.ok(validateGenerateRequest(missing).fields.format);
  assert.ok(validateGenerateRequest({ ...request(), extra: true }).fields._form);
});

test('calculates periodic subject totals, weighted grades, and competition ranking', () => {
  const marks = [
    { student: studentId, subject: 'Mathematics', term: 'Term 1', testName: 'CAT 1', marks: 30, totalMarks: 50 },
    { student: studentId, subject: 'Mathematics', term: 'Term 1', testName: 'Quiz 1', marks: 20, totalMarks: 50 },
    { student: studentId, subject: 'Mathematics', term: 'Term 1', testName: 'CAT 2', marks: 90, totalMarks: 100, assessment: { assessmentType: 'Examination' } },
    { student: studentId, subject: 'English', term: 'Term 1', testName: 'Assignment', marks: 9, totalMarks: 10 },
    { student: secondStudentId, subject: 'Mathematics', term: 'Term 1', testName: 'CAT 1', marks: 80, totalMarks: 80 },
    { student: thirdStudentId, subject: 'Science', term: 'Term 1', testName: 'Quiz', marks: null, totalMarks: 100 }
  ];
  const results = applyClassRanking(students.map((student) => (
    calculateStudentResults(student, marks, { gradingScale: settings.gradingScale, includeExaminations: false })
  )));

  assert.equal(results[0].totalMaximumMarks, 110);
  assert.equal(results[0].totalObtainedMarks, 59);
  assert.equal(results[0].percentage, 53.6);
  assert.equal(results[0].grade, 'D');
  assert.equal(results[0].remark, 'Pass');
  assert.equal(results[0].position, 2);
  assert.equal(results[0].classSize, 2);
  assert.deepEqual(results[0].subjects[0], {
    name: 'English', code: '', maximumMarks: 10, obtainedMarks: 9,
    catMaximumMarks: null, catObtainedMarks: null,
    cocaMaximumMarks: null, cocaObtainedMarks: null,
    otherMaximumMarks: 10, otherObtainedMarks: 9,
    percentage: 90, grade: 'A', remark: 'Excellent'
  });
  assert.equal(results[1].percentage, 100);
  assert.equal(results[1].position, 1);
  assert.equal(results[2].percentage, null);
  assert.equal(results[2].position, null);
  assert.equal(results[2].subjects[0].obtainedMarks, null);
  assert.equal(results[2].subjects[0].grade, 'N/A');

  const termly = calculateStudentResults(students[0], marks, {
    gradingScale: settings.gradingScale,
    includeExaminations: true
  });
  assert.equal(termly.totalMaximumMarks, 210);
  assert.equal(termly.totalObtainedMarks, 149);
  assert.equal(termly.percentage, 71);
  assert.equal(termly.grade, 'B');

  const periodicClass = buildReportPayload({
    request: request({ reportType: 'periodic-reports', targetType: 'Class', studentId: '' }),
    settings,
    students,
    marks
  });
  assert.equal(periodicClass.rows[0].totalMaximumMarks, 190);
  assert.ok(periodicClass.notes.some((note) => note.includes('Examination assessments are excluded')));

  const termlyClass = buildReportPayload({
    request: request({ category: 'termly', reportType: 'termly-reports', targetType: 'Class', studentId: '' }),
    settings,
    students,
    marks
  });
  assert.equal(termlyClass.rows[0].totalMaximumMarks, 290);
});

test('uses assessment lookup or test name to identify examinations', () => {
  assert.equal(isExaminationMark({ assessment: { assessmentType: 'Examination' }, testName: 'CAT 1' }), true);
  assert.equal(isExaminationMark({ assessment: { assessmentType: 'CAT' }, testName: 'CAT 1' }), false);
  assert.equal(isExaminationMark({ testName: 'End of Term Examination' }), true);
  assert.equal(isExaminationMark({ testName: 'Final Exam' }), true);
});

test('does not invent zero results for missing or invalid marks', () => {
  const noMarks = calculateStudentResults(students[0], [], { gradingScale: settings.gradingScale });
  assert.deepEqual(noMarks.subjects, []);
  assert.equal(noMarks.totalMaximumMarks, null);
  assert.equal(noMarks.totalObtainedMarks, null);
  assert.equal(noMarks.percentage, null);

  const missing = calculateStudentResults(students[0], [
    { student: studentId, subject: 'Science', marks: undefined, totalMarks: 100 },
    { student: studentId, subject: 'Mathematics', marks: 20, totalMarks: 0 }
  ], { gradingScale: settings.gradingScale });
  assert.equal(missing.subjects.length, 2);
  assert.ok(missing.subjects.every((subject) => subject.obtainedMarks === null && subject.maximumMarks === null));

  const zero = calculateStudentResults(students[0], [
    { student: studentId, subject: 'Science', marks: 0, totalMarks: 100 }
  ], { gradingScale: settings.gradingScale });
  assert.equal(zero.totalObtainedMarks, 0);
  assert.equal(zero.percentage, 0);
  assert.equal(zero.grade, 'F');
});

test('ranks ties using rounded percentages and skips the next occupied position', () => {
  const ranked = applyClassRanking([
    { student: { name: 'Alice' }, percentage: 80.04 },
    { student: { name: 'Bob' }, percentage: 79.96 },
    { student: { name: 'Carol' }, percentage: 70 },
    { student: { name: 'Dan' }, percentage: null }
  ]);
  assert.deepEqual(ranked.map((result) => result.position), [1, 1, 3, null]);
  assert.deepEqual(ranked.map((result) => result.classSize), [3, 3, 3, 0]);
  assert.equal(getGrade(79.9, settings.gradingScale).grade, 'B');
  assert.equal(getGrade(80, settings.gradingScale).grade, 'A');
});

test('derives Aug-Jul academic years, terms, and inclusive-start date ranges', () => {
  assert.equal(getAcademicYear(new Date('2026-08-01T00:00:00.000Z')), '2026-2027');
  assert.equal(getAcademicYear(new Date('2027-07-31T23:59:59.000Z')), '2026-2027');
  assert.equal(getAcademicYear(new Date('2026-07-31T00:00:00.000Z')), '2025-2026');
  assert.equal(getTermForDate(new Date('2026-12-31T00:00:00.000Z')), 'Term 1');
  assert.equal(getTermForDate(new Date('2027-01-01T00:00:00.000Z')), 'Term 2');
  assert.equal(getTermForDate(new Date('2027-04-30T00:00:00.000Z')), 'Term 2');
  assert.equal(getTermForDate(new Date('2027-05-01T00:00:00.000Z')), 'Term 3');

  const termOne = getAcademicDateRange('2026-2027', 'Term 1', 'attendance');
  assert.equal(termOne.start.toISOString(), '2026-08-01T00:00:00.000Z');
  assert.equal(termOne.end.toISOString(), '2027-01-01T00:00:00.000Z');
  const annual = getAcademicDateRange('2026-2027', 'Term 2', 'annual');
  assert.equal(annual.start.toISOString(), '2026-08-01T00:00:00.000Z');
  assert.equal(annual.end.toISOString(), '2027-08-01T00:00:00.000Z');
});

test('deduplicates attendance to the latest student/date record across teachers', () => {
  const records = [
    { _id: '1', student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Absent', markedBy: 'teacher-1', updatedAt: '2026-09-01T08:00:00.000Z' },
    { _id: '2', student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Present', markedBy: 'teacher-2', updatedAt: '2026-09-01T09:00:00.000Z' },
    { _id: '3', student: studentId, date: '2026-09-02T00:00:00.000Z', status: 'Late', markedBy: 'teacher-1', updatedAt: '2026-09-02T09:00:00.000Z' },
    { _id: '4', student: secondStudentId, date: '2026-09-01T00:00:00.000Z', status: 'Present', markedBy: 'teacher-1', updatedAt: '2026-09-01T09:00:00.000Z' }
  ];
  const unique = deduplicateAttendance(records);
  assert.equal(unique.length, 3);
  assert.equal(unique.find((record) => record._id === '2').status, 'Present');
  assert.deepEqual(summarizeAttendance(records), {
    present: 2, absent: 0, late: 1, total: 3, percentage: 66.7
  });
  assert.deepEqual(summarizeAttendance([]), {
    present: 0, absent: 0, late: 0, total: 0, percentage: null
  });
});

test('keeps Dean of Studies attendance authoritative over later teacher records', () => {
  const records = [
    { _id: 'dean', student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Absent', source: 'dean_of_studies', updatedAt: '2026-09-01T08:00:00.000Z' },
    { _id: 'teacher', student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Present', source: 'teacher', updatedAt: '2026-09-01T09:00:00.000Z' }
  ];
  assert.deepEqual(summarizeAttendance(records), {
    present: 0, absent: 1, late: 0, total: 1, percentage: 0
  });
});

test('builds student-periodic payloads with real attendance, notes, and no official external claims', () => {
  const payload = buildReportPayload({
    request: request({ format: 'SMS' }),
    settings,
    students,
    marks: [
      { student: studentId, subject: 'Mathematics', term: 'Term 1', marks: 45, totalMarks: 50 },
      { student: secondStudentId, subject: 'Mathematics', term: 'Term 1', marks: 40, totalMarks: 50 }
    ],
    attendanceRecords: [
      { student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Present' },
      { student: studentId, date: '2026-09-02T00:00:00.000Z', status: 'Absent' }
    ],
    generatedAt: new Date('2026-11-25T12:00:00.000Z')
  });
  assert.equal(payload.kind, 'student-periodic');
  assert.equal(payload.reportTypeLabel, 'Student Periodic Report');
  assert.equal(payload.learner.registrationNumber, 'STU001');
  assert.equal(payload.learner.percentage, 90);
  assert.equal(payload.learner.position, 1);
  assert.equal(payload.learner.classSize, 2);
  assert.deepEqual(payload.learner.attendance, { present: 1, absent: 1, late: 0, total: 2, percentage: 50 });
  assert.equal(payload.classTeacherRemarks, '');
  assert.equal(payload.gradingScale.length, 5);
  assert.ok(payload.notes.includes('Signatures are completed on print.'));
  assert.ok(payload.notes.some((note) => note.includes('filtered by their recorded date')));
  assert.equal(getDeliveryNote('SMS'), 'SMS summary prepared; no SMS gateway is configured, so nothing was sent.');

  const nesa = buildReportPayload({
    request: request({ category: 'nesa', reportType: 'detailed-nesa-report' }),
    settings,
    students,
    marks: []
  });
  assert.match(nesa.templateNote, /Internal NESA summary only/);
  assert.match(nesa.templateNote, /official NESA external templates are not configured/);
  assert.match(nesa.templateNote, /does not claim official certification/);
});

test('uses teacher-approved comments for the selected term on student and class cards', () => {
  const approvedComments = [
    {
      student: studentId,
      academicYear: '2026-2027',
      term: 'Term 1',
      strengths: 'Approved Mathematics strength.',
      improvements: 'Approved improvement.',
      practicalWork: 'Approved practical comment.',
      conduct: 'Approved conduct comment.',
      classTeacherRemarks: 'Approved term-one remarks.',
      revision: 2,
      approvedAt: new Date('2026-11-20T00:00:00.000Z'),
      approvedBy: { _id: userId, name: 'Teacher Name' }
    },
    {
      student: studentId,
      academicYear: '2026-2027',
      term: 'Term 2',
      classTeacherRemarks: 'Wrong term remarks.',
      approvedAt: new Date('2027-04-20T00:00:00.000Z'),
      approvedBy: userId
    }
  ];
  const payload = buildReportPayload({
    request: request(),
    settings: { ...settings, classTeacherRemarks: 'Default remarks.' },
    students,
    approvedComments
  });
  assert.equal(payload.classTeacherRemarks, 'Approved term-one remarks.');
  assert.equal(payload.approvedComment.comments.strengths, 'Approved Mathematics strength.');
  assert.equal(payload.approvedComment.approvedByName, 'Teacher Name');
  assert.equal(payload.approvedComment.revision, 2);

  const classPayload = buildReportPayload({
    request: request({ targetType: 'Class', studentId: '' }),
    settings,
    students,
    approvedComments
  });
  assert.equal(classPayload.cards[0].approvedComment.comments.classTeacherRemarks, 'Approved term-one remarks.');
  assert.equal(classPayload.cards[1].approvedComment, null);

  const annual = buildReportPayload({
    request: request({ category: 'reb', reportType: 'reb-annual-report-card', term: 'Term 3' }),
    settings,
    students,
    approvedComments
  });
  assert.equal(annual.approvedComment.term, 'Term 2');
  assert.equal(annual.classTeacherRemarks, 'Wrong term remarks.');
});

test('builds one periodic report card for every learner in a class', () => {
  const classRequest = request({ targetType: 'Class', studentId: '' });
  const validation = validateGenerateRequest(classRequest);
  assert.equal(validation.error, undefined);

  const payload = buildReportPayload({
    request: classRequest,
    settings,
    students,
    marks: [
      { student: studentId, subject: 'Mathematics', term: 'Term 1', marks: 45, totalMarks: 50 },
      { student: secondStudentId, subject: 'Mathematics', term: 'Term 1', marks: 40, totalMarks: 50 }
    ],
    attendanceRecords: [
      { student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Present' },
      { student: secondStudentId, date: '2026-09-01T00:00:00.000Z', status: 'Absent' }
    ]
  });

  assert.equal(payload.kind, 'class-report-cards');
  assert.equal(payload.targetType, 'Class');
  assert.equal(payload.student, null);
  assert.deepEqual(payload.cards.map((card) => card.student.name), ['Alice', 'Bob', 'Carol']);
  assert.equal(payload.cards[0].learner.percentage, 90);
  assert.equal(payload.cards[0].learner.position, 1);
  assert.equal(payload.cards[1].learner.position, 2);
  assert.equal(payload.cards[2].learner.percentage, null);
  assert.deepEqual(payload.cards[0].learner.attendance, { present: 1, absent: 0, late: 0, total: 1, percentage: 100 });
  assert.deepEqual(payload.cards[1].learner.attendance, { present: 0, absent: 1, late: 0, total: 1, percentage: 0 });
  assert.deepEqual(payload.summary, [
    { label: 'Report cards', value: 3 },
    { label: 'Assessed students', value: 2 }
  ]);
});

test('attendance tables use deduplicated real status records', () => {
  const payload = buildReportPayload({
    request: request({
      category: 'attendance',
      reportType: 'attendance-records',
      targetType: 'Class',
      studentId: ''
    }),
    settings,
    students: students.slice(0, 2),
    attendanceRecords: [
      { student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Absent', updatedAt: '2026-09-01T08:00:00.000Z' },
      { student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Late', updatedAt: '2026-09-01T09:00:00.000Z' },
      { student: secondStudentId, date: '2026-09-01T00:00:00.000Z', status: 'Present' }
    ]
  });
  assert.equal(payload.kind, 'table');
  assert.equal(payload.rows.length, 2);
  assert.equal(payload.rows.find((row) => row.studentId === 'STU001').status, 'Late');
  assert.deepEqual(payload.summary.slice(2, 5), [
    { label: 'Present', value: 1 },
    { label: 'Absent', value: 0 },
    { label: 'Late', value: 1 }
  ]);
});

test('student attendance reports include only the selected learner', () => {
  const payload = buildReportPayload({
    request: request({
      category: 'attendance',
      reportType: 'student-attendance-reports',
      targetType: 'Student'
    }),
    settings,
    students,
    attendanceRecords: [
      { student: studentId, date: '2026-09-01T00:00:00.000Z', status: 'Present' },
      { student: secondStudentId, date: '2026-09-01T00:00:00.000Z', status: 'Absent' },
      { student: secondStudentId, date: '2026-09-02T00:00:00.000Z', status: 'Present' }
    ]
  });

  assert.equal(payload.student.name, 'Alice');
  assert.equal(payload.rows.length, 1);
  assert.equal(payload.rows[0].status, 'Present');
  assert.deepEqual(payload.summary.slice(0, 2), [
    { label: 'Students', value: 1 },
    { label: 'Marked students', value: 1 }
  ]);
});

test('annual proclamation combines all terms and discipline uses incidents plus behavior status', () => {
  const annualMarks = ['Term 1', 'Term 2', 'Term 3'].flatMap((term) => [
    { student: studentId, subject: 'Mathematics', term, marks: 50, totalMarks: 100 },
    { student: secondStudentId, subject: 'Mathematics', term, marks: 40, totalMarks: 100 }
  ]);
  const proclamation = buildReportPayload({
    request: request({
      category: 'annual',
      reportType: 'annual-class-proclamation',
      targetType: 'Class',
      studentId: ''
    }),
    settings,
    students: students.slice(0, 2),
    marks: annualMarks,
    attendanceRecords: []
  });
  assert.equal(proclamation.rows[0].totalObtainedMarks, 150);
  assert.equal(proclamation.rows[0].totalMaximumMarks, 300);
  assert.equal(proclamation.rows[0].position, 1);
  assert.ok(proclamation.notes.some((note) => note.includes('Terms 1-3')));

  const discipline = buildReportPayload({
    request: request({
      category: 'annual',
      reportType: 'annual-class-discipline-marks-report',
      targetType: 'Class',
      studentId: ''
    }),
    settings,
    students: students.slice(0, 2),
    incidents: [
      { student: studentId, severity: 'Minor' },
      { student: studentId, severity: 'Serious' },
      { student: secondStudentId, severity: 'Minor' }
    ],
    conductMarks: [
      { student: studentId, term: 'Term 1', marks: 85, maximumMarks: 100, conductRemark: 'Good conduct' },
      { student: secondStudentId, term: 'Term 1', marks: 95, maximumMarks: 100, conductRemark: 'Excellent' }
    ]
  });
  assert.equal(discipline.rows[0].behaviorStatus, 'Excellent');
  assert.equal(discipline.rows[0].totalIncidents, 2);
  assert.equal(discipline.rows[0].disciplineMarks, 85);
  assert.equal(discipline.rows[1].disciplineMarks, 95);
  assert.ok(discipline.notes.some((note) => note.includes('do not automatically change marks')));
});

test('separates CAT, COCA, and legacy marks and includes recorded conduct on report cards', () => {
  const payload = buildReportPayload({
    request: request(),
    settings,
    students,
    marks: [
      { student: studentId, subject: 'Mathematics', term: 'Term 1', marks: 40, totalMarks: 50, assessment: { assessmentType: 'CAT' } },
      { student: studentId, subject: 'Mathematics', term: 'Term 1', marks: 45, totalMarks: 50, assessment: { assessmentType: 'COCA' } },
      { student: studentId, subject: 'Mathematics', term: 'Term 1', marks: 10, totalMarks: 10, testName: 'Legacy Quiz' },
      { student: secondStudentId, subject: 'Mathematics', term: 'Term 1', marks: 50, totalMarks: 50, assessment: { assessmentType: 'CAT' } }
    ],
    conductMarks: [{
      student: studentId,
      term: 'Term 1',
      academicYear: '2026-2027',
      marks: 80,
      maximumMarks: 100,
      conductRemark: 'Respectful and punctual.',
      teacherRemarks: 'Keep up the good work.',
      adjustments: [{ delta: -5 }]
    }]
  });
  const subject = payload.learner.subjects[0];
  assert.equal(subject.catObtainedMarks, 40);
  assert.equal(subject.catMaximumMarks, 50);
  assert.equal(subject.cocaObtainedMarks, 45);
  assert.equal(subject.otherObtainedMarks, 10);
  assert.equal(payload.learner.totalObtainedMarks, 95);
  assert.equal(payload.learner.totalMaximumMarks, 110);
  assert.deepEqual(payload.learner.conduct, {
    maximumMarks: 100,
    obtainedMarks: 80,
    percentage: 80,
    remark: 'Respectful and punctual.',
    teacherRemarks: 'Keep up the good work.',
    adjustmentCount: 1
  });
});

test('uses the configured class trade level when it differs from the class name', () => {
  const payload = buildReportPayload({
    request: request(),
    settings,
    students,
    trades: [{
      name: 'SOFTWARE DEVELOPMENT',
      department: 'ICT AND MULTIMEDIA',
      levels: ['L4'],
      classes: ['L5 SOD']
    }]
  });

  assert.equal(payload.school.trade, 'SOFTWARE DEVELOPMENT');
  assert.equal(payload.school.sector, 'ICT AND MULTIMEDIA');
  assert.equal(payload.school.rqfLevel, 'Level 4');
});

test('aggregates annual conduct across terms and keeps term cards term-specific', () => {
  const conductMarks = [
    {
      student: studentId,
      term: 'Term 1',
      academicYear: '2026-2027',
      marks: 80,
      maximumMarks: 100,
      conductRemark: 'Term 1 conduct remark.',
      teacherRemarks: 'Term 1 teacher remarks.',
      adjustments: [{ delta: -1 }]
    },
    {
      student: studentId,
      term: 'Term 2',
      academicYear: '2026-2027',
      marks: 90,
      maximumMarks: 120,
      conductRemark: '',
      teacherRemarks: 'Latest teacher remarks.',
      adjustments: [{ delta: -2 }, { delta: 1 }]
    },
    {
      student: studentId,
      term: 'Term 3',
      academicYear: '2026-2027',
      marks: 70,
      maximumMarks: 80,
      conductRemark: 'Latest conduct remark.',
      teacherRemarks: '',
      adjustments: [{ delta: -3 }]
    }
  ];
  const annual = buildReportPayload({
    request: request({ category: 'reb', reportType: 'reb-annual-report-card' }),
    settings,
    students,
    conductMarks
  });
  assert.deepEqual(annual.learner.conduct, {
    maximumMarks: 300,
    obtainedMarks: 240,
    percentage: 80,
    remark: 'Latest conduct remark.',
    teacherRemarks: 'Latest teacher remarks.',
    adjustmentCount: 4
  });
  assert.equal(annual.summary.find((item) => item.label === 'Conduct marks').value, '240 / 300');

  const annualClass = buildReportPayload({
    request: request({
      category: 'rtb',
      reportType: 'rtb-report-card',
      targetType: 'Class',
      studentId: ''
    }),
    settings,
    students: students.slice(0, 2),
    conductMarks
  });
  assert.deepEqual(annualClass.cards[0].learner.conduct, annual.learner.conduct);
  assert.equal(annualClass.cards[1].learner.conduct, null);
  assert.equal(
    annualClass.cards[1].summary.find((item) => item.label === 'Conduct marks').value,
    'N/A'
  );

  const term = buildReportPayload({
    request: request({ category: 'termly', reportType: 'student-termly-report', term: 'Term 2' }),
    settings,
    students,
    conductMarks
  });
  assert.deepEqual(term.learner.conduct, {
    maximumMarks: 120,
    obtainedMarks: 90,
    percentage: 75,
    remark: '',
    teacherRemarks: 'Latest teacher remarks.',
    adjustmentCount: 2
  });
});

test('validates and sorts report settings without overlapping grading ranges', () => {
  const validation = validateSettings(settingsRequest({
    address: 'Kigali, Rwanda',
    email: 'school@example.com',
    logoUrl: 'https://example.com/logo.png',
    classTeacherRemarks: 'Keep up the good work.',
    gradingScale: [...settings.gradingScale].reverse()
  }));
  assert.equal(validation.error, undefined);
  assert.deepEqual(validation.value.gradingScale.map((entry) => entry.grade), ['A', 'B', 'C', 'D', 'F']);

  const uploadedLogo = validateSettings(settingsRequest({ logoUrl: pngDataUrl }));
  assert.equal(uploadedLogo.error, undefined);
  assert.equal(uploadedLogo.value.logoUrl, pngDataUrl);

  const invalidCases = [
    [{ schoolName: '' }, 'schoolName'],
    [{ headteacherName: '' }, 'headteacherName'],
    [{ logoUrl: 'ftp://example.com/logo.png' }, 'logoUrl'],
    [{ logoUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }, 'logoUrl'],
    [{ email: 'not-an-email' }, 'email'],
    [{ motto: 'x'.repeat(301) }, 'motto'],
    [{ gradingScale: settings.gradingScale.slice(0, 2) }, 'gradingScale'],
    [{ gradingScale: [{ min: '0', max: 49.9, grade: 'F', remark: 'Fail' }, ...settings.gradingScale.slice(0, 2)] }, 'gradingScale.0.min'],
    [{ gradingScale: [{ min: 60, max: 50, grade: 'X', remark: 'Invalid' }, ...settings.gradingScale.slice(1)] }, 'gradingScale.0.min'],
    [{ gradingScale: [{ min: 75, max: 85, grade: 'X', remark: 'Overlap' }, ...settings.gradingScale.slice(1)] }, 'gradingScale'],
    [{ unexpected: true }, '_form']
  ];
  invalidCases.forEach(([overrides, field]) => {
    const result = validateSettings(settingsRequest(overrides));
    assert.ok(result.fields[field], `${field} should produce a clear settings error`);
  });
});

test('validates publication body and preserves singleton defaults', () => {
  assert.deepEqual(validatePublishRequest({ published: true }), { value: { published: true } });
  assert.ok(validatePublishRequest({ published: 'yes' }).fields.published);
  assert.ok(validatePublishRequest({ published: true, extra: 1 }).fields.published);
  assert.equal(ReportSettings.DEFAULT_SETTINGS.schoolName, 'Mubuga Technical Secondary School');
  assert.equal(ReportSettings.DEFAULT_SETTINGS.sector, 'ICT AND MULTIMEDIA');
  assert.equal(ReportSettings.DEFAULT_SETTINGS.trade, 'SOFTWARE DEVELOPMENT');
  assert.equal(ReportSettings.DEFAULT_SETTINGS.qualificationTitle, 'TVET CERTIFICATE IV IN SOFTWARE DEVELOPMENT');
  assert.equal(ReportSettings.DEFAULT_SETTINGS.rqfLevel, 'Level 4');
  assert.equal(ReportSettings.DEFAULT_SETTINGS.headteacherName, '');
  assert.deepEqual(ReportSettings.DEFAULT_SETTINGS.gradingScale.map((entry) => entry.grade), ['A', 'B', 'C', 'D', 'F']);
});

test('schemas accept the registry values and blank default signatory fields', async () => {
  const report = new GeneratedReport({
    category: 'periodic',
    reportType: 'student-periodic-report',
    reportTypeLabel: 'Student Periodic Report',
    format: 'PDF',
    publishable: 'No',
    targetType: 'Student',
    status: 'Processing',
    requestedStatus: 'Pending',
    reportingDate: '2026-11-25',
    academicYear: '2026-2027',
    term: 'Term 1',
    className: 'L5 SOD',
    student: studentId,
    generatedBy: userId
  });
  await report.validate();
  const defaults = new ReportSettings({ singletonKey: 'school' });
  await defaults.validate();
  assert.equal(defaults.headteacherName, '');
});

test('list serialization omits payloads, passwords, and unpublished publisher details', () => {
  const serialized = serializeGeneratedReport({
    _id: '507f1f77bcf86cd799439100',
    category: 'periodic',
    reportType: 'student-periodic-report',
    reportTypeLabel: 'Student Periodic Report',
    format: 'PDF',
    publishable: 'Yes',
    targetType: 'Student',
    status: 'Successful',
    requestedStatus: 'Pending',
    reportingDate: '2026-11-25',
    academicYear: '2026-2027',
    term: 'Term 1',
    className: 'L5 SOD',
    student: { _id: studentId, name: 'Alice', studentId: 'STU001', password: 'student-secret' },
    generatedBy: { _id: userId, name: 'Dean', password: 'staff-secret' },
    generatedAt: new Date('2026-11-25T12:00:00.000Z'),
    publishedAt: null,
    publishedBy: userId,
    summary: [],
    payload: { private: 'full-payload' },
    error: '',
    deliveryNote: ''
  });
  assert.equal(serialized.payload, undefined);
  assert.equal(serialized.publishedBy, undefined);
  assert.doesNotMatch(JSON.stringify(serialized), /secret|full-payload/);
  assert.deepEqual(serialized.generatedBy, { _id: userId, name: 'Dean' });
});
