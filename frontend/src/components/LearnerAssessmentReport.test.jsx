import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import LearnerAssessmentReport from './LearnerAssessmentReport';
import api from '../services/api';

jest.mock('../services/api', () => ({ get: jest.fn(), post: jest.fn() }));

const school = {
  name: 'Mubuga Technical Secondary School',
  sector: 'ICT AND MULTIMEDIA',
  trade: 'SOFTWARE DEVELOPMENT',
  qualificationTitle: 'TVET CERTIFICATE IV IN SOFTWARE DEVELOPMENT',
  rqfLevel: 'Level 4',
  headteacherName: 'Mr. Kayitare Jean',
  classTeacherRemarks: 'Keep participating in class.'
};
const options = {
  school,
  classes: [{
    name: 'L5 SOD',
    students: [
      { _id: 'student-1', studentId: 'STU001', name: 'Alice', stream: 'A' },
      { _id: 'student-2', studentId: 'STU002', name: 'Bob', stream: 'A' }
    ]
  }]
};
const makeResult = (percentage) => percentage === null ? null : {
  marks: percentage,
  percentage,
  catPercentage: 40,
  cocaPercentage: 80,
  otherPercentage: 30,
  maximumMarks: 100,
  assessmentCount: 2,
  remark: percentage >= 50 ? 'Pass' : 'Fail'
};
const makeReport = (term = 'Term 1', percentage = 75, studentId = 'student-1') => {
  const student = options.classes[0].students.find((item) => item._id === studentId);
  return {
  generatedAt: '2026-11-25T12:00:00.000Z',
  academicYear: '2026-2027',
  reportType: term === 'Annual' ? 'annual' : 'term',
  term,
  school,
  filters: { className: 'L5 SOD', studentId, term },
  competencySections: [
    'Elective Competencies',
    'Complementary Competencies',
    'Specific Competencies',
    'General Competencies'
  ],
  policy: {
    moduleWeight: 10,
    passingPercentage: 50,
    annualFormula: 'Average of the assessed Term 1, Term 2, and Term 3 module percentages.'
  },
  student: { ...student, class: 'L5 SOD' },
  conduct: (() => {
    const terms = term === 'Annual'
      ? [
        { term: 'Term 1', obtainedMarks: 80, maximumMarks: 100, percentage: 80, remark: 'Good', teacherRemarks: studentId === 'student-2' ? '' : 'Term one remark', adjustmentCount: 0 },
        { term: 'Term 2', obtainedMarks: 90, maximumMarks: 100, percentage: 90, remark: 'Excellent', teacherRemarks: studentId === 'student-2' ? '' : 'Term two remark', adjustmentCount: 1 }
      ]
      : [{
        term,
        obtainedMarks: term === 'Term 2' ? 90 : 80,
        maximumMarks: 100,
        percentage: term === 'Term 2' ? 90 : 80,
        remark: term === 'Term 2' ? 'Excellent' : 'Good',
        teacherRemarks: studentId === 'student-2' ? '' : term === 'Term 2' ? 'Term two remark' : 'Term one remark',
        adjustmentCount: term === 'Term 2' ? 1 : 0
      }];
    const maximumMarks = terms.reduce((total, item) => total + item.maximumMarks, 0);
    const obtainedMarks = terms.reduce((total, item) => total + item.obtainedMarks, 0);
    return {
      terms,
      obtainedMarks,
      maximumMarks,
      percentage: Math.round((obtainedMarks / maximumMarks) * 1000) / 10,
      remark: [...terms].reverse().find((item) => item.remark)?.remark || '',
      teacherRemarks: [...terms].reverse().find((item) => item.teacherRemarks)?.teacherRemarks || '',
      adjustmentCount: terms.reduce((total, item) => total + item.adjustmentCount, 0)
    };
  })(),
  modules: [{
    _id: 'module-1',
    code: 'MAT101',
    name: 'Mathematics',
    section: 'Specific Competencies',
    weight: 10,
    terms: {
      'Term 1': makeResult(percentage),
      'Term 2': makeResult(percentage),
      'Term 3': makeResult(percentage)
    },
    annual: makeResult(percentage),
    selected: makeResult(percentage)
  }],
  summary: {
    totalWeights: percentage === null ? 0 : 10,
    total: percentage,
    maximumMarks: percentage === null ? 0 : 100,
    percentage,
    position: percentage === null ? null : 1,
    classSize: percentage === null ? 0 : options.classes[0].students.length,
    previousPosition: percentage === null ? null : 5,
    previousPercentage: percentage === null ? null : 70,
    positionChange: percentage === null ? null : 4,
    positionChangeStatus: percentage === null ? 'No previous result' : 'Improved',
    status: percentage === null ? 'Not assessed' : 'Pass',
    remark: percentage === null ? 'N/A' : 'Pass',
    assessedModules: percentage === null ? 0 : 1,
    totalModules: 1
  }
  };
};

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockImplementation((url, config) => {
    if (url === '/reports/learner-cards') return Promise.resolve({ data: { history: [] } });
    if (!config?.params) return Promise.resolve({ data: options });
    if (url.endsWith('/learner-reports/class')) {
      return Promise.resolve({
        data: {
          reports: options.classes[0].students.map((student) => (
            makeReport(config.params.term, 75, student._id)
          ))
        }
      });
    }
    return Promise.resolve({ data: makeReport(config.params.term, 75, config.params.studentId) });
  });
  api.post.mockImplementation((url, body) => {
    if (url.endsWith('/approval-requests')) return Promise.resolve({ data: { alreadyApproved: true } });
    return Promise.resolve({
      data: {
        history: {
          _id: `history-${body.report.student._id}`,
          studentName: body.report.student.name,
          studentId: body.report.student.studentId,
          className: body.report.student.class,
          term: body.report.term,
          generatedAt: body.report.generatedAt,
          generatedBy: 'Headmaster'
        }
      }
    });
  });
});

