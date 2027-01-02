export const getLearnerReportPdfFilename = (report) => {
  const studentName = String(report.student?.name || 'Learner')
    .replace(/[<>:"/\\|?*]/g, '-')
    .trim() || 'Learner';
  const period = report.reportType === 'annual' ? 'Annual' : `${report.term || 'Midterm'} Midterm`;
  const academicYear = report.academicYear ? ` - ${report.academicYear}` : '';
  return `${studentName} - ${period}${academicYear} Report Card.pdf`;
};

const createSingleReportCapture = (element) => {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'absolute';
  wrapper.style.top = '0';
  wrapper.style.left = '-20000px';
  wrapper.style.width = '170mm';
  wrapper.style.background = '#fff';
  wrapper.style.color = '#111827';
  wrapper.style.pointerEvents = 'none';

  const clone = element.cloneNode(true);
  Object.assign(clone.style, {
    boxSizing: 'border-box',
    width: '170mm',
    maxWidth: 'none',
    minWidth: '0',
    margin: '0',
    padding: '2mm',
    border: '1px solid #111827',
    borderRadius: '0',
    boxShadow: 'none',
    overflow: 'visible',
    animation: 'none'
  });

  const hasClassFragment = (node, fragment) => [...node.classList].some((className) => className.includes(fragment));
  clone.querySelectorAll('*').forEach((node) => {
    if (hasClassFragment(node, 'tableWrap')) {
      node.style.setProperty('overflow', 'visible', 'important');
    }
    if (hasClassFragment(node, 'reportTable')) {
      node.style.setProperty('width', '100%', 'important');
      node.style.setProperty('min-width', '0', 'important');
      node.style.setProperty('font-size', '5pt', 'important');
    }
    if (hasClassFragment(node, 'midtermIdentityTable')) {
      node.style.setProperty('font-size', '7pt', 'important');
    }
  });

  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);
  return { element: clone, cleanup: () => wrapper.remove() };
};

export const downloadFlattenedPdf = async (reportElements, fileName, { fitSinglePage = false, pageMargin = 14, singleReportCardLayout = false } = {}) => {
  const elements = Array.from(reportElements || []);
  if (!elements.length) throw new Error('No report card is available to export.');

  const [html2canvasModule, jsPdfModule] = await Promise.all([
    import('html2canvas'),
    import('jspdf')
  ]);
  const html2canvas = html2canvasModule.default || html2canvasModule;
  const { jsPDF } = jsPdfModule;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  let hasPage = false;

  for (const element of elements) {
    const preparedCapture = singleReportCardLayout && fitSinglePage && elements.length === 1
      ? createSingleReportCapture(element)
      : null;
    let reportCanvas;
    try {
      reportCanvas = await html2canvas(preparedCapture?.element || element, {
        backgroundColor: '#ffffff',
        logging: false,
        scale: 2,
        useCORS: true
      });
    } finally {
      preparedCapture?.cleanup();
    }
    if (!reportCanvas.width || !reportCanvas.height) {
      throw new Error('The report card could not be rendered as an image.');
    }

    if (fitSinglePage && elements.length === 1) {
      const availableWidth = pageWidth - pageMargin * 2;
      const availableHeight = pageHeight - pageMargin * 2;
      const scale = Math.min(
        availableWidth / reportCanvas.width,
        availableHeight / reportCanvas.height
      );
      const imageWidth = reportCanvas.width * scale;
      const imageHeight = reportCanvas.height * scale;
      pdf.addImage(
        reportCanvas.toDataURL('image/png'),
        'PNG',
        (pageWidth - imageWidth) / 2,
        (pageHeight - imageHeight) / 2,
        imageWidth,
        imageHeight
      );
      hasPage = true;
      continue;
    }

    const pointsPerPixel = pageWidth / reportCanvas.width;
    const sourcePageHeight = Math.max(1, Math.floor(pageHeight / pointsPerPixel));
    for (let offsetY = 0; offsetY < reportCanvas.height; offsetY += sourcePageHeight) {
      const sliceHeight = Math.min(sourcePageHeight, reportCanvas.height - offsetY);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = reportCanvas.width;
      pageCanvas.height = sliceHeight;
      const context = pageCanvas.getContext('2d');
      if (!context) throw new Error('The browser could not prepare a PDF page.');

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      context.drawImage(
        reportCanvas,
        0,
        offsetY,
        reportCanvas.width,
        sliceHeight,
        0,
        0,
        reportCanvas.width,
        sliceHeight
      );

      if (hasPage) pdf.addPage();
      pdf.addImage(
        pageCanvas.toDataURL('image/png'),
        'PNG',
        0,
        0,
        pageWidth,
        sliceHeight * pointsPerPixel
      );
      hasPage = true;
    }
  }

  pdf.save(fileName);
};
