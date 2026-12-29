import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ReportsModule from './ReportsModule';
import api from '../services/api';

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  patch: jest.fn()
}));

const settings = {
  schoolName: 'Mubuga Technical Secondary School',
  address: 'Kigali, Rwanda',
  phone: '+250 700 000 000',
  email: 'info@mubuga.edu',
  motto: 'Skills for life',
  logoUrl: '',
  headteacherName: 'Mr. Kayitare Jean',
  classTeacherRemarks: 'Keep participating in class.',
  excelFormat: {
    title: 'School Report',
    headerColor: '#1d4ed8',
    headerTextColor: '#ffffff',
    fontSize: 11,
    includeSchoolName: true,
    includeReportDetails: true
  },
  gradingScale: [
    { min: 80, max: 100, grade: 'A', remark: 'Excellent' },
    { min: 70, max: 79.9, grade: 'B', remark: 'Very good' },
    { min: 60, max: 69.9, grade: 'C', remark: 'Good' },
    { min: 50, max: 59.9, grade: 'D', remark: 'Pass' },
    { min: 0, max: 49.9, grade: 'F', remark: 'Fail' }
  ]
};

const options = {
  categories: [
    {
      value: 'attendance',
      label: 'Attendance',
      reports: [
        { value: 'student-attendance-reports', label: 'Student Attendance Reports', targetTypes: ['Student'] },
        { value: 'attendance-records', label: 'Attendance Records', targetTypes: ['Class'] },
        { value: 'attendance-overview', label: 'Attendance Overview', targetTypes: ['School', 'Class'] }
      ]
    },
    {
      value: 'periodic',
      label: 'Periodic',
      reports: [
        { value: 'periodic-reports', label: 'Periodic Reports', targetTypes: ['Class'] },
        { value: 'student-periodic-report', label: 'Student Periodic Report', targetTypes: ['Student', 'Class'] }
      ]
    }
  ],
  formats: ['PDF', 'Excel', 'SMS', 'JSON'],
  publishableOptions: ['Yes', 'No'],
  targetTypes: ['Student', 'Class', 'School'],
  statuses: ['Pending', 'Processing', 'Successful', 'Failed'],
  terms: ['Term 1', 'Term 2', 'Term 3'],
  academicYears: ['2026-2027', '2025-2026'],
  classes: [{
    name: 'L5 SODA',
    students: [
      { id: 'student-1', displayId: 'STU001', name: 'Alice', stream: 'A' },
      { id: 'student-2', displayId: 'STU002', name: 'Bob', stream: 'A' }
    ]
  }],
  settings,
  permissions: { canPublish: true, canManageSettings: true, canManageExcelFormat: true }
};

const history = {
  stats: { generated: 1, successful: 1, processing: 0, failed: 0 },
  generated: [{
    _id: 'report-1',
    category: 'periodic',
    reportType: 'student-periodic-report',
    reportTypeLabel: 'Student Periodic Report',
    format: 'PDF',
    publishable: 'Yes',
    targetType: 'Student',
    status: 'Successful',
    requestedStatus: 'Pending',
    reportingDate: '2026-11-26',
    academicYear: '2026-2027',
    term: 'Term 1',
    className: 'L5 SODA',
    student: { _id: 'student-1', name: 'Alice', studentId: 'STU001' },
    generatedBy: { _id: 'user-1', name: 'Headteacher' },
    generatedAt: '2026-11-26T08:00:00.000Z',
    publishedAt: null,
    summary: {},
    deliveryNote: ''
  }],
  published: []
};

