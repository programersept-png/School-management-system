import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FaCheckCircle,
  FaChevronLeft,
  FaClipboardCheck,
  FaCog,
  FaExclamationTriangle,
  FaFileAlt,
  FaFileExcel,
  FaFilter,
  FaPrint,
  FaRedo,
  FaSave,
  FaSms,
  FaSpinner,
  FaTimes,
  FaTrash,
  FaEye,
  FaPlus
} from 'react-icons/fa';
import api from '../services/api';
import { MAX_LOGO_DATA_URL_LENGTH } from '../services/imageUpload';
import { publishSchoolBranding, saveSchoolLogo } from '../services/schoolBranding';
import ImageUploadField from './ImageUploadField';
import styles from './ReportsModule.module.css';

const FORMAT_ICONS = {
  PDF: FaPrint,
  Excel: FaFileExcel,
  SMS: FaSms,
  JSON: FaFileAlt
};

const FORMAT_DESCRIPTIONS = {
  PDF: 'Portable Document Format - print or share student report cards.',
  Excel: 'Spreadsheet - view, calculate, edit and analyze marks.',
  SMS: 'Short Message Service - send student results or summaries to parents by phone.',
  JSON: 'JavaScript Object Notation - exchange student results with web applications, mobile apps and APIs.'
};

const STATUS_CLASSES = {
  Pending: styles.statusPending,
  Processing: styles.statusProcessing,
  Successful: styles.statusSuccessful,
  Failed: styles.statusFailed
};

const CLASS_CARD_REPORT_TYPES = new Set([
  'student-periodic-report',
  'student-termly-report',
  'detailed-nesa-report',
  'reb-annual-report-card',
  'rtb-report-card'
]);

const getDefaultReport = (category) => (
  category?.reports.find((report) => CLASS_CARD_REPORT_TYPES.has(report.value)) || category?.reports?.[0]
);

const getToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const formatDate = (value) => {
  if (!value) return '—';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: dateOnly ? 'UTC' : undefined
    }).format(date);
};

const isNumeric = (value) => (
  value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
);

const formatNumber = (value) => (isNumeric(value) ? Number(value).toFixed(1) : 'N/A');
const formatPercentage = (value) => (isNumeric(value) ? `${formatNumber(value)}%` : 'N/A');
const formatMarks = (obtained, maximum) => (
  isNumeric(obtained) && isNumeric(maximum) && Number(maximum) > 0
    ? `${formatNumber(obtained)} / ${formatNumber(maximum)}`
    : 'N/A'
);
const formatCount = (value) => (isNumeric(value) ? String(Number(value)) : 'N/A');
const displayText = (value, fallback = 'N/A') => (typeof value === 'string' && value.trim() ? value.trim() : fallback);
const getTeacherRemarks = (learner, payload, approvedComment) => (
  approvedComment?.comments?.classTeacherRemarks?.trim()
  || learner.conduct?.teacherRemarks?.trim()
  || payload.classTeacherRemarks?.trim()
  || ''
);
const APPROVED_COMMENT_LABELS = {
  strengths: 'Strengths',
  improvements: 'Areas for improvement',
  practicalWork: 'Practical work',
  conduct: 'Conduct'
};
const sumCategoryMarks = (subjects, obtainedKey, maximumKey) => {
  const assessed = subjects.filter((subject) => (
    isNumeric(subject[obtainedKey]) && isNumeric(subject[maximumKey]) && Number(subject[maximumKey]) > 0
  ));
  if (!assessed.length) return { obtained: null, maximum: null };
  return {
    obtained: assessed.reduce((total, subject) => total + Number(subject[obtainedKey]), 0),
    maximum: assessed.reduce((total, subject) => total + Number(subject[maximumKey]), 0)
  };
};

const isValidDateOnly = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const createDefaultForm = (options) => {
  const category = options?.categories?.[0];
  const report = getDefaultReport(category);
  return {
    category: category?.value || '',
    reportType: report?.value || '',
    format: 'PDF',
    publishable: 'No',
    targetType: report?.targetTypes?.includes('Class') ? 'Class' : report?.targetTypes?.[0] || '',
    status: 'Pending',
    reportingDate: getToday(),
    academicYear: options?.academicYears?.[0] || '',
    term: options?.terms?.[0] || '',
    className: '',
    studentId: ''
  };
};

const createBlankForm = () => ({
  category: '',
  reportType: '',
  format: '',
  publishable: '',
  targetType: '',
  status: '',
  reportingDate: '',
  academicYear: '',
  term: '',
  className: '',
  studentId: ''
});

const xmlCell = (value) => (
  `<Cell><Data ss:Type="String">${String(value ?? '').replace(/[<>&"']/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&apos;'
  })[character])}</Data></Cell>`
);

const buildExcelFile = (payload) => {
  const format = payload.excelFormat || {
    title: 'School Report', headerColor: '#1d4ed8', headerTextColor: '#ffffff',
    fontSize: 11, includeSchoolName: true, includeReportDetails: true
  };
  const rows = [];
  const headerRows = new Set();
  if (format.includeSchoolName) rows.push([payload.school.name]);
  const titleRow = rows.length;
  rows.push([format.title || payload.title]);
  if (format.includeReportDetails) {
    rows.push(
      [payload.title],
      ['Academic year', payload.academicYear],
      ['Term', payload.term],
      ['Class', payload.className || 'All classes'],
      ['Student', payload.student?.name || 'All students']
    );
  }
  rows.push([]);
  const addHeader = (values) => { headerRows.add(rows.length); rows.push(values); };
  const addLearnerCard = (learner, approvedComment) => {
    addHeader(['Subject / Module', 'CAT (obtained / maximum)', 'COCA (obtained / maximum)', 'Other / legacy (obtained / maximum)', 'Maximum Marks', 'Obtained Marks', 'Percentage', 'Grade', 'Remarks']);
    learner.subjects.forEach((subject) => rows.push([
      subject.name,
      formatMarks(subject.catObtainedMarks, subject.catMaximumMarks),
      formatMarks(subject.cocaObtainedMarks, subject.cocaMaximumMarks),
      formatMarks(subject.otherObtainedMarks, subject.otherMaximumMarks),
      formatNumber(subject.maximumMarks),
      formatNumber(subject.obtainedMarks),
      formatPercentage(subject.percentage),
      subject.grade,
      subject.remark
    ]));
    const conduct = learner.conduct;
    rows.push(
      [],
      ['Total maximum marks', formatNumber(learner.totalMaximumMarks)],
      ['Total obtained marks', formatNumber(learner.totalObtainedMarks)],
      ['Percentage', formatPercentage(learner.percentage)],
      ['Overall grade', displayText(learner.grade)],
      ['Overall remark', displayText(learner.remark)],
      ['Position', learner.position ? `${learner.position} / ${learner.classSize}` : 'N/A'],
      ['Conduct marks', formatMarks(conduct?.obtainedMarks, conduct?.maximumMarks)],
      ['Conduct percentage', formatPercentage(conduct?.percentage)],
      ['Conduct remark', displayText(conduct?.remark, '')],
      ['Conduct mark adjustments', formatCount(conduct?.adjustmentCount)],
      ["Class teacher's remarks", getTeacherRemarks(learner, payload, approvedComment)],
      ["Class teacher's name", ''],
      ["Headteacher's name", displayText(payload.school.headteacherName, '')]
    );
    Object.entries(APPROVED_COMMENT_LABELS).forEach(([field, label]) => {
      const text = approvedComment?.comments?.[field]?.trim();
      if (text) rows.push([label, text]);
    });
  };

  if (payload.kind === 'class-report-cards') {
    if (!payload.cards?.length) rows.push(['No learners were found in the selected class.']);
    payload.cards?.forEach((card) => {
      rows.push([], [`${card.student.name} (${card.student.studentId || 'N/A'})`]);
      addLearnerCard(card.learner, card.approvedComment);
    });
  } else if (payload.learner) {
    addLearnerCard(payload.learner, payload.approvedComment);
  } else {
    addHeader(payload.columns.map((column) => column.label));
    payload.rows.forEach((row) => rows.push(payload.columns.map((column) => row[column.key] ?? 'N/A')));
    rows.push([], ...payload.summary.map((item) => [item.label, item.value ?? 'N/A']));
  }

  if (payload.gradingScale?.length) {
    rows.push([], ['Grading scale']);
    payload.gradingScale.forEach((grade) => rows.push([
      grade.grade,
      `${formatNumber(grade.min)} - ${formatNumber(grade.max)}`,
      grade.remark
    ]));
  }

  if (payload.notes?.length) rows.push([], ...payload.notes.map((note) => [note]));

  const sheetRows = rows.map((row, index) => {
    const styleId = headerRows.has(index) ? 'ColumnHeader' : index === titleRow ? 'ReportTitle' : 'Body';
    return `<Row ss:StyleID="${styleId}">${row.map(xmlCell).join('')}</Row>`;
  }).join('');
  const styles = `<Styles><Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center"/><Font ss:FontName="Arial" ss:Size="${format.fontSize}"/><Interior/></Style><Style ss:ID="Body" ss:Parent="Default"/><Style ss:ID="ReportTitle" ss:Parent="Default"><Font ss:FontName="Arial" ss:Size="${Number(format.fontSize) + 3}" ss:Bold="1" ss:Color="${format.headerTextColor}"/><Interior ss:Color="${format.headerColor}" ss:Pattern="Solid"/></Style><Style ss:ID="ColumnHeader" ss:Parent="Default"><Font ss:FontName="Arial" ss:Size="${format.fontSize}" ss:Bold="1" ss:Color="${format.headerTextColor}"/><Interior ss:Color="${format.headerColor}" ss:Pattern="Solid"/></Style></Styles>`;
  return `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${styles}<Worksheet ss:Name="Report"><Table>${sheetRows}</Table></Worksheet></Workbook>`;
};

