import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TeacherDashboard from './TeacherDashboard';
import api from '../services/api';

jest.mock('react-router-dom', () => {
  const navigate = jest.fn();
  return { useNavigate: () => navigate };
});
jest.mock('../services/schoolBranding', () => ({
  useSchoolBranding: () => ({ schoolName: 'Mubuga Technical Secondary School', motto: 'Knowledge · Discipline · Success', logoUrl: '' })
}));
jest.mock('../components/Sidebar', () => ({ menuItems, onNavigate }) => (
  <nav>{menuItems.map((item) => (
    <button type="button" key={item.section} onClick={() => onNavigate(item.name)}>{item.name}</button>
  ))}</nav>
));
jest.mock('../components/ProfilePictureEditor', () => () => null);
jest.mock('../components/TeacherAssignments', () => () => null);
jest.mock('../components/TeacherRegistrationCodes', () => () => null);
jest.mock('../components/PortalMessages', () => () => null);
jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  put: jest.fn(),
  delete: jest.fn()
}));

jest.setTimeout(30000);

const student = { _id: 'student-1', studentId: 'STU001', name: 'Alice', class: 'L5 SOD', stream: 'A' };
const assignment = { _id: 'assignment-1', name: 'Mathematics', code: 'MAT101', className: 'L5 SOD' };
const savedAdjustment = {
  _id: 'adjustment-1',
  delta: 5,
  previousObtained: 65,
  adjustedObtained: 70,
  previousFinalMarks: 55,
  finalMarks: 60,
  reason: 'Corrected a marking error',
  adjustedBy: 'teacher-1',
  adjustedByName: 'Teacher One',
  adjustedAt: '2026-11-25T10:00:00.000Z'
};
const savedDeduction = {
  _id: 'deduction-1',
  points: 10,
  reason: 'Late to class',
  deductedBy: 'dean-1',
  deductedByName: 'Dean of Discipline',
  deductedAt: '2026-11-25T11:00:00.000Z'
};
const makeAssessment = (marks = []) => ({
  _id: 'assessment-1',
  module: 'Mathematics',
  className: 'L5 SOD',
  assessmentType: 'CAT',
  assessmentNumber: 'Assessment 1',
  maximumMarks: 100,
  term: 'Term 1',
  description: 'Term assessment',
  assignedStudents: [student._id],
  students: [student],
  marks,
  savedCount: marks.length,
  createdAt: '2026-11-24T09:00:00.000Z'
});
const makeSavedMark = () => ({
  _id: 'mark-1',
  assessment: 'assessment-1',
  student,
  originalMarks: 65,
  marks: 60,
  totalMarks: 100,
  adjustmentTotal: 5,
  deductionTotal: 10,
  finalMarks: 60,
  markAdjustments: [savedAdjustment],
  disciplineDeductions: [savedDeduction]
});

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.setItem('userInfo', JSON.stringify({ token: 'teacher-token', role: 'teacher', id: 'teacher-1', name: 'Teacher One' }));
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  api.get.mockImplementation((url) => {
    if (url === '/teacher/dashboard') return Promise.resolve({
      data: { students: [student], classes: [{ name: 'L5 SOD' }], marks: [], totalStudents: 1, attendanceToday: { present: 0, total: 1, percentage: 0 }, classAverage: 0 }
    });
    if (url === '/teacher/modules') return Promise.resolve({ data: [assignment] });
    if (url === '/teacher/assessments') return Promise.resolve({ data: [makeAssessment()] });
    if (url === '/teacher/attendance') return Promise.resolve({ data: [] });
    if (url === '/teacher/conduct') return Promise.resolve({ data: { className: 'L5 SOD', term: 'Term 1', academicYear: '2026-2027', students: [{ ...student, conduct: null }] } });
    return Promise.resolve({ data: [] });
  });
});

