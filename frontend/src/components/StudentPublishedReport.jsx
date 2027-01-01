import React, { useEffect, useState } from 'react';
import { FaDownload, FaTimes } from 'react-icons/fa';
import styles from './StudentPublishedReport.module.css';

const formatValue = (value) => (
  value === null || value === undefined || value === '' ? '—' : value
);

const getReportCard = (payload) => {
  if (payload?.kind === 'class-report-cards') return payload.cards?.[0] || null;
  if (payload?.learner) {
    return {
      student: payload.student,
      learner: payload.learner,
      approvedComment: payload.approvedComment,
      columns: payload.columns,
      rows: payload.rows
    };
  }
  return null;
};

const StudentPublishedReport = ({ report, onClose, onDownload, sourceLabel = 'Published by your school', downloadLabel = 'Download report' }) => {
  const [logoFailed, setLogoFailed] = useState(false);
  const payload = report.payload || {};
  const card = getReportCard(payload);
  const learner = card?.learner;
  const student = card?.student || payload.student || {};
  const subjects = learner?.subjects || [];
  const columns = card?.columns || payload.columns || [];
  const rows = card?.rows || payload.rows || [];
  const remarks = payload.classTeacherRemarks
    || card?.approvedComment?.comments?.classTeacherRemarks
    || learner?.conduct?.teacherRemarks
    || '';

  useEffect(() => setLogoFailed(false), [payload.school?.logoUrl]);

  return (
    <div className={styles.backdrop} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-published-report-title"
        onKeyDown={(event) => event.key === 'Escape' && onClose()}
      >
        <header className={styles.dialogHeader}>
          <div>
            <span className={styles.eyebrow}>{sourceLabel}</span>
            <h2 id="student-published-report-title">{payload.title || report.reportTypeLabel || 'Report card'}</h2>
          </div>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close report">
            <FaTimes />
          </button>
        </header>

        <div className={styles.reportContent}>
          <div className={styles.schoolBrand}>
            {payload.school?.logoUrl && !logoFailed && <img src={payload.school.logoUrl} alt={`${payload.school?.name || 'School'} logo`} onError={() => setLogoFailed(true)} />}
            <div>
              <h3>{payload.school?.name || 'Mubuga Technical Secondary School'}</h3>
              {payload.school?.motto && <p>{payload.school.motto}</p>}
            </div>
          </div>

          <dl className={styles.reportMeta}>
            <div><dt>Student</dt><dd>{student.name || learner?.name || '—'}</dd></div>
            <div><dt>Student ID</dt><dd>{student.studentId || learner?.registrationNumber || '—'}</dd></div>
            <div><dt>Class</dt><dd>{report.className || learner?.class || payload.className || '—'}</dd></div>
            <div><dt>Academic year</dt><dd>{report.academicYear || payload.academicYear || '—'}</dd></div>
            <div><dt>Term</dt><dd>{report.term || payload.term || '—'}</dd></div>
            <div><dt>{report.publishedAt ? 'Published' : 'Generated'}</dt><dd>{report.publishedAt || report.generatedAt ? new Date(report.publishedAt || report.generatedAt).toLocaleDateString() : '—'}</dd></div>
            <div><dt>Sector</dt><dd>{payload.school?.sector || '—'}</dd></div>
            <div><dt>Trade</dt><dd>{payload.school?.trade || '—'}</dd></div>
            <div><dt>Qualification</dt><dd>{payload.school?.qualificationTitle || '—'}</dd></div>
            <div><dt>RQF level</dt><dd>{payload.school?.rqfLevel || '—'}</dd></div>
            <div><dt>Stream</dt><dd>{student.stream || learner?.stream || '—'}</dd></div>
          </dl>

          {learner ? (
            <>
              <section className={styles.summary} aria-label="Report summary">
                <div><span>Total marks</span><strong>{formatValue(learner.totalObtainedMarks)} / {formatValue(learner.totalMaximumMarks)}</strong></div>
                <div><span>Average</span><strong>{Number.isFinite(learner.percentage) ? `${learner.percentage}%` : '—'}</strong></div>
                <div><span>Grade</span><strong>{formatValue(learner.grade)}</strong></div>
                <div><span>Position</span><strong>{learner.position ? `${learner.position} / ${learner.classSize}` : '—'}</strong></div>
                <div><span>Overall remark</span><strong>{formatValue(learner.remark)}</strong></div>
                <div><span>Behaviour</span><strong>{formatValue(learner.behaviorStatus)}</strong></div>
              </section>

              <div className={styles.tableWrap}>
                <table>
                  <thead><tr><th>Subject / module</th><th>CAT</th><th>COCA</th><th>Other / legacy</th><th>Formative</th><th>Integrated</th><th>Comprehensive</th><th>Re-assessment</th><th>Marks</th><th>Average</th><th>Grade</th><th>Remark</th></tr></thead>
                  <tbody>
                    {subjects.length ? subjects.map((subject) => (
                      <tr key={subject.code || subject.name}>
                        <td><strong>{subject.name}</strong>{subject.code && <small>{subject.code}</small>}</td>
                        <td>{formatValue(subject.catObtainedMarks)} / {formatValue(subject.catMaximumMarks)}</td>
                        <td>{formatValue(subject.cocaObtainedMarks)} / {formatValue(subject.cocaMaximumMarks)}</td>
                        <td>{formatValue(subject.otherObtainedMarks)} / {formatValue(subject.otherMaximumMarks)}</td>
                        <td>{formatValue(subject.formativeObtainedMarks)} / {formatValue(subject.formativeMaximumMarks)}</td>
                        <td>{formatValue(subject.integratedObtainedMarks)} / {formatValue(subject.integratedMaximumMarks)}</td>
                        <td>{formatValue(subject.comprehensiveObtainedMarks)} / {formatValue(subject.comprehensiveMaximumMarks)}</td>
                        <td>{formatValue(subject.reassessmentObtainedMarks)} / {formatValue(subject.reassessmentMaximumMarks)}</td>
                        <td>{formatValue(subject.obtainedMarks)} / {formatValue(subject.maximumMarks)}</td>
                        <td>{Number.isFinite(subject.percentage) ? `${subject.percentage}%` : '—'}</td>
                        <td>{formatValue(subject.grade)}</td>
                        <td>{formatValue(subject.remark)}</td>
                      </tr>
                    )) : <tr><td colSpan="12">No subject marks are available in this report.</td></tr>}
                  </tbody>
                </table>
              </div>

              <section className={styles.additionalDetails}>
                <div><strong>Attendance</strong><span>{Number.isFinite(learner.attendance?.percentage) ? `${learner.attendance.percentage}%` : '—'}{Number.isFinite(learner.attendance?.total) ? ` · ${learner.attendance.total} records` : ''}</span></div>
                <div><strong>Conduct marks</strong><span>{learner.conduct ? `${formatValue(learner.conduct.obtainedMarks)} / ${formatValue(learner.conduct.maximumMarks)}${Number.isFinite(learner.conduct.percentage) ? ` · ${learner.conduct.percentage}%` : ''}` : '—'}</span></div>
                {learner.conduct?.remark && <div><strong>Conduct remark</strong><span>{learner.conduct.remark}</span></div>}
                {learner.conduct?.teacherRemarks && <div><strong>Conduct teacher remarks</strong><span>{learner.conduct.teacherRemarks}</span></div>}
              </section>
              {remarks && <p className={styles.remarks}><strong>Class teacher&apos;s remarks:</strong> {remarks}</p>}
              {payload.school?.headteacherName && <p className={styles.headteacher}><strong>Headteacher:</strong> {payload.school.headteacherName}</p>}
            </>
          ) : columns.length && rows.length ? (
            <div className={styles.tableWrap}>
              <table>
                <thead><tr>{columns.map((column) => <th key={column.key || column.field}>{column.label}</th>)}</tr></thead>
                <tbody>{rows.map((row, rowIndex) => (
                  <tr key={row._id || rowIndex}>
                    {columns.map((column) => <td key={column.key || column.field}>{formatValue(row[column.key || column.field])}</td>)}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : (
            <p className={styles.emptyState}>This published report does not include a preview. Use Download to save a copy.</p>
          )}
        </div>

        <footer className={styles.dialogFooter}>
          <span>{report.generatedBy ? `Generated by ${report.generatedBy}` : 'Official school report'}</span>
          <div className={styles.footerActions}>
            {onDownload && <button type="button" className={styles.downloadAction} onClick={onDownload}><FaDownload /> {downloadLabel}</button>}
            <button type="button" className={styles.closeAction} onClick={onClose}>Close</button>
          </div>
        </footer>
      </section>
    </div>
  );
};

export default StudentPublishedReport;
