import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { downloadFlattenedPdf, getLearnerReportPdfFilename } from './flattenedPdf';

jest.mock('html2canvas', () => jest.fn());
jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));

describe('flattened learner report PDFs', () => {
  let mockPdf;
  let addImage;
  let addPage;
  let save;

  beforeEach(() => {
    addImage = jest.fn();
    addPage = jest.fn();
    save = jest.fn();
    mockPdf = {
      internal: { pageSize: { getWidth: () => 595.28, getHeight: () => 841.89 } },
      addImage,
      addPage,
      save
    };
    jsPDF.mockImplementation(() => mockPdf);
    html2canvas.mockResolvedValue({ width: 600, height: 1200 });
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      drawImage: jest.fn(),
      fillRect: jest.fn(),
      fillStyle: ''
    }));
    jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,report');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  test('rasterizes report cards and splits tall reports into image-only PDF pages', async () => {
    const card = document.createElement('article');
    await downloadFlattenedPdf([card], 'learner-report.pdf');

    expect(html2canvas).toHaveBeenCalledWith(card, expect.objectContaining({
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true
    }));
    expect(addImage).toHaveBeenCalledTimes(2);
    expect(addImage).toHaveBeenCalledWith(
      'data:image/png;base64,report',
      'PNG',
      0,
      0,
      595.28,
      expect.any(Number)
    );
    expect(addPage).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('learner-report.pdf');
  });

  test('uses a safe descriptive filename for the learner and report period', () => {
    expect(getLearnerReportPdfFilename({
      student: { name: 'Amina / Student' },
      reportType: 'term',
      term: 'Term 1',
      academicYear: '2026-2027'
    })).toBe('Amina - Student - Term 1 Midterm - 2026-2027 Report Card.pdf');
  });
});
