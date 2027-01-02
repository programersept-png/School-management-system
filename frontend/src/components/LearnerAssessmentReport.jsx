import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FaCalendarAlt,
  FaCheckCircle,
  FaDownload,
  FaExclamationTriangle,
  FaFileAlt,
  FaMobileAlt,
  FaPrint,
  FaSchool,
  FaSyncAlt,
  FaTimes,
  FaUsers,
  FaUserGraduate,
  FaTrash
} from 'react-icons/fa';
import api from '../services/api';
import StudentAssessmentReportModal from './StudentAssessmentReportModal';
import styles from './LearnerAssessmentReport.module.css';

const TERM_CARDS = [
  { value: 'Term 1', label: 'Term 1', description: 'Midterm report', icon: <FaCalendarAlt /> },
  { value: 'Term 2', label: 'Term 2', description: 'Midterm report', icon: <FaCalendarAlt /> },
  { value: 'Term 3', label: 'Term 3', description: 'Midterm report', icon: <FaCalendarAlt /> }
];

const REPORT_TERMS_FOR_VIEW = ['Term 1', 'Term 2', 'Term 3'];
const REPORT_FIELDS = [
  ['code', 'Module code'], ['name', 'Module title'], ['max', 'Maximum marks'],
  ['marks', 'Marks'], ['formative', 'Formative assessment %'], ['integrated', 'Integrated assessment %'],
  ['comprehensive', 'Comprehensive assessment %'], ['reassessment', 'Re-assessment %'],
  ['cat', 'CAT %'], ['coca', 'COCA %'], ['other', 'Other / legacy %'],
  ['percentage', 'Percentage'], ['remarks', 'Remarks']
];
const DEFAULT_REPORT_COLUMNS = [
  { field: 'code', label: 'Module Code' }, { field: 'name', label: 'Module title' },
  { field: 'max', label: 'Max' }, { field: 'marks', label: 'Marks' },
  { field: 'formative', label: 'Formative %' }, { field: 'integrated', label: 'Integrated %' },
  { field: 'comprehensive', label: 'Comprehensive %' }, { field: 'reassessment', label: 'Re-assessment %' },
  { field: 'cat', label: 'CAT %' }, { field: 'coca', label: 'COCA %' },
  { field: 'other', label: 'Other / legacy %' }, { field: 'percentage', label: '%' },
  { field: 'remarks', label: 'Remarks' }
];
const INTEGRITY_COLUMNS = DEFAULT_REPORT_COLUMNS.filter(({ field }) => ['cat', 'coca', 'other'].includes(field));
const ASSESSMENT_CATEGORY_COLUMNS = DEFAULT_REPORT_COLUMNS.filter(({ field }) => ['formative', 'integrated', 'comprehensive', 'reassessment'].includes(field));
const REPORT_FIELD_KEYS = new Set(REPORT_FIELDS.map(([field]) => field));
const getReportColumns = (columns) => {
  const supportedColumns = (Array.isArray(columns) ? columns : [])
    .filter((column) => REPORT_FIELD_KEYS.has(column.field));
  return [
    ...supportedColumns,
    ...ASSESSMENT_CATEGORY_COLUMNS.filter(({ field }) => !supportedColumns.some((column) => column.field === field)),
    ...INTEGRITY_COLUMNS.filter(({ field }) => !supportedColumns.some((column) => column.field === field))
  ];
};
const mergeReportHistory = (current, added) => {
  const addedIds = new Set(added.map((item) => String(item._id)));
  return [...added, ...current.filter((item) => !addedIds.has(String(item._id)))]
    .sort((left, right) => new Date(right.generatedAt).getTime() - new Date(left.generatedAt).getTime())
    .slice(0, 200);
};

const parseCsv = (text) => {
  const rows = [];
  let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; cell = '';
    } else cell += char;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
};

const formatScore = (value) => (Number.isFinite(value) ? String(Number(value.toFixed(1))) : 'N/A');
const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};

const csvCell = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const formatMarks = (obtained, maximum) => (
  Number.isFinite(obtained) && Number.isFinite(maximum) && maximum > 0
    ? `${formatScore(obtained)} / ${formatScore(maximum)}`
    : 'N/A'
);
const formatPositionChange = (change) => {
  if (!Number.isFinite(change)) return 'No previous result';
  if (change > 0) return `${change} ${change === 1 ? 'place' : 'places'} improved`;
  if (change < 0) return `${Math.abs(change)} ${change === -1 ? 'place' : 'places'} declined`;
  return 'No position change';
};

const getPositionOnly = (value) => {
  if (Number.isFinite(value)) return String(value);
  const position = String(value || '').split('/')[0].trim();
  return position || 'N/A';
};
const formatCount = (value) => (Number.isFinite(value) ? String(value) : 'N/A');
const displayText = (value, fallback = 'N/A') => (typeof value === 'string' && value.trim() ? value.trim() : fallback);
const getTeacherRemarks = (report) => (
  report.classTeacherRemarks?.trim()
  || report.approvedComments?.classTeacherRemarks?.trim()
  || report.conduct?.teacherRemarks?.trim()
  || report.school?.classTeacherRemarks?.trim()
  || ''
);
const APPROVED_COMMENT_LABELS = {
  strengths: 'Strengths',
  improvements: 'Areas for improvement',
  practicalWork: 'Practical work',
  conduct: 'Conduct'
};

const getModuleValue = (module, field, annual) => {
  const termValues = REPORT_TERMS_FOR_VIEW.map((viewTerm) => module.terms?.[viewTerm]?.percentage);
  const selected = annual ? module.annual : module.selected;
  const weight = Number(module.weight) > 0 ? Number(module.weight) : 10;
  const values = {
    code: module.code || '—', name: module.name || '—',
    max: Number.isFinite(selected?.percentage) ? formatScore(weight) : 'N/A',
    marks: Number.isFinite(selected?.percentage) ? formatScore((selected.percentage / 100) * weight) : 'N/A',
    formative: Number.isFinite(selected?.formativePercentage) ? `${formatScore(selected.formativePercentage)}%` : 'N/A',
    integrated: Number.isFinite(selected?.integratedPercentage) ? `${formatScore(selected.integratedPercentage)}%` : 'N/A',
    comprehensive: Number.isFinite(selected?.comprehensivePercentage) ? `${formatScore(selected.comprehensivePercentage)}%` : 'N/A',
    reassessment: Number.isFinite(selected?.reassessmentPercentage) ? `${formatScore(selected.reassessmentPercentage)}%` : 'N/A',
    cat: Number.isFinite(selected?.catPercentage) ? `${formatScore(selected.catPercentage)}%` : 'N/A',
    coca: Number.isFinite(selected?.cocaPercentage) ? `${formatScore(selected.cocaPercentage)}%` : 'N/A',
    other: Number.isFinite(selected?.otherPercentage) ? `${formatScore(selected.otherPercentage)}%` : 'N/A',
    percentage: Number.isFinite(selected?.percentage) ? `${formatScore(selected.percentage)}%` : 'N/A',
    remarks: displayText(selected?.remark),
    term1: Number.isFinite(termValues[0]) ? `${formatScore(termValues[0])}%` : 'N/A',
    term2: Number.isFinite(termValues[1]) ? `${formatScore(termValues[1])}%` : 'N/A',
    term3: Number.isFinite(termValues[2]) ? `${formatScore(termValues[2])}%` : 'N/A',
    annual: Number.isFinite(module.annual?.percentage) ? `${formatScore(module.annual.percentage)}%` : 'N/A'
  };
  return values[field];
};

