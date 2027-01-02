import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { downloadFlattenedPdf } from '../utils/flattenedPdf';
import StudentAssessmentReportModal from './StudentAssessmentReportModal';

jest.mock('../utils/flattenedPdf', () => ({
  downloadFlattenedPdf: jest.fn().mockResolvedValue(undefined),
  getLearnerReportPdfFilename: jest.fn(() => 'Programer Sept - Term 1 Midterm Report Card.pdf')
}));

const report = {
  generatedAt: '2026-12-17T08:00:00.000Z',
  academicYear: '2026-2027',
  reportType: 'term',
  term: 'Term 1',
  school: {
    name: 'Mubuga Technical Secondary School',
    sector: 'ICT AND MULTIMEDIA',
    qualificationTitle: 'TVET CERTIFICATE IV IN SOFTWARE DEVELOPMENT',
    trade: 'SOFTWARE DEVELOPMENT',
    rqfLevel: 'Level 4',
    headteacherName: 'Headteacher'
  },
  student: {
    _id: 'student-1',
    studentId: 'STU001',
    name: 'Programer Sept',
    class: 'L5 SODA',
    stream: ''
  },
  competencySections: ['Elective Competencies', 'Complementary Competencies', 'Specific Competencies', 'General Competencies'],
  modules: [{
    _id: 'module-1',
    code: 'CCMBF501',
    name: 'Blockchain',
    section: 'Specific Competencies',
    selected: { maximumMarks: 100, marks: 83.7, percentage: 83.7, remark: 'Excellent' },
    terms: { 'Term 1': { percentage: 83.7 } },
    annual: null
  }],
  summary: {
    totalWeights: 10,
    total: 83.7,
    maximumMarks: 100,
    percentage: 83.7,
    position: 1,
    classSize: 2,
    previousPosition: null,
    positionChange: null,
    previousPercentage: null,
    positionChangeStatus: 'No previous result',
    status: 'Pass',
    remark: 'Excellent'
  },
  conduct: {
    obtainedMarks: 37,
    maximumMarks: 40,
    percentage: 92.5,
    remark: '',
    adjustmentCount: 1,
    terms: []
  },
  policy: { moduleWeight: 10, passingPercentage: 50 },
  classTeacherRemarks: '',
  approvedComments: null
};

test('shows the learner assessment report and downloads a flattened PDF', async () => {
  const onClose = jest.fn();
  downloadFlattenedPdf.mockClear();
  render(<StudentAssessmentReportModal report={report} onClose={onClose} />);

  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByText("LEARNER'S MIDTERM ASSESSMENT REPORT")).toBeInTheDocument();
  expect(screen.getByText('Programer Sept')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /Blockchain.*83\.7%/ })).toBeInTheDocument();
  expect(screen.getByText('1 / 2')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Download flattened PDF' }));
  await waitFor(() => expect(downloadFlattenedPdf).toHaveBeenCalledTimes(1));
  expect(downloadFlattenedPdf.mock.calls[0][0]).toHaveLength(1);
  expect(screen.getByText(/Image-only PDF/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Close assessment report' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('waits for a manual click before downloading a PDF from report history', async () => {
  downloadFlattenedPdf.mockClear();
  render(<StudentAssessmentReportModal report={report} onClose={jest.fn()} />);

  await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
  expect(downloadFlattenedPdf).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Download flattened PDF' }));
  await waitFor(() => expect(downloadFlattenedPdf).toHaveBeenCalledTimes(1));
});

test('shows an error when flattened PDF generation fails', async () => {
  downloadFlattenedPdf.mockRejectedValueOnce(new Error('Canvas export failed.'));
  render(<StudentAssessmentReportModal report={report} onClose={jest.fn()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Download flattened PDF' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Canvas export failed.');
});

test('renders annual marks in a grouped term-by-term report table', () => {
  const annualReport = {
    ...report,
    reportType: 'annual',
    term: 'Annual',
    modules: [{
      ...report.modules[0],
      terms: {
        'Term 1': { formativePercentage: 65, integratedPercentage: 95, comprehensivePercentage: null, percentage: 83.7 },
        'Term 2': { formativePercentage: 70, integratedPercentage: 90, comprehensivePercentage: 85, percentage: 82 },
        'Term 3': { formativePercentage: 75, integratedPercentage: 92, comprehensivePercentage: 88, percentage: 85 }
      },
      annual: { percentage: 83.6, remark: 'Excellent' }
    }],
    conduct: {
      ...report.conduct,
      terms: [
        { term: 'Term 1', obtainedMarks: 37, maximumMarks: 40, percentage: 92.5 },
        { term: 'Term 2', obtainedMarks: 38, maximumMarks: 40, percentage: 95 },
        { term: 'Term 3', obtainedMarks: 39, maximumMarks: 40, percentage: 97.5 }
      ]
    }
  };
  annualReport.summary = { ...report.summary, percentage: 83.6 };
  render(<StudentAssessmentReportModal report={annualReport} onClose={jest.fn()} />);

  expect(screen.getByRole('columnheader', { name: 'Term 1' })).toHaveAttribute('colspan', '4');
  expect(screen.getByRole('columnheader', { name: 'Term 2' })).toHaveAttribute('colspan', '4');
  expect(screen.getByRole('columnheader', { name: 'Term 3' })).toHaveAttribute('colspan', '4');
  expect(screen.getByRole('columnheader', { name: 'Annual' })).toHaveAttribute('colspan', '2');
  expect(screen.getAllByRole('columnheader', { name: 'Formative' })).toHaveLength(3);
  expect(screen.getAllByRole('cell', { name: '83.7%' })).toHaveLength(2);
  expect(screen.getByText('Excellent')).toBeInTheDocument();
  expect(screen.getByText('Total weights of assessed modules')).toBeInTheDocument();
  expect(screen.getByText("Class Teacher's Comments & Signature")).toBeInTheDocument();
});
