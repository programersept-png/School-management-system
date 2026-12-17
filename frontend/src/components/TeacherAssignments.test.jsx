import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TeacherAssignments from './TeacherAssignments';
import api from '../services/api';

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn()
}));

const moduleAssignments = [
  { _id: 'module-assignment-1', moduleId: 'module-1', name: 'Mathematics', code: 'MATH101', className: 'L5 SOD' },
  { _id: 'module-assignment-2', moduleId: 'module-2', name: 'Physics', code: 'PHY101', className: 'L5 SOD' },
  { _id: 'module-assignment-3', moduleId: 'module-3', name: 'Biology', code: 'BIO101', className: 'L6 SOD' }
];
const students = [
  { _id: 'student-1', name: 'Alice Uwase', studentId: 'STU001', class: 'L5 SOD' },
  { _id: 'student-2', name: 'Bob Mugisha', studentId: 'STU002', class: 'L5 SOD' },
  { _id: 'student-3', name: 'Clara Uwera', studentId: 'STU003', class: 'L6 SOD' }
];
const homework = {
  _id: 'homework-1',
  title: 'Chapter 4 review',
  module: { _id: 'module-1', name: 'Mathematics', code: 'MATH101' },
  className: 'L5 SOD',
  targetType: 'class',
  targetStudent: null,
  recipientCount: 24,
  instructions: 'Read chapter 4.\nComplete questions 1 to 10.',
  attachment: { originalName: '../../chapter-4.pdf', mimeType: 'application/pdf', size: 1536 },
  grading: null,
  createdBy: { _id: 'teacher-1', name: 'Teacher One' },
  createdAt: '2026-11-26T08:00:00.000Z'
};
const assessment = {
  _id: 'assessment-1',
  module: 'Mathematics',
  className: 'L5 SOD',
  assessmentType: 'CAT',
  term: 'Term 1',
  maximumMarks: 10,
  assessmentNumber: 'Assessment 1',
  description: 'Explain each answer.',
  assignedStudents: ['student-1', 'student-2']
};

beforeEach(() => {
  jest.resetAllMocks();
  api.get.mockResolvedValue({ data: [homework] });
  api.post.mockResolvedValue({ data: { message: 'Homework assigned successfully.' } });
  URL.createObjectURL = jest.fn(() => 'blob:homework');
  URL.revokeObjectURL = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

const renderAssignments = async () => {
  render(<TeacherAssignments moduleAssignments={moduleAssignments} students={students} />);
  await screen.findByText(homework.title);
};

const fillBaseForm = (instructions = 'Complete the review questions.') => {
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Fractions practice' } });
  fireEvent.change(screen.getByLabelText('Module'), { target: { value: 'module-1' } });
  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'L5 SOD' } });
  fireEvent.change(screen.getByLabelText('Written instructions'), { target: { value: instructions } });
};

test('loads and renders teacher assignment history with attachment metadata', async () => {
  await renderAssignments();

  expect(api.get).toHaveBeenCalledWith('/teacher/homework');
  expect(screen.getByRole('heading', { name: homework.title })).toBeInTheDocument();
  expect(screen.getByText('Mathematics · MATH101')).toBeInTheDocument();
  expect(screen.getAllByText('Whole class')).toHaveLength(2);
  expect(screen.getByText('Teacher One')).toBeInTheDocument();
  expect(screen.getByText(/Read chapter 4/).textContent).toBe(homework.instructions);
  expect(screen.getByText('../../chapter-4.pdf')).toBeInTheDocument();
  expect(screen.getByText('1.5 KB · application/pdf')).toBeInTheDocument();
});

test('submits a text-only whole-class FormData payload and resets after success', async () => {
  await renderAssignments();
  fillBaseForm();
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  const [url, payload] = api.post.mock.calls[0];
  expect(url).toBe('/teacher/homework');
  expect(api.post.mock.calls[0]).toHaveLength(2);
  expect(payload).toBeInstanceOf(FormData);
  expect(Object.fromEntries(payload.entries())).toEqual({
    title: 'Fractions practice',
    moduleId: 'module-1',
    className: 'L5 SOD',
    targetType: 'class',
    instructions: 'Complete the review questions.'
  });
  expect(payload.has('studentId')).toBe(false);
  expect(payload.has('attachment')).toBe(false);
  expect(await screen.findByText('Homework assigned successfully.')).toBeInTheDocument();
  expect(screen.getByLabelText('Title')).toHaveValue('');
  expect(screen.getByLabelText('Module')).toHaveValue('');
  expect(screen.getByLabelText('Written instructions')).toHaveValue('');
});