const chooseLearner = async () => {
  await screen.findByRole('option', { name: 'L5 SOD' });
  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'L5 SOD' } });
  fireEvent.change(screen.getByLabelText('Student'), { target: { value: 'student-1' } });
  await screen.findByRole('article', { name: 'Alice Term 1 assessment report' });
};

const readBlobText = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsText(blob);
});

test('shows fixed Term 1, Term 2, Term 3, and Annual cards', async () => {
  render(<LearnerAssessmentReport endpoint="/dean-studies/learner-reports" />);

  expect(await screen.findByRole('button', { name: /Term 1 First term report/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: /Term 2 Second term report/ })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: /Term 3 Third term report/ })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: /Annual Terms 1–3 summary/ })).toHaveAttribute('aria-pressed', 'false');
});

test('loads learner report options and structure tools in the Dean of Discipline portal', async () => {
  render(<LearnerAssessmentReport endpoint="/dean-discipline/learner-reports" />);

  expect(await screen.findByRole('option', { name: 'L5 SOD' })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/dean-discipline/learner-reports');
  expect(screen.getByText('Report card structure')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Download template/ })).toBeInTheDocument();
});

test('generates the selected learner report and switches to Annual from its card', async () => {
  render(<LearnerAssessmentReport endpoint="/dean-studies/learner-reports" />);
  await chooseLearner();

  expect(api.get).toHaveBeenLastCalledWith('/dean-studies/learner-reports', expect.objectContaining({
    params: { className: 'L5 SOD', studentId: 'student-1', term: 'Term 1' }
  }));
  expect(screen.getByText('Specific Competencies')).toBeInTheDocument();
  expect(screen.getByText('Mathematics')).toBeInTheDocument();
  expect(screen.getAllByText('75.0%').length).toBeGreaterThan(0);
  expect(screen.getByText('Previous term position')).toBeInTheDocument();
  expect(screen.getByText('4 places improved')).toBeInTheDocument();
  expect(screen.getByText('Improved')).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'CAT %' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'COCA %' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Other / legacy %' })).toBeInTheDocument();
  const moduleTable = screen.getByRole('table');
  expect(within(moduleTable).getByText('40.0%')).toBeInTheDocument();
  expect(within(moduleTable).getByText('80.0%')).toBeInTheDocument();
  expect(within(moduleTable).getByText('30.0%')).toBeInTheDocument();
  const termConduct = screen.getByRole('region', { name: 'Conduct assessment' });
  expect(within(termConduct).getByText('80.0 / 100.0')).toBeInTheDocument();
  expect(within(termConduct).getByText('Good')).toBeInTheDocument();
  expect(screen.getByText('Term one remark')).toBeInTheDocument();
  expect(screen.getByText("Class Teacher's Name")).toBeInTheDocument();
  expect(screen.getByText("Headteacher's Name :")).toBeInTheDocument();
  expect(screen.getByText('Mr. Kayitare Jean')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Annual Terms 1–3 summary/ }));

  await waitFor(() => expect(api.get).toHaveBeenLastCalledWith('/dean-studies/learner-reports', expect.objectContaining({
    params: { className: 'L5 SOD', studentId: 'student-1', term: 'Annual' }
  })));
  expect(screen.getByRole('button', { name: /Annual Terms 1–3 summary/ })).toHaveAttribute('aria-pressed', 'true');
  await screen.findByRole('article', { name: 'Alice Annual assessment report' });
  expect(screen.queryByRole('article', { name: 'Alice Term 1 assessment report' })).not.toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'CAT %' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'COCA %' })).toBeInTheDocument();
  const annualConduct = screen.getByRole('region', { name: 'Conduct assessment' });
  expect(within(annualConduct).getByText('170.0 / 200.0')).toBeInTheDocument();
  expect(within(annualConduct).getByText('85.0%')).toBeInTheDocument();
  expect(within(annualConduct).getByText('Term 1')).toBeInTheDocument();
  expect(within(annualConduct).getByText('Term 2')).toBeInTheDocument();
  expect(screen.getByText('Term two remark')).toBeInTheDocument();
});

