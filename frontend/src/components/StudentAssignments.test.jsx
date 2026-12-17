import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import StudentAssignments from './StudentAssignments';
import api from '../services/api';

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn()
}));

const homework = {
  _id: 'homework-1',
  title: 'Chapter 4 review',
  module: { _id: 'module-1', name: 'Mathematics', code: 'MATH101' },
  className: 'L5 SOD',
  targetType: 'class',
  audience: 'Whole class',
  recipientCount: 24,
  instructions: 'Read chapter 4.\n\nComplete questions 1 to 10.',
  attachment: { originalName: '../../Reading list?.pdf', mimeType: 'application/pdf', size: 1536 },
  createdBy: { _id: 'teacher-1', name: 'Teacher One' },
  createdAt: '2026-11-26T08:00:00.000Z'
};

beforeEach(() => {
  jest.resetAllMocks();
  api.get.mockResolvedValue({ data: [homework] });
  URL.createObjectURL = jest.fn(() => 'blob:homework');
  URL.revokeObjectURL = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('renders received homework with module, teacher, audience, date, instructions, and attachment', async () => {
  render(<StudentAssignments />);

  expect(await screen.findByRole('heading', { name: homework.title })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/student/homework');
  expect(screen.getByText('Mathematics · MATH101')).toBeInTheDocument();
  expect(screen.getByText('Teacher One')).toBeInTheDocument();
  expect(screen.getAllByText('L5 SOD')).toHaveLength(1);
  expect(screen.getAllByText('Whole class')).toHaveLength(2);
  expect(screen.getByText('26 Nov 2026')).toHaveAttribute('datetime', homework.createdAt);
  const instructions = screen.getByText(/Read chapter 4/);
  expect(instructions.textContent).toBe(homework.instructions);
  expect(screen.getByText('../../Reading list?.pdf')).toBeInTheDocument();
  expect(screen.getByText('1.5 KB · application/pdf')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: `Open attachment for ${homework.title}` })).toBeEnabled();
});

test('shows loading and empty states', async () => {
  let resolveHomework;
  api.get.mockReturnValueOnce(new Promise((resolve) => { resolveHomework = resolve; }));
  render(<StudentAssignments />);

  expect(screen.getByRole('status')).toHaveTextContent('Loading your homework…');
  await act(async () => { resolveHomework({ data: [] }); });
  expect(await screen.findByText('No homework has been assigned to you yet.')).toBeInTheDocument();
});

test('shows an error and retries loading homework', async () => {
  api.get
    .mockRejectedValueOnce({ response: { data: { message: 'Homework is unavailable.' } } })
    .mockResolvedValueOnce({ data: [homework] });
  render(<StudentAssignments />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Homework is unavailable.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('heading', { name: homework.title })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(2);
});

test('opens an authenticated document preview, revokes its URL, and shows per-item errors', async () => {
  let resolveDownload;
  render(<StudentAssignments />);
  await screen.findByRole('heading', { name: homework.title });
  api.get.mockReturnValueOnce(new Promise((resolve) => { resolveDownload = resolve; }));

  const button = screen.getByRole('button', { name: `Open attachment for ${homework.title}` });
  fireEvent.click(button);
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('aria-busy', 'true');
  expect(button).toHaveTextContent('Opening…');
  expect(api.get).toHaveBeenCalledWith('/student/homework/homework-1/attachment?inline=true', { responseType: 'blob' });

  const blob = new Blob(['attachment'], { type: 'application/pdf' });
  await act(async () => { resolveDownload({ data: blob }); });
  expect(await screen.findByTitle('../../Reading list?.pdf')).toBeInTheDocument();
  expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
  fireEvent.click(screen.getByRole('button', { name: 'Close document preview' }));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:homework');

  api.get.mockRejectedValueOnce({ response: { data: { message: 'Attachment is unavailable.' } } });
  fireEvent.click(button);
  expect(await screen.findByText('Attachment is unavailable.')).toBeInTheDocument();
  expect(button).toBeEnabled();
});

test('provides writing guidance and keeps a submitted answer on the assignment screen', async () => {
  const answer = 'The main lesson is to focus on doing what is right instead of trying to please everyone.';
  const submittedAt = '2026-11-27T10:00:00.000Z';
  api.post.mockResolvedValue({
    data: { message: 'Your answer was submitted to your teacher.', submission: { answer, submittedAt } }
  });
  render(<StudentAssignments />);
  await screen.findByRole('heading', { name: homework.title });

  expect(screen.getByText('How to write your answer')).toBeInTheDocument();
  expect(screen.getByText(/Answer the question directly/)).toBeInTheDocument();
  const textarea = screen.getByLabelText('Your answer');
  expect(textarea).toHaveAttribute('maxlength', '5000');
  fireEvent.click(screen.getByRole('button', { name: 'Submit to teacher' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Write your answer before submitting.');
  expect(textarea).toHaveFocus();
  expect(textarea).toHaveAttribute('aria-invalid', 'true');
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.change(textarea, { target: { value: `  ${answer}  ` } });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Submit to teacher' }));
  expect(await screen.findByRole('heading', { name: 'Answer submitted to your teacher' })).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/student/homework/homework-1/submission', { answer });
  expect(screen.getByRole('heading', { name: homework.title })).toBeInTheDocument();
  expect(screen.getByText(/You’re still on this assignment/)).toBeInTheDocument();
  expect(screen.getByText(/Last submitted/)).toHaveTextContent('27 Nov 2026');
  expect(screen.getByText(answer)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit answer' })).toBeInTheDocument();
});

test('shows an existing submission and restores it when editing is cancelled', async () => {
  const savedAnswer = 'My saved answer.';
  api.get.mockResolvedValue({
    data: [{
      ...homework,
      submission: { answer: savedAnswer, submittedAt: '2026-11-26T12:00:00.000Z' }
    }]
  });
  render(<StudentAssignments />);
  await screen.findByRole('heading', { name: 'Answer submitted to your teacher' });

  fireEvent.click(screen.getByRole('button', { name: 'Edit answer' }));
  const textarea = screen.getByLabelText('Your answer');
  expect(textarea).toHaveValue(savedAnswer);
  fireEvent.change(textarea, { target: { value: 'A changed answer.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  expect(await screen.findByRole('heading', { name: 'Answer submitted to your teacher' })).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit answer' }));
  expect(screen.getByLabelText('Your answer')).toHaveValue(savedAnswer);
});

test('keeps the draft after a submission error and allows a retry', async () => {
  const answer = 'An answer that should not be lost.';
  api.post
    .mockRejectedValueOnce({ response: { data: { message: 'Unable to submit right now.' } } })
    .mockResolvedValueOnce({
      data: { message: 'Your answer was submitted to your teacher.', submission: { answer, submittedAt: '2026-11-27T11:00:00.000Z' } }
    });
  render(<StudentAssignments />);
  await screen.findByRole('heading', { name: homework.title });
  const textarea = screen.getByLabelText('Your answer');
  fireEvent.change(textarea, { target: { value: answer } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit to teacher' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to submit right now.');
  expect(textarea).toHaveValue(answer);
  fireEvent.click(screen.getByRole('button', { name: 'Submit to teacher' }));
  expect(await screen.findByRole('heading', { name: 'Answer submitted to your teacher' })).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledTimes(2);
});

test('shows a provisional AI result and records the student review before teacher confirmation', async () => {
  const grade = {
    status: 'ready',
    suggestedMarks: 8,
    maximumMarks: 10,
    feedback: 'Good reasoning with a relevant example.',
    studentReviewedAt: null
  };
  api.get.mockResolvedValue({
    data: [{
      ...homework,
      grading: { enabled: true, assessment: { maximumMarks: 10, assessmentType: 'CAT', assessmentNumber: 'Assessment 1' } },
      submission: {
        answer: 'Saved answer.',
        submittedAt: '2026-11-27T09:00:00.000Z',
        grade
      }
    }]
  });
  api.post.mockResolvedValue({
    data: {
      message: 'Provisional result marked as reviewed. Your teacher can now confirm the official mark.',
      submission: {
        answer: 'Saved answer.',
        submittedAt: '2026-11-27T09:00:00.000Z',
        grade: { ...grade, studentReviewedAt: '2026-11-27T09:30:00.000Z' }
      }
    }
  });
  render(<StudentAssignments />);
  await screen.findByRole('heading', { name: 'Provisional AI result' });

  expect(screen.getByText('8 / 10')).toBeInTheDocument();
  expect(screen.getByText(grade.feedback)).toBeInTheDocument();
  expect(screen.getByText('Not official yet')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'I have reviewed this result' }));

  expect(api.post).toHaveBeenCalledWith('/student/homework/homework-1/grade/review');
  expect(await screen.findByText('Provisional result marked as reviewed. Your teacher can now confirm the official mark.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'I have reviewed this result' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit answer' })).toBeInTheDocument();
});

test('shows an official AI-approved mark and locks the submitted answer', async () => {
  api.get.mockResolvedValue({
    data: [{
      ...homework,
      grading: { enabled: true, assessment: { maximumMarks: 10 } },
      submission: {
        answer: 'Saved answer.',
        submittedAt: '2026-11-27T09:00:00.000Z',
        grade: {
          status: 'approved',
          approvedMarks: 9,
          maximumMarks: 10,
          approvedFeedback: 'Excellent correction.',
          studentReviewedAt: '2026-11-27T09:30:00.000Z',
          reviewedAt: '2026-11-27T10:00:00.000Z'
        }
      }
    }]
  });
  render(<StudentAssignments />);
  await screen.findByRole('heading', { name: 'Official result confirmed' });

  expect(screen.getByText('9 / 10')).toBeInTheDocument();
  expect(screen.getByText('Excellent correction.')).toBeInTheDocument();
  expect(screen.getByText(/This answer is now locked/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit answer' })).not.toBeInTheDocument();
});

test('explains file-only homework without requiring written instructions', async () => {
  api.get.mockResolvedValue({ data: [{ ...homework, instructions: '', audience: 'Individual assignment', targetType: 'student' }] });
  render(<StudentAssignments />);

  expect(await screen.findByText('No written instructions were provided. Open the attachment for this homework.')).toBeInTheDocument();
  expect(screen.getAllByText('Individual assignment')).toHaveLength(2);
});