test('submits an individual file payload with instructions and the selected student', async () => {
  await renderAssignments();
  fillBaseForm('Use the attached worksheet.');
  fireEvent.click(screen.getByRole('radio', { name: 'Individual student' }));
  fireEvent.change(screen.getByLabelText('Student'), { target: { value: 'student-1' } });
  const file = new File(['worksheet'], 'worksheet.pdf', { type: 'application/pdf' });
  expect(screen.getByRole('button', { name: 'Choose file' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Attachment (optional)'), { target: { files: [file] } });
  expect(screen.getByRole('button', { name: 'Change file' })).toBeInTheDocument();
  expect(screen.getByText('worksheet.pdf · 9 B')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  const payload = api.post.mock.calls[0][1];
  expect(payload.get('targetType')).toBe('student');
  expect(payload.get('studentId')).toBe('student-1');
  expect(payload.get('instructions')).toBe('Use the attached worksheet.');
  expect(payload.get('attachment')).toBe(file);
  expect(await screen.findByText('Homework assigned successfully.')).toBeInTheDocument();
});

test('links AI grading to a matching assessment and submits the grading metadata', async () => {
  api.get.mockImplementation((url) => Promise.resolve({
    data: url === '/teacher/assessments' ? [assessment] : [homework]
  }));
  await renderAssignments();
  fillBaseForm();
  fireEvent.click(screen.getByLabelText('Use AI-assisted grading'));

  expect(await screen.findByRole('option', { name: 'CAT Assessment 1 · Term 1 · 10 marks' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Graded assessment'), { target: { value: 'assessment-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  const payload = api.post.mock.calls[0][1];
  expect(payload.get('gradingEnabled')).toBe('true');
  expect(payload.get('assessmentId')).toBe('assessment-1');
});

test('requires an assessment when AI grading is enabled and focuses the selector', async () => {
  api.get.mockImplementation((url) => Promise.resolve({
    data: url === '/teacher/assessments' ? [assessment] : [homework]
  }));
  await renderAssignments();
  fillBaseForm();
  fireEvent.click(screen.getByLabelText('Use AI-assisted grading'));
  await screen.findByRole('option', { name: 'CAT Assessment 1 · Term 1 · 10 marks' });
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));

  expect(screen.getByText('Select an assessment for AI grading.')).toBeInTheDocument();
  expect(screen.getByLabelText('Graded assessment')).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();
});

test('validates required fields, focuses the first invalid field, and blocks submission', async () => {
  await renderAssignments();
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));

  expect(screen.getByRole('alert')).toHaveTextContent('Please correct the highlighted homework fields.');
  expect(screen.getByText('Enter a homework title.')).toBeInTheDocument();
  expect(screen.getByText('Select a module.')).toBeInTheDocument();
  expect(screen.getByText('Select a class.')).toBeInTheDocument();
  expect(screen.getByText('Add written instructions or attach a file.')).toBeInTheDocument();
  expect(screen.getByLabelText('Title')).toHaveFocus();
  expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
  expect(api.post).not.toHaveBeenCalled();
});

test('requires instructions or a file and validates attachment type and size', async () => {
  await renderAssignments();
  fillBaseForm('');
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));

  expect(screen.getByLabelText('Written instructions')).toHaveFocus();
  expect(screen.getByText('Add written instructions or attach a file.')).toBeInTheDocument();

  const executable = new File(['bad'], 'homework.exe', { type: 'application/octet-stream' });
  fireEvent.change(screen.getByLabelText('Attachment (optional)'), { target: { files: [executable] } });
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));
  expect(screen.getByLabelText('Attachment (optional)')).toHaveFocus();
  expect(screen.getByText(/Choose a PDF, DOC, DOCX/)).toBeInTheDocument();

  const largeFile = new File(['large'], 'large.pdf', { type: 'application/pdf' });
  Object.defineProperty(largeFile, 'size', { value: 10 * 1024 * 1024 + 1 });
  fireEvent.change(screen.getByLabelText('Attachment (optional)'), { target: { files: [largeFile] } });
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));
  expect(screen.getByLabelText('Attachment (optional)')).toHaveFocus();
  expect(screen.getByText('Attachment must be 10 MB or smaller.')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();

  const validFile = new File(['worksheet'], 'worksheet.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  fireEvent.change(screen.getByLabelText('Attachment (optional)'), { target: { files: [validFile] } });
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  expect(api.post.mock.calls[0][1].get('instructions')).toBe('');
  expect(api.post.mock.calls[0][1].get('attachment')).toBe(validFile);
});

test('keeps module, class, and student selections valid when the module changes', async () => {
  await renderAssignments();
  fireEvent.change(screen.getByLabelText('Module'), { target: { value: 'module-1' } });
  expect(screen.getByLabelText('Class')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'L5 SOD' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Individual student' }));
  fireEvent.change(screen.getByLabelText('Student'), { target: { value: 'student-1' } });

  fireEvent.change(screen.getByLabelText('Module'), { target: { value: 'module-3' } });
  expect(screen.getByLabelText('Class')).toHaveValue('');
  expect(screen.getByLabelText('Student')).toHaveValue('');
  expect(screen.getByRole('option', { name: 'L6 SOD' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'L5 SOD' })).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'L6 SOD' } });
  expect(screen.getByRole('option', { name: 'Clara Uwera (STU003)' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /Alice Uwase/ })).not.toBeInTheDocument();
});