const openAssessment = async () => {
  render(<TeacherDashboard />);
  fireEvent.click(await screen.findByRole('button', { name: 'Assessments' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit CAT Assessment 1 for L5 SOD' }));
  await screen.findByText('Alice');
  return screen.findByLabelText('Obtained marks for Alice');
};

test('locks saved originals and saves reasoned mark adjustments with history', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/teacher/assessments') return Promise.resolve({ data: [makeAssessment([makeSavedMark()])] });
    if (url === '/teacher/dashboard') return Promise.resolve({ data: { students: [student], classes: [], marks: [], totalStudents: 1, attendanceToday: { present: 0, total: 1, percentage: 0 }, classAverage: 0 } });
    if (url === '/teacher/modules') return Promise.resolve({ data: [assignment] });
    if (url === '/teacher/attendance') return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  const originalInput = await openAssessment();
  expect(originalInput).toHaveAttribute('readonly');
  expect(originalInput).toHaveValue(65);

  const row = screen.getByRole('row', { name: /Alice/ });
  fireEvent.click(within(row).getByRole('button', { name: 'Apply adjustment' }));
  expect(within(row).getByText('Enter a positive or negative adjustment that is not zero.')).toBeInTheDocument();
  expect(within(row).getByText('Enter a reason for this adjustment.')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.change(within(row).getByLabelText('Adjustment for Alice'), { target: { value: '-80' } });
  fireEvent.change(within(row).getByLabelText('Adjustment reason for Alice'), { target: { value: 'Out of range check' } });
  fireEvent.click(within(row).getByRole('button', { name: 'Apply adjustment' }));
  expect(within(row).getByText('Adjusted obtained marks must remain between 0 and 100.')).toBeInTheDocument();

  const updatedMark = {
    ...makeSavedMark(),
    marks: 65,
    finalMarks: 65,
    adjustmentTotal: 10,
    markAdjustments: [savedAdjustment, { ...savedAdjustment, _id: 'adjustment-2', delta: 5, reason: 'Additional verified marks' }]
  };
  api.post.mockResolvedValueOnce({ data: { mark: updatedMark } });
  fireEvent.change(within(row).getByLabelText('Adjustment for Alice'), { target: { value: '5' } });
  fireEvent.change(within(row).getByLabelText('Adjustment reason for Alice'), { target: { value: 'Additional verified marks' } });
  fireEvent.click(within(row).getByRole('button', { name: 'Apply adjustment' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/teacher/marks/adjustments', {
    assessmentId: 'assessment-1', studentId: 'student-1', delta: 5, reason: 'Additional verified marks'
  }));
  expect(await screen.findByText(/mark adjustment was saved/)).toHaveTextContent('Final mark: 65 / 100');
  expect(within(screen.getByRole('row', { name: /Alice/ })).getByText('65 / 100')).toBeInTheDocument();
  expect(originalInput).toHaveAttribute('readonly');
  expect(originalInput).toHaveValue(65);
  expect(screen.getByText('History (3)')).toBeInTheDocument();
});

test('autosaves a new original once and prevents later overwrite', async () => {
  const originalInput = await openAssessment();
  expect(originalInput).not.toHaveAttribute('readonly');
  const savedMark = { ...makeSavedMark(), originalMarks: 65, marks: 65, finalMarks: 65, adjustmentTotal: 0, deductionTotal: 0, markAdjustments: [], disciplineDeductions: [] };
  api.post.mockResolvedValueOnce({ data: { marks: [savedMark], classAverage: 65, message: 'Assessment marks saved successfully.' } });

  fireEvent.change(originalInput, { target: { value: '65' } });
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/teacher/marks/bulk', {
    assessmentId: 'assessment-1', term: 'Term 1', records: [{ studentId: 'student-1', marks: 65 }]
  }), { timeout: 7000 });
  await screen.findByText('Locked');
  expect(originalInput).toHaveAttribute('readonly');

  await userEvent.type(originalInput, '9');
  expect(originalInput).toHaveValue(65);
  expect(api.post).toHaveBeenCalledTimes(1);
});