test('updates saved report-card history without reloading it after generation', async () => {
  render(<LearnerAssessmentReport endpoint="/headmaster/learner-reports" />);
  await chooseLearner();
  await screen.findByText('Report card saved to history.');

  expect(api.get.mock.calls.filter(([url]) => url === '/reports/learner-cards')).toHaveLength(1);
  expect(screen.getByText('Generated by Headmaster')).toBeInTheDocument();
});

test('filters report-card history by class and searches learners within that class', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/reports/learner-cards') {
      return Promise.resolve({ data: { history: [
        { _id: 'history-1', studentName: 'Alice Smith', studentId: 'STU001', className: 'L5 SOD', term: 'Term 1', generatedAt: '2026-11-25T12:00:00.000Z' },
        { _id: 'history-2', studentName: 'Bob Jones', studentId: 'STU002', className: 'L5 SOD', term: 'Term 2', generatedAt: '2026-11-25T12:00:00.000Z' },
        { _id: 'history-3', studentName: 'Alice Smith', studentId: 'STU003', className: 'L5 SODB', term: 'Term 1', generatedAt: '2026-11-25T12:00:00.000Z' }
      ] } });
    }
    return Promise.resolve({ data: options });
  });
  render(<LearnerAssessmentReport endpoint="/headmaster/learner-reports" />);

  expect(await screen.findAllByRole('article')).toHaveLength(3);
  fireEvent.change(screen.getByLabelText('Filter report card history by class'), { target: { value: 'L5 SOD' } });
  expect(screen.getAllByRole('article')).toHaveLength(2);

  fireEvent.change(screen.getByLabelText('Search report card history'), { target: { value: 'stu001' } });

  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('STU001 · L5 SOD')).toBeInTheDocument();
  expect(screen.queryByText('STU002 · L5 SOD')).not.toBeInTheDocument();
  expect(screen.queryByText('STU003 · L5 SODB')).not.toBeInTheDocument();
});