const buildSmsText = (payload) => {
  const lines = [
    payload.school.name,
    payload.title,
    `Year: ${payload.academicYear} | Term: ${payload.term}`,
    payload.student ? `Student: ${payload.student.name} (${payload.student.studentId || 'N/A'})` : `Scope: ${payload.className || 'Whole school'}`
  ];
  if (payload.kind === 'class-report-cards') {
    lines.push(`Report cards: ${payload.cards?.length || 0}`);
    payload.cards?.forEach((card) => {
      lines.push(
        '',
        `Student: ${card.student.name} (${card.student.studentId || 'N/A'})`,
        `Total: ${formatNumber(card.learner.totalObtainedMarks)} / ${formatNumber(card.learner.totalMaximumMarks)}`,
        `Percentage: ${formatPercentage(card.learner.percentage)}`,
        `Position: ${card.learner.position ? `${card.learner.position} / ${card.learner.classSize}` : 'N/A'}`,
        `Teacher's remarks: ${getTeacherRemarks(card.learner, payload, card.approvedComment) || 'N/A'}`
      );
    });
  } else if (payload.learner) {
    lines.push(
      `Total: ${formatNumber(payload.learner.totalObtainedMarks)} / ${formatNumber(payload.learner.totalMaximumMarks)}`,
      `Percentage: ${formatPercentage(payload.learner.percentage)}`,
      `Position: ${payload.learner.position ? `${payload.learner.position} / ${payload.learner.classSize}` : 'N/A'}`,
      `Teacher's remarks: ${getTeacherRemarks(payload.learner, payload, payload.approvedComment) || 'N/A'}`
    );
  } else {
    payload.summary.slice(0, 4).forEach((item) => lines.push(`${item.label}: ${item.value ?? 'N/A'}`));
  }
  lines.push('Prepared in Mubuga SMS. No SMS was sent.');
  return lines.join('\n');
};