test('preserves an unsaved original and retries through Save remaining original marks', async () => {
  const originalInput = await openAssessment();
  api.post
    .mockRejectedValueOnce({ response: { status: 400, data: { message: 'Unable to save this mark.' } } })
    .mockResolvedValueOnce({
      data: {
        marks: [{ ...makeSavedMark(), originalMarks: 72, marks: 72, finalMarks: 72, adjustmentTotal: 0, deductionTotal: 0, markAdjustments: [], disciplineDeductions: [] }],
        classAverage: 72,
        message: 'Assessment marks saved successfully.'
      }
    });

  fireEvent.change(originalInput, { target: { value: '72' } });
  await waitFor(() => expect(screen.getAllByText('Save failed').length).toBeGreaterThan(0), { timeout: 7000 });
  expect(originalInput).toHaveValue(72);
  expect(originalInput).not.toHaveAttribute('readonly');

  fireEvent.click(screen.getByRole('button', { name: 'Save remaining original marks' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getAllByText('Marks saved').length).toBeGreaterThan(0));
  expect(originalInput).toHaveValue(72);
});

test('saves original conduct, reasoned adjustments, and report-card remarks separately', async () => {
  render(<TeacherDashboard />);
  fireEvent.click(await screen.findByRole('button', { name: 'Conduct' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Load Students' }));
  const marksInput = await screen.findByLabelText('Original conduct marks');
  fireEvent.click(screen.getByRole('button', { name: 'Save original conduct' }));
  expect(screen.getByText('Enter a reason for the original conduct marks.')).toBeInTheDocument();

  const conductRecord = {
    _id: 'conduct-1', student: 'student-1', className: 'L5 SOD', term: 'Term 1', academicYear: '2026-2027',
    originalMarks: 80, maximumMarks: 100, marks: 80, initialReason: 'Good conduct', conductRemark: 'Excellent', teacherRemarks: '',
    enteredBy: 'teacher-1', enteredByName: 'Teacher One', adjustments: []
  };
  api.post.mockResolvedValueOnce({ data: { records: [conductRecord] } });
  fireEvent.change(marksInput, { target: { value: '80' } });
  fireEvent.change(screen.getByLabelText(/Original reason/i), { target: { value: 'Good conduct' } });
  fireEvent.change(screen.getByLabelText('Conduct remark'), { target: { value: 'Excellent' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save original conduct' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/teacher/conduct', {
    className: 'L5 SOD', term: 'Term 1', academicYear: '2026-2027', maximumMarks: 100,
    records: [{ studentId: 'student-1', marks: 80, reason: 'Good conduct', conductRemark: 'Excellent', teacherRemarks: '' }]
  }));
  expect(await screen.findByText(/original conduct marks were saved/)).toBeInTheDocument();
  expect(screen.getAllByText('80 / 100').length).toBeGreaterThan(0);

  const adjustedRecord = {
    ...conductRecord,
    marks: 75,
    adjustments: [{ _id: 'conduct-adjustment-1', delta: -5, previousMarks: 80, finalMarks: 75, reason: 'Repeated lateness', adjustedBy: 'teacher-1', adjustedByName: 'Teacher One' }]
  };
  api.post.mockResolvedValueOnce({ data: { record: adjustedRecord } });
  fireEvent.change(screen.getByLabelText('Adjustment (+ / −)'), { target: { value: '-5' } });
  fireEvent.change(screen.getByLabelText('Adjustment reason'), { target: { value: 'Repeated lateness' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply adjustment' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/teacher/conduct/adjustments', {
    conductMarkId: 'conduct-1', delta: -5, reason: 'Repeated lateness'
  }));
  expect(await screen.findByText(/conduct adjustment was saved/)).toHaveTextContent('Final conduct marks: 75 / 100');

  api.patch.mockResolvedValueOnce({ data: { record: { ...adjustedRecord, teacherRemarks: 'Shows improvement.' } } });
  fireEvent.change(screen.getByLabelText('Teacher remarks'), { target: { value: 'Shows improvement.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save report-card remarks' }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/teacher/conduct/conduct-1/remarks', {
    conductRemark: 'Excellent', teacherRemarks: 'Shows improvement.'
  }));
  expect(await screen.findByText(/report-card remarks were saved/)).toBeInTheDocument();
  expect(screen.getByText('Conduct history (2)')).toBeInTheDocument();
});
