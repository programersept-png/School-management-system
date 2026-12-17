import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DeanAttendanceDeductions from './DeanAttendanceDeductions';
import api from '../services/api';

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn()
}));

const assessment = {
  _id: 'assessment-1',
  module: 'Mathematics',
  className: 'S1A',
  assessmentType: 'CAT',
  assessmentNumber: 'Assessment 1',
  term: 'Term 1',
  maximumMarks: 100
};
const alice = {
  _id: 'student-1',
  studentId: 'STU2026001',
  name: 'Alice',
  class: 'S1A',
  attendance: null,
  mark: {
    _id: 'mark-1',
    originalMarks: 70,
    adjustmentTotal: 0,
    deductionTotal: 0,
    finalMarks: 70,
    totalMarks: 100,
    currentAttendanceDeductionPoints: 0,
    availableAttendanceDeduction: 70
  }
};
const bob = {
  _id: 'student-2',
  studentId: 'STU2026002',
  name: 'Bob',
  class: 'S1A',
  attendance: { _id: 'attendance-2', status: 'Late', remarks: '', source: 'dean_of_studies', markedByRole: 'dean_of_studies' },
  mark: {
    _id: 'mark-2',
    originalMarks: 50,
    adjustmentTotal: 0,
    deductionTotal: 5,
    finalMarks: 45,
    totalMarks: 100,
    currentAttendanceDeductionPoints: 5,
    availableAttendanceDeduction: 50
  }
};
const roster = { className: 'S1A', date: '2026-11-27', assessment: null, students: [alice, bob] };

const mockApi = (students = [alice, bob]) => {
  api.get.mockImplementation((url) => {
    if (url.endsWith('/options')) {
      return Promise.resolve({ data: { classes: ['S1A'], assessments: [assessment] } });
    }
    if (url.endsWith('/roster')) {
      return Promise.resolve({ data: { ...roster, students } });
    }
    return Promise.resolve({ data: [] });
  });
  api.post.mockResolvedValue({ data: { message: 'Attendance saved successfully.', skipped: [] } });
};

const openRoster = async () => {
  render(<DeanAttendanceDeductions />);
  fireEvent.change(await screen.findByLabelText('Class'), { target: { value: 'S1A' } });
  await screen.findByRole('row', { name: /Alice/ });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockApi();
});

test('loads unmarked students and saves attendance without changing marks', async () => {
  await openRoster();
  expect(screen.getByLabelText('Attendance for Alice')).toHaveValue('');
  expect(screen.getByLabelText('Attendance for Bob')).toHaveValue('Late');

  fireEvent.click(screen.getByRole('button', { name: 'Mark all present' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save attendance' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/dean-studies/attendance-deductions', {
    className: 'S1A',
    date: expect.any(String),
    records: [
      { studentId: 'student-1', status: 'Present', remarks: '' },
      { studentId: 'student-2', status: 'Present', remarks: '' }
    ]
  }));
  expect(await screen.findByRole('status')).toHaveTextContent('Attendance saved successfully.');
});

test('previews a late deduction and requires confirmation before saving mark changes', async () => {
  await openRoster();
  fireEvent.change(screen.getByLabelText('Assessment for deductions (optional)'), { target: { value: 'assessment-1' } });
  await screen.findByDisplayValue('Mathematics · CAT Assessment 1 · Term 1');
  fireEvent.click(screen.getByRole('button', { name: 'Mark all present' }));
  fireEvent.change(screen.getByLabelText('Attendance for Alice'), { target: { value: 'Late' } });

  const aliceRow = screen.getByRole('row', { name: /Alice/ });
  expect(within(aliceRow).getByText('−1')).toBeInTheDocument();
  expect(within(aliceRow).getByText('69 / 100')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Save attendance & deductions' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Confirm the attendance statuses');
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Save attendance & deductions' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/dean-studies/attendance-deductions', expect.objectContaining({
    assessmentId: 'assessment-1',
    lateDeduction: 1,
    absentDeduction: null,
    records: expect.arrayContaining([{ studentId: 'student-1', status: 'Late', remarks: '' }])
  })));
});

test('uses all remaining marks for an absent student when the absent deduction is blank', async () => {
  await openRoster();
  fireEvent.change(screen.getByLabelText('Assessment for deductions (optional)'), { target: { value: 'assessment-1' } });
  await screen.findByLabelText('Late deduction (marks)');
  fireEvent.click(screen.getByRole('button', { name: 'Mark all present' }));
  fireEvent.change(screen.getByLabelText('Attendance for Alice'), { target: { value: 'Absent' } });

  const aliceRow = screen.getByRole('row', { name: /Alice/ });
  expect(within(aliceRow).getByText('−70')).toBeInTheDocument();
  expect(within(aliceRow).getByText('0 / 100')).toBeInTheDocument();
  expect(within(aliceRow).getByText('All remaining')).toBeInTheDocument();
});

test('previews restoration when attendance is corrected to Present', async () => {
  await openRoster();
  fireEvent.change(screen.getByLabelText('Assessment for deductions (optional)'), { target: { value: 'assessment-1' } });
  await screen.findByLabelText('Late deduction (marks)');
  fireEvent.click(screen.getByRole('button', { name: 'Mark all present' }));

  const bobRow = screen.getByRole('row', { name: /Bob/ });
  expect(within(bobRow).getByText('50 / 100')).toBeInTheDocument();
  expect(within(bobRow).getByText('Restores 5')).toBeInTheDocument();
});

test('validates every status and rejects deductions above the available marks', async () => {
  await openRoster();
  fireEvent.click(screen.getByRole('button', { name: 'Save attendance' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Choose an attendance status for every student.');
  expect(screen.getByLabelText('Attendance for Alice')).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('Assessment for deductions (optional)'), { target: { value: 'assessment-1' } });
  await screen.findByLabelText('Late deduction (marks)');
  fireEvent.click(screen.getByRole('button', { name: 'Mark all present' }));
  fireEvent.change(screen.getByLabelText('Attendance for Alice'), { target: { value: 'Late' } });
  fireEvent.change(screen.getByLabelText('Late deduction (marks)'), { target: { value: '999' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save attendance & deductions' }));

  expect(screen.getByRole('alert')).toHaveTextContent('exceed the marks available');
  expect(screen.getByLabelText('Attendance for Alice')).toHaveAttribute('aria-invalid', 'true');
  expect(api.post).not.toHaveBeenCalled();
});

test('warns that attendance still saves for late or absent students without marks', async () => {
  const noMark = { _id: 'student-3', studentId: 'STU2026003', name: 'Charlie', class: 'S1A', attendance: null, mark: null };
  mockApi([alice, noMark]);
  await openRoster();
  fireEvent.change(screen.getByLabelText('Assessment for deductions (optional)'), { target: { value: 'assessment-1' } });
  await screen.findByLabelText('Late deduction (marks)');
  fireEvent.click(screen.getByRole('button', { name: 'Mark all present' }));
  fireEvent.change(screen.getByLabelText('Attendance for Charlie'), { target: { value: 'Absent' } });

  expect(screen.getByText(/No mark exists for Charlie/)).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /Charlie/ })).toHaveTextContent('No mark recorded');
});