const triggerDownload = (content, mimeType, extension, record) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const studentName = record.student?.name || record.className || 'school';
  const safeName = studentName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
  link.href = url;
  link.download = `${safeName}-${record.reportType}-${record.term.toLowerCase().replace(/\s+/g, '-')}.${extension}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
};

const FieldError = ({ id, message }) => (message ? <span id={id} className={styles.fieldError}>{message}</span> : null);

const StudentReportCard = ({ payload, record, student, learner, approvedComment = payload.approvedComment }) => {
  const subjects = learner.subjects || [];
  const conduct = learner.conduct;
  const teacherRemarks = getTeacherRemarks(learner, payload, approvedComment);
  const catTotal = sumCategoryMarks(subjects, 'catObtainedMarks', 'catMaximumMarks');
  const cocaTotal = sumCategoryMarks(subjects, 'cocaObtainedMarks', 'cocaMaximumMarks');
  const otherTotal = sumCategoryMarks(subjects, 'otherObtainedMarks', 'otherMaximumMarks');
  const resultItems = [
    ['Total marks', formatMarks(learner.totalObtainedMarks, learner.totalMaximumMarks)],
    ['Overall percentage', formatPercentage(learner.percentage)],
    ['Overall grade', displayText(learner.grade)],
    ['Overall remark', displayText(learner.remark)],
    ['Position', learner.position ? `${learner.position} / ${learner.classSize}` : 'N/A'],
    ['Attendance', formatPercentage(learner.attendance?.percentage)],
    ['Behaviour', displayText(learner.behaviorStatus)],
    ['Conduct', formatMarks(conduct?.obtainedMarks, conduct?.maximumMarks)]
  ];

  return (
    <article className={`${styles.paper} ${styles.periodicPaper}`} aria-label={`${payload.title} - ${student.name}`}>
      <header className={styles.reportHeader}>
        <div className={styles.schoolBrand}>
          {payload.school.logoUrl ? (
            <img src={payload.school.logoUrl} alt={`${payload.school.name} logo`} className={styles.schoolLogo} />
          ) : (
            <span className={styles.logoFallback} aria-hidden="true">MT</span>
          )}
          <div>
            <h1>{payload.school.name}</h1>
            {payload.school.motto && <p className={styles.motto}>{payload.school.motto}</p>}
            <p>{[payload.school.address, payload.school.phone, payload.school.email].filter(Boolean).join(' · ') || payload.school.sector}</p>
            {(payload.school.qualificationTitle || payload.school.trade) && (
              <p>{[payload.school.qualificationTitle, payload.school.trade, payload.school.rqfLevel].filter(Boolean).join(' · ')}</p>
            )}
          </div>
        </div>
        <h2>{payload.title}</h2>
        {payload.templateNote && <p className={styles.templateNote}>{payload.templateNote}</p>}
      </header>

      <dl className={styles.reportMeta}>
        <div><dt>Academic Year</dt><dd>{payload.academicYear}</dd></div>
        <div><dt>Term</dt><dd>{payload.term}</dd></div>
        <div><dt>Reporting Date</dt><dd>{formatDate(payload.reportingDate)}</dd></div>
        <div><dt>Class</dt><dd>{payload.className || 'All classes'}</dd></div>
        <div><dt>Student Name</dt><dd>{student.name}</dd></div>
        <div><dt>Registration Number</dt><dd>{student.studentId || 'N/A'}</dd></div>
      </dl>

      <div className={styles.tableWrap}>
        <table className={`${styles.reportTable} ${styles.periodicTable}`}>
          <thead>
            <tr>
              <th scope="col">Subject / Module</th>
              <th scope="col" className={styles.categoryColumn}>CAT<small>obtained / max</small></th>
              <th scope="col" className={styles.categoryColumn}>COCA<small>obtained / max</small></th>
              <th scope="col" className={styles.categoryColumn}>Other / legacy<small>obtained / max</small></th>
              <th scope="col">Maximum Marks</th>
              <th scope="col">Obtained Marks</th>
              <th scope="col">Percentage</th>
              <th scope="col">Grade</th>
              <th scope="col">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((subject) => (
              <tr key={subject.code || subject.name}>
                <td><strong>{subject.name}</strong>{subject.code && <small>{subject.code}</small>}</td>
                <td className={styles.categoryCell}>{formatMarks(subject.catObtainedMarks, subject.catMaximumMarks)}</td>
                <td className={styles.categoryCell}>{formatMarks(subject.cocaObtainedMarks, subject.cocaMaximumMarks)}</td>
                <td className={styles.categoryCell}>{formatMarks(subject.otherObtainedMarks, subject.otherMaximumMarks)}</td>
                <td>{formatNumber(subject.maximumMarks)}</td>
                <td>{formatNumber(subject.obtainedMarks)}</td>
                <td>{formatPercentage(subject.percentage)}</td>
                <td>{displayText(subject.grade)}</td>
                <td>{displayText(subject.remark)}</td>
              </tr>
            ))}
            <tr className={styles.totalRow}>
              <th scope="row">Total</th>
              <td className={styles.categoryCell}>{formatMarks(catTotal.obtained, catTotal.maximum)}</td>
              <td className={styles.categoryCell}>{formatMarks(cocaTotal.obtained, cocaTotal.maximum)}</td>
              <td className={styles.categoryCell}>{formatMarks(otherTotal.obtained, otherTotal.maximum)}</td>
              <td>{formatNumber(learner.totalMaximumMarks)}</td>
              <td>{formatNumber(learner.totalObtainedMarks)}</td>
              <td>{formatPercentage(learner.percentage)}</td>
              <td>{displayText(learner.grade)}</td>
              <td>{displayText(learner.remark)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className={styles.resultGrid}>
        {resultItems.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>

      <section className={styles.conductSection} aria-label="Conduct assessment">
        <h3>Conduct</h3>
        <dl className={styles.conductGrid}>
          <div><dt>Marks</dt><dd>{formatMarks(conduct?.obtainedMarks, conduct?.maximumMarks)}</dd></div>
          <div><dt>Percentage</dt><dd>{formatPercentage(conduct?.percentage)}</dd></div>
          <div><dt>Remark</dt><dd>{displayText(conduct?.remark)}</dd></div>
          <div><dt>Mark adjustments</dt><dd>{formatCount(conduct?.adjustmentCount)}</dd></div>
        </dl>
      </section>

      {payload.gradingScale?.length > 0 && (
        <section className={styles.gradingSection}>
          <h3>Grading Scale</h3>
          <div className={styles.gradingGrid}>
            {payload.gradingScale.map((grade) => <div key={grade.grade}><strong>{grade.grade}</strong><span>{formatNumber(grade.min)}–{formatNumber(grade.max)}%</span><small>{grade.remark}</small></div>)}
          </div>
        </section>
      )}

      {Object.entries(APPROVED_COMMENT_LABELS).some(([field]) => approvedComment?.comments?.[field]?.trim()) && (
        <section className={styles.approvedComments} aria-label="Teacher-approved comments">
          <h3>Teacher-Approved Comments</h3>
          {approvedComment.term !== payload.term && <p className={styles.commentSource}>{approvedComment.term} comment used for this annual report</p>}
          {Object.entries(APPROVED_COMMENT_LABELS).map(([field, label]) => (
            approvedComment?.comments?.[field]?.trim() ? (
              <div key={field}><strong>{label}</strong><p>{approvedComment.comments[field]}</p></div>
            ) : null
          ))}
        </section>
      )}

      <section className={styles.remarksSection}>
        <h3>Class Teacher&apos;s Remarks</h3>
        {teacherRemarks ? <p>{teacherRemarks}</p> : <div className={styles.writeLines}><span /><span /></div>}
      </section>

      <div className={styles.signatureGrid}>
        <div>
          <span>Class Teacher&apos;s Name</span><i aria-hidden="true" />
          <span>Class Teacher&apos;s Signature</span><i aria-hidden="true" />
        </div>
        <div>
          <span>Headteacher&apos;s Name</span><strong className={styles.headteacherName}>{displayText(payload.school.headteacherName)}</strong>
          <span>Headteacher&apos;s Signature</span><i aria-hidden="true" />
        </div>
        <div><span>Parent&apos;s Signature</span><i aria-hidden="true" /></div>
      </div>

      {payload.notes?.length > 0 && <section className={styles.reportNotes}>{payload.notes.map((note) => <p key={note}>{note}</p>)}</section>}
      <footer className={styles.reportFooter}><span>Generated {formatDate(payload.generatedAt)}</span><span>{record.publishedAt ? `Approved and published ${formatDate(record.publishedAt)}` : record.publishable === 'Yes' ? 'Awaiting headmaster approval' : 'Internal report'}</span><span>Generated by SMS</span></footer>
    </article>
  );
};

const ReportPreview = ({ record, payload, onBack, onGenerateAnother, onOutput, publishing, onPublish, canPublish }) => {
  if (!payload) {
    const failed = record.status === 'Failed';
    const processing = record.status === 'Pending' || record.status === 'Processing';
    return (
      <section className={styles.previewScreen} aria-label="Generated report preview">
        <div className={`${styles.previewToolbar} ${styles.screenOnly}`}>
          <button type="button" className={styles.backButton} onClick={onBack}><FaChevronLeft /> Back to reports</button>
          <button type="button" className={styles.secondaryButton} onClick={onGenerateAnother}><FaPlus /> Generate another</button>
        </div>
        <div className={`${styles.errorState} ${styles.screenOnly}`} role="alert">
          {processing ? <FaSpinner className={styles.spinning} /> : <FaExclamationTriangle />}
          <div>
            <strong>{failed ? 'Report generation failed' : processing ? 'Report is still processing' : 'Report preview is unavailable'}</strong>
            <p>{record.error || (processing ? 'The report data is not ready yet. Return to the reports list and try again shortly.' : 'This saved report has no report data to display.')}</p>
          </div>
        </div>
      </section>
    );
  }

  const classCards = payload.kind === 'class-report-cards' ? payload.cards || [] : null;
  const periodic = payload.kind === 'student-periodic' && payload.learner;
  const FormatIcon = FORMAT_ICONS[record.format] || FaFileAlt;

  return (
    <section className={styles.previewScreen} aria-label="Generated report preview">
      <div className={`${styles.previewToolbar} ${styles.screenOnly}`}>
        <button type="button" className={styles.backButton} onClick={onBack}><FaChevronLeft /> Back to reports</button>
        <div>
          <button type="button" className={styles.secondaryButton} onClick={onGenerateAnother}><FaPlus /> Generate another</button>
          <button type="button" className={styles.primaryButton} onClick={onOutput}>
            <FormatIcon /> {record.format === 'PDF' ? 'Print / Save PDF' : `Download ${record.format}`}
          </button>
          {canPublish && record.publishable === 'Yes' && record.status === 'Successful' && (
            <button type="button" className={styles.secondaryButton} onClick={() => onPublish(record)} disabled={publishing}>
              {publishing ? <FaSpinner className={styles.spinning} /> : <FaCheckCircle />}
              {record.publishedAt ? 'Withdraw approval' : 'Approve & publish'}
            </button>
          )}
        </div>
      </div>

      {record.deliveryNote && <p className={`${styles.deliveryNote} ${styles.screenOnly}`} role="status"><FaSms /> {record.deliveryNote}</p>}

      {classCards ? (
        <div className={styles.classCards}>
          {classCards.length ? classCards.map((card) => (
            <StudentReportCard
              key={card.student._id || card.student.studentId || card.student.name}
              payload={payload}
              record={record}
              student={card.student}
              learner={card.learner}
              approvedComment={card.approvedComment}
            />
          )) : <div className={styles.emptyState}><FaFileAlt /><strong>No learners found</strong><span>There are no students in the selected class.</span></div>}
        </div>
      ) : periodic ? (
        <StudentReportCard payload={payload} record={record} student={payload.student} learner={payload.learner} />
      ) : (
        <article className={`${styles.paper} ${styles.tablePaper}`} aria-label={payload.title}>
          <header className={styles.reportHeader}>
            <div className={styles.schoolBrand}>
              {payload.school.logoUrl ? (
                <img src={payload.school.logoUrl} alt={`${payload.school.name} logo`} className={styles.schoolLogo} />
              ) : (
                <span className={styles.logoFallback} aria-hidden="true">MT</span>
              )}
              <div>
                <h1>{payload.school.name}</h1>
                {payload.school.motto && <p className={styles.motto}>{payload.school.motto}</p>}
                <p>{[payload.school.address, payload.school.phone, payload.school.email].filter(Boolean).join(' · ') || payload.school.sector}</p>
                {(payload.school.qualificationTitle || payload.school.trade) && (
                  <p>{[payload.school.qualificationTitle, payload.school.trade, payload.school.rqfLevel].filter(Boolean).join(' · ')}</p>
                )}
              </div>
            </div>
            <h2>{payload.title}</h2>
            {payload.templateNote && <p className={styles.templateNote}>{payload.templateNote}</p>}
          </header>

          <dl className={styles.reportMeta}>
            <div><dt>Academic Year</dt><dd>{payload.academicYear}</dd></div>
            <div><dt>Term</dt><dd>{payload.term}</dd></div>
            <div><dt>Reporting Date</dt><dd>{formatDate(payload.reportingDate)}</dd></div>
            <div><dt>Class</dt><dd>{payload.className || 'All classes'}</dd></div>
            {payload.student && <><div><dt>Student Name</dt><dd>{payload.student.name}</dd></div><div><dt>Registration Number</dt><dd>{payload.student.studentId || 'N/A'}</dd></div></>}
          </dl>

          <div className={styles.tableWrap}>
            <table className={styles.reportTable}>
              <thead><tr>{payload.columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
              <tbody>
                {payload.rows.length ? payload.rows.map((row, index) => (
                  <tr key={row._id || index}>{payload.columns.map((column) => <td key={column.key}>{row[column.key] ?? 'N/A'}</td>)}</tr>
                )) : <tr><td colSpan={payload.columns.length}>No records were found for the selected filters.</td></tr>}
              </tbody>
            </table>
          </div>
          {Array.isArray(payload.moduleRows) && <section className={styles.moduleAssessmentSection} aria-label="Module assessment details">
            <div className={styles.moduleAssessmentHeading}>
              <h3>Module assessment details</h3>
              <p>All modules assigned to each included class are listed, including modules with no marks entered yet.</p>
            </div>
            <div className={styles.tableWrap}>
              <table className={`${styles.reportTable} ${styles.moduleAssessmentTable}`}>
                <thead><tr>
                  {!payload.className && <th scope="col">Class</th>}
                  <th scope="col">Student</th><th scope="col">Student ID</th><th scope="col">Module</th><th scope="col">Code</th>
                  <th scope="col">Maximum</th><th scope="col">Obtained</th><th scope="col">Percentage</th><th scope="col">Grade</th><th scope="col">Status</th>
                </tr></thead>
                <tbody>{payload.moduleRows.length ? payload.moduleRows.map((row, index) => (
                  <tr key={`${row.studentId}:${row.moduleCode}:${index}`}>
                    {!payload.className && <td>{row.className || 'N/A'}</td>}
                    <td>{row.studentName || 'N/A'}</td><td>{row.studentId || 'N/A'}</td><td>{row.moduleName}</td><td>{row.moduleCode}</td>
                    <td>{row.maximumMarks}</td><td>{row.obtainedMarks}</td><td>{row.percentage}</td><td>{row.grade}</td><td>{row.status}</td>
                  </tr>
                )) : <tr><td colSpan={payload.className ? 9 : 10}>No modules or assessment marks were found for the selected class.</td></tr>}</tbody>
              </table>
            </div>
          </section>}
          {payload.summary?.length > 0 && <dl className={styles.summaryList}>{payload.summary.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value ?? 'N/A'}</dd></div>)}</dl>}
          {payload.notes?.length > 0 && <section className={styles.reportNotes}>{payload.notes.map((note) => <p key={note}>{note}</p>)}</section>}
          <footer className={styles.reportFooter}><span>Generated {formatDate(payload.generatedAt)}</span><span>{record.publishedAt ? `Approved and published ${formatDate(record.publishedAt)}` : record.publishable === 'Yes' ? 'Awaiting headmaster approval' : 'Internal report'}</span><span>Generated by SMS</span></footer>
        </article>
      )}
    </section>
  );
};

const ReportsModule = ({ endpoint = '/reports', minimumLoadingMs = 0 }) => {
  const [options, setOptions] = useState(null);
  const [history, setHistory] = useState({ stats: { generated: 0, successful: 0, processing: 0, failed: 0 }, generated: [], published: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState('dashboard');
  const [activeTab, setActiveTab] = useState('generated');
  const [form, setForm] = useState(createBlankForm);
  const [formErrors, setFormErrors] = useState({});
  const [generating, setGenerating] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [preview, setPreview] = useState(null);
  const [settings, setSettings] = useState(null);
  const [settingsErrors, setSettingsErrors] = useState({});
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState('');
  const [publishingId, setPublishingId] = useState('');
  const [viewingId, setViewingId] = useState('');
  const [pendingDeletion, setPendingDeletion] = useState(null);
  const [deletingId, setDeletingId] = useState('');
  const formRef = useRef(null);

  const loadHistory = useCallback(async (signal) => {
    const { data } = await api.get(endpoint, signal ? { signal } : undefined);
    setHistory(data);
  }, [endpoint]);

  const loadModule = useCallback(async (signal) => {
    setLoading(true);
    setLoadError('');
    try {
      // Options and report history use independent database queries. Load them
      // in parallel, and keep the workspace usable if history alone is down.
      const optionsPromise = api.get(`${endpoint}/options`, signal ? { signal } : undefined);
      const historyPromise = api.get(endpoint, signal ? { signal } : undefined).catch((error) => {
        if (error.name === 'AbortError') throw error;
        return { data: { stats: { generated: 0, successful: 0, processing: 0, failed: 0 }, generated: [], published: [] } };
      });
      const [optionsResponse, historyResponse] = await Promise.all([optionsPromise, historyPromise]);
      setOptions(optionsResponse.data);
      setHistory(historyResponse.data);
      setSettings(optionsResponse.data.settings);
      setForm(createDefaultForm(optionsResponse.data));
    } catch (error) {
      if (error.name !== 'AbortError') setLoadError(error.response?.data?.message || 'Unable to load Learner Reports.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    loadModule(controller.signal);
    return () => controller.abort();
  }, [loadModule]);

  const selectedCategory = useMemo(
    () => options?.categories.find((category) => category.value === form.category),
    [form.category, options]
  );
  const selectedReport = useMemo(
    () => selectedCategory?.reports.find((report) => report.value === form.reportType),
    [form.reportType, selectedCategory]
  );
  const selectedClass = useMemo(
    () => options?.classes.find((item) => item.name === form.className),
    [form.className, options]
  );
  const allowedTargets = selectedReport?.targetTypes || options?.targetTypes || [];
  const studentCardReport = useMemo(
    () => selectedCategory?.reports.find((report) => CLASS_CARD_REPORT_TYPES.has(report.value)),
    [selectedCategory]
  );
  const hasStudentAndClassCardReports = Boolean(
    studentCardReport?.targetTypes.includes('Student') && studentCardReport.targetTypes.includes('Class')
  );
  const generatesClassCards = form.targetType === 'Class' && CLASS_CARD_REPORT_TYPES.has(form.reportType);
  const canPublish = Boolean(options?.permissions?.canPublish);
  const canManageSettings = Boolean(options?.permissions?.canManageSettings);
  const canManageExcelFormat = Boolean(options?.permissions?.canManageExcelFormat);

  const deleteReport = async () => {
    if (!pendingDeletion) return;
    const report = pendingDeletion;
    setDeletingId(report._id);
    setActionError('');
    try {
      const { data } = await api.delete(`${endpoint}/${report._id}`);
      setHistory((current) => {
        const generated = current.generated.filter((item) => item._id !== report._id);
        const published = current.published.filter((item) => item._id !== report._id);
        const stats = { ...current.stats, generated: Math.max(0, current.stats.generated - 1) };
        if (report.status === 'Successful') stats.successful = Math.max(0, stats.successful - 1);
        if (report.status === 'Processing') stats.processing = Math.max(0, stats.processing - 1);
        if (report.status === 'Failed') stats.failed = Math.max(0, stats.failed - 1);
        return { generated, published, stats };
      });
      setPendingDeletion(null);
      setActionNotice(data.message || 'Report deleted successfully.');
    } catch (error) {
      setActionError(error.response?.data?.message || 'Unable to delete this report.');
      setPendingDeletion(null);
    } finally {
      setDeletingId('');
    }
  };

  const updateForm = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }));
    setFormErrors((current) => ({ ...current, [name]: '' }));
    setActionError('');
  };

  const handleCategoryChange = (value) => {
    const category = options.categories.find((item) => item.value === value);
    const report = getDefaultReport(category);
    const targetType = report?.targetTypes?.includes('Class') ? 'Class' : report?.targetTypes?.[0] || '';
    setForm((current) => ({
      ...current,
      category: value,
      reportType: report?.value || '',
      targetType,
      studentId: targetType === 'Student' ? current.studentId : ''
    }));
    setFormErrors({});
  };

  const handleReportTypeChange = (value) => {
    const report = selectedCategory?.reports.find((item) => item.value === value);
    setForm((current) => {
      const targetType = report?.targetTypes?.includes(current.targetType) ? current.targetType : report?.targetTypes?.[0] || '';
      return {
        ...current,
        reportType: value,
        targetType,
        studentId: targetType === 'Student' && report?.targetTypes?.includes('Student') ? current.studentId : ''
      };
    });
    setFormErrors({});
  };

  const handleTargetChange = (value) => {
    setForm((current) => ({
      ...current,
      targetType: value,
      className: value === 'School' ? '' : current.className,
      studentId: value === 'Student' ? current.studentId : ''
    }));
    setFormErrors((current) => ({ ...current, className: '', studentId: '' }));
  };

  const handleReportAudienceChange = (audience) => {
    if (!studentCardReport?.targetTypes.includes(audience)) return;
    setForm((current) => ({
      ...current,
      reportType: studentCardReport.value,
      targetType: audience,
      studentId: audience === 'Student' ? current.studentId : ''
    }));
    setFormErrors((current) => ({ ...current, reportType: '', targetType: '', studentId: '' }));
    setActionError('');
  };

  const openForm = () => {
    setForm({ ...createDefaultForm(options), publishable: canPublish ? 'No' : 'Yes' });
    setFormErrors({});
    setActionError('');
    setActionNotice('');
    setView('form');
  };

  const validateForm = () => {
    const errors = {};
    if (!form.category) errors.category = 'Select a report category.';
    if (!form.reportType) errors.reportType = 'Select an output type.';
    if (!form.format) errors.format = 'Select a format.';
    if (!form.publishable) errors.publishable = 'Choose whether headmaster approval is required.';
    if (!form.targetType) errors.targetType = 'Select a target type.';
    if (!form.status) errors.status = 'Select a status.';
    if (!form.reportingDate) errors.reportingDate = 'Select a reporting date.';
    else if (!isValidDateOnly(form.reportingDate)) errors.reportingDate = 'Enter a valid date.';
    else if (form.reportingDate > getToday()) errors.reportingDate = 'Reporting date cannot be in the future.';
    if (!form.academicYear) errors.academicYear = 'Select an academic year.';
    if (!form.term) errors.term = 'Select a term.';
    if (['Student', 'Class'].includes(form.targetType) && !form.className) errors.className = 'Select a class.';
    if (form.targetType === 'Student') {
      if (!form.studentId) errors.studentId = 'Select a student.';
      else if (!selectedClass?.students.some((student) => student.id === form.studentId)) errors.studentId = 'Select a student from the chosen class.';
    }
    setFormErrors(errors);
    const firstError = Object.keys(errors)[0];
    if (firstError) formRef.current?.querySelector(`[name="${firstError}"]`)?.focus();
    return Object.keys(errors).length === 0;
  };

  const generateReport = async (event) => {
    event.preventDefault();
    if (!validateForm()) return;
    setGenerating(true);
    setActionError('');
    setActionNotice('');
    const loadingDelay = new Promise((resolve) => window.setTimeout(resolve, Math.max(0, Number(minimumLoadingMs) || 0)));
    try {
      const request = {
        ...form,
        className: form.targetType === 'School' ? '' : form.className,
        studentId: form.targetType === 'Student' ? form.studentId : ''
      };
      const { data } = await api.post(`${endpoint}/generate`, request);
      await loadingDelay;
      if (data.record) {
        setHistory((current) => ({
          stats: {
            generated: current.stats.generated + 1,
            successful: current.stats.successful + (data.record.status === 'Successful' ? 1 : 0),
            processing: current.stats.processing + (data.record.status === 'Processing' ? 1 : 0),
            failed: current.stats.failed + (data.record.status === 'Failed' ? 1 : 0)
          },
          generated: [data.record, ...current.generated.filter((item) => item._id !== data.record._id)].slice(0, 100),
          published: current.published
        }));
      }
      if (data.record.status === 'Successful' && data.payload) {
        setPreview(data);
        setView('preview');
        setActionNotice(canPublish ? 'Report generated successfully.' : 'Report generated and submitted for headmaster approval.');
      } else {
        setActionError(data.record.error || 'The report could not be generated.');
      }
    } catch (error) {
      await loadingDelay;
      setActionError(error.response?.data?.message || 'Unable to generate this report.');
    } finally {
      setGenerating(false);
    }
  };

  const viewReport = async (record) => {
    setViewingId(record._id);
    setActionError('');
    try {
      const { data } = await api.get(`${endpoint}/${record._id}`);
      setPreview(data);
      setView('preview');
    } catch (error) {
      setActionError(error.response?.data?.message || 'Unable to open this report.');
    } finally {
      setViewingId('');
    }
  };

  const outputReport = () => {
    if (!preview?.payload) return;
    const { record, payload } = preview;
    if (record.format === 'PDF') {
      const previewElement = document.querySelector('[aria-label="Generated report preview"]');
      if (!previewElement) {
        window.print();
        return;
      }

      const printRoot = document.createElement('div');
      printRoot.className = 'reports-module-print-root';
      printRoot.appendChild(previewElement.cloneNode(true));
      document.body.appendChild(printRoot);
      document.body.classList.add('reports-module-printing');

      const restorePreview = () => {
        document.body.classList.remove('reports-module-printing');
        printRoot.remove();
        window.removeEventListener('afterprint', restorePreview);
      };

      window.addEventListener('afterprint', restorePreview);
      window.print();
      return;
    }
    if (record.format === 'Excel') triggerDownload(buildExcelFile(payload), 'application/vnd.ms-excel', 'xls', record);
    else if (record.format === 'SMS') triggerDownload(buildSmsText(payload), 'text/plain;charset=utf-8', 'txt', record);
    else triggerDownload(JSON.stringify({ record, payload }, null, 2), 'application/json;charset=utf-8', 'json', record);
    setActionNotice(`${record.format} output downloaded.`);
  };

  const togglePublish = async (record) => {
    setPublishingId(record._id);
    setActionError('');
    try {
      const published = !record.publishedAt;
      const { data } = await api.patch(`${endpoint}/${record._id}/publish`, { published });
      setPreview((current) => current?.record._id === record._id ? { ...current, record: data.record } : current);
      await loadHistory();
      setActionNotice(published ? 'Report approved and published.' : 'Approval withdrawn; report removed from Approved.');
    } catch (error) {
      setActionError(error.response?.data?.message || 'Unable to change publication status.');
    } finally {
      setPublishingId('');
    }
  };

  const updateSetting = (name, value) => {
    setSettings((current) => ({ ...current, [name]: value }));
    setSettingsErrors((current) => ({ ...current, [name]: '' }));
    setSettingsNotice('');
  };

  const updateExcelSetting = (name, value) => {
    setSettings((current) => ({ ...current, excelFormat: { ...current.excelFormat, [name]: value } }));
    setSettingsErrors((current) => ({ ...current, excelFormat: '' }));
    setSettingsNotice('');
  };

  const updateGrade = (index, name, value) => {
    setSettings((current) => ({
      ...current,
      gradingScale: current.gradingScale.map((grade, gradeIndex) => gradeIndex === index ? { ...grade, [name]: value } : grade)
    }));
    setSettingsErrors((current) => ({ ...current, gradingScale: '' }));
    setSettingsNotice('');
  };

  const validateSettings = () => {
    const errors = {};
    if (!settings.schoolName.trim()) errors.schoolName = 'School name is required.';
    if (!settings.headteacherName.trim()) errors.headteacherName = 'Headteacher name is required.';
    if (settings.logoUrl && !/^https?:\/\//i.test(settings.logoUrl) && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(settings.logoUrl)) {
      errors.logoUrl = 'Upload a PNG, JPEG, or WebP logo, or use a complete http:// or https:// URL.';
    }
    if (settings.gradingScale.length < 3) errors.gradingScale = 'Configure at least three grades.';
    if (!settings.excelFormat?.title?.trim()) errors.excelFormat = 'Enter a title for Excel exports.';
    if (!Number.isInteger(Number(settings.excelFormat?.fontSize)) || Number(settings.excelFormat.fontSize) < 9 || Number(settings.excelFormat.fontSize) > 16) errors.excelFormat = 'Choose a font size from 9 to 16.';
    const grades = settings.gradingScale.map((grade) => ({ ...grade, min: Number(grade.min), max: Number(grade.max) }));
    if (grades.some((grade) => !grade.grade.trim() || !grade.remark.trim() || !Number.isFinite(grade.min) || !Number.isFinite(grade.max) || grade.min < 0 || grade.max > 100 || grade.min > grade.max)) {
      errors.gradingScale = 'Every grade needs a name, remark, and a valid 0–100 range.';
    } else {
      const sorted = [...grades].sort((left, right) => left.min - right.min);
      if (sorted.some((grade, index) => index > 0 && grade.min <= sorted[index - 1].max)) errors.gradingScale = 'Grading ranges cannot overlap.';
    }
    setSettingsErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const saveLogo = async () => {
    const logoUrl = (settings.logoUrl || '').trim();
    if (logoUrl && !/^https?:\/\//i.test(logoUrl) && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logoUrl)) {
      setSettingsErrors((current) => ({ ...current, logoUrl: 'Upload a PNG, JPEG, or WebP logo, or use a complete http:// or https:// URL.' }));
      return;
    }
    setSettingsSaving(true);
    setSettingsErrors((current) => ({ ...current, logoUrl: '', general: '' }));
    setSettingsNotice('');
    try {
      const savedSettings = await saveSchoolLogo(logoUrl);
      setOptions((current) => ({ ...current, settings: { ...current.settings, logoUrl: savedSettings.logoUrl } }));
      setSettings((current) => ({ ...current, logoUrl: savedSettings.logoUrl }));
      setSettingsNotice(logoUrl ? 'School logo saved.' : 'School logo removed.');
    } catch (error) {
      setSettingsErrors((current) => ({ ...current, general: error.response?.data?.message || 'Unable to save the school logo.' }));
    } finally {
      setSettingsSaving(false);
    }
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    if (!validateSettings()) return;
    setSettingsSaving(true);
    setSettingsNotice('');
    try {
      const payload = {
        ...settings,
        excelFormat: { ...settings.excelFormat, fontSize: Number(settings.excelFormat.fontSize) },
        gradingScale: settings.gradingScale.map((grade) => ({ ...grade, min: Number(grade.min), max: Number(grade.max) }))
      };
      const { data } = await api.put(`${endpoint}/settings`, canManageSettings ? payload : { excelFormat: payload.excelFormat });
      setOptions((current) => ({ ...current, settings: data.settings }));
      setSettings(data.settings);
      publishSchoolBranding(data.settings);
      setSettingsNotice(settings.logoUrl !== options.settings.logoUrl
        ? 'Report settings and school logo saved.'
        : 'Report settings saved.');
    } catch (error) {
      setSettingsErrors({ general: error.response?.data?.message || 'Unable to save report settings.' });
    } finally {
      setSettingsSaving(false);
    }
  };

  if (loading) return <div className={styles.loadingState} role="status"><FaSpinner className={styles.spinning} /><strong>Loading Learner Reports</strong><span>Preparing report categories, filters, and history…</span></div>;
  if (loadError || !options) return <div className={styles.errorState} role="alert"><FaExclamationTriangle /><strong>Learner Reports unavailable</strong><p>{loadError}</p><button type="button" className={styles.primaryButton} onClick={() => loadModule()}><FaRedo /> Try again</button></div>;

  const statCards = [
    { key: 'generated', label: 'Generated', icon: FaFileAlt },
    { key: 'successful', label: 'Successful', icon: FaCheckCircle },
    { key: 'processing', label: 'Processing', icon: FaSpinner },
    { key: 'failed', label: 'Failed', icon: FaExclamationTriangle }
  ];

  const renderRecordList = (records) => (
    <div className={styles.tableWrap}>
      <table className={styles.historyTable}>
        <thead><tr><th scope="col">Report</th><th scope="col">Target</th><th scope="col">Format</th><th scope="col">Status</th><th scope="col">Generated</th><th scope="col">Actions</th></tr></thead>
        <tbody>
          {records.length ? records.map((record) => (
            <tr key={record._id}>
              <td><strong>{record.reportTypeLabel}</strong><small>{record.category} · {record.academicYear} · {record.term}</small></td>
              <td>{record.student?.name || record.className || 'Whole school'}<small>{record.targetType}{record.generatedBy?.name ? ` · By ${record.generatedBy.name}` : ''}</small>{record.status === 'Successful' && record.publishable === 'Yes' && !record.publishedAt && <small className={styles.approvalPending}>Awaiting headmaster approval</small>}</td>
              <td>{record.format}</td>
              <td><span className={`${styles.statusBadge} ${STATUS_CLASSES[record.status]}`}>{record.status}</span>{record.error && <small title={record.error}>{record.error}</small>}</td>
              <td>{formatDate(record.generatedAt)}<small>{record.generatedBy?.name || 'System'}</small></td>
              <td><div className={styles.rowActions}><button type="button" onClick={() => viewReport(record)} disabled={viewingId === record._id}>{viewingId === record._id ? <FaSpinner className={styles.spinning} /> : <FaEye />} {viewingId === record._id ? 'Opening…' : 'View'}</button>{canPublish && record.publishable === 'Yes' && record.status === 'Successful' && <button type="button" onClick={() => togglePublish(record)} disabled={publishingId === record._id}>{publishingId === record._id && <FaSpinner className={styles.spinning} />} {record.publishedAt ? 'Withdraw approval' : 'Approve & publish'}</button>}<button type="button" className={styles.deleteReportAction} onClick={() => setPendingDeletion(record)} disabled={Boolean(deletingId)}><FaTrash /> Delete</button></div></td>
            </tr>
          )) : <tr><td colSpan="6"><div className={styles.emptyState}><FaFileAlt /><strong>No {activeTab} reports yet</strong><span>Generate a report to see it here.</span></div></td></tr>}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className={styles.workspace}>
      {pendingDeletion && (
        <div className={styles.deleteDialogBackdrop}>
          <section className={styles.deleteDialog} role="dialog" aria-modal="true" aria-labelledby="report-delete-title">
            <span className={styles.deleteDialogIcon}><FaTrash /></span>
            <h2 id="report-delete-title">Delete this report?</h2>
            <p><strong>{pendingDeletion.reportTypeLabel}</strong> for {pendingDeletion.student?.name || pendingDeletion.className || 'the whole school'} will be permanently deleted.</p>
            <div className={styles.deleteDialogActions}>
              <button type="button" onClick={() => setPendingDeletion(null)} disabled={deletingId === pendingDeletion._id}>Cancel</button>
              <button type="button" className={styles.deleteDialogConfirm} onClick={deleteReport} disabled={deletingId === pendingDeletion._id}>{deletingId === pendingDeletion._id ? 'Deleting…' : 'Delete report'}</button>
            </div>
          </section>
        </div>
      )}
      {view === 'dashboard' && (
        <section className={styles.dashboard} aria-label="Reports dashboard">
          <div className={styles.moduleHeading}>
            <div><span className={styles.eyebrow}>School reporting workspace</span><h2>Learner Reports</h2><p>Generate, review, publish, and export learner reports from recorded data.</p></div>
            <button type="button" className={styles.primaryButton} onClick={openForm}><FaPlus /> Generate Report</button>
          </div>

          {actionError && <p className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {actionError}</p>}
          {actionNotice && <p className={styles.noticeBanner} role="status"><FaCheckCircle /> {actionNotice}</p>}

          <div className={styles.statsGrid}>
            {statCards.map((card) => <div key={card.key} className={`${styles.statCard} ${styles[`stat${card.key[0].toUpperCase()}${card.key.slice(1)}`]}`}><span><card.icon /></span><div><small>{card.label}</small><strong>{history.stats[card.key] || 0}</strong></div></div>)}
          </div>

          <div className={styles.tabList} role="tablist" aria-label="Report sections">
            <button type="button" role="tab" aria-selected={activeTab === 'generated'} className={activeTab === 'generated' ? styles.activeTab : ''} onClick={() => setActiveTab('generated')}><FaFileAlt /> Generated <span>{history.generated.length}</span></button>
            <button type="button" role="tab" aria-selected={activeTab === 'published'} className={activeTab === 'published' ? styles.activeTab : ''} onClick={() => setActiveTab('published')}><FaCheckCircle /> Approved <span>{history.published.length}</span></button>
            <button type="button" role="tab" aria-selected={activeTab === 'settings'} className={activeTab === 'settings' ? styles.activeTab : ''} onClick={() => setActiveTab('settings')}><FaCog /> Settings</button>
          </div>

          {activeTab === 'settings' ? (
            <form className={`${styles.settingsPanel} ${styles.screenOnly}`} onSubmit={saveSettings} noValidate>
              <div className={styles.panelHeading}><div><h3>Report configuration</h3><p>School branding, Excel layout, signatory details, grading scale, and default class teacher remarks.</p></div>{!canManageSettings && !canManageExcelFormat && <span className={styles.readOnlyNote}>Headmaster or Dean of Studies access required to edit</span>}</div>
              {settingsNotice && <p className={styles.settingsFeedback} role="status"><FaCheckCircle /> {settingsNotice}</p>}
              <fieldset disabled={!canManageSettings}>
                <div className={styles.formGrid}>
                  <label className={styles.fullWidth}><span>School name</span><input value={settings.schoolName} onChange={(event) => updateSetting('schoolName', event.target.value)} aria-invalid={Boolean(settingsErrors.schoolName)} /><FieldError message={settingsErrors.schoolName} /></label>
                  <label><span>Address</span><input value={settings.address} onChange={(event) => updateSetting('address', event.target.value)} /></label>
                  <label><span>Phone</span><input value={settings.phone} onChange={(event) => updateSetting('phone', event.target.value)} /></label>
                  <label><span>Email</span><input type="email" value={settings.email} onChange={(event) => updateSetting('email', event.target.value)} /></label>
                  <label><span>Motto</span><input value={settings.motto} onChange={(event) => updateSetting('motto', event.target.value)} /></label>
                  <div className={styles.fullWidth}>
                    <ImageUploadField
                      label="School logo"
                      value={settings.logoUrl}
                      onChange={(value) => updateSetting('logoUrl', value)}
                      variant="logo"
                      maxDimension={640}
                      maxDataUrlLength={MAX_LOGO_DATA_URL_LENGTH}
                      disabled={!canManageSettings}
                      dirty={settings.logoUrl !== options.settings.logoUrl}
                      helperText="Upload a school crest or logo. It will appear on the portal and generated reports."
                    />
                    <FieldError message={settingsErrors.logoUrl} />
                  </div>
                  <label className={styles.fullWidth}><span>Logo URL (optional)</span><input type="url" value={settings.logoUrl.startsWith('data:image/') ? '' : settings.logoUrl} onChange={(event) => updateSetting('logoUrl', event.target.value)} placeholder="https://…" aria-invalid={Boolean(settingsErrors.logoUrl)} /><small className={styles.fieldHelp}>Enter a URL to replace the uploaded logo. Use the logo control above to remove the current image.</small><FieldError message={settingsErrors.logoUrl} /></label>
                  <div className={`${styles.fullWidth} ${styles.logoActions}`}>
                    <button type="button" className={styles.primaryButton} onClick={saveLogo} disabled={settingsSaving || settings.logoUrl === options.settings.logoUrl}>
                      {settingsSaving ? <FaSpinner className={styles.spinning} /> : <FaSave />}
                      {settingsSaving ? 'Saving…' : 'Save logo'}
                    </button>
                    <span>Save the logo independently of the report settings below.</span>
                  </div>
                  <label><span>Headteacher name</span><input value={settings.headteacherName} onChange={(event) => updateSetting('headteacherName', event.target.value)} aria-invalid={Boolean(settingsErrors.headteacherName)} /><FieldError message={settingsErrors.headteacherName} /></label>
                  <label><span>Default class teacher remarks</span><textarea rows="3" value={settings.classTeacherRemarks} onChange={(event) => updateSetting('classTeacherRemarks', event.target.value)} /></label>
                </div>
              </fieldset>
              <fieldset disabled={!canManageExcelFormat}>
                <div className={styles.gradingEditor}>
                  <div><h4>Excel export layout</h4><p>Choose the title, colors, text size, and details included in downloaded Excel reports.</p></div>
                </div>
                <div className={styles.formGrid}>
                  <label className={styles.fullWidth}><span>Excel report title</span><input maxLength="100" value={settings.excelFormat.title} onChange={(event) => updateExcelSetting('title', event.target.value)} aria-invalid={Boolean(settingsErrors.excelFormat)} /></label>
                  <label><span>Header background</span><input type="color" value={settings.excelFormat.headerColor} onChange={(event) => updateExcelSetting('headerColor', event.target.value)} /></label>
                  <label><span>Header text color</span><input type="color" value={settings.excelFormat.headerTextColor} onChange={(event) => updateExcelSetting('headerTextColor', event.target.value)} /></label>
                  <label><span>Font size</span><input type="number" min="9" max="16" value={settings.excelFormat.fontSize} onChange={(event) => updateExcelSetting('fontSize', Number(event.target.value))} /></label>
                  <label><span>Include school name</span><select value={settings.excelFormat.includeSchoolName ? 'yes' : 'no'} onChange={(event) => updateExcelSetting('includeSchoolName', event.target.value === 'yes')}><option value="yes">Yes</option><option value="no">No</option></select></label>
                  <label><span>Include report details</span><select value={settings.excelFormat.includeReportDetails ? 'yes' : 'no'} onChange={(event) => updateExcelSetting('includeReportDetails', event.target.value === 'yes')}><option value="yes">Yes</option><option value="no">No</option></select></label>
                  <FieldError message={settingsErrors.excelFormat} />
                </div>
              </fieldset>
              <fieldset disabled={!canManageSettings}>
                <div className={styles.gradingEditor}>
                  <div><h4>Grading scale</h4><p>Use the full 0–100 range where possible; ranges must not overlap.</p></div>
                  <button type="button" className={styles.secondaryButton} onClick={() => setSettings((current) => ({ ...current, gradingScale: [...current.gradingScale, { min: '', max: '', grade: '', remark: '' }] }))}><FaPlus /> Add grade</button>
                </div>
                <div className={styles.gradeRows}>
                  {settings.gradingScale.map((grade, index) => (
                    <div key={index}>
                      <label><span>Grade</span><input value={grade.grade} onChange={(event) => updateGrade(index, 'grade', event.target.value)} /></label>
                      <label><span>Minimum %</span><input type="number" min="0" max="100" step="0.1" value={grade.min} onChange={(event) => updateGrade(index, 'min', event.target.value)} /></label>
                      <label><span>Maximum %</span><input type="number" min="0" max="100" step="0.1" value={grade.max} onChange={(event) => updateGrade(index, 'max', event.target.value)} /></label>
                      <label><span>Remark</span><input value={grade.remark} onChange={(event) => updateGrade(index, 'remark', event.target.value)} /></label>
                      <button type="button" className={styles.iconButton} aria-label={`Remove grade ${grade.grade || index + 1}`} onClick={() => setSettings((current) => ({ ...current, gradingScale: current.gradingScale.filter((_, gradeIndex) => gradeIndex !== index) }))}><FaTrash /></button>
                    </div>
                  ))}
                </div>
                <FieldError message={settingsErrors.gradingScale} />
                {settingsErrors.general && <p className={styles.errorBanner} role="alert">{settingsErrors.general}</p>}
              </fieldset>
              {(canManageSettings || canManageExcelFormat) && <div className={styles.settingsActions}><button type="submit" className={styles.primaryButton} disabled={settingsSaving}>{settingsSaving ? <FaSpinner className={styles.spinning} /> : <FaSave />}{settingsSaving ? 'Saving…' : 'Save settings'}</button></div>}
            </form>
          ) : renderRecordList(activeTab === 'published' ? history.published : history.generated)}
        </section>
      )}

      {view === 'form' && (
        <section className={`${styles.formPanel} ${styles.screenOnly}`} aria-labelledby="generate-report-title">
          <div className={styles.moduleHeading}><div><span className={styles.eyebrow}>New report</span><h2 id="generate-report-title">Generate Report</h2><p>Select the report, output, audience, and academic filters.</p></div><button type="button" className={styles.iconButton} aria-label="Close report form" onClick={() => setView('dashboard')}><FaTimes /></button></div>
          {actionError && <p className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {actionError}</p>}
          {actionNotice && <p className={styles.noticeBanner} role="status"><FaCheckCircle /> {actionNotice}</p>}
          <form ref={formRef} onSubmit={generateReport} noValidate>
            <div className={styles.formGrid}>
              <label><span>Report</span><select name="category" aria-label="Report" value={form.category} onChange={(event) => handleCategoryChange(event.target.value)} aria-invalid={Boolean(formErrors.category)}><option value="">Select report category</option>{options.categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select><FieldError message={formErrors.category} /></label>
              <label>
                <span>Format</span>
                <select name="format" aria-label="Format" value={form.format} onChange={(event) => updateForm('format', event.target.value)} aria-invalid={Boolean(formErrors.format)}>
                  <option value="">Select format</option>
                  {options.formats.map((format) => (
                    <option key={format} value={format}>{format} - {FORMAT_DESCRIPTIONS[format]?.split(' - ')[0]}</option>
                  ))}
                </select>
                {form.format && FORMAT_DESCRIPTIONS[form.format] && (
                  <small className={styles.fieldHelp}>{FORMAT_DESCRIPTIONS[form.format]}</small>
                )}
                <FieldError message={formErrors.format} />
              </label>
              <label><span>Headmaster approval</span><select name="publishable" aria-label="Headmaster approval" value={form.publishable} onChange={(event) => updateForm('publishable', event.target.value)} disabled={!canPublish} aria-invalid={Boolean(formErrors.publishable)}><option value="">Select option</option><option value="Yes">Required</option><option value="No">Not required</option></select>{!canPublish && <small className={styles.fieldHelp}>Reports you generate are submitted for headmaster approval.</small>}<FieldError message={formErrors.publishable} /></label>
              <label><span>Output Type</span><select name="reportType" aria-label="Output Type" value={form.reportType} onChange={(event) => handleReportTypeChange(event.target.value)} disabled={!selectedCategory} aria-invalid={Boolean(formErrors.reportType)}><option value="">Select output type</option>{selectedCategory?.reports.map((report) => <option key={report.value} value={report.value}>{report.label}</option>)}</select><FieldError message={formErrors.reportType} /></label>
              {hasStudentAndClassCardReports ? (
                <fieldset className={styles.audienceOptions}>
                  <legend>Report for</legend>
                  <label><input type="radio" name="reportAudience" checked={form.targetType === 'Class'} onChange={() => handleReportAudienceChange('Class')} /> Whole class report cards</label>
                  <label><input type="radio" name="reportAudience" checked={form.targetType === 'Student'} onChange={() => handleReportAudienceChange('Student')} /> One student report card</label>
                  <FieldError message={formErrors.targetType} />
                </fieldset>
              ) : <label><span>Target Type</span><select name="targetType" aria-label="Target Type" value={form.targetType} onChange={(event) => handleTargetChange(event.target.value)} aria-invalid={Boolean(formErrors.targetType)}><option value="">Select target type</option>{options.targetTypes.map((target) => <option key={target} value={target} disabled={!allowedTargets.includes(target)}>{target}</option>)}</select><FieldError message={formErrors.targetType} /></label>}
              <label><span>Status</span><select name="status" aria-label="Status" value={form.status} onChange={(event) => updateForm('status', event.target.value)} aria-invalid={Boolean(formErrors.status)}><option value="">Select status</option>{options.statuses.map((status) => <option key={status} value={status}>{status}</option>)}</select><small className={styles.fieldHelp}>Requested status only; the system records the actual generation result.</small><FieldError message={formErrors.status} /></label>
              <label><span>Date</span><input name="reportingDate" aria-label="Date" type="date" max={getToday()} value={form.reportingDate} onChange={(event) => updateForm('reportingDate', event.target.value)} aria-invalid={Boolean(formErrors.reportingDate)} /><FieldError message={formErrors.reportingDate} /></label>
              <label><span>Academic Year</span><select name="academicYear" aria-label="Academic Year" value={form.academicYear} onChange={(event) => updateForm('academicYear', event.target.value)} aria-invalid={Boolean(formErrors.academicYear)}><option value="">Select academic year</option>{options.academicYears.map((year) => <option key={year} value={year}>{year}</option>)}</select><FieldError message={formErrors.academicYear} /></label>
              <label><span>Term</span><select name="term" aria-label="Term" value={form.term} onChange={(event) => updateForm('term', event.target.value)} aria-invalid={Boolean(formErrors.term)}><option value="">Select term</option>{options.terms.map((term) => <option key={term} value={term}>{term}</option>)}</select><FieldError message={formErrors.term} /></label>
              <label><span>Class</span><select name="className" aria-label="Class" value={form.className} onChange={(event) => { updateForm('className', event.target.value); updateForm('studentId', ''); }} disabled={form.targetType === 'School'} aria-invalid={Boolean(formErrors.className)}><option value="">Select class</option>{options.classes.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select><FieldError message={formErrors.className} /></label>
              <label><span>Student</span><select name="studentId" aria-label="Student" value={form.studentId} onChange={(event) => updateForm('studentId', event.target.value)} disabled={form.targetType !== 'Student' || !selectedClass} aria-invalid={Boolean(formErrors.studentId)}><option value="">{form.targetType !== 'Student' ? 'Not required for this target' : selectedClass ? 'Select student' : 'Select class first'}</option>{selectedClass?.students.map((student) => <option key={student.id} value={student.id}>{student.name}{student.displayId ? ` · ${student.displayId}` : ''}</option>)}</select><FieldError message={formErrors.studentId} /></label>
            </div>
            <div className={styles.filterNote}><FaFilter /><span>{form.targetType === 'School' ? 'School reports include every class. Class and student filters are cleared for this target.' : generatesClassCards ? 'Whole class generates one report card for every learner in the selected class.' : form.targetType === 'Class' ? 'Class reports include every learner in the selected class.' : 'Student reports require a class and a learner from that class.'} Academic year labels the report because existing marks are not stored by academic year.</span></div>
            <div className={styles.formActions}><button type="submit" className={styles.primaryButton} disabled={generating}>{generating ? <FaSpinner className={styles.spinning} /> : <FaClipboardCheck />}{generating ? 'Generating…' : 'Apply'}</button><button type="button" className={styles.secondaryButton} onClick={() => { setForm(createBlankForm()); setFormErrors({}); setActionError(''); }} disabled={generating}><FaRedo /> Reset</button><button type="button" className={styles.cancelButton} onClick={() => setView('dashboard')} disabled={generating}>Cancel</button></div>
          </form>
        </section>
      )}

      {view === 'preview' && preview && <ReportPreview record={preview.record} payload={preview.payload} onBack={() => setView('dashboard')} onGenerateAnother={openForm} onOutput={outputReport} publishing={publishingId === preview.record._id} onPublish={togglePublish} canPublish={canPublish} />}
    </div>
  );
};

export default ReportsModule;
