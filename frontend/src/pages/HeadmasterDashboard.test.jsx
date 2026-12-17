import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ClassesContent } from './HeadmasterDashboard';
import api from '../services/api';

jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }));
jest.mock('../services/api', () => ({ post: jest.fn() }));
jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }));

const classes = [
  {
    _id: 'class-1',
    name: 'S1A',
    students: [
      { _id: 'student-1', studentId: 'STU001', name: 'Alice', stream: 'Arts' },
      { _id: 'student-2', studentId: 'STU002', name: 'Bob', stream: 'Science' }
    ]
  },
  { _id: 'class-2', name: 'S2B', students: [] },
  {
    name: 'Unassigned',
    students: [
      { _id: 'student-3', studentId: 'STU003', name: 'Carol', stream: '' }
    ]
  }
];

beforeEach(() => {
  jest.clearAllMocks();
});

test('shows every student grouped under the class stored in the system', () => {
  render(<ClassesContent classes={classes} onClassCreated={jest.fn()} />);

  expect(screen.getByRole('heading', { name: 'Students by class' })).toBeInTheDocument();
  expect(screen.getByText('3 students across 3 class groups.')).toBeInTheDocument();

  const s1a = screen.getByRole('region', { name: 'S1A' });
  expect(within(s1a).getByText('2 students')).toBeInTheDocument();
  const aliceRow = within(s1a).getByRole('row', { name: /Alice/ });
  expect(within(aliceRow).getByRole('cell', { name: 'STU001' })).toBeInTheDocument();
  expect(within(aliceRow).getByRole('cell', { name: 'Arts' })).toBeInTheDocument();
  expect(within(s1a).getByRole('row', { name: /Bob/ })).toBeInTheDocument();

  const s2b = screen.getByRole('region', { name: 'S2B' });
  expect(within(s2b).getByText('0 students')).toBeInTheDocument();
  expect(within(s2b).getByText('No students are assigned to this class.')).toBeInTheDocument();
  expect(within(s2b).queryByRole('table')).not.toBeInTheDocument();

  const unassigned = screen.getByRole('region', { name: 'Unassigned' });
  expect(within(unassigned).getByRole('row', { name: /Carol/ })).toBeInTheDocument();
  expect(within(unassigned).getByRole('cell', { name: '—' })).toBeInTheDocument();
});

test('keeps the add-class form focused and returns the created class to the roster', async () => {
  const createdClass = { _id: 'class-3', name: 'S3C', createdAt: '2026-11-27T10:00:00.000Z' };
  const onClassCreated = jest.fn();
  api.post.mockResolvedValue({ data: createdClass });
  render(<ClassesContent classes={classes} onClassCreated={onClassCreated} />);

  fireEvent.click(screen.getByRole('button', { name: 'Add Class' }));

  expect(screen.getByRole('heading', { name: 'Add a class' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Students by class' })).not.toBeInTheDocument();
  const classInput = screen.getByLabelText('Class name');
  expect(classInput).toHaveFocus();
  fireEvent.change(classInput, { target: { value: 'S3C' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add class' }));

  await waitFor(() => expect(onClassCreated).toHaveBeenCalledWith(createdClass));
  expect(api.post).toHaveBeenCalledWith('/headmaster/classes', { name: 'S3C' });
  expect(await screen.findByRole('status')).toHaveTextContent('Class S3C added.');
  expect(screen.getByRole('heading', { name: 'Students by class' })).toBeInTheDocument();
});