const buildReportCsvRows = (report) => {
  const annual = report.reportType === 'annual';
  const rows = [
    [report.school.name],
    ["LEARNER'S ASSESSMENT REPORT"],
    ['Academic year', report.academicYear],
    ['Report', annual ? 'Annual' : 'Midterm'],
    ['Reporting term', report.term],
    ['Student', report.student.name],
    ['Student ID', report.student.studentId || '—'],
    ['Class', report.student.class || '—'],
    [],
    annual
      ? ['Module code', 'Module title', 'Maximum marks', 'Marks', 'Percentage', 'Formative Assessment %', 'Integrated Assessment %', 'Comprehensive Assessment %', 'Re-assessment %', 'CAT %', 'COCA %', 'Other / legacy %', 'Remarks', 'Term 1 %', 'Term 2 %', 'Term 3 %', 'Annual %']
      : ['Module code', 'Module title', 'Max / weight', 'Formative assessment %', 'Integrated assessment %', 'Comprehensive assessment %', 'Midterm average %']
  ];

  report.competencySections.forEach((section) => {
    rows.push([section]);
    const modules = report.modules.filter((module) => module.section === section);
    if (!modules.length) rows.push(['—']);
    modules.forEach((module) => {
      if (annual) {
        rows.push([
          module.code, module.name,
          getModuleValue(module, 'max', true), getModuleValue(module, 'marks', true),
          getModuleValue(module, 'percentage', true), getModuleValue(module, 'formative', true),
          getModuleValue(module, 'integrated', true), getModuleValue(module, 'comprehensive', true),
          getModuleValue(module, 'reassessment', true), getModuleValue(module, 'cat', true),
          getModuleValue(module, 'coca', true), getModuleValue(module, 'other', true),
          getModuleValue(module, 'remarks', true), getModuleValue(module, 'term1', true),
          getModuleValue(module, 'term2', true), getModuleValue(module, 'term3', true),
          getModuleValue(module, 'annual', true)
        ]);
        return;
      }
      const selected = module.selected;
      rows.push([
        module.code,
        module.name,
        formatScore(module.weight ?? report.policy.moduleWeight),
        Number.isFinite(selected?.formativePercentage) ? `${formatScore(selected.formativePercentage)}%` : 'N/A',
        Number.isFinite(selected?.integratedPercentage) ? `${formatScore(selected.integratedPercentage)}%` : 'N/A',
        Number.isFinite(selected?.comprehensivePercentage) ? `${formatScore(selected.comprehensivePercentage)}%` : 'N/A',
        Number.isFinite(selected?.percentage) ? `${formatScore(selected.percentage)}%` : 'N/A'
      ]);
    });
  });

  const conduct = report.conduct;
  rows.push(
    [],
    ['Total weights of assessed modules', report.summary.totalWeights],
    ['Total', formatMarks(report.summary.weightedTotal ?? report.summary.total, report.summary.totalWeights || report.summary.maximumMarks)],
    ['Percentage', Number.isFinite(report.summary.percentage) ? `${formatScore(report.summary.percentage)}%` : 'N/A'],
    ['Position', getPositionOnly(report.summary.position)],
    ['Status', displayText(report.summary.status)],
    ['Overall remark', displayText(report.summary.remark)],
    ['Conduct obtained marks', formatScore(conduct?.obtainedMarks)],
    ['Conduct maximum marks', formatScore(conduct?.maximumMarks)],
    ['Conduct percentage', Number.isFinite(conduct?.percentage) ? `${formatScore(conduct.percentage)}%` : 'N/A'],
    ['Conduct remark', displayText(conduct?.remark, '')],
    ['Conduct mark adjustments', formatCount(conduct?.adjustmentCount)],
    ["Class teacher's remarks", getTeacherRemarks(report)],
    ["Headmaster's name", displayText(report.school?.headteacherName, '')],
    ['Generated at', report.generatedAt]
  );

  Object.entries(APPROVED_COMMENT_LABELS).forEach(([field, label]) => {
    const text = report.approvedComments?.[field]?.trim();
    if (text) rows.push([label, text]);
  });

  if (annual && conduct?.terms?.length) {
    rows.push([], ['Conduct term', 'Obtained marks', 'Maximum marks', 'Percentage', 'Conduct remark', 'Teacher remarks', 'Mark adjustments']);
    conduct.terms.forEach((term) => rows.push([
      term.term,
      formatScore(term.obtainedMarks),
      formatScore(term.maximumMarks),
      Number.isFinite(term.percentage) ? `${formatScore(term.percentage)}%` : 'N/A',
      term.remark || '',
      term.teacherRemarks || '',
      formatCount(term.adjustmentCount)
    ]));
  }

  return rows;
};

const SectionRows = ({ report, section, columns }) => {
  const modules = report.modules.filter((module) => module.section === section);
  const annual = report.reportType === 'annual';
  const scoreFields = new Set(['code', 'max', 'marks', 'formative', 'integrated', 'comprehensive', 'reassessment', 'cat', 'coca', 'other', 'percentage', 'term1', 'term2', 'term3', 'annual']);
  return (
    <React.Fragment key={section}>
      <tr className={styles.sectionRow}>
        <th colSpan={columns.length} scope="rowgroup">{section}</th>
      </tr>
      {modules.length ? modules.map((module) => (
        <tr key={module._id}>
          {columns.map((column) => (
            <td key={column.field} className={scoreFields.has(column.field) ? styles.scoreCell : ''}>
              {getModuleValue(module, column.field, annual)}
            </td>
          ))}
        </tr>
      )) : (
        <tr className={styles.emptySectionRow}><td colSpan={columns.length}>—</td></tr>
      )}
    </React.Fragment>
  );
};

