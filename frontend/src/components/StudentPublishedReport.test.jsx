import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import StudentPublishedReport from './StudentPublishedReport';

const report = {
  reportTypeLabel: 'Term report card',
  academicYear: '2026-2027',
  term: 'Term 1',
  className: 'L5 SODA',
  publishedAt: '2026-12-17T08:00:00.000Z',
  payload: {
    kind: 'class-report-cards',
    title: 'Learner Assessment Report',
    school: { name: 'Mubuga Technical Secondary School' },
    cards: [{
      student: { name: 'Programer Sept', studentId: 'STU001' },
      learner: {
        name: 'Programer Sept',
        totalObtainedMarks: 83.7,
        totalMaximumMarks: 100,
        percentage: 83.7,
        grade: 'A',
        position: 1,
        classSize: 2,
        subjects: [{
          name: 'Blockchain',
          code: 'CCMBF501',
          obtainedMarks: 83.7,
          maximumMarks: 100,
          formativeObtainedMarks: 65,
          formativeMaximumMarks: 100,
          percentage: 83.7,
          grade: 'A',
          remark: 'Excellent'
        }]
      }
    }]
  }
};

test('shows a published class report card on the page and closes the viewer', () => {
  const onClose = jest.fn();
  const onDownload = jest.fn();
  render(<StudentPublishedReport report={report} onClose={onClose} onDownload={onDownload} />);

  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByText('Programer Sept')).toBeInTheDocument();
  expect(screen.getByText('1 / 2')).toBeInTheDocument();
  expect(screen.getByText('Blockchain')).toBeInTheDocument();
  expect(screen.getAllByText('83.7 / 100')).toHaveLength(2);
  expect(screen.getByText('65 / 100')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Download report' }));
  expect(onDownload).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Close report' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});