const payload = {
  kind: 'student-periodic',
  title: 'Student Periodic Report',
  category: 'periodic',
  reportType: 'student-periodic',
  reportTypeLabel: 'Student Periodic Report',
  generatedAt: '2026-11-26T08:00:00.000Z',
  reportingDate: '2026-11-26',
  academicYear: '2026-2027',
  term: 'Term 1',
  targetType: 'Student',
  className: 'L5 SODA',
  student: { name: 'Alice', studentId: 'STU001' },
  school: { ...settings, sector: 'ICT AND MULTIMEDIA' },
  gradingScale: settings.gradingScale,
  classTeacherRemarks: settings.classTeacherRemarks,
  columns: [],
  rows: [],
  summary: [],
  notes: [],
  learner: {
    name: 'Alice',
    registrationNumber: 'STU001',
    class: 'L5 SODA',
    stream: 'A',
    subjects: [{
      name: 'Blockchain', code: 'CCMBF501', maximumMarks: 100, obtainedMarks: 73.2, percentage: 73.2, grade: 'B', remark: 'Very good',
      catMaximumMarks: 20, catObtainedMarks: 16,
      cocaMaximumMarks: 30, cocaObtainedMarks: 25.2,
      otherMaximumMarks: 50, otherObtainedMarks: 32
    }],
    totalMaximumMarks: 100,
    totalObtainedMarks: 73.2,
    percentage: 73.2,
    grade: 'B',
    remark: 'Very good',
    position: 1,
    classSize: 1,
    attendance: { present: 10, absent: 0, late: 0, total: 10, percentage: 100 },
    behaviorStatus: 'Excellent',
    conduct: {
      obtainedMarks: 85,
      maximumMarks: 100,
      percentage: 85,
      remark: 'Respectful and punctual.',
      teacherRemarks: 'Keep up the good work.',
      adjustmentCount: 1
    }
  }
};

const classCardsPayload = {
  ...payload,
  kind: 'class-report-cards',
  title: 'Student Periodic Report - L5 SODA',
  targetType: 'Class',
  student: null,
  learner: null,
  summary: [
    { label: 'Report cards', value: 2 },
    { label: 'Assessed students', value: 2 }
  ],
  cards: [
    {
      student: { _id: 'student-1', name: 'Alice', studentId: 'STU001', class: 'L5 SODA', stream: 'A' },
      learner: { ...payload.learner, name: 'Alice', registrationNumber: 'STU001' }
    },
    {
      student: { _id: 'student-2', name: 'Bob', studentId: 'STU002', class: 'L5 SODA', stream: 'A' },
      learner: {
        ...payload.learner,
        name: 'Bob',
        registrationNumber: 'STU002',
        percentage: 80,
        position: 2,
        conduct: { ...payload.learner.conduct, teacherRemarks: '' }
      }
    }
  ]
};

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.resolve({ data: history });
    if (url === '/reports/report-1') return Promise.resolve({ data: { record: history.generated[0], payload } });
    return Promise.resolve({ data: {} });
  });
  api.post.mockImplementation((url, request) => Promise.resolve({
    data: { record: { ...history.generated[0], format: request.format }, payload }
  }));
  api.patch.mockImplementation((url, request) => Promise.resolve({
    data: { record: { ...history.generated[0], publishedAt: request.published ? '2026-11-26T09:00:00.000Z' : null } }
  }));
  api.put.mockResolvedValue({ data: { settings } });
});

const openGenerator = async () => {
  await screen.findByRole('button', { name: 'Generate Report' });
  fireEvent.click(screen.getByRole('button', { name: 'Generate Report' }));
};