test('mirrors server field errors without clearing the form', async () => {
  api.post.mockRejectedValue({
    response: { data: { message: 'This homework could not be saved.', fields: { title: 'Use a different title.', instructions: 'Shorten the instructions.' } } }
  });
  await renderAssignments();
  fillBaseForm();
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));

  expect(await screen.findByText('This homework could not be saved.')).toBeInTheDocument();
  expect(screen.getByText('Use a different title.')).toBeInTheDocument();
  expect(screen.getByText('Shorten the instructions.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('Title')).toHaveFocus());
  expect(screen.getByLabelText('Title')).toHaveValue('Fractions practice');
  expect(screen.getByLabelText('Written instructions')).toHaveValue('Complete the review questions.');
});

test('maps module authorization errors to the module selector and focuses it', async () => {
  api.post.mockRejectedValue({
    response: {
      data: {
        message: 'You must be assigned this module for the selected class before creating homework.',
        fields: { module: 'Select a module assigned to you.' }
      }
    }
  });
  await renderAssignments();
  fillBaseForm();
  fireEvent.click(screen.getByRole('button', { name: 'Assign homework' }));

  expect(await screen.findByText('Select a module assigned to you.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('Module')).toHaveFocus());
  expect(screen.getByLabelText('Module')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('Title')).toHaveValue('Fractions practice');
});

test('reviews a student-approved AI suggestion and confirms an official mark', async () => {
  const gradedHomework = {
    ...homework,
    grading: { enabled: true, assessment },
    submissions: [{
      _id: 'submission-1',
      student: { _id: 'student-1', name: 'Alice Uwase', studentId: 'STU001' },
      answer: 'Fractions show equal parts of a whole.',
      submittedAt: '2026-11-27T09:00:00.000Z',
      grade: {
        status: 'ready',
        suggestedMarks: 7.5,
        maximumMarks: 10,
        feedback: 'Correct, with a clear example.',
        studentReviewedAt: '2026-11-27T09:30:00.000Z'
      }
    }]
  };
  api.get.mockResolvedValue({ data: [gradedHomework] });
  api.post.mockResolvedValue({ data: { message: 'Official mark confirmed and the student was notified.' } });
  await renderAssignments();

  expect(screen.getByText('Provisional AI suggestion:')).toBeInTheDocument();
  const marksInput = screen.getByLabelText('Official marks');
  fireEvent.change(marksInput, { target: { value: '12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm official mark' }));
  expect(screen.getByText('Enter a mark between 0 and 10.')).toBeInTheDocument();
  expect(marksInput).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.change(marksInput, { target: { value: '8.25' } });
  fireEvent.change(screen.getByLabelText('Feedback to student'), { target: { value: 'Strong working and explanation.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm official mark' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith(
    '/teacher/homework/homework-1/submissions/submission-1/approve',
    { marks: 8.25, feedback: 'Strong working and explanation.' }
  ));
  expect(await screen.findByText('Official mark confirmed and the student was notified.')).toBeInTheDocument();
});

test('shows history loading and empty states', async () => {
  let resolveHistory;
  api.get.mockReturnValueOnce(new Promise((resolve) => { resolveHistory = resolve; }));
  render(<TeacherAssignments moduleAssignments={moduleAssignments} students={students} />);

  expect(screen.getByRole('status')).toHaveTextContent('Loading assignment history…');
  await act(async () => { resolveHistory({ data: [] }); });
  expect(await screen.findByText('No homework has been assigned yet.')).toBeInTheDocument();
});

test('shows a history error and retries the request', async () => {
  api.get
    .mockRejectedValueOnce({ response: { data: { message: 'History is unavailable.' } } })
    .mockResolvedValueOnce({ data: [] });
  render(<TeacherAssignments moduleAssignments={moduleAssignments} students={students} />);

  expect(await screen.findByRole('alert')).toHaveTextContent('History is unavailable.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No homework has been assigned yet.')).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(2);
});

test('downloads authenticated blobs with a safe filename, revokes URLs, and shows per-item errors', async () => {
  let resolveDownload;
  let downloadedFilename;
  const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    downloadedFilename = this.download;
  });
  await renderAssignments();
  api.get.mockReturnValueOnce(new Promise((resolve) => { resolveDownload = resolve; }));

  const button = screen.getByRole('button', { name: `Download attachment for ${homework.title}` });
  fireEvent.click(button);
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('aria-busy', 'true');
  expect(button).toHaveTextContent('Downloading…');
  expect(api.get).toHaveBeenCalledWith('/teacher/homework/homework-1/attachment', { responseType: 'blob' });

  const blob = new Blob(['attachment'], { type: 'application/pdf' });
  await act(async () => { resolveDownload({ data: blob }); });
  await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
  expect(downloadedFilename).toBe('chapter-4.pdf');
  expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:homework'));
  expect(await screen.findByText('Download started.')).toBeInTheDocument();

  api.get.mockRejectedValueOnce({ response: { data: { message: 'Attachment is unavailable.' } } });
  fireEvent.click(button);
  expect(await screen.findByText('Attachment is unavailable.')).toBeInTheDocument();
  expect(button).toBeEnabled();
});