test('renders unassessed modules as N/A without inventing zero marks', async () => {
  api.get.mockImplementation((url, config) => {
    if (!config?.params) return Promise.resolve({ data: options });
    return Promise.resolve({ data: makeReport(config.params.term, null, config.params.studentId) });
  });
  render(<LearnerAssessmentReport endpoint="/headmaster/learner-reports" />);
  await chooseLearner();

  expect(screen.getAllByText('N/A').length).toBeGreaterThan(0);
  expect(screen.queryByText('N/A%')).not.toBeInTheDocument();
  expect(screen.queryByText('0.0')).not.toBeInTheDocument();
  expect(screen.getByText(/0 of 1 modules assessed/)).toBeInTheDocument();
});

test('switches between whole-class and one-student reports in the headmaster portal', async () => {
  render(<LearnerAssessmentReport endpoint="/headmaster/learner-reports" />);
  await screen.findByRole('option', { name: 'L5 SOD' });
  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'L5 SOD' } });

  expect(screen.getByRole('radio', { name: 'One student' })).toBeChecked();
  expect(screen.getByRole('button', { name: 'Generate report' })).toBeDisabled();

  fireEvent.click(screen.getByRole('radio', { name: 'Whole class' }));

  expect(screen.getByRole('radio', { name: 'Whole class' })).toBeChecked();
  expect(screen.getByLabelText('Student')).toBeDisabled();
  expect(screen.getByLabelText('Student')).toHaveDisplayValue('All learners in this class');
  expect(screen.getByText('2 learners will receive a report card.')).toBeInTheDocument();
  expect(api.get.mock.calls.filter(([, config]) => config?.params)).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Generate report' })).toBeEnabled();

  fireEvent.click(screen.getByRole('button', { name: 'Generate report' }));

  expect(await screen.findByRole('article', { name: 'Alice Term 1 assessment report' })).toBeInTheDocument();
  expect(await screen.findByRole('article', { name: 'Bob Term 1 assessment report' })).toBeInTheDocument();
  const aliceCard = screen.getByRole('article', { name: 'Alice Term 1 assessment report' });
  const bobCard = screen.getByRole('article', { name: 'Bob Term 1 assessment report' });
  expect(within(aliceCard).getByRole('columnheader', { name: 'CAT %' })).toBeInTheDocument();
  expect(within(aliceCard).getByRole('columnheader', { name: 'COCA %' })).toBeInTheDocument();
  expect(within(aliceCard).getByRole('region', { name: 'Conduct assessment' })).toHaveTextContent('80.0 / 100.0');
  expect(within(aliceCard).getByText('Term one remark')).toBeInTheDocument();
  expect(within(bobCard).getByText('Keep participating in class.')).toBeInTheDocument();
  expect(within(bobCard).getByText("Headteacher's Name :")).toBeInTheDocument();
  const classReportRequests = api.get.mock.calls.filter(([url]) => url === '/headmaster/learner-reports/class');
  expect(classReportRequests).toHaveLength(1);
  expect(classReportRequests[0][1].params).toEqual({ className: 'L5 SOD', term: 'Term 1' });
  expect(screen.getByRole('button', { name: 'Print / Save PDF' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
  const print = jest.spyOn(window, 'print').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: 'Print / Save PDF' }));
  expect(print).toHaveBeenCalledTimes(1);
  expect(document.body).toHaveClass('learner-report-printing');
  fireEvent(window, new Event('afterprint'));
  expect(document.body).not.toHaveClass('learner-report-printing');
  print.mockRestore();

  fireEvent.click(screen.getByRole('radio', { name: 'One student' }));

  expect(screen.queryByRole('article', { name: 'Alice Term 1 assessment report' })).not.toBeInTheDocument();
  expect(screen.queryByRole('article', { name: 'Bob Term 1 assessment report' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Student')).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Generate report' })).toBeDisabled();

  fireEvent.change(screen.getByLabelText('Student'), { target: { value: 'student-2' } });

  expect(await screen.findByRole('article', { name: 'Bob Term 1 assessment report' })).toBeInTheDocument();
  expect(api.get).toHaveBeenLastCalledWith('/headmaster/learner-reports', expect.objectContaining({
    params: { className: 'L5 SOD', studentId: 'student-2', term: 'Term 1' }
  }));
  expect(screen.getByRole('button', { name: 'Download CSV' })).toBeEnabled();

  fireEvent.click(screen.getByRole('radio', { name: 'Whole class' }));

  expect(screen.getByLabelText('Student')).toHaveDisplayValue('All learners in this class');
  expect(screen.queryByRole('article', { name: 'Alice Term 1 assessment report' })).not.toBeInTheDocument();
  expect(screen.queryByRole('article', { name: 'Bob Term 1 assessment report' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Generate report' }));
  expect(await screen.findByRole('article', { name: 'Alice Term 1 assessment report' })).toBeInTheDocument();
  expect(await screen.findByRole('article', { name: 'Bob Term 1 assessment report' })).toBeInTheDocument();
});

test('renders approved comments and includes them in the learner CSV', async () => {
  const approvedComments = {
    strengths: 'Approved strength.',
    improvements: 'Approved improvement.',
    practicalWork: 'Approved practical comment.',
    conduct: 'Approved conduct comment.',
    classTeacherRemarks: 'Approved class-teacher summary.'
  };
  api.get.mockImplementation((url, config) => {
    if (!config?.params) return Promise.resolve({ data: options });
    return Promise.resolve({ data: {
      ...makeReport(config.params.term, 75, config.params.studentId),
      classTeacherRemarks: approvedComments.classTeacherRemarks,
      approvedComments,
      approvedComment: { term: config.params.term, revision: 1 }
    } });
  });
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const blobs = [];
  URL.createObjectURL = jest.fn((blob) => { blobs.push(blob); return 'blob:approved-comments'; });
  URL.revokeObjectURL = jest.fn();
  const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  try {
    render(<LearnerAssessmentReport endpoint="/headmaster/learner-reports" />);
    await chooseLearner();
    const comments = screen.getByRole('region', { name: 'Teacher-approved comments' });
    expect(within(comments).getByText('Approved strength.')).toBeInTheDocument();
    expect(within(comments).getByText('Approved practical comment.')).toBeInTheDocument();
    expect(screen.getByText('Approved class-teacher summary.')).toBeInTheDocument();
    expect(screen.queryByText('Term one remark')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    const csv = await readBlobText(blobs[0]);
    expect(csv).toContain('"Strengths","Approved strength."');
    expect(csv).toContain('"Practical work","Approved practical comment."');
    expect(csv).toContain('"Class teacher\'s remarks","Approved class-teacher summary."');
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    clickSpy.mockRestore();
  }
});

test('includes category marks, conduct, and remarks in student and class CSV downloads', async () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const blobs = [];
  URL.createObjectURL = jest.fn((blob) => { blobs.push(blob); return 'blob:learner-report'; });
  URL.revokeObjectURL = jest.fn();
  const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  try {
    render(<LearnerAssessmentReport endpoint="/headmaster/learner-reports" />);
    await chooseLearner();
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    const studentCsv = await readBlobText(blobs[0]);
    expect(studentCsv).toContain('"CAT %","COCA %","Other / legacy %"');
    expect(studentCsv).toMatch(/"75\.0%","N\/A","N\/A","N\/A","N\/A","40\.0%","80\.0%","30\.0%"/);
    expect(studentCsv).toContain('"Conduct obtained marks","80.0"');
    expect(studentCsv).toContain('"Conduct remark","Good"');
    expect(studentCsv).toContain('"Conduct mark adjustments","0"');
    expect(studentCsv).toContain('"Class teacher\'s remarks","Term one remark"');
    expect(studentCsv).toContain('"Headteacher\'s name","Mr. Kayitare Jean"');

    fireEvent.click(screen.getByRole('radio', { name: 'Whole class' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate report' }));
    await screen.findByRole('article', { name: 'Bob Term 1 assessment report' });
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    const classCsv = await readBlobText(blobs[1]);
    expect(classCsv).toContain('"Student","Alice"');
    expect(classCsv).toContain('"Student","Bob"');
    expect(classCsv).toContain('"Class teacher\'s remarks","Keep participating in class."');
    expect(classCsv).toContain('"Conduct percentage","80.0%"');
    expect(clickSpy).toHaveBeenCalledTimes(2);
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    clickSpy.mockRestore();
  }
});
