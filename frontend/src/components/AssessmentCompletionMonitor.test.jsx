import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AssessmentCompletionMonitor from './AssessmentCompletionMonitor';
import api from '../services/api';

jest.mock('../services/api', () => ({ get: jest.fn() }));

const assessment = {
  _id: 'assessment-1',
  assessmentNumber: 'CAT 1',
  assessmentType: 'CAT',
  module: 'Mathematics',
  className: 'S1A',
  term: 'Term 1',
  maximumMarks: 20,
  createdBy: { _id: 'teacher-1', name: 'Teacher One' },
  rosterSource: 'assigned_students',
  expectedStudents: 2,
  submittedStudents: 1,
  missingStudents: 1,
  completionPercentage: 50,
  duplicateMarkRecords: 0,
  status: 'in_progress'
};

const monitorResponse = {
  data: {
    assessments: [assessment],
    options: { terms: ['Term 1'], classes: ['S1A'], subjects: ['Mathematics'] },
    summary: {
      total: 1,
      expectedStudents: 2,
      submittedStudents: 1,
      missingStudents: 1,
      completionPercentage: 50,
      duplicateMarkRecords: 0
    },
    total: 1,
    page: 1,
    pages: 1
  }
};

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockImplementation((url) => {
    if (url === '/dean-studies/assessment-monitor') return Promise.resolve(monitorResponse);
    if (url === '/dean-studies/assessment-monitor/assessment-1/students') {
      return Promise.resolve({
        data: {
          students: [
            { student: { _id: 'student-1', name: 'Alice Uwase', studentId: 'STU001', class: 'S1A' }, status: 'submitted', mark: { marks: 0, totalMarks: 20, percentage: 0 } },
            { student: { _id: 'student-2', name: 'Bob Smith', studentId: 'STU002', class: 'S1A' }, status: 'missing', mark: null }
          ],
          total: 2,
          page: 1,
          pages: 1
        }
      });
    }
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
});

test('loads real assessment coverage and preserves submitted zero marks', async () => {
  render(<AssessmentCompletionMonitor />);

  expect(await screen.findByText('CAT 1 · CAT')).toBeInTheDocument();
  expect(screen.getByText('1 of 2 submitted')).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: 'CAT 1 completion' })).toHaveAttribute('aria-valuenow', '50');

  fireEvent.click(screen.getByRole('button', { name: 'View learners' }));

  expect(await screen.findByText('Alice Uwase')).toBeInTheDocument();
  expect(screen.getByText('0 / 20')).toBeInTheDocument();
  expect(screen.getByText('Bob Smith')).toBeInTheDocument();
  expect(screen.getByText('Not submitted')).toBeInTheDocument();
});

test('submits search intentionally instead of requesting on every keystroke', async () => {
  render(<AssessmentCompletionMonitor />);
  await screen.findByText('CAT 1 · CAT');
  const initialCalls = api.get.mock.calls.length;

  fireEvent.change(screen.getByLabelText('Search assessments'), { target: { value: 'Mathematics' } });
  expect(api.get).toHaveBeenCalledTimes(initialCalls);

  fireEvent.click(screen.getByRole('button', { name: 'Search' }));

  await waitFor(() => expect(api.get).toHaveBeenCalledWith(
    '/dean-studies/assessment-monitor',
    expect.objectContaining({ params: expect.objectContaining({ search: 'Mathematics', page: 1 }) })
  ));
});

test('applies server filters and can clear them', async () => {
  render(<AssessmentCompletionMonitor />);
  await screen.findByText('CAT 1 · CAT');

  fireEvent.change(screen.getByLabelText('Completion status'), { target: { value: 'complete' } });
  await waitFor(() => expect(api.get).toHaveBeenCalledWith(
    '/dean-studies/assessment-monitor',
    expect.objectContaining({ params: expect.objectContaining({ status: 'complete', page: 1 }) })
  ));

  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await waitFor(() => expect(api.get).toHaveBeenLastCalledWith(
    '/dean-studies/assessment-monitor',
    expect.objectContaining({ params: expect.objectContaining({ page: 1 }) })
  ));
});

test('shows a retry action when the monitor request fails', async () => {
  api.get.mockRejectedValueOnce({ response: { data: { message: 'Database unavailable.' } } });
  render(<AssessmentCompletionMonitor />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable.');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('CAT 1 · CAT')).toBeInTheDocument();
});