test('shows dashboard statistics and Generated, Approved, and Settings tabs', async () => {
  render(<ReportsModule />);

  expect(await screen.findByText('Generated', { selector: 'small' })).toBeInTheDocument();
  expect(screen.getByText('Successful', { selector: 'small' })).toBeInTheDocument();
  expect(screen.getByText('Processing', { selector: 'small' })).toBeInTheDocument();
  expect(screen.getByText('Failed', { selector: 'small' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: /Generated/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: /Approved/ })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Settings' })).toBeInTheDocument();
  expect(screen.getByText('Student Periodic Report')).toBeInTheDocument();
});

test('renders all eleven generator fields and dynamic output types', async () => {
  render(<ReportsModule />);
  await openGenerator();

  ['Report', 'Format', 'Headmaster approval', 'Output Type', 'Target Type', 'Status', 'Date', 'Academic Year', 'Term', 'Class', 'Student'].forEach((label) => {
    expect(screen.getByLabelText(label)).toBeInTheDocument();
  });
  expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Report'), { target: { value: 'periodic' } });
  expect(screen.getByRole('option', { name: 'Student Periodic Report' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Output Type'), { target: { value: 'student-periodic-report' } });
  expect(screen.getByRole('radio', { name: 'Whole class report cards' })).toBeChecked();
});

test('shows export format purposes when generating learner reports', async () => {
  render(<ReportsModule />);
  await openGenerator();

  fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'PDF' } });
  expect(screen.getByText('Portable Document Format - print or share student report cards.')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'Excel' } });
  expect(screen.getByText('Spreadsheet - view, calculate, edit and analyze marks.')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'SMS' } });
  expect(screen.getByText('Short Message Service - send student results or summaries to parents by phone.')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'JSON' } });
  expect(screen.getByText('JavaScript Object Notation - exchange student results with web applications, mobile apps and APIs.')).toBeInTheDocument();
});

test('switches report cards between the whole class and one student', async () => {
  render(<ReportsModule />);
  await openGenerator();
  fireEvent.change(screen.getByLabelText('Report'), { target: { value: 'periodic' } });

  const wholeClass = screen.getByRole('radio', { name: 'Whole class report cards' });
  const oneStudent = screen.getByRole('radio', { name: 'One student report card' });
  expect(wholeClass).toBeChecked();
  expect(screen.getByLabelText('Output Type')).toHaveValue('student-periodic-report');
  expect(screen.getByLabelText('Student')).toBeDisabled();

  fireEvent.click(oneStudent);
  expect(oneStudent).toBeChecked();
  expect(screen.getByLabelText('Output Type')).toHaveValue('student-periodic-report');
  expect(screen.getByLabelText('Student')).toBeDisabled();

  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'L5 SODA' } });
  expect(screen.getByLabelText('Student')).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Student'), { target: { value: 'student-1' } });
  fireEvent.click(wholeClass);
  expect(wholeClass).toBeChecked();
  expect(screen.getByLabelText('Student')).toBeDisabled();
  expect(screen.getByLabelText('Student')).toHaveValue('');
  expect(screen.getByText(/Whole class generates one report card for every learner/)).toBeInTheDocument();
});

test('previews a separate report card for every learner in a class', async () => {
  const classRecord = { ...history.generated[0], targetType: 'Class', student: null };
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.resolve({ data: { ...history, generated: [classRecord] } });
    if (url === '/reports/report-1') return Promise.resolve({ data: { record: classRecord, payload: classCardsPayload } });
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('button', { name: 'View' }));

  expect(await screen.findAllByRole('heading', { name: 'Student Periodic Report - L5 SODA' })).toHaveLength(2);
  expect(screen.getByText('Alice')).toBeInTheDocument();
  expect(screen.getByText('Bob')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Print / Save PDF' })).toBeInTheDocument();
});

test('renders teacher-approved comments and prioritizes approved class-teacher remarks', async () => {
  const approvedPayload = {
    ...payload,
    classTeacherRemarks: 'Approved summary for the report card.',
    approvedComment: {
      term: 'Term 1',
      revision: 3,
      comments: {
        strengths: 'Approved strength.',
        improvements: 'Approved improvement.',
        practicalWork: 'Approved practical comment.',
        conduct: 'Approved conduct comment.',
        classTeacherRemarks: 'Approved summary for the report card.'
      }
    }
  };
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.resolve({ data: history });
    if (url === '/reports/report-1') return Promise.resolve({ data: { record: history.generated[0], payload: approvedPayload } });
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('button', { name: 'View' }));

  const comments = await screen.findByRole('region', { name: 'Teacher-approved comments' });
  expect(within(comments).getByText('Approved strength.')).toBeInTheDocument();
  expect(within(comments).getByText('Approved practical comment.')).toBeInTheDocument();
  expect(screen.getByText('Approved summary for the report card.')).toBeInTheDocument();
  expect(screen.queryByText('Keep up the good work.')).not.toBeInTheDocument();
});

