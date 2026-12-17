import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ReportCommentGenerator from './ReportCommentGenerator';
import api from '../services/api';

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn()
}));

const student = { _id: 'student-1', name: 'Alice', studentId: 'STU001', class: 'L5 SOD' };
const suggestions = {
  strengths: 'Strong effort in Mathematics.',
  improvements: 'Revise algebra examples.',
  practicalWork: 'No practical evidence is recorded.',
  conduct: 'Recorded conduct is satisfactory.',
  classTeacherRemarks: 'Keep practising and ask questions.'
};
const FIELDS_FOR_TEST = ['Strengths', 'Areas for improvement', 'Practical work', 'Conduct', 'Class-teacher remarks'];
const approvedRecord = {
  _id: 'comment-1',
  student: student._id,
  academicYear: '2026-2027',
  term: 'Term 1',
  comments: suggestions,
  revision: 2,
  approvedAt: '2026-11-20T10:00:00.000Z',
  approvedByName: 'Teacher Name'
};

const renderGenerator = (props = {}) => render(
  <ReportCommentGenerator
    student={student}
    initialTerm="Term 1"
    initialAcademicYear="2026-2027"
    onClose={jest.fn()}
    onApproved={jest.fn()}
    onRecordLoaded={jest.fn()}
    {...props}
  />
);

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockResolvedValue({ data: { record: null } });
  jest.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('loads existing approved comments without generating automatically', async () => {
  api.get.mockResolvedValue({ data: { record: approvedRecord } });
  const onRecordLoaded = jest.fn();
  renderGenerator({ onRecordLoaded });

  expect(await screen.findByLabelText(/^Strengths/)).toHaveValue(suggestions.strengths);
  expect(screen.getByText(/Approved by Teacher Name/)).toBeInTheDocument();
  expect(screen.getByText(/Revision 2/)).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/teacher/report-comments', {
    params: { studentId: 'student-1', academicYear: '2026-2027', term: 'Term 1' }
  });
  expect(api.post).not.toHaveBeenCalled();
  expect(onRecordLoaded).toHaveBeenCalledWith(approvedRecord);
});

test('generates editable suggestions and saves only after explicit approval', async () => {
  api.post.mockResolvedValueOnce({ data: { source: 'ai', warning: '', suggestions } });
  const onApproved = jest.fn();
  renderGenerator({ onApproved });
  await screen.findByLabelText(/^Strengths/);

  userEvent.click(screen.getByRole('button', { name: 'Generate suggestions' }));
  expect(await screen.findByLabelText(/^Strengths/)).toHaveValue(suggestions.strengths);
  expect(api.post).toHaveBeenCalledWith('/teacher/report-comments/suggestions', {
    studentId: 'student-1', academicYear: '2026-2027', term: 'Term 1'
  });
  expect(onApproved).not.toHaveBeenCalled();

  const strengths = screen.getByLabelText(/^Strengths/);
  fireEvent.change(strengths, { target: { value: 'Teacher-edited strength.' } });
  userEvent.click(screen.getByRole('button', { name: /Review & approve/ }));
  expect(screen.getByText('Approve these reviewed comments?')).toBeInTheDocument();

  api.post.mockResolvedValueOnce({ data: { message: 'Approved.', record: { ...approvedRecord, comments: { ...suggestions, strengths: 'Teacher-edited strength.' } } } });
  userEvent.click(screen.getByRole('button', { name: /Confirm approval/ }));
  await waitFor(() => expect(onApproved).toHaveBeenCalled());
  expect(api.post).toHaveBeenLastCalledWith('/teacher/report-comments/approve', {
    studentId: 'student-1',
    academicYear: '2026-2027',
    term: 'Term 1',
    comments: { ...suggestions, strengths: 'Teacher-edited strength.' }
  });
});

test('labels local-template fallback and keeps every field editable', async () => {
  api.post.mockResolvedValue({
    data: {
      source: 'template',
      warning: 'AI is unavailable or not configured. Editable templates were generated from the recorded data.',
      suggestions,
      context: { overall: { percentage: 72.5, assessmentCount: 3 }, attendance: { total: 10 }, practical: { assessmentCount: 0 } }
    }
  });
  renderGenerator();
  await screen.findByLabelText(/^Strengths/);
  userEvent.click(screen.getByRole('button', { name: 'Generate suggestions' }));

  expect(await screen.findByText(/AI is unavailable or not configured/)).toBeInTheDocument();
  expect(screen.getByText('Local template')).toBeInTheDocument();
  expect(screen.getByText('72.5%')).toBeInTheDocument();
  FIELDS_FOR_TEST.forEach((label) => expect(screen.getByLabelText(new RegExp(`^${label}`))).toBeEnabled());
});

test('validates comment length and requires content before approval', async () => {
  renderGenerator();
  const strengths = await screen.findByLabelText(/^Strengths/);
  expect(screen.getByRole('button', { name: /Review & approve/ })).toBeDisabled();

  fireEvent.change(strengths, { target: { value: 'x'.repeat(601) } });
  userEvent.click(screen.getByRole('button', { name: /Review & approve/ }));
  expect(screen.getByText('Use 600 characters or fewer.')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test('confirms before discarding edits and reloads comments when scope changes', async () => {
  const onClose = jest.fn();
  renderGenerator({ onClose });
  const strengths = await screen.findByLabelText(/^Strengths/);
  fireEvent.change(strengths, { target: { value: 'Unsaved edit' } });

  window.confirm.mockReturnValueOnce(false);
  userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).not.toHaveBeenCalled();

  window.confirm.mockReturnValueOnce(false);
  userEvent.selectOptions(screen.getByLabelText('Term'), 'Term 2');
  expect(screen.getByLabelText('Term')).toHaveValue('Term 1');
  expect(api.get).toHaveBeenCalledTimes(1);

  window.confirm.mockReturnValueOnce(true);
  userEvent.selectOptions(screen.getByLabelText('Term'), 'Term 2');
  await waitFor(() => expect(api.get).toHaveBeenLastCalledWith('/teacher/report-comments', {
    params: { studentId: 'student-1', academicYear: '2026-2027', term: 'Term 2' }
  }));
  expect(await screen.findByLabelText(/^Strengths/)).toHaveValue('');

  window.confirm.mockReturnValueOnce(true);
  userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('shows load failures and offers a retry without stale comments', async () => {
  api.get.mockRejectedValueOnce({ response: { data: { message: 'Unable to load approved comments.' } } });
  renderGenerator();
  expect(await screen.findByText('Unable to load approved comments.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  expect(screen.getByLabelText(/^Strengths/)).toHaveValue('');
});
