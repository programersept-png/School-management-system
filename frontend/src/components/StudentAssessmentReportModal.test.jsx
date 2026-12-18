import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import StudentAssessmentReportModal from './StudentAssessmentReportModal';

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

test('shows the learner assessment report with this student’s marks and print option', () => {
  const onClose = jest.fn();
  const print = jest.spyOn(window, 'print').mockImplementation(() => {});
  render(<StudentAssessmentReportModal report={report} onClose={onClose} />);

  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByText("LEARNER'S ASSESSMENT REPORT")).toBeInTheDocument();
  expect(screen.getByText('Programer Sept')).toBeInTheDocument();
  expect(screen.getByText('83.7 / 100.0')).toBeInTheDocument();
  expect(screen.getByText('1 / 2')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Print / Save PDF' }));
  expect(print).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('assessment-report-workspace')).toHaveStyle({
    '--learner-report-print-scale': '1'
  });
  fireEvent(window, new Event('afterprint'));
  expect(document.body).not.toHaveClass('learner-report-printing');

  fireEvent.click(screen.getByRole('button', { name: 'Close assessment report' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  print.mockRestore();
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
  expect(screen.getByRole('cell', { name: '83.7%' })).toBeInTheDocument();
  expect(screen.getByText('Excellent')).toBeInTheDocument();
  expect(screen.getByText('Total weights of assessed modules')).toBeInTheDocument();
  expect(screen.getByText("Class Teacher's Comments & Signature")).toBeInTheDocument();
  expect(screen.getByText('Promoted at 1st sitting')).toBeInTheDocument();
  expect(screen.getByText('School Manager')).toBeInTheDocument();
});