test('renders assessment categories, conduct, individual remarks, and signatory details on class cards', async () => {
  const classRecord = { ...history.generated[0], targetType: 'Class', student: null };
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.resolve({ data: { ...history, generated: [classRecord] } });
    if (url === '/reports/report-1') return Promise.resolve({ data: { record: classRecord, payload: classCardsPayload } });
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('button', { name: 'View' }));

  const aliceCard = await screen.findByRole('article', { name: 'Student Periodic Report - L5 SODA - Alice' });
  const bobCard = screen.getByRole('article', { name: 'Student Periodic Report - L5 SODA - Bob' });
  expect(within(aliceCard).getByRole('columnheader', { name: /CAT/ })).toBeInTheDocument();
  expect(within(aliceCard).getByRole('columnheader', { name: /COCA/ })).toBeInTheDocument();
  expect(within(aliceCard).getByRole('columnheader', { name: /Other \/ legacy/ })).toBeInTheDocument();
  const moduleRow = within(aliceCard).getByRole('row', { name: /Blockchain/ });
  expect(within(moduleRow).getByText('16.0 / 20.0')).toBeInTheDocument();
  expect(within(moduleRow).getByText('25.2 / 30.0')).toBeInTheDocument();
  expect(within(moduleRow).getByText('32.0 / 50.0')).toBeInTheDocument();
  expect(within(aliceCard).getAllByText('73.2 / 100.0')).toHaveLength(2);
  expect(within(aliceCard).getByText('Overall grade')).toBeInTheDocument();
  expect(within(aliceCard).getByText('Overall remark')).toBeInTheDocument();

  const conduct = within(aliceCard).getByRole('region', { name: 'Conduct assessment' });
  expect(within(conduct).getByText('85.0 / 100.0')).toBeInTheDocument();
  expect(within(conduct).getByText('85.0%')).toBeInTheDocument();
  expect(within(conduct).getByText('Respectful and punctual.')).toBeInTheDocument();
  expect(within(conduct).getByText('1')).toBeInTheDocument();
  expect(within(aliceCard).getByText('Keep up the good work.')).toBeInTheDocument();
  expect(within(bobCard).getByText('Keep participating in class.')).toBeInTheDocument();
  expect(within(bobCard).queryByText('Keep up the good work.')).not.toBeInTheDocument();
  expect(within(aliceCard).getByText("Class Teacher's Name")).toBeInTheDocument();
  expect(within(aliceCard).getByText("Class Teacher's Signature")).toBeInTheDocument();
  expect(within(aliceCard).getByText("Headteacher's Name")).toBeInTheDocument();
  expect(within(aliceCard).getByText('Mr. Kayitare Jean')).toBeInTheDocument();
  expect(within(aliceCard).getByText("Headteacher's Signature")).toBeInTheDocument();
});

test('validates every required field and focuses the first invalid control', async () => {
  render(<ReportsModule />);
  await openGenerator();
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

  expect(api.post).not.toHaveBeenCalled();
  expect(screen.getByText('Select a report category.')).toBeInTheDocument();
  expect(screen.getByText('Select a format.')).toBeInTheDocument();
  expect(screen.getByText('Choose whether headmaster approval is required.')).toBeInTheDocument();
  expect(screen.getByText('Select an output type.')).toBeInTheDocument();
  expect(screen.getByText('Select a target type.')).toBeInTheDocument();
  expect(screen.getByText('Select a status.')).toBeInTheDocument();
  expect(screen.getByText('Select a reporting date.')).toBeInTheDocument();
  expect(screen.getByText('Select an academic year.')).toBeInTheDocument();
  expect(screen.getByText('Select a term.')).toBeInTheDocument();
  expect(screen.getByLabelText('Report')).toHaveFocus();
});

