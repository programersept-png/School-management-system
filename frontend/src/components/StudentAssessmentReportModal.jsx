import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaPrint, FaTimes } from 'react-icons/fa';
import {
  AssessmentReportCard,
  DEFAULT_REPORT_COLUMNS,
  getReportColumns
} from './LearnerAssessmentReport';
import reportStyles from './LearnerAssessmentReport.module.css';
import styles from './StudentAssessmentReportModal.module.css';

const StudentAssessmentReportModal = ({ report, columns: suppliedColumns, title = "My learner's assessment report", onClose }) => {
  const workspaceRef = useRef(null);
  const [portalRoot, setPortalRoot] = useState(null);
  const columns = getReportColumns(suppliedColumns || DEFAULT_REPORT_COLUMNS);

  useEffect(() => {
    const root = document.createElement('div');
    root.id = 'student-assessment-report-portal';
    document.body.appendChild(root);
    setPortalRoot(root);
    return () => root.remove();
  }, []);

  const printReport = () => {
    if (!workspaceRef.current) return;
    const reportPage = 'student-report';
    const previousTitle = document.title;
    const studentName = report.student?.name || 'Learner';
    const reportPeriod = report.reportType === 'annual' ? 'Annual' : `${report.term || 'Midterm'} Midterm`;
    document.title = `${studentName} - ${reportPeriod} Report Card`;
    const reportElement = workspaceRef.current.querySelector('[data-print-report]');
    const tableWidth = reportElement?.querySelector('table')?.scrollWidth || 0;
    const reportWidth = Math.max(reportElement?.scrollWidth || 0, tableWidth, 1);
    const printScale = reportElement
      ? Math.min(1, 1080 / Math.max(reportElement.scrollHeight, 1), 750 / reportWidth)
      : 1;
    const previousStyles = [];
    for (let element = workspaceRef.current; element; element = element.parentElement) {
      previousStyles.push({
        element,
        page: element.style.page,
        position: element.style.position,
        top: element.style.top,
        left: element.style.left,
        width: element.style.width,
        printScale: element.style.getPropertyValue('--learner-report-print-scale'),
        printScalePriority: element.style.getPropertyPriority('--learner-report-print-scale'),
        printWidth: element.style.getPropertyValue('--learner-report-print-width'),
        printWidthPriority: element.style.getPropertyPriority('--learner-report-print-width')
      });
      element.style.page = reportPage;
      if (element === workspaceRef.current) {
        element.style.position = 'absolute';
        element.style.top = '0';
        element.style.left = '0';
        element.style.width = '100%';
        element.style.setProperty('--learner-report-print-scale', String(printScale));
        element.style.setProperty('--learner-report-print-width', `${100 / printScale}%`);
      } else {
        element.style.position = 'static';
      }
    }

    const restorePrintLayout = () => {
      document.body.classList.remove('learner-report-printing');
      document.title = previousTitle;
      previousStyles.forEach(({
        element,
        page,
        position,
        top,
        left,
        width,
        printScale,
        printScalePriority,
        printWidth,
        printWidthPriority
      }) => {
        element.style.page = page;
        element.style.position = position;
        element.style.top = top;
        element.style.left = left;
        element.style.width = width;
        if (printScale) {
          element.style.setProperty('--learner-report-print-scale', printScale, printScalePriority);
        } else {
          element.style.removeProperty('--learner-report-print-scale');
        }
        if (printWidth) {
          element.style.setProperty('--learner-report-print-width', printWidth, printWidthPriority);
        } else {
          element.style.removeProperty('--learner-report-print-width');
        }
      });
      window.removeEventListener('afterprint', restorePrintLayout);
    };

    document.body.classList.add('learner-report-printing');
    window.addEventListener('afterprint', restorePrintLayout);
    window.print();
  };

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
            <button type="button" className={styles.printButton} onClick={printReport}><FaPrint /> Download / Print PDF</button>
            <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close assessment report"><FaTimes /></button>
          </div>
        </header>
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