const ConductDetails = ({ report }) => {
  const conduct = report.conduct;
  return (
    <section className={styles.conductSection} aria-label="Conduct assessment">
      <h3>Conduct</h3>
      <dl className={styles.conductGrid}>
        <div><dt>Marks</dt><dd>{formatMarks(conduct?.obtainedMarks, conduct?.maximumMarks)}</dd></div>
        <div><dt>Remark</dt><dd>{displayText(conduct?.remark)}</dd></div>
        <div><dt>Mark adjustments</dt><dd>{formatCount(conduct?.adjustmentCount)}</dd></div>
      </dl>
      {report.reportType === 'annual' && conduct?.terms?.length > 0 && (
        <dl className={styles.conductTerms}>
          {conduct.terms.map((term) => (
            <div key={term.term}>
              <dt>{term.term}</dt>
              <dd>{formatMarks(term.obtainedMarks, term.maximumMarks)}</dd>
              <dd>{displayText(term.remark, '')}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
};

const getMidtermPassingLine = (module) => {
  const moduleText = `${module.name || ''} ${module.code || ''}`;
  if (/\b(math(?:ematics)?|science|physics|chemistry|biology)\b/i.test(moduleText)) return 50;
  return /specific|general/i.test(module.section || '') ? 70 : 50;
};

const getMidtermSectionLabel = (section) => ({
  'Complementary Competencies': 'COMPLEMENTARY COMPETENCES',
  'Specific Competencies': 'SPECIFIC COMPETENCES',
  'General Competencies': 'GENERAL COMPETENCES'
}[section] || section);

const getMinimumMidtermRows = (section) => {
  const value = String(section || '').toLowerCase();
  if (value.includes('complementary')) return 7;
  if (value.includes('specific')) return 7;
  if (value.includes('general')) return 4;
  return 1;
};

const getMidtermStatus = (module, result) => {
  if (!Number.isFinite(result?.percentage)) return 'P';
  return result.percentage >= getMidtermPassingLine(module) ? 'C' : 'NYC';
};

const toModuleWeightMark = (percentage, weight) => Number.isFinite(percentage)
  ? (percentage / 100) * weight
  : null;

const CompactAssessmentReportCard = ({ report }) => {
  const annual = report.reportType === 'annual';
  const multiTerm = annual;
  const columnCount = multiTerm ? 17 : 7;
  const termGroups = REPORT_TERMS_FOR_VIEW.map((term) => ({
    term,
    result: report.conductByTerm?.find((item) => item.term === term)
      || report.conduct?.terms?.find((item) => item.term === term)
  }));
  const summarizeResults = (moduleResults) => {
    const assessed = moduleResults.filter(({ result }) => Number.isFinite(result?.percentage));
    const total = assessed.reduce((sum, { result, weight }) => sum + ((result.percentage / 100) * weight), 0);
    const maximum = assessed.reduce((sum, { weight }) => sum + weight, 0);
    return {
      weight: maximum,
      total,
      maximum,
      percentage: maximum > 0 ? (total / maximum) * 100 : null
    };
  };
  const termSummaries = termGroups.map(({ term }) => summarizeResults(
    report.modules.map((module) => ({ result: module.terms?.[term], weight: Number(module.weight ?? report.policy.moduleWeight) }))
  ));
  const annualSummary = summarizeResults(report.modules.map((module) => ({
    result: module.annual,
    weight: Number(module.weight ?? report.policy.moduleWeight)
  })));
  const annualConduct = (report.conductByTerm || []).reduce((summary, item) => ({
    obtainedMarks: summary.obtainedMarks + Number(item.obtainedMarks || 0),
    maximumMarks: summary.maximumMarks + Number(item.maximumMarks || 0)
  }), { obtainedMarks: 0, maximumMarks: 0 });
  const selectedTermPosition = getPositionOnly(report.summary.position ?? report.termPositions?.[report.term]);
  const teacherRemarks = getTeacherRemarks(report);
  const academicYearLabel = String(report.academicYear || '').replace(/^(\d{4})-(\d{4})$/, '$1 / $2');
  return (
    <article
      className={`${styles.paper} ${styles.compactPaper} ${annual ? styles.compactAnnualPaper : styles.compactTermPaper}`}
      aria-label={`${report.student.name} ${annual ? 'annual' : `${report.term} midterm`} assessment report`}
      data-print-report
    >
      <header className={styles.reportHeader}>
        <div className={styles.schoolIdentity}>
          {report.school.logoUrl && <img src={report.school.logoUrl} alt={`${report.school.name} logo`} className={styles.schoolLogo} onError={(event) => { event.currentTarget.hidden = true; }} />}
          <div>{annual && <p>{report.school.name}</p>}<h1>{annual ? "LEARNER'S ASSESSMENT REPORT" : "LEARNER'S MIDTERM ASSESSMENT REPORT"}</h1>{annual && <h2>ANNUAL REPORT</h2>}</div>
        </div>
      </header>

      {annual ? (
        <dl className={`${styles.metaGrid} ${styles.compactMetaGrid}`}>
          <div><dt>Sector</dt><dd>{report.school.sector}</dd></div>
          <div className={styles.wideMeta}><dt>Qualification Title</dt><dd>{report.school.qualificationTitle}</dd></div>
          <div><dt>Trade</dt><dd>{report.school.trade}</dd></div>
          <div><dt>RQF Level</dt><dd>{report.school.rqfLevel}</dd></div>
          <div><dt>Class</dt><dd>{report.student.class || '—'}</dd></div>
          <div><dt>Reporting term</dt><dd>{report.term}</dd></div>
          <div><dt>Academic Year</dt><dd>{report.academicYear}</dd></div>
          <div className={styles.wideMeta}><dt>Student Name</dt><dd>{report.student.name}</dd></div>
          <div><dt>Student ID</dt><dd>{report.student.studentId || '—'}</dd></div>
          <div><dt>Stream</dt><dd>{report.student.stream || '—'}</dd></div>
        </dl>
      ) : (
        <table className={styles.midtermIdentityTable} aria-label="Learner and qualification details">
          <colgroup><col /><col /><col /><col /><col /><col /></colgroup>
          <tbody>
            <tr>
              <th scope="row">Sector</th><td>{report.school.sector}</td>
              <th scope="row">Qualification Title</th><td colSpan="3">{report.school.qualificationTitle}</td>
            </tr>
            <tr>
              <th scope="row">Trade</th><td>{report.school.trade}</td>
              <th scope="row">RQF Level</th><td colSpan="3">{report.school.rqfLevel}</td>
            </tr>
            <tr>
              <th scope="row">Learner Name</th><td colSpan="2">{report.student.name}</td>
              <th scope="row">Reg. No / ID</th><td colSpan="2">{report.student.studentId || '—'}</td>
            </tr>
            <tr>
              <th scope="row">Academic Year</th><td colSpan="2">{academicYearLabel}</td>
              <th scope="row">Class</th><td colSpan="2">{report.student.class || '—'}</td>
            </tr>
          </tbody>
        </table>
      )}

      <div className={styles.tableWrap}>
        <table className={`${styles.reportTable} ${multiTerm ? styles.compactAnnualTable : styles.compactTermTable}`}>
          <caption className={styles.srOnly}>
            {annual ? 'Annual assessment results by term and competency' : `Midterm assessment results for ${report.term} by competency`}
          </caption>
          {!multiTerm && <colgroup>
            <col style={{ width: '8%' }} /><col style={{ width: '24%' }} /><col style={{ width: '8%' }} />
            <col style={{ width: '12%' }} /><col style={{ width: '12%' }} /><col style={{ width: '10%' }} />
            <col style={{ width: '9%' }} /><col style={{ width: '5%' }} /><col style={{ width: '6%' }} /><col style={{ width: '6%' }} />
          </colgroup>}
          {multiTerm ? (
            <>
              <thead>
                <tr>
                  <th rowSpan="2" scope="col">Module code</th>
                  <th rowSpan="2" scope="col">Module title</th>
                  <th rowSpan="2" scope="col">Weight</th>
                  {termGroups.map(({ term }) => <th key={term} colSpan="4" scope="colgroup">{term}</th>)}
                  <th colSpan="2" scope="colgroup">Annual</th>
                </tr>
                <tr>
                  {termGroups.flatMap(({ term }) => ['Formative', 'Integrated', 'Comprehensive', 'Average'].map((label) => (
                    <th key={`${term}-${label}`} scope="col">{label}</th>
                  )))}
                  <th scope="col">Average</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                <tr className={styles.compactConductRow}>
                  <th colSpan="3" scope="row">Conduct / Behaviour</th>
                  {termGroups.map(({ term, result }) => (
                    <td key={term} colSpan="4">{result ? formatMarks(result.obtainedMarks, result.maximumMarks) : ''}</td>
                  ))}
                  <td>{formatMarks(annual ? report.conduct?.obtainedMarks : annualConduct.obtainedMarks, annual ? report.conduct?.maximumMarks : annualConduct.maximumMarks)}</td>
                  <td />
                </tr>
                {report.competencySections.map((section) => {
                  const modules = report.modules.filter((module) => module.section === section);
                  if (!modules.length) return null;
                  return (
                    <React.Fragment key={section}>
                      <tr className={styles.sectionRow}><th colSpan={columnCount} scope="rowgroup">{section}</th></tr>
                      {modules.map((module) => (
                        <tr key={module._id}>
                          <td>{module.code || '—'}</td>
                          <td className={styles.compactModuleTitle}>{module.name || '—'}</td>
                          <td>{formatScore(module.weight ?? report.policy.moduleWeight)}</td>
                          {termGroups.flatMap(({ term }) => {
                            const result = module.terms?.[term];
                            return ['formativePercentage', 'integratedPercentage', 'comprehensivePercentage', 'percentage'].map((field) => (
                              <td key={`${term}-${field}`} className={styles.scoreCell}>
                                {Number.isFinite(result?.[field]) ? `${formatScore(result[field])}%` : '—'}
                              </td>
                            ));
                          })}
                          <td className={styles.scoreCell}>{Number.isFinite(module.annual?.percentage) ? `${formatScore(module.annual.percentage)}%` : '—'}</td>
                          <td>{displayText(module.annual?.remark, '—')}</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className={styles.summaryRow}>
                  <th colSpan="3" scope="row">Total weights of assessed modules</th>
                  {termSummaries.map((summary, index) => <td key={termGroups[index].term} colSpan="4">{summary.weight || '—'}</td>)}
                  <td colSpan="2">{annualSummary.weight || '—'}</td>
                </tr>
                <tr className={styles.summaryRow}>
                  <th colSpan="3" scope="row">Total / maximum</th>
                  {termSummaries.map((summary, index) => <td key={termGroups[index].term} colSpan="4">{formatMarks(summary.total, summary.maximum)}</td>)}
                  <td colSpan="2">{formatMarks(annual ? report.summary.total : annualSummary.total, annual ? report.summary.maximumMarks : annualSummary.maximum)}</td>
                </tr>
                <tr className={styles.summaryRow}>
                  <th colSpan="3" scope="row">Percentage</th>
                  {termSummaries.map((summary, index) => (
                    <td key={termGroups[index].term} colSpan="4">
                      {Number.isFinite(summary.percentage) ? `${formatScore(summary.percentage)}%` : '—'}
                    </td>
                  ))}
                  <td colSpan="2">{Number.isFinite(annual ? report.summary.percentage : annualSummary.percentage) ? `${formatScore(annual ? report.summary.percentage : annualSummary.percentage)}%` : 'N/A'}</td>
                </tr>
                <tr className={styles.summaryRow}>
                  <th colSpan="3" scope="row">Position</th>
                  {termGroups.map(({ term }) => <td key={term} colSpan="4">{getPositionOnly(report.termPositions?.[term])}</td>)}
                  <td colSpan="2">{getPositionOnly(report.termPositions?.Annual ?? (annual ? report.summary.position : null))}</td>
                </tr>
                <tr className={styles.compactTeacherRow}>
                  <th colSpan="5" scope="row">Class Teacher&apos;s Comments &amp; Signature</th>
                  <td colSpan={columnCount - 5}>
                    <div className={styles.compactTeacherContent}>
                      <p>{teacherRemarks}</p>
                      <span>Signature: ______________________________</span>
                    </div>
                  </td>
                </tr>
              </tfoot>
            </>
          ) : (
            <>
              <thead>
                <tr>
                  <th rowSpan="2" scope="col">Module Code</th>
                  <th rowSpan="2" scope="col">Module Title</th>
                  <th rowSpan="2" scope="col">Max Weight</th>
                  <th rowSpan="2" scope="col">Continuous Assessment / FA</th>
                  <th rowSpan="2" scope="col">Midterm Test / Exam</th>
                  <th rowSpan="2" scope="col">Total Midterm Mark</th>
                  <th rowSpan="2" scope="col">Percentage (%)</th>
                  <th colSpan="3" scope="colgroup">Midterm Competency Status</th>
                </tr>
                <tr>
                  <th scope="col">C</th><th scope="col">NYC</th><th scope="col">P</th>
                </tr>
              </thead>
              <tbody>
                <tr className={styles.sectionRow}><th colSpan="10" scope="rowgroup">Behaviour</th></tr>
                <tr className={styles.compactConductRow}>
                  <td />
                  <td className={styles.compactModuleTitle}>Conduct</td>
                  <td>{formatScore(report.conduct?.maximumMarks ?? 40)}</td>
                  <td /><td />
                  <td>{formatScore(report.conduct?.obtainedMarks ?? 40)}</td>
                  <td />
                  <td colSpan="3" />
                </tr>
                {report.competencySections.map((section) => {
                  const modules = report.modules.filter((module) => module.section === section);
                  const blankRowCount = Math.max(getMinimumMidtermRows(section) - modules.length, 0);
                  return (
                    <React.Fragment key={section}>
                      <tr className={styles.sectionRow}><th colSpan="10" scope="rowgroup">{getMidtermSectionLabel(section)}</th></tr>
                      {modules.map((module) => {
                        const result = module.terms?.[report.term];
                        const weight = Number(module.weight ?? report.policy.moduleWeight);
                        const formativeMark = toModuleWeightMark(result?.formativePercentage, weight);
                        const integratedMark = toModuleWeightMark(result?.integratedPercentage, weight);
                        const totalMark = toModuleWeightMark(result?.percentage, weight);
                        const status = getMidtermStatus(module, result);
                        return (
                          <tr key={module._id}>
                            <td>{module.code || '—'}</td>
                            <td className={styles.compactModuleTitle}>{module.name || '—'}</td>
                            <td>{formatScore(weight)}</td>
                            <td className={styles.scoreCell}>{Number.isFinite(formativeMark) ? formatScore(formativeMark) : '—'}</td>
                            <td className={styles.scoreCell}>{Number.isFinite(integratedMark) ? formatScore(integratedMark) : '—'}</td>
                            <td className={styles.scoreCell}>{Number.isFinite(totalMark) ? formatScore(totalMark) : '—'}</td>
                            <td className={styles.scoreCell}>{Number.isFinite(result?.percentage) ? `${formatScore(result.percentage)}%` : '—'}</td>
                            <td className={styles.statusCell}>{status === 'C' ? 'C' : ''}</td>
                            <td className={styles.statusCell}>{status === 'NYC' ? 'NYC' : ''}</td>
                            <td className={styles.statusCell}>{status === 'P' ? 'P' : ''}</td>
                          </tr>
                        );
                      })}
                      {Array.from({ length: blankRowCount }, (_, index) => (
                        <tr className={styles.blankCompetencyRow} key={`${section}-blank-${index}`} aria-label={`${section} blank competency row`}>
                          <td /><td /><td /><td /><td /><td /><td /><td /><td /><td />
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className={styles.summaryRow}>
                  <th colSpan="3" scope="row">Total Weights of assessed modules:</th>
                  <td colSpan="7">{formatScore(report.summary.totalWeights)}</td>
                </tr>
                <tr className={styles.summaryRow}>
                  <th colSpan="3" scope="row">TOTAL MIDTERM MARKS:</th>
                  <td colSpan="7">{formatMarks(report.summary.weightedTotal ?? (report.summary.totalWeights > 0 ? report.summary.percentage * report.summary.totalWeights / 100 : null), report.summary.totalWeights)}</td>
                </tr>
                <tr className={styles.summaryRow}>
                  <th colSpan="3" scope="row">MIDTERM PERCENTAGE:</th>
                  <td colSpan="7">{Number.isFinite(report.summary.percentage) ? `${formatScore(report.summary.percentage)}%` : 'N/A'}</td>
                </tr>
                <tr className={styles.summaryRow}>
                  <th colSpan="3" scope="row">POSITION:</th>
                  <td colSpan="7">{selectedTermPosition}</td>
                </tr>
                <tr className={styles.compactTeacherRow}>
                  <th colSpan="3" scope="row">Class Trainer&apos;s Comments &amp; Signature:</th>
                  <td colSpan="7">
                    <div className={styles.compactTeacherContent}>
                      <p>{teacherRemarks}</p>
                      <span>Signature: ______________________________</span>
                    </div>
                  </td>
                </tr>
              </tfoot>
            </>
          )}
        </table>
      </div>

      {annual ? (
        <div className={styles.compactNotes}>
          <p><strong>Module Weight:</strong> Set by the Dean of Studies for each module and class; the default is {report.policy.moduleWeight} points.</p>
          <p><strong>N/A:</strong> Not assessed or no result has been recorded.</p>
          <p><strong>Passing Line:</strong> {report.policy.passingPercentage}%.</p>
          <p><strong>Module Annual Average:</strong> {report.policy.annualFormula}</p>
        </div>
      ) : (
        <>
          <div className={styles.compactNotes}>
            <p><strong>Module Weight:</strong> Set by the Dean of Studies for each module and class; the default is {report.policy.moduleWeight} points.</p>
            <p><strong>N/A:</strong> Not Applicable. <strong>C:</strong> Competent. <strong>NYC:</strong> Not Yet Competent. <strong>P:</strong> In progress.</p>
            <p><strong>Passing Line:</strong> 50% for mathematics, sciences, and complementary modules; 70% for core modules (specific and general).</p>
            <p><strong>Midterm Assessment:</strong> Based on ongoing formative assessment (FA) and mid-term evaluation milestone.</p>
            <p>Formative Assessment is shown under Continuous Assessment / FA. Integrated Assessment is shown under Midterm Test / Exam. These category marks are scaled to each module&apos;s max weight; total mark uses the combined recorded assessment average.</p>
          </div>
        </>
      )}
      <div className={styles.compactHeadmasterSignoff} aria-label="Headmaster sign-off">
        <div>
          <span>Headmaster&apos;s Name</span>
          <strong>{displayText(report.school.headteacherName, '')}</strong>
        </div>
        <div>
          <span>Headmaster&apos;s Signature</span>
          <i aria-hidden="true" />
        </div>
      </div>
      <p className={styles.generatedAt}>Generated by SMS · {formatDate(report.generatedAt)} · {report.summary.assessedModules} of {report.summary.totalModules} modules assessed</p>
    </article>
  );
};

const AssessmentReportCard = ({ report, columns, compact = false }) => {
  if (compact) return <CompactAssessmentReportCard report={report} />;
  const annual = report.reportType === 'annual';
  const columnCount = columns.length;
  const teacherRemarks = getTeacherRemarks(report);
  return (
    <article className={`${styles.paper} ${annual ? styles.annualPaper : styles.termPaper}`} aria-label={`${report.student.name} ${annual ? 'annual' : `${report.term} midterm`} assessment report`} data-print-report>
      <header className={styles.reportHeader}>
        <div className={styles.schoolIdentity}>
          {report.school.logoUrl && <img src={report.school.logoUrl} alt={`${report.school.name} logo`} className={styles.schoolLogo} onError={(event) => { event.currentTarget.hidden = true; }} />}
          <div><p>{report.school.name}</p><h1>LEARNER'S ASSESSMENT REPORT</h1><h2>{report.term.toUpperCase()}</h2></div>
        </div>
      </header>

      <dl className={styles.metaGrid}>
        <div><dt>Sector</dt><dd>{report.school.sector}</dd></div>
        <div className={styles.wideMeta}><dt>Qualification Title</dt><dd>{report.school.qualificationTitle}</dd></div>
        <div><dt>Trade</dt><dd>{report.school.trade}</dd></div>
        <div><dt>RQF Level</dt><dd>{report.school.rqfLevel}</dd></div>
        <div><dt>Class</dt><dd>{report.student.class || '—'}</dd></div>
        <div><dt>Academic Year</dt><dd>{report.academicYear}</dd></div>
        <div className={styles.wideMeta}><dt>Student Name</dt><dd>{report.student.name}</dd></div>
        <div><dt>Student ID</dt><dd>{report.student.studentId || '—'}</dd></div>
        <div><dt>Stream</dt><dd>{report.student.stream || '—'}</dd></div>
      </dl>

      <div className={styles.tableWrap}>
        <table className={styles.reportTable}>
          <caption className={styles.srOnly}>
            {annual ? 'Annual module marks, CAT, COCA, Other, and term percentages' : `${report.term} module marks, CAT, COCA, Other, percentages, and remarks`}
          </caption>
          <thead><tr>{columns.map((column) => <th key={column.field} scope="col">{column.label}</th>)}</tr></thead>
          <tbody>
            {report.competencySections.map((section) => <SectionRows key={section} report={report} section={section} columns={columns} />)}
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Total weights of assessed modules</th><td>{report.summary.totalWeights}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Total / maximum</th><td>{formatMarks(report.summary.weightedTotal ?? report.summary.total, report.summary.totalWeights || report.summary.maximumMarks)}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Percentage</th><td>{Number.isFinite(report.summary.percentage) ? `${formatScore(report.summary.percentage)}%` : 'N/A'}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Position</th><td>{getPositionOnly(report.summary.position)}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Previous term position</th><td>{report.summary.previousPosition || 'N/A'}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Position change</th><td>{formatPositionChange(report.summary.positionChange)}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Current academic average</th><td>{Number.isFinite(report.summary.percentage) ? `${formatScore(report.summary.percentage)}%` : 'N/A'}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Previous academic average</th><td>{Number.isFinite(report.summary.previousPercentage) ? `${formatScore(report.summary.previousPercentage)}%` : 'N/A'}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Performance status</th><td>{displayText(report.summary.positionChangeStatus)}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Result</th><td>{displayText(report.summary.status)}</td></tr>
            <tr className={styles.summaryRow}><th colSpan={Math.max(1, columnCount - 1)} scope="row">Overall remark</th><td>{displayText(report.summary.remark)}</td></tr>
          </tbody>
        </table>
      </div>

      <ConductDetails report={report} />

      <div className={styles.reportNotes}>
        <span><strong>Module Weight :</strong> Set per module and class; default {report.policy.moduleWeight}</span>
        <span><strong>Passing Mark :</strong> {report.policy.passingPercentage}%</span>
        <span><strong>N/A :</strong> Not Applicable / Not Assessed</span>
        {annual && <span><strong>Module Annual Average :</strong> {report.policy.annualFormula}</span>}
      </div>
      <p className={styles.scopeNote}>
        Module percentages are normalized to 100. Modules appear under the competency section selected during assignment. Legacy COCA assignments without a section appear under Complementary Competencies.
      </p>

      {Object.entries(APPROVED_COMMENT_LABELS).some(([field]) => report.approvedComments?.[field]?.trim()) && (
        <section className={styles.approvedComments} aria-label="Teacher-approved comments">
          <h3>Teacher-Approved Comments</h3>
          {report.approvedComment?.term && report.approvedComment.term !== report.term && (
            <p>{report.approvedComment.term} comment used for this annual report</p>
          )}
          {Object.entries(APPROVED_COMMENT_LABELS).map(([field, label]) => (
            report.approvedComments?.[field]?.trim() ? (
              <div key={field}><strong>{label}</strong><p>{report.approvedComments[field]}</p></div>
            ) : null
          ))}
        </section>
      )}

      <div className={styles.approvalGrid}>
        <section>
          <h3>Class Teacher&apos;s Remarks &amp; Signature :</h3>
          {teacherRemarks ? <p className={styles.recordedRemarks}>{teacherRemarks}</p> : <div className={styles.writeLines}><span /><span /></div>}
          <div className={styles.teacherSignoff}>
            <div><span>Class Teacher&apos;s Name</span><i aria-hidden="true" /></div>
            <div><span>Signature</span><i aria-hidden="true" /></div>
          </div>
        </section>
      </div>
      <footer className={styles.reportFooter}>
        <div><span>Date :</span><span className={styles.signatureLine} /></div>
        <div><span>Headmaster&apos;s Name :</span><strong>{displayText(report.school.headteacherName)}</strong></div>
        <div><span>Headmaster&apos;s Signature :</span><span className={styles.signatureLine} /></div>
      </footer>
      <p className={styles.generatedAt}>Generated {formatDate(report.generatedAt)} · {report.summary.assessedModules} of {report.summary.totalModules} modules assessed · Generated by SMS</p>
    </article>
  );
};

const LearnerAssessmentReport = ({ endpoint, refreshKey = 0, onPrepareParentSms }) => {
  const defaultReportScope = endpoint.startsWith('/headmaster/') ? 'class' : 'student';
  const usesSelectionDialog = endpoint.startsWith('/dean-studies/') || endpoint.startsWith('/headmaster/');
  const [options, setOptions] = useState({ classes: [], school: {} });
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [className, setClassName] = useState('');
  const [reportScope, setReportScope] = useState(defaultReportScope);
  const [studentId, setStudentId] = useState('');
  const [term, setTerm] = useState('Term 1');
  const [selectionDialogOpen, setSelectionDialogOpen] = useState(false);
  const [selectionLoaded, setSelectionLoaded] = useState(false);
  const [selectionForm, setSelectionForm] = useState({ scope: defaultReportScope, className: '', studentId: '', term: 'Term 1' });
  const [cardsPerPage, setCardsPerPage] = useState(() => {
    try {
      return localStorage.getItem('learnerReportCardsPerPage') === '1' ? 1 : 2;
    } catch { return 2; }
  });
  const [approvalState, setApprovalState] = useState('');
  const [report, setReport] = useState(null);
  const [savedReportIds, setSavedReportIds] = useState([]);
  const [preparingParentSms, setPreparingParentSms] = useState(false);
  const [parentSmsError, setParentSmsError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [historyClass, setHistoryClass] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [pendingHistoryDeletion, setPendingHistoryDeletion] = useState(null);
  const [pendingHistoryClear, setPendingHistoryClear] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [deletingHistoryId, setDeletingHistoryId] = useState('');
  const [historyReport, setHistoryReport] = useState(null);
  const [historyReportColumns, setHistoryReportColumns] = useState(null);
  const canEditStructure = endpoint.startsWith('/dean-');
  const requiresHeadmasterApproval = endpoint.startsWith('/dean-studies/');
  const [reportColumns, setReportColumns] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('learnerReportColumns') || 'null');
      return Array.isArray(saved) && saved.length ? getReportColumns(saved) : DEFAULT_REPORT_COLUMNS;
    } catch { return DEFAULT_REPORT_COLUMNS; }
  });
  const activeRequest = useRef(null);
  const requestId = useRef(0);
  const workspaceRef = useRef(null);

  useEffect(() => {
    let active = true;
    setOptionsLoading(true);
    setError('');
    api.get(endpoint)
      .then(({ data }) => {
        if (active) setOptions({ classes: data.classes || [], school: data.school || {} });
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load report options.');
      })
      .finally(() => {
        if (active) setOptionsLoading(false);
      });
    return () => {
      active = false;
      activeRequest.current?.abort();
    };
  }, [endpoint, refreshKey]);

  useEffect(() => {
    let active = true;
    setHistoryLoading(true);
    api.get('/reports/learner-cards')
      .then(({ data }) => {
        if (active) {
          setHistory(data.history || []);
          setHistoryError('');
        }
      })
      .catch((requestError) => {
        if (active) setHistoryError(requestError.response?.data?.message || 'Unable to load saved report cards.');
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [endpoint, refreshKey]);

  const selectedClass = useMemo(
    () => options.classes.find((item) => item.name === className),
    [className, options.classes]
  );
  const visibleReportColumns = useMemo(() => getReportColumns(reportColumns), [reportColumns]);
  const displayReportColumns = visibleReportColumns;
  const historyClasses = useMemo(
    () => [...new Set(history.map((item) => String(item.className || '').trim()).filter(Boolean))]
      .sort((first, second) => first.localeCompare(second)),
    [history]
  );
  const visibleHistory = useMemo(() => {
    const query = historySearch.trim().toLowerCase();
    return history.filter((item) => (!historyClass || item.className === historyClass)
      && (!query || [item.studentName, item.studentId, item.className, item.term, item.generatedBy]
        .some((value) => String(value || '').toLowerCase().includes(query))));
  }, [history, historyClass, historySearch]);

  const downloadStructureTemplate = () => {
    const csv = [['Column label', 'Field key'], ...DEFAULT_REPORT_COLUMNS.map(({ field, label }) => [label, field])]
      .map((row) => row.map(csvCell).join(',')).join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }));
    link.download = 'report-card-structure-template.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const importStructure = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      setError('Save the Excel structure as CSV before importing it.');
      return;
    }
    try {
      const rows = parseCsv(await file.text());
      const headers = rows[0]?.map((value) => value.toLowerCase().replace(/[^a-z]/g, '')) || [];
      const labelIndex = headers.indexOf('columnlabel');
      const fieldIndex = headers.indexOf('fieldkey');
      const allowedFields = new Set(REPORT_FIELDS.map(([field]) => field));
      const columns = rows.slice(1).map((row) => ({
        label: row[labelIndex]?.trim(), field: row[fieldIndex]?.trim().toLowerCase()
      })).filter((column) => column.label && allowedFields.has(column.field)).slice(0, 10);
      if (labelIndex < 0 || fieldIndex < 0 || columns.length < 2) {
        setError('The template needs “Column label” and “Field key” columns, with at least two supported fields.');
        return;
      }
      setReportColumns(columns);
      localStorage.setItem('learnerReportColumns', JSON.stringify(columns));
      setError('');
      setNotice(`Imported ${columns.length} report-card columns. They will be used for the next report.`);
    } catch {
      setError('Unable to read that CSV file. Download the template and try again.');
    }
  };

  const cancelReportRequest = () => {
    requestId.current += 1;
    activeRequest.current?.abort();
    setGenerating(false);
  };

  const openSavedReport = async (item) => {
    setError('');
    setNotice('');
    try {
      const { data } = await api.get(`/reports/learner-cards/${item._id}`);
      setHistoryReport(data.report);
      setHistoryReportColumns(getReportColumns(data.columns?.length ? data.columns : reportColumns));
    } catch (requestError) {
      setHistoryError(requestError.response?.data?.message || 'Unable to open this saved report card.');
    }
  };

  const refreshHistory = async () => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const { data } = await api.get('/reports/learner-cards');
      setHistory(data.history || []);
    } catch (requestError) {
      setHistoryError(requestError.response?.data?.message || 'Unable to load saved report cards.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const deleteSavedReport = async () => {
    if (!pendingHistoryDeletion) return;
    const item = pendingHistoryDeletion;
    setDeletingHistoryId(item._id);
    setHistoryError('');
    try {
      const { data } = await api.delete(`/reports/learner-cards/${item._id}`);
      setHistory((current) => current.filter((saved) => saved._id !== item._id));
      setPendingHistoryDeletion(null);
      setNotice(data.message || 'Saved report card deleted from history.');
    } catch (requestError) {
      setHistoryError(requestError.response?.data?.message || 'Unable to delete this saved report card.');
      setPendingHistoryDeletion(null);
    } finally {
      setDeletingHistoryId('');
    }
  };

  const deleteAllSavedReports = async () => {
    setClearingHistory(true);
    setHistoryError('');
    try {
      const { data } = await api.delete('/reports/learner-cards');
      setHistory([]);
      setHistoryReport(null);
      setReport(null);
      setPendingHistoryClear(false);
      setNotice(data.message || 'All saved report cards were deleted from history.');
    } catch (requestError) {
      setHistoryError(requestError.response?.data?.message || 'Unable to delete all saved report cards.');
      setPendingHistoryClear(false);
    } finally {
      setClearingHistory(false);
    }
  };

  const generateReport = async ({
    className: requestedClass = className,
    studentId: requestedStudent = studentId,
    term: requestedTerm = term
  } = {}) => {
    if (!requestedClass || (reportScope === 'student' && !requestedStudent)) {
      setError(reportScope === 'student' ? 'Choose a class and student before generating the report.' : 'Choose a class before generating the report.');
      return;
    }

    if (requiresHeadmasterApproval) {
      try {
        const { data: approval } = await api.post(`${endpoint}/approval-requests`, {
          className: requestedClass,
          studentId: reportScope === 'class' ? '' : requestedStudent,
          term: requestedTerm
        });
        setApprovalState(approval.request?.status || (approval.alreadyApproved ? 'Approved' : 'Pending'));
        if (!approval.alreadyApproved) {
          setReport(null);
          setError('');
          setNotice('Request sent to the Headmaster. After approval, select Check approval / Generate to create the report card.');
          return;
        }
      } catch (requestError) {
        setError(requestError.response?.data?.message || 'Unable to request Headmaster approval.');
        return;
      }
    }

    cancelReportRequest();
    const controller = new AbortController();
    activeRequest.current = controller;
    const currentRequest = requestId.current;
    setGenerating(true);
    setError('');
    setNotice('');
    setReport(null);
    setSavedReportIds([]);

    try {
      if (reportScope === 'class') {
        const { data: classReportData } = await api.get(`${endpoint}/class`, {
          params: { className: requestedClass, term: requestedTerm },
          signal: controller.signal
        });
        const reports = (Array.isArray(classReportData.reports) ? classReportData.reports : [])
          .slice()
          .sort((left, right) => {
            const leftScore = Number.isFinite(left.summary?.percentage) ? left.summary.percentage : -Infinity;
            const rightScore = Number.isFinite(right.summary?.percentage) ? right.summary.percentage : -Infinity;
            return rightScore - leftScore || String(left.student?.name || '').localeCompare(String(right.student?.name || ''));
          });
        if (!reports.length) {
          if (currentRequest === requestId.current) setNotice('No learners were found in the selected class.');
          return;
        }
        const saved = await Promise.allSettled(reports.map((item) => api.post('/reports/learner-cards', {
          report: item,
          columns: visibleReportColumns
        })));
        if (currentRequest === requestId.current) {
          setReport(reports);
          const savedCount = saved.filter((item) => item.status === 'fulfilled').length;
          setNotice(savedCount === reports.length
            ? `${savedCount}${requiresHeadmasterApproval ? ' Headmaster-approved' : ''} report card${savedCount === 1 ? '' : 's'} saved to history.`
            : `${savedCount} of ${reports.length}${requiresHeadmasterApproval ? ' Headmaster-approved' : ''} report cards saved. Some could not be added to history.`);
          const savedHistory = saved.flatMap((item) => (
            item.status === 'fulfilled' && item.value.data?.history ? [item.value.data.history] : []
          ));
          setSavedReportIds(savedHistory.map((item) => item._id).filter(Boolean));
          if (savedHistory.length) {
            setHistory((current) => mergeReportHistory(current, savedHistory));
          }
        }
      } else {
        const { data } = await api.get(endpoint, { params: { className: requestedClass, studentId: requestedStudent, term: requestedTerm }, signal: controller.signal });
        try {
          const { data: saved } = await api.post('/reports/learner-cards', { report: data, columns: visibleReportColumns });
          if (currentRequest === requestId.current) {
            setReport(data);
            setSavedReportIds(saved?.history?._id ? [saved.history._id] : []);
            setNotice(requiresHeadmasterApproval
              ? 'Headmaster-approved report card generated and saved to history.'
              : 'Report card saved to history.');
            if (saved?.history) setHistory((current) => mergeReportHistory(current, [saved.history]));
          }
        } catch {
          if (currentRequest === requestId.current) {
            setReport(data);
            setSavedReportIds([]);
            setNotice('Report card is ready, but could not be added to history. Try generating it again.');
          }
        }
      }
    } catch (requestError) {
      if (requestError.name === 'AbortError' || currentRequest !== requestId.current) return;
      setError(requestError.response?.data?.message || 'Unable to generate this report.');
    } finally {
      if (currentRequest === requestId.current) setGenerating(false);
    }
  };

  const handleClassChange = (value) => {
    cancelReportRequest();
    setClassName(value);
    setStudentId('');
    setApprovalState('');
    setReport(null);
    setSavedReportIds([]);
    setError('');
    setNotice('');
  };

  const prepareParentSms = async () => {
    if (!onPrepareParentSms || !savedReportIds.length || preparingParentSms) return;
    setParentSmsError('');
    setPreparingParentSms(true);
    try {
      const { data } = await api.post('/reports/learner-cards/share-links', { reportIds: savedReportIds });
      onPrepareParentSms({ className, term, shareLinks: data.shareLinks || [], pendingDrafts: data.pendingDrafts || [] });
    } catch (requestError) {
      setParentSmsError(requestError.response?.data?.message || 'Unable to prepare secure report links for SMS.');
    } finally {
      setPreparingParentSms(false);
    }
  };

  const handleScopeChange = (value) => {
    cancelReportRequest();
    setReportScope(value);
    setStudentId('');
    setApprovalState('');
    setReport(null);
    setSavedReportIds([]);
    setError('');
    setNotice('');
  };

  const handleStudentChange = (value) => {
    setStudentId(value);
    setApprovalState('');
    setReport(null);
    setSavedReportIds([]);
    setError('');
    setNotice('');
    if (value) generateReport({ studentId: value });
    else cancelReportRequest();
  };

  const handleTermChange = (value) => {
    setTerm(value);
    setApprovalState('');
    setNotice('');
    if (studentId || reportScope === 'class') generateReport({ term: value });
  };

  const openReportSelection = () => {
    setSelectionForm({ scope: reportScope, className, studentId, term });
    setError('');
    setSelectionDialogOpen(true);
  };

  const updateSelectionForm = (field, value) => {
    setSelectionForm((current) => ({
      ...current,
      [field]: value,
      ...(field === 'className' ? { studentId: '' } : {}),
      ...(field === 'scope' && value === 'class' ? { studentId: '' } : {})
    }));
  };

  const loadReportSelection = (event) => {
    event.preventDefault();
    const selected = options.classes.find((item) => item.name === selectionForm.className);
    if (!selected) {
      setError('Choose a class before continuing.');
      return;
    }
    if (selectionForm.scope === 'student' && !selected.students?.some((student) => String(student._id) === String(selectionForm.studentId))) {
      setError('Choose a student from the selected class.');
      return;
    }
    cancelReportRequest();
    setClassName(selectionForm.className);
    setReportScope(selectionForm.scope);
    setStudentId(selectionForm.scope === 'student' ? selectionForm.studentId : '');
    setTerm(selectionForm.term);
    setApprovalState('');
    setReport(null);
    setSavedReportIds([]);
    setError('');
    setNotice('');
    setParentSmsError('');
    setSelectionLoaded(true);
    setSelectionDialogOpen(false);
  };

  const handleCardsPerPageChange = (value) => {
    const parsed = Number(value) === 1 ? 1 : 2;
    setCardsPerPage(parsed);
    try { localStorage.setItem('learnerReportCardsPerPage', String(parsed)); } catch { /* Keep the selection for this page session. */ }
  };

  const downloadCsv = () => {
    if (!report || (Array.isArray(report) && !report.length)) return;
    const reports = Array.isArray(report) ? report : [report];
    const rows = Array.isArray(report)
      ? reports.flatMap((item) => [[], ...buildReportCsvRows(item)])
      : buildReportCsvRows(reports[0]);
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    const firstReport = reports[0];
    const name = Array.isArray(report)
      ? firstReport.filters?.className || firstReport.student.class || 'class'
      : firstReport.student.name;
    const safeName = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    link.href = url;
    link.download = `${safeName || 'learner'}-${firstReport.term.toLowerCase().replace(/\s+/g, '-')}-${Array.isArray(report) ? 'reports' : 'report'}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(Array.isArray(report) ? 'The class report CSV was downloaded.' : 'The report CSV was downloaded.');
  };

  const printReport = () => {
    if (!workspaceRef.current || !report) return;
    const reportCards = [...workspaceRef.current.querySelectorAll('[data-print-report]')];
    const twoUp = cardsPerPage === 2 && Array.isArray(report) && report.length > 1;
    const singleCompactReportCard = reportCards.length === 1 && reportCards[0].classList.contains(styles.compactPaper);
    const singleMidtermReportCard = singleCompactReportCard && reportCards[0].classList.contains(styles.compactTermPaper);
    const reportPage = twoUp
      ? 'class-report'
      : singleMidtermReportCard
        ? 'single-midterm-report'
        : singleCompactReportCard
        ? 'single-report-card'
        : term === 'Annual'
          ? 'annual-report'
          : 'term-report';
    const previousStyles = [];
    const pageHeight = singleMidtermReportCard ? 1123 : 794;
    const usablePageHeight = pageHeight - 90;
    const previousCardStyles = reportCards.map((card) => ({
      card,
      zoom: card.style.zoom,
      width: card.style.width,
      maxWidth: card.style.maxWidth,
      boxSizing: card.style.boxSizing
    }));
    if (!twoUp) {
      reportCards.forEach((card) => {
        if (singleMidtermReportCard) {
          card.style.width = '200mm';
          card.style.maxWidth = '200mm';
          card.style.boxSizing = 'border-box';
        }
        const height = card.getBoundingClientRect().height;
        if (height > usablePageHeight) card.style.zoom = String(usablePageHeight / height);
      });
    }
    let printRoot = null;
    for (let element = workspaceRef.current; element; element = element.parentElement) {
      if (element.parentElement === document.body) printRoot = element;
      previousStyles.push({
        element,
        page: element.style.page,
        position: element.style.position,
        top: element.style.top,
        left: element.style.left,
        width: element.style.width
      });
      element.style.page = reportPage;
      if (element === workspaceRef.current) {
        element.style.position = 'absolute';
        element.style.top = '0';
        element.style.left = '0';
        element.style.width = '100%';
      } else {
        element.style.position = 'static';
      }
    }

    const restorePrintLayout = () => {
      document.body.classList.remove('learner-report-printing');
      printRoot?.classList.remove('learner-report-print-root');
      printRoot?.classList.remove(styles.singleReportCardPrint);
      printRoot?.classList.remove(styles.singleMidtermReportPrint);
      previousStyles.forEach(({ element, page, position, top, left, width }) => {
        element.style.page = page;
        element.style.position = position;
        element.style.top = top;
        element.style.left = left;
        element.style.width = width;
      });
      previousCardStyles.forEach(({ card, zoom, width, maxWidth, boxSizing }) => {
        card.style.zoom = zoom;
        card.style.width = width;
        card.style.maxWidth = maxWidth;
        card.style.boxSizing = boxSizing;
      });
      window.removeEventListener('afterprint', restorePrintLayout);
    };

    printRoot?.classList.add('learner-report-print-root');
    if (singleCompactReportCard) printRoot?.classList.add(styles.singleReportCardPrint);
    if (singleMidtermReportCard) printRoot?.classList.add(styles.singleMidtermReportPrint);
    document.body.classList.add('learner-report-printing');
    window.addEventListener('afterprint', restorePrintLayout);
    window.print();
  };

  return (
    <div ref={workspaceRef} className={styles.workspace}>
      {historyReport && <StudentAssessmentReportModal
        report={historyReport}
        columns={historyReportColumns || visibleReportColumns}
        title="Learner assessment report"
        onClose={() => setHistoryReport(null)}
      />}
      {pendingHistoryDeletion && (
        <div className={styles.historyDeleteBackdrop}>
          <section className={styles.historyDeleteDialog} role="dialog" aria-modal="true" aria-labelledby="history-delete-title">
            <span className={styles.historyDeleteIcon}><FaTrash /></span>
            <h2 id="history-delete-title">Delete saved report card?</h2>
            <p><strong>{pendingHistoryDeletion.studentName}</strong> · {pendingHistoryDeletion.term} · {pendingHistoryDeletion.className}. This snapshot will be removed from report card history.</p>
            <div className={styles.historyDeleteActions}>
              <button type="button" onClick={() => setPendingHistoryDeletion(null)} disabled={deletingHistoryId === pendingHistoryDeletion._id}>Cancel</button>
              <button type="button" onClick={deleteSavedReport} disabled={deletingHistoryId === pendingHistoryDeletion._id}>{deletingHistoryId === pendingHistoryDeletion._id ? 'Deleting…' : 'Delete report card'}</button>
            </div>
          </section>
        </div>
      )}
      {pendingHistoryClear && (
        <div className={styles.historyDeleteBackdrop}>
          <section className={styles.historyDeleteDialog} role="dialog" aria-modal="true" aria-labelledby="history-clear-title">
            <span className={styles.historyDeleteIcon}><FaTrash /></span>
            <h2 id="history-clear-title">Delete all saved report cards?</h2>
            <p>This permanently removes every saved learner report card from the shared report history.</p>
            <div className={styles.historyDeleteActions}>
              <button type="button" onClick={() => setPendingHistoryClear(false)} disabled={clearingHistory}>Cancel</button>
              <button type="button" onClick={deleteAllSavedReports} disabled={clearingHistory}>{clearingHistory ? 'Deleting…' : 'Delete all report cards'}</button>
            </div>
          </section>
        </div>
      )}
      <section className={styles.controls} aria-labelledby="learner-report-controls-title">
        <div className={styles.controlsHeading}>
          <div className={styles.controlsIcon}><FaFileAlt /></div>
          <div>
            <h2 id="learner-report-controls-title">Learner assessment report</h2>
            <p>{reportScope === 'class' ? 'Select a class and midterm reporting term to build one report card for every learner.' : 'Select a class, learner, and midterm reporting term to build the assessment form.'}</p>
          </div>
        </div>

        {usesSelectionDialog ? <>
          <div className={styles.reportSelectionSummary}>
            <div>
              <span>Report selection</span>
              <strong>{selectionLoaded
                ? `${reportScope === 'class' ? 'Whole class' : 'One student'} · ${className} · ${term}${reportScope === 'student' && selectedClass?.students ? ` · ${selectedClass.students.find((student) => String(student._id) === String(studentId))?.name || ''}` : ''}`
                : 'Choose a class and reporting term to begin'}</strong>
              {selectionLoaded && reportScope === 'class' && <small>{selectedClass?.students?.length || 0} learners in this class</small>}
            </div>
            <button type="button" className={styles.primaryButton} onClick={openReportSelection} disabled={optionsLoading || !options.classes.length}>
              {selectionLoaded ? 'Change selection' : 'Select report'}
            </button>
          </div>
          {selectionDialogOpen && typeof document !== 'undefined' && createPortal(<div className={styles.selectionDialogBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectionDialogOpen(false); }}>
            <section className={styles.selectionDialog} role="dialog" aria-modal="true" aria-labelledby="learner-report-selection-title" onKeyDown={(event) => { if (event.key === 'Escape') setSelectionDialogOpen(false); }}>
              <div className={styles.selectionDialogHeader}>
                <div><span className={styles.selectionEyebrow}>Midterm report</span><h2 id="learner-report-selection-title">Select report</h2></div>
                <button type="button" className={styles.selectionDialogClose} aria-label="Close report selection" onClick={() => setSelectionDialogOpen(false)}><FaTimes /></button>
              </div>
              <p className={styles.selectionIntro}>Choose the report scope, class, learner, and term.</p>
              <form onSubmit={loadReportSelection}>
                <fieldset className={styles.scopeOptions}>
                  <legend>Report for</legend>
                  <label className={selectionForm.scope === 'class' ? styles.selectedScope : ''}><input type="radio" name="reportSelectionScope" value="class" checked={selectionForm.scope === 'class'} onChange={() => updateSelectionForm('scope', 'class')} /><FaUsers /> Whole class</label>
                  <label className={selectionForm.scope === 'student' ? styles.selectedScope : ''}><input type="radio" name="reportSelectionScope" value="student" checked={selectionForm.scope === 'student'} onChange={() => updateSelectionForm('scope', 'student')} /><FaUserGraduate /> One student</label>
                </fieldset>
                <div className={styles.selectors}>
                  <label>
                    <span><FaSchool /> Class</span>
                    <select required value={selectionForm.className} onChange={(event) => updateSelectionForm('className', event.target.value)} disabled={optionsLoading || !options.classes.length}>
                      <option value="">{optionsLoading ? 'Loading classes…' : 'Choose a class'}</option>
                      {options.classes.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span><FaUserGraduate /> Student</span>
                    <select aria-label="Student" required={selectionForm.scope === 'student'} value={selectionForm.studentId} onChange={(event) => updateSelectionForm('studentId', event.target.value)} disabled={!selectionForm.className || selectionForm.scope === 'class'}>
                      <option value="">{selectionForm.scope === 'class' ? 'All learners in this class' : selectionForm.className ? 'Choose a student' : 'Choose a class first'}</option>
                      {(options.classes.find((item) => item.name === selectionForm.className)?.students || []).map((student) => <option key={student._id} value={student._id}>{student.name}{student.studentId ? ` · ${student.studentId}` : ''}</option>)}
                    </select>
                  </label>
                </div>
                <div className={styles.termLabel}>
                  <span>Midterm reporting term</span>
                  <small>Each report includes results recorded for the selected term only.</small>
                </div>
                <div className={styles.termGrid} role="group" aria-label="Midterm reporting term">
                  {TERM_CARDS.map((card) => <button type="button" key={card.value} className={`${styles.termCard} ${selectionForm.term === card.value ? styles.selectedTerm : ''}`} aria-pressed={selectionForm.term === card.value} onClick={() => updateSelectionForm('term', card.value)}>
                    <span className={styles.termIcon}>{card.icon}</span>
                    <span><strong>{card.label}</strong><small>{card.description}</small></span>
                    {selectionForm.term === card.value && <FaCheckCircle className={styles.termCheck} />}
                  </button>)}
                </div>
                <div className={styles.selectionDialogActions}>
                  <button type="button" className={styles.secondaryButton} onClick={() => setSelectionDialogOpen(false)}>Cancel</button>
                  <button type="submit" className={styles.primaryButton} disabled={!selectionForm.className || optionsLoading || (selectionForm.scope === 'student' && !selectionForm.studentId)}>Load students</button>
                </div>
              </form>
            </section>
          </div>, document.body)}
        </> : <>
          <fieldset className={styles.scopeOptions}>
            <legend>Report for</legend>
            <label className={reportScope === 'class' ? styles.selectedScope : ''}><input type="radio" name="reportScope" value="class" checked={reportScope === 'class'} onChange={() => handleScopeChange('class')} /><FaUsers /> Whole class</label>
            <label className={reportScope === 'student' ? styles.selectedScope : ''}><input type="radio" name="reportScope" value="student" checked={reportScope === 'student'} onChange={() => handleScopeChange('student')} /><FaUserGraduate /> One student</label>
          </fieldset>

          <div className={styles.selectors}>
            <label>
              <span><FaSchool /> Class</span>
              <select value={className} onChange={(event) => handleClassChange(event.target.value)} disabled={optionsLoading || !options.classes.length}>
                <option value="">{optionsLoading ? 'Loading classes…' : 'Choose a class'}</option>
                {options.classes.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
              </select>
            </label>
            <label>
              <span><FaUserGraduate /> Student</span>
              <select aria-label="Student" value={studentId} onChange={(event) => handleStudentChange(event.target.value)} disabled={!selectedClass || generating || reportScope === 'class'}>
                <option value="">{reportScope === 'class' ? 'All learners in this class' : selectedClass ? 'Choose a student' : 'Choose a class first'}</option>
                {(selectedClass?.students || []).map((student) => <option key={student._id} value={student._id}>{student.name}{student.studentId ? ` · ${student.studentId}` : ''}</option>)}
              </select>
              {reportScope === 'class' ? <small className={styles.scopeHint}>{selectedClass ? `${selectedClass.students?.length || 0} learner${selectedClass.students?.length === 1 ? '' : 's'} will receive a report card.` : 'Choose a class to include every learner.'}</small> : studentId && <small className={generating ? styles.pendingFeedback : styles.readyFeedback} role="status">{generating ? <><FaSyncAlt className={styles.spinning} /> Generating midterm report…</> : report ? <><FaCheckCircle /> Midterm report ready</> : null}</small>}
            </label>
          </div>

          <div className={styles.termLabel}><span>Midterm reporting term</span><small>Each report includes results recorded for the selected term only.</small></div>
          <div className={styles.termGrid} role="group" aria-label="Midterm reporting term">
            {TERM_CARDS.map((card) => <button type="button" key={card.value} className={`${styles.termCard} ${term === card.value ? styles.selectedTerm : ''}`} aria-pressed={term === card.value} onClick={() => handleTermChange(card.value)}>
              <span className={styles.termIcon}>{card.icon}</span><span><strong>{card.label}</strong><small>{card.description}</small></span>{term === card.value && <FaCheckCircle className={styles.termCheck} />}
            </button>)}
          </div>
        </>}

        {canEditStructure && <section className={styles.structureTools} aria-label="Report card structure">
          <div><strong>Report card structure</strong><small>Download the Excel-ready CSV, edit its columns in Excel, then import it. Choose the order and labels used in generated report tables.</small></div>
          <div className={styles.structureActions}>
            <button type="button" className={styles.secondaryButton} onClick={downloadStructureTemplate}><FaDownload /> Download template</button>
            <label className={styles.secondaryButton}><FaFileAlt /> Import Excel CSV<input type="file" accept=".csv,text/csv" onChange={importStructure} /></label>
          </div>
          <small>Active columns: {visibleReportColumns.map((column) => column.label).join(' · ')}</small>
          <small>CAT, COCA, and Other / legacy percentages are always included for assessment integrity.</small>
        </section>}

        {error && <p className={styles.error} role="alert"><FaExclamationTriangle /> {error}</p>}
        {notice && <p className={styles.notice} role="status"><FaCheckCircle /> {notice}</p>}
        {parentSmsError && <p className={styles.error} role="alert"><FaExclamationTriangle /> {parentSmsError}</p>}

        {(!usesSelectionDialog || selectionLoaded) && <div className={styles.actions}>
          <button type="button" className={styles.primaryButton} onClick={() => generateReport()} disabled={!className || (reportScope === 'student' && !studentId) || generating}>
            {generating ? <FaSyncAlt className={styles.spinning} /> : <FaFileAlt />}
            {generating
              ? 'Generating midterm report…'
              : report
                ? 'Refresh report'
                : requiresHeadmasterApproval
                  ? approvalState === 'Pending'
                    ? 'Check approval / Generate'
                    : approvalState === 'Approved'
                      ? 'Generate approved report'
                      : 'Request Headmaster approval'
                  : 'Generate midterm report'}
          </button>
          {onPrepareParentSms && report && savedReportIds.length > 0 && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={prepareParentSms}
              disabled={preparingParentSms}
            >
              {preparingParentSms ? <FaSyncAlt className={styles.spinning} /> : <FaMobileAlt />}
              {preparingParentSms ? 'Adding reports to Parent SMS Pending…' : 'Queue report SMS'}
            </button>
          )}
          {reportScope === 'class' && (
            <label className={styles.printLayoutControl} htmlFor="learner-report-cards-per-page">
              <span>PDF layout</span>
              <select id="learner-report-cards-per-page" value={cardsPerPage} onChange={(event) => handleCardsPerPageChange(event.target.value)}>
                <option value="1">One card per page · A4 portrait</option>
                <option value="2">Two cards per page · A3 landscape</option>
              </select>
            </label>
          )}
          <button type="button" className={styles.secondaryButton} onClick={printReport} disabled={!report}>
            <FaPrint /> Print / Save PDF
          </button>
          <button type="button" className={styles.secondaryButton} onClick={printReport} disabled={!report}>
            <FaDownload /> Download PDF
          </button>
          <button type="button" className={styles.secondaryButton} onClick={downloadCsv} disabled={!report || (Array.isArray(report) && !report.length)}>
            <FaDownload /> Download CSV
          </button>
        </div>}
      </section>

      <section className={styles.historyPanel} aria-labelledby="learner-report-history-title">
        <div className={styles.historyHeader}>
          <div><span className={styles.eyebrow}>Saved snapshots</span><h2 id="learner-report-history-title">Report card history</h2><p>Each generation creates a fixed snapshot. Generate a PDF copy of any saved report card; later mark changes create a new report card.</p></div>
          <div className={styles.historyHeaderActions}>
            <button type="button" className={styles.historyDeleteButton} onClick={() => setPendingHistoryClear(true)} disabled={historyLoading || history.length === 0}><FaTrash /> Delete all</button>
            <button type="button" className={styles.secondaryButton} onClick={refreshHistory} disabled={historyLoading}><FaSyncAlt className={historyLoading ? styles.spinning : ''} /> Refresh</button>
          </div>
        </div>
        <div className={styles.historyFilters}>
          <label className={styles.historyClassFilter}>
            <span className={styles.srOnly}>Filter report card history by class</span>
            <select aria-label="Filter report card history by class" value={historyClass} onChange={(event) => setHistoryClass(event.target.value)}>
              <option value="">All classes</option>
              {historyClasses.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className={styles.historySearch}>
            <input aria-label="Search report card history" type="search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Search learner, class, or term" />
          </label>
        </div>
        {historyError && <p className={styles.error} role="alert"><FaExclamationTriangle /> {historyError}</p>}
        {historyLoading ? <p className={styles.historyEmpty}>Loading report card history…</p> : visibleHistory.length ? (
          <div className={styles.historyList}>
            {visibleHistory.map((item) => (
              <article className={styles.historyItem} key={item._id}>
                <div className={styles.historyStudent}><strong>{item.studentName}</strong><span>{item.studentId || 'Learner'} · {item.className}</span></div>
                <div className={styles.historyMeta}><span>{item.term === 'Annual' ? 'Annual report' : `${item.term} midterm`}</span><time dateTime={item.generatedAt}>{formatDate(item.generatedAt)}</time><small>{item.generatedBy ? `Generated by ${item.generatedBy}` : 'Generated report card'}</small></div>
                <div className={styles.historyActions}>
                  <button type="button" className={styles.secondaryButton} onClick={() => openSavedReport(item)}><FaFileAlt /> Generated report</button>
                  <button type="button" className={styles.historyDeleteButton} onClick={() => setPendingHistoryDeletion(item)} aria-label={`Delete ${item.studentName}'s ${item.term} report card`}><FaTrash /> Delete</button>
                </div>
              </article>
            ))}
          </div>
        ) : <p className={styles.historyEmpty}>{history.length ? 'No saved report cards match these filters.' : 'No report cards have been saved yet. Generate a report card to add it to history.'}</p>}
      </section>

      <div id="learner-report-preview">
      {generating ? (
        <div className={styles.loadingPaper} role="status">
          <FaSyncAlt className={styles.spinning} />
          <strong>Building {term} midterm {reportScope === 'class' ? 'class reports' : 'report'}</strong>
          <span>{reportScope === 'class' ? 'Preparing a report card for every learner in the selected class…' : 'Calculating module averages, totals, and class position…'}</span>
        </div>
      ) : report ? (
        Array.isArray(report) ? (
          report.length ? (
            <div className={`${styles.classReportList} ${cardsPerPage === 2 && report.length > 1 ? styles.classReportTwoUp : ''} ${cardsPerPage === 1 && report.length > 1 ? styles.classReportSinglePage : ''}`}>
              {Array.from({ length: Math.ceil(report.length / cardsPerPage) }, (_, pairIndex) => (
                <div className={styles.reportPair} key={`report-pair-${pairIndex}`}>
                  {report.slice(pairIndex * cardsPerPage, pairIndex * cardsPerPage + cardsPerPage).map((item) => (
                    <div className={styles.reportCardSlot} key={item.student._id}>
                      <AssessmentReportCard report={item} columns={displayReportColumns} compact />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : <div className={styles.emptyReport}><span><FaFileAlt /></span><h3>No learners found in this class</h3><p>Select another class to generate report cards.</p></div>
        ) : <AssessmentReportCard report={report} columns={displayReportColumns} compact />
      ) : (
        <div className={styles.emptyReport}>
          <span><FaFileAlt /></span>
          <h3>{reportScope === 'class' ? 'Select a class to generate every report card' : 'Select a learner to generate the report'}</h3>
          <p>{reportScope === 'class' ? 'Each learner’s midterm report card will use the selected term and that learner’s recorded assessment marks.' : 'The report preview will use the selected term’s recorded assessment marks.'}</p>
        </div>
      )}
      </div>
    </div>
  );
};

export default LearnerAssessmentReport;
export { AssessmentReportCard, DEFAULT_REPORT_COLUMNS, getReportColumns };
