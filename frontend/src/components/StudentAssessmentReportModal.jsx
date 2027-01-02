import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaDownload, FaTimes } from 'react-icons/fa';
import {
  AssessmentReportCard,
  DEFAULT_REPORT_COLUMNS,
  getReportColumns
} from './LearnerAssessmentReport';
import reportStyles from './LearnerAssessmentReport.module.css';
import styles from './StudentAssessmentReportModal.module.css';
import { downloadFlattenedPdf, getLearnerReportPdfFilename } from '../utils/flattenedPdf';

const StudentAssessmentReportModal = ({ report, columns: suppliedColumns, title = "My learner's assessment report", onClose }) => {
  const workspaceRef = useRef(null);
  const [portalRoot, setPortalRoot] = useState(null);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const columns = getReportColumns(suppliedColumns || DEFAULT_REPORT_COLUMNS);

  useEffect(() => {
    const root = document.createElement('div');
    root.id = 'student-assessment-report-portal';
    document.body.appendChild(root);
    setPortalRoot(root);
    return () => root.remove();
  }, []);

  const downloadPdf = useCallback(async () => {
    const reportElement = workspaceRef.current?.querySelector('[data-print-report]');
    if (!reportElement) {
      setPdfError('The report card is not ready to download.');
      return;
    }

    setPdfGenerating(true);
    setPdfError('');
    try {
      await downloadFlattenedPdf([reportElement], getLearnerReportPdfFilename(report), {
        fitSinglePage: true,
        singleReportCardLayout: true
      });
    } catch (error) {
      const detail = error instanceof Error ? ` ${error.message}` : '';
      setPdfError(`Unable to generate the flattened PDF.${detail}`);
    } finally {
      setPdfGenerating(false);
    }
  }, [report]);

  if (!portalRoot) return null;

  return (
    createPortal(<div className={styles.backdrop} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-assessment-report-title"
        onKeyDown={(event) => event.key === 'Escape' && onClose()}
      >
        <header className={styles.header}>
          <div>
            <h2 id="student-assessment-report-title">{title}</h2>
            <p>{report.reportType === 'annual' ? 'Annual report' : `${report.term} midterm`} · {report.academicYear}</p>
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.printButton} onClick={downloadPdf} disabled={pdfGenerating}>
              <FaDownload /> {pdfGenerating ? 'Generating PDF…' : 'Download flattened PDF'}
            </button>
            <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close assessment report"><FaTimes /></button>
          </div>
        </header>
        <p className={styles.pdfNote}>Image-only PDF: text is not selectable or editable in normal PDF viewers. It is not tamper-proof.</p>
        {pdfError && <p className={styles.pdfError} role="alert">{pdfError}</p>}
        {pdfGenerating && <p className={styles.pdfStatus} role="status">Preparing the flattened report PDF…</p>}
        <div className={styles.reportScroll}>
          <div ref={workspaceRef} className={reportStyles.workspace} data-testid="assessment-report-workspace">
            <AssessmentReportCard report={report} columns={columns} compact />
          </div>
        </div>
      </section>
    </div>, portalRoot)
  );
};

export default StudentAssessmentReportModal;
