import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FaExclamationTriangle, FaGraduationCap, FaPrint, FaSyncAlt } from 'react-icons/fa';
import { AssessmentReportCard, DEFAULT_REPORT_COLUMNS, getReportColumns } from '../components/LearnerAssessmentReport';
import api from '../services/api';
import { useSchoolBranding } from '../services/schoolBranding';
import styles from './SharedReportPage.module.css';

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};

const SharedReportPage = () => {
  const { token = '' } = useParams();
  const branding = useSchoolBranding();
  const [report, setReport] = useState(null);
  const [expiresAt, setExpiresAt] = useState(null);
  const [error, setError] = useState('');

  const printReport = () => {
    const previousTitle = document.title;
    const studentName = report.studentName || report.payload?.student?.name || 'Learner';
    const term = report.term || report.payload?.term || 'Midterm';
    const reportType = report.payload?.reportType === 'annual' || term === 'Annual' ? 'Annual' : 'Midterm';
    const reportPeriod = reportType === 'Annual' ? 'Annual' : `${term} Midterm`;
    const reportTitle = `${studentName} - ${reportPeriod} Report Card`;
    const restorePrintState = () => {
      document.body.classList.remove('shared-report-printing');
      document.title = previousTitle;
    };
    document.title = reportTitle;
    document.body.classList.add('shared-report-printing');
    window.addEventListener('afterprint', restorePrintState, { once: true });
    window.print();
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
            <div><span>{branding.schoolName}</span><h1>Secure report card</h1><p>Anyone with this private link can view the full report until it expires. Choose Save as PDF in the print dialog to download a copy.</p></div>
            <aside>Link expires<br /><strong>{formatDate(expiresAt)}</strong></aside>
            <button type="button" className={styles.printButton} onClick={printReport}>
              <FaPrint aria-hidden="true" /> Download / Print PDF
            </button>
          </header>
          <div className={styles.reportCard}>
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
