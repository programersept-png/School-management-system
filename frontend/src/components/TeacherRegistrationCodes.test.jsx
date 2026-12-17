import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TeacherRegistrationCodes from './TeacherRegistrationCodes';
import api from '../services/api';

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn()
}));

const activeCode = {
  _id: 'code-1',
  className: 'S1A',
  code: 'MUB-ABCDE-23456',
  expiresAt: '2999-01-01T00:00:00.000Z',
  registrationCount: 4,
  isActive: true
};

beforeEach(() => {
  jest.clearAllMocks();
});

test('shows the class registration code and registered student count', async () => {
  api.get.mockResolvedValue({ data: [activeCode] });
  render(<TeacherRegistrationCodes moduleAssignments={[{ className: 'S1A' }, { className: 'S1A' }]} />);

  expect(await screen.findByLabelText('Registration code for S1A')).toHaveValue(activeCode.code);
  expect(screen.getByText('Active')).toBeInTheDocument();
  expect(screen.getByText('4')).toBeInTheDocument();
  expect(screen.getAllByRole('article')).toHaveLength(1);
});

test('generates a code for an assigned class without one', async () => {
  api.get.mockResolvedValue({ data: [] });
  api.post.mockResolvedValue({ data: activeCode });
  render(<TeacherRegistrationCodes moduleAssignments={[{ className: 'S1A' }]} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Generate code' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/teacher/registration-codes', { className: 'S1A' }));
  expect(await screen.findByLabelText('Registration code for S1A')).toHaveValue(activeCode.code);
  expect(screen.getByRole('status')).toHaveTextContent('Registration code updated for S1A.');
});

test('requires confirmation before rotating an active code', async () => {
  api.get.mockResolvedValue({ data: [activeCode] });
  api.post.mockResolvedValue({ data: { ...activeCode, code: 'MUB-FGHJK-789AB' } });
  render(<TeacherRegistrationCodes moduleAssignments={[{ className: 'S1A' }]} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Rotate code' }));
  expect(api.post).not.toHaveBeenCalled();
  expect(screen.getByText(/Replace the current code/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Yes, replace code' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/teacher/registration-codes', { className: 'S1A' }));
  expect(await screen.findByLabelText('Registration code for S1A')).toHaveValue('MUB-FGHJK-789AB');
});

test('shows a retryable error when codes cannot be loaded', async () => {
  api.get.mockRejectedValue({ response: { data: { message: 'Unable to load codes.' } } });
  render(<TeacherRegistrationCodes moduleAssignments={[{ className: 'S1A' }]} />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load codes.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});