test('applies filters and renders the complete Student Periodic Report structure', async () => {
  render(<ReportsModule />);
  await openGenerator();
  fireEvent.change(screen.getByLabelText('Report'), { target: { value: 'periodic' } });
  fireEvent.click(screen.getByRole('radio', { name: 'One student report card' }));
  fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'JSON' } });
  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'L5 SODA' } });
  fireEvent.change(screen.getByLabelText('Student'), { target: { value: 'student-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/reports/generate', expect.objectContaining({
    category: 'periodic',
    reportType: 'student-periodic-report',
    format: 'JSON',
    targetType: 'Student',
    className: 'L5 SODA',
    studentId: 'student-1',
    academicYear: '2026-2027',
    term: 'Term 1'
  })));
  expect(await screen.findByRole('heading', { name: 'Student Periodic Report' })).toBeInTheDocument();
  expect(api.get.mock.calls.filter(([url]) => url === '/reports')).toHaveLength(1);
  expect(screen.getByText('Registration Number')).toBeInTheDocument();
  expect(screen.getByText('Maximum Marks')).toBeInTheDocument();
  expect(screen.getByText('Obtained Marks')).toBeInTheDocument();
  expect(screen.getByText('Grading Scale')).toBeInTheDocument();
  expect(screen.getByText("Class Teacher's Remarks")).toBeInTheDocument();
  expect(screen.getByText("Parent's Signature")).toBeInTheDocument();
  expect(screen.getByText("Headteacher's Signature")).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Download JSON' })).toBeInTheDocument();
});

test('keeps missing periodic results as N/A without invalid percentages', async () => {
  const missingPayload = {
    ...payload,
    learner: {
      ...payload.learner,
      subjects: [{ name: 'Unassessed Module', code: '', maximumMarks: null, obtainedMarks: null, percentage: null, grade: 'N/A', remark: 'No result recorded' }],
      totalMaximumMarks: null,
      totalObtainedMarks: null,
      percentage: null,
      position: null,
      attendance: { ...payload.learner.attendance, percentage: null },
      conduct: null
    }
  };
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.resolve({ data: history });
    if (url === '/reports/report-1') return Promise.resolve({ data: { record: history.generated[0], payload: missingPayload } });
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('button', { name: 'View' }));
  await screen.findByRole('heading', { name: 'Student Periodic Report' });

  expect(screen.getAllByText('N/A').length).toBeGreaterThan(0);
  expect(screen.queryByText('0.0')).not.toBeInTheDocument();
  expect(screen.queryByText('N/A%')).not.toBeInTheDocument();
  const conduct = screen.getByRole('region', { name: 'Conduct assessment' });
  expect(within(conduct).getAllByText('N/A')).toHaveLength(4);
});

test('reset clears filters and cancel returns to the dashboard', async () => {
  render(<ReportsModule />);
  await openGenerator();
  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'L5 SODA' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expect(screen.getByLabelText('Report')).toHaveValue('');
  expect(screen.getByLabelText('Class')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('heading', { name: 'Generate Report' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Learner Reports' })).toBeInTheDocument();
});

test('saves report configuration from the Settings tab', async () => {
  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Settings' }));
  fireEvent.change(screen.getByLabelText('School name'), { target: { value: 'Mubuga Technical Secondary School' } });
  fireEvent.change(screen.getByLabelText('Headteacher name'), { target: { value: 'Mr. Kayitare Jean' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));

  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/reports/settings', expect.objectContaining({
    schoolName: 'Mubuga Technical Secondary School',
    headteacherName: 'Mr. Kayitare Jean',
    gradingScale: settings.gradingScale
  })));
  expect(await screen.findByText('Report settings saved.')).toBeInTheDocument();
});

