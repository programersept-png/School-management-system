import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import StudentDashboard from './StudentDashboard';
import api from '../services/api';

jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn()
}));

jest.mock('../services/api', () => ({
  get: jest.fn()
}));

jest.mock('../components/Sidebar', () => ({ menuItems, onNavigate }) => (
  <nav>
    {menuItems.map((item) => (
      <button key={item.name} type="button" onClick={() => onNavigate(item.name)}>{item.name}</button>
    ))}
  </nav>
));

jest.mock('../components/AttendanceQrScanner', () => () => null);
jest.mock('../components/StudentAssignments', () => () => null);
jest.mock('../components/online-assessments/StudentAssessmentList', () => () => null);
jest.mock('../components/PortalMessages', () => () => null);
jest.mock('../components/ProfilePictureEditor', () => () => null);

const publishedReport = (format) => ({
  _id: `report-${format}`,
  reportTypeLabel: 'Learner Report Card',
  format,
  academicYear: '2026-2027',
  term: 'Term 1',
  className: 'L5 SODA',
  publishedAt: '2026-12-01T10:00:00.000Z',
  payload: {
    kind: 'class-report-cards',
    school: { name: 'Mubuga School' },
    cards: [{
      student: { name: 'Test Student', studentId: 'STU0001' },
      learner: {
        subjects: [{
          name: 'Mathematics',
          catObtainedMarks: 20,
          catMaximumMarks: 30,
          cocaObtainedMarks: 50,
          cocaMaximumMarks: 70,
          obtainedMarks: 70,
          maximumMarks: 100,
          percentage: 70,
          grade: 'B',
          remark: 'Good'
        }],
        totalObtainedMarks: 70,
        totalMaximumMarks: 100,
        percentage: 70,
        grade: 'B',
        remark: 'Good'
      }
    }]
  }
});

beforeEach(() => {
  localStorage.setItem('userInfo', JSON.stringify({
    token: 'student-token',
    role: 'student',
    name: 'Test Student'
  }));
  api.get.mockImplementation((url) => {
    if (url === '/student/dashboard') {
      return Promise.resolve({
        data: {
          profile: { name: 'Test Student', studentId: 'STU0001', class: 'L5 SODA', behaviorStatus: 'Good' },
          marks: [],
          attendance: { records: [], counts: {}, total: 0, percentage: null },
          messages: [],
          recipients: [],
          incidents: [],
          average: null
        }
      });
    }
    if (url === '/student/published-reports') {
      return Promise.resolve({
        data: { reports: ['PDF', 'Excel', 'SMS', 'JSON'].map(publishedReport) }
      });
    }
    return Promise.resolve({ data: {} });
  });
  URL.createObjectURL = jest.fn(() => 'blob:report');
  URL.revokeObjectURL = jest.fn();
});

afterEach(() => {
  localStorage.clear();
  jest.restoreAllMocks();
});

test('downloads published report cards in their selected format', async () => {
  const downloadedFiles = [];
  jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function recordDownload() {
    downloadedFiles.push(this.download);
  });
  const printWindow = {
    document: {
      open: jest.fn(),
      write: jest.fn(),
      close: jest.fn()
    },
    focus: jest.fn(),
    print: jest.fn()
  };
  jest.spyOn(window, 'open').mockReturnValue(printWindow);

  render(<StudentDashboard />);
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/student/dashboard'));
  fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
  expect(await screen.findByText('Published school reports')).toBeInTheDocument();

  for (const [format, extension] of [['Excel', '.xls'], ['SMS', '.txt'], ['JSON', '.json']]) {
    fireEvent.click(screen.getByRole('button', { name: `Download ${format}` }));
    expect(downloadedFiles.some((filename) => filename.endsWith(extension))).toBe(true);
    expect(URL.createObjectURL).toHaveBeenLastCalledWith(expect.objectContaining({ type: expect.any(String) }));
  }

  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  expect(window.open).toHaveBeenCalledWith('', '_blank');
  expect(printWindow.document.write).toHaveBeenCalledWith(expect.stringContaining('Test Student'));
  expect(printWindow.document.write).toHaveBeenCalledWith(expect.stringContaining('Mathematics'));
  printWindow.onload();
  expect(printWindow.print).toHaveBeenCalled();
});
