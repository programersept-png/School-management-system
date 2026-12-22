import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import StudentSupportPlans from './StudentSupportPlans';
import api from '../services/api';

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn()
}));

const plan = {
  _id: 'plan-1',
  student: { _id: 'student-1', name: 'Alice Uwase', studentId: 'STU001', class: 'L5 SOD', stream: 'A' },
  assignedTo: { _id: 'teacher-1', name: 'Teacher One', email: 'teacher@example.com' },
  createdBy: { _id: 'dean-1', name: 'Dean One' },
  title: 'Mathematics recovery plan',
  plan: 'Meet twice each week and review assessment feedback.',
  priority: 'High',
  status: 'Open',
  dueDate: '2099-01-15T00:00:00.000Z',
  resolvedAt: null
};

const students = [plan.student];
const teachers = [plan.assignedTo];

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockImplementation((url) => {
    if (url === '/dean-studies/support-plans') {
      return Promise.resolve({
        data: { plans: [plan], total: 1, summary: { total: 1, open: 1, inProgress: 0, completed: 0, overdue: 0 } }
      });
    }
    if (url === '/dean-studies/students') return Promise.resolve({ data: students });
    if (url === '/dean-studies/teachers') return Promise.resolve({ data: teachers });
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
});

test('loads persisted support plans and applies server-side filters', async () => {
  render(<StudentSupportPlans />);

  expect(await screen.findByText('Mathematics recovery plan')).toBeInTheDocument();
  expect(screen.getByText('Alice Uwase')).toBeInTheDocument();
  expect(screen.getByRole('table')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'In progress' } });

  await waitFor(() => expect(api.get).toHaveBeenCalledWith(
    '/dean-studies/support-plans',
    expect.objectContaining({ params: expect.objectContaining({ status: 'In progress' }) })
  ));
});

test('opens a focused create form and saves every field', async () => {
  api.post.mockResolvedValue({ data: { ...plan, _id: 'plan-2' } });
  render(<StudentSupportPlans />);
  await screen.findByText('Mathematics recovery plan');

  fireEvent.click(screen.getByRole('button', { name: 'New support plan' }));
  expect(screen.getByRole('heading', { name: 'Create a student support plan' })).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Student')).toHaveFocus();

  fireEvent.change(screen.getByLabelText('Student'), { target: { value: 'student-1' } });
  fireEvent.change(screen.getByLabelText('Assigned teacher'), { target: { value: 'teacher-1' } });
  fireEvent.change(screen.getByLabelText('Plan title'), { target: { value: 'Reading support' } });
  fireEvent.change(screen.getByLabelText('Action plan'), { target: { value: 'Review reading comprehension every Friday.' } });
  fireEvent.change(screen.getByLabelText('Review due date'), { target: { value: '2099-02-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create support plan' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/dean-studies/support-plans', {
    studentId: 'student-1',
    assignedTo: 'teacher-1',
    title: 'Reading support',
    plan: 'Review reading comprehension every Friday.',
    priority: 'Medium',
    dueDate: '2099-02-01'
  }));
  expect(await screen.findByText('Support plan created and sent to the student and assigned teacher.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Create a student support plan' })).not.toBeInTheDocument();
});

test('updates plan status with inline saved feedback', async () => {
  api.patch.mockResolvedValue({ data: { ...plan, status: 'In progress' } });
  render(<StudentSupportPlans />);
  await screen.findByText('Mathematics recovery plan');

  fireEvent.change(screen.getByLabelText('Status for Alice Uwase'), { target: { value: 'In progress' } });

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/dean-studies/support-plans/plan-1', { status: 'In progress' }));
  expect(await screen.findByText('Saved')).toBeInTheDocument();
  expect(screen.getByLabelText('Status for Alice Uwase')).toHaveValue('In progress');
});