test('saves the school logo without requiring report configuration fields', async () => {
  const logoUrl = 'https://example.com/school-logo.png';
  const blankSettings = { ...settings, headteacherName: '' };
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: { ...options, settings: blankSettings } });
    if (url === '/reports') return Promise.resolve({ data: history });
    return Promise.resolve({ data: {} });
  });
  api.patch.mockResolvedValue({ data: { settings: { ...blankSettings, logoUrl } } });

  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Settings' }));
  fireEvent.change(screen.getByLabelText(/Logo URL/), { target: { value: logoUrl } });
  fireEvent.click(screen.getByRole('button', { name: 'Save logo' }));

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/reports/branding', { logoUrl }));
  expect(await screen.findByRole('status')).toHaveTextContent('School logo saved.');
  expect(api.put).not.toHaveBeenCalled();
});

test('hides approval actions for reports marked No', async () => {
  const privateRecord = { ...history.generated[0], publishable: 'No' };
  const privateHistory = { ...history, generated: [privateRecord] };
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.resolve({ data: privateHistory });
    if (url === '/reports/report-1') return Promise.resolve({ data: { record: privateRecord, payload } });
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);
  await screen.findByText('Student Periodic Report');
  expect(screen.queryByRole('button', { name: 'Approve & publish' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'View' }));
  await screen.findByRole('heading', { name: 'Student Periodic Report' });
  expect(screen.queryByRole('button', { name: 'Approve & publish' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Withdraw approval' })).not.toBeInTheDocument();
});

test('shows a useful failure state instead of a blank report preview', async () => {
  const failedRecord = { ...history.generated[0], status: 'Failed', error: 'The selected class could not be loaded.' };
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.resolve({ data: { ...history, generated: [failedRecord] } });
    if (url === '/reports/report-1') return Promise.resolve({ data: { record: failedRecord, payload: null } });
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('button', { name: 'View' }));
  expect(await screen.findByText('Report generation failed')).toBeInTheDocument();
  expect(screen.getByText('The selected class could not be loaded.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Download|Print/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to reports' }));
  expect(screen.getByRole('heading', { name: 'Learner Reports' })).toBeInTheDocument();
});

test('approves an eligible report and confirms the action', async () => {
  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('button', { name: 'Approve & publish' }));

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/reports/report-1/publish', { published: true }));
  expect(await screen.findByText('Report approved and published.')).toBeInTheDocument();
});

test('keeps report settings read-only for the Dean of Studies', async () => {
  const deanOptions = { ...options, permissions: { canPublish: false, canManageSettings: false } };
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: deanOptions });
    if (url === '/reports') return Promise.resolve({ data: history });
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Settings' }));
  expect(screen.getByText('Headmaster or Dean of Studies access required to edit')).toBeInTheDocument();
  expect(screen.getByLabelText('School name')).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
});

test('opens the report workspace when report history cannot be loaded', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.reject(new Error('History request failed'));
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);

  expect(await screen.findByRole('heading', { name: 'Learner Reports' })).toBeInTheDocument();
  expect(screen.queryByText('Learner Reports unavailable')).not.toBeInTheDocument();
});

test('shows row loading feedback while a saved report is opening', async () => {
  let resolveReport;
  api.get.mockImplementation((url) => {
    if (url === '/reports/options') return Promise.resolve({ data: options });
    if (url === '/reports') return Promise.resolve({ data: history });
    if (url === '/reports/report-1') return new Promise((resolve) => { resolveReport = resolve; });
    return Promise.resolve({ data: {} });
  });

  render(<ReportsModule />);
  fireEvent.click(await screen.findByRole('button', { name: 'View' }));
  expect(screen.getByRole('button', { name: 'Opening…' })).toBeDisabled();
  resolveReport({ data: { record: history.generated[0], payload } });
  expect(await screen.findByRole('heading', { name: 'Student Periodic Report' })).toBeInTheDocument();
});
