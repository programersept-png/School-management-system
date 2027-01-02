import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FaDownload, FaExclamationTriangle, FaGraduationCap, FaSyncAlt } from 'react-icons/fa';
import { AssessmentReportCard, DEFAULT_REPORT_COLUMNS, getReportColumns } from '../components/LearnerAssessmentReport';
import api from '../services/api';
import { useSchoolBranding } from '../services/schoolBranding';
import { downloadFlattenedPdf, getLearnerReportPdfFilename } from '../utils/flattenedPdf';
import styles from './SharedReportPage.module.css';

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};

const SharedReportPage = () => {
  const { token = '' } = useParams();
  const branding = useSchoolBranding();
  const reportCardRef = useRef(null);
  const [report, setReport] = useState(null);
  const [expiresAt, setExpiresAt] = useState(null);
  const [error, setError] = useState('');
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const downloadReportPdf = async () => {
    const reportElement = reportCardRef.current?.querySelector('[data-print-report]') || reportCardRef.current;
    if (!reportElement) return;
    setPdfGenerating(true);
    setPdfError('');
    try {
      const fileName = getLearnerReportPdfFilename({
        student: { name: report.studentName || report.payload?.student?.name || 'Learner' },
        reportType: report.payload?.reportType,
        term: report.term || report.payload?.term,
        academicYear: report.payload?.academicYear
      });
      await downloadFlattenedPdf([reportElement], fileName, {
        fitSinglePage: true,
        singleReportCardLayout: true
      });
    } catch (pdfGenerationError) {
      setPdfError(pdfGenerationError instanceof Error ? pdfGenerationError.message : 'Unable to generate this report PDF.');
    } finally {
      setPdfGenerating(false);
    }
  };

  useEffect(() => {
    let active = true;
    api.get(`/reports/public/learner-cards/${encodeURIComponent(token)}`)
      .then(({ data }) => {
        if (!active) return;
        setReport(data.report || null);
        setExpiresAt(data.expiresAt || null);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'This report link is invalid or has expired.');
      });
    return () => { active = false; };
  }, [token]);

  if (report) {
    return (
      <main className={styles.reportBackdrop}>
        <section className={styles.reportPage} aria-label="Shared learner midterm report card">
          <header className={styles.reportHeader}>
            <div className={styles.crest}><FaGraduationCap aria-hidden="true" /></div>
            <div><span>{branding.schoolName}</span><h1>Secure report card</h1><p>Download a PDF copy of this report card.</p></div>
            <aside>Link expires<br /><strong>{formatDate(expiresAt)}</strong></aside>
            <button type="button" className={styles.downloadButton} onClick={downloadReportPdf} disabled={pdfGenerating}>
              {pdfGenerating ? <FaSyncAlt className={styles.spinning} aria-hidden="true" /> : <FaDownload aria-hidden="true" />}
              {pdfGenerating ? 'Generating PDF…' : 'Download generated PDF'}
            </button>
          </header>
          {pdfError && <p className={styles.pdfError} role="alert"><FaExclamationTriangle aria-hidden="true" /> {pdfError}</p>}
          <div className={styles.reportCard} ref={reportCardRef}>
            <AssessmentReportCard
              report={report.payload}
              columns={getReportColumns(report.columns?.length ? report.columns : DEFAULT_REPORT_COLUMNS)}
              compact
            />
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-live="polite">
        <div className={styles.crest}><FaGraduationCap aria-hidden="true" /></div>
        <span className={styles.schoolName}>{branding.schoolName}</span>
        {error ? (
          <>
            <span className={styles.errorIcon}><FaExclamationTriangle aria-hidden="true" /></span>
            <h1>Report link unavailable</h1>
            <p>{error}</p>
            <Link className={styles.homeLink} to="/">Open school portal</Link>
          </>
        ) : (
          <>
            <FaSyncAlt className={styles.spinner} aria-hidden="true" />
            <h1>Opening report card</h1>
            <p>Loading the secure report shared by your school.</p>
          </>
        )}
      </section>
    </main>
  );
};

export default SharedReportPage;
