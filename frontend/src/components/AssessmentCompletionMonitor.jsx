import React, { useEffect, useMemo, useState } from 'react';
import {
  FaCheckCircle,
  FaChevronDown,
  FaChevronUp,
  FaClipboardCheck,
  FaExclamationTriangle,
  FaInfoCircle,
  FaSearch,
  FaSyncAlt,
  FaUserClock,
  FaUsers
} from 'react-icons/fa';
import api from '../services/api';
import styles from './AssessmentCompletionMonitor.module.css';

const ENDPOINT = '/dean-studies/assessment-monitor';
const EMPTY_DATA = {
  assessments: [],
  options: { terms: [], classes: [], subjects: [] },
  summary: {
    total: 0,
    expectedStudents: 0,
    submittedStudents: 0,
    missingStudents: 0,
    completionPercentage: 0,
    duplicateMarkRecords: 0
  },
  total: 0,
  page: 1,
  pages: 1
};
const STATUS_LABELS = {
  not_started: 'Not started',
  in_progress: 'In progress',
  complete: 'Complete'
};

const formatNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString() : '0';
};

const formatPercent = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(1)}%` : '—';
};

const getErrorMessage = (error, fallback) => error.response?.data?.message || fallback;
const compactParams = (filters) => Object.fromEntries(
  Object.entries(filters).filter(([, value]) => value !== '' && value !== null && value !== undefined)
);

const LearnerRoster = ({ assessment }) => {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState({ students: [], total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    api.get(`${ENDPOINT}/${assessment._id}/students`, {
      params: { status, page, limit: 50 },
      signal: controller.signal
    })
      .then((response) => {
        if (!active) return;
        setData({
          students: Array.isArray(response.data.students) ? response.data.students : [],
          total: response.data.total || 0,
          page: response.data.page || 1,
          pages: response.data.pages || 1
        });
      })
      .catch((requestError) => {
        if (active && requestError.code !== 'ERR_CANCELED') {
          setError(getErrorMessage(requestError, 'Unable to load this assessment roster.'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [assessment._id, page, reloadKey, status]);

  const changeStatus = (nextStatus) => {
    setStatus(nextStatus);
    setPage(1);
  };

  return (
    <div className={styles.rosterPanel} id={`assessment-learners-${assessment._id}`}>
      <div className={styles.rosterToolbar}>
        <div>
          <h4>Learner submissions</h4>
          <p>{formatNumber(data.total)} learners in this view</p>
        </div>
        <div className={styles.segmentedControl} aria-label="Filter learner submission status">
          {[
            ['all', 'All'],
            ['submitted', 'Submitted'],
            ['missing', 'Missing']
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => changeStatus(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <div className={styles.error} role="alert">
          <FaExclamationTriangle aria-hidden="true" />
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)}>Try again</button>
        </div>
      )}
      {loading ? (
        <div className={styles.rosterLoading} role="status"><FaSyncAlt className={styles.spinning} /> Loading learners…</div>
      ) : !error && data.students.length === 0 ? (
        <div className={styles.empty}><FaUsers aria-hidden="true" /><p>No learners match this submission filter.</p></div>
      ) : !error ? (
        <>
          <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Learner submission table">
            <table className={styles.table}>
              <caption className={styles.srOnly}>Learners assigned to {assessment.assessmentNumber}</caption>
              <thead>
                <tr><th scope="col">Learner</th><th scope="col">Student ID</th><th scope="col">Class</th><th scope="col">Score</th><th scope="col">Status</th></tr>
              </thead>
              <tbody>
                {data.students.map((row) => {
                  const submitted = row.status === 'submitted';
                  return (
                    <tr key={row.student._id}>
                      <td>{row.student.name}</td>
                      <td>{row.student.studentId || '—'}</td>
                      <td>{row.student.class || '—'}</td>
                      <td>{submitted ? `${row.mark?.marks ?? '—'} / ${row.mark?.totalMarks ?? '—'}` : '—'}</td>
                      <td>
                        <span className={`${styles.statusPill} ${submitted ? styles.submitted : styles.missing}`}>
                          {submitted ? <FaCheckCircle aria-hidden="true" /> : <FaUserClock aria-hidden="true" />}
                          {submitted ? 'Submitted' : 'Not submitted'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data.total > 0 && (
            <div className={styles.pagination}>
              <span>{formatNumber(data.total)} learners · Page {data.page} of {data.pages}</span>
              <div>
                <button type="button" onClick={() => setPage((value) => value - 1)} disabled={data.page <= 1}>Previous</button>
                <button type="button" onClick={() => setPage((value) => value + 1)} disabled={data.page >= data.pages}>Next</button>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};

const AssessmentCompletionMonitor = ({ refreshKey = 0 }) => {
  const [data, setData] = useState(EMPTY_DATA);
  const [filters, setFilters] = useState({ term: '', className: '', subject: '', status: '', search: '', page: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [expandedId, setExpandedId] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    api.get(ENDPOINT, { params: compactParams(filters), signal: controller.signal })
      .then((response) => {
        if (!active) return;
        setData({ ...EMPTY_DATA, ...response.data });
      })
      .catch((requestError) => {
        if (active && requestError.code !== 'ERR_CANCELED') {
          setError(getErrorMessage(requestError, 'Unable to load assessment completion.'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [filters, refreshKey, reloadKey]);

  const options = useMemo(() => ({
    terms: data.options?.terms || [],
    classes: data.options?.classes || [],
    subjects: data.options?.subjects || []
  }), [data.options]);

  const updateFilter = (name, value) => {
    setFilters((current) => ({ ...current, [name]: value, page: 1 }));
  };

  const submitSearch = (event) => {
    event.preventDefault();
    updateFilter('search', searchInput.trim());
  };

  const clearFilters = () => {
    setSearchInput('');
    setFilters({ term: '', className: '', subject: '', status: '', search: '', page: 1 });
  };

  const summary = data.summary || EMPTY_DATA.summary;
  const assessments = Array.isArray(data.assessments) ? data.assessments : [];

  return (
    <div className={styles.workspace} aria-busy={loading}>
      <section className={styles.hero}>
        <div>
          <p>Assessment completion</p>
          <h3>Find every missing submission.</h3>
          <span>Roster-based coverage from the learners assigned to each assessment, with zero marks counted as submitted.</span>
        </div>
        <div className={styles.heroMetric}>
          <strong>{formatPercent(summary.completionPercentage)}</strong>
          <span>overall completion</span>
        </div>
      </section>

      <div className={styles.summaryGrid}>
        <article className={styles.summaryCard}>
          <span className={styles.blue}><FaClipboardCheck aria-hidden="true" /></span>
          <div><p>Assessments</p><strong>{formatNumber(summary.total)}</strong><small>Matching this selection</small></div>
        </article>
        <article className={styles.summaryCard}>
          <span className={styles.orange}><FaUserClock aria-hidden="true" /></span>
          <div><p>Missing marks</p><strong>{formatNumber(summary.missingStudents)}</strong><small>{formatNumber(summary.expectedStudents)} expected submissions</small></div>
        </article>
        <article className={styles.summaryCard}>
          <span className={styles.green}><FaCheckCircle aria-hidden="true" /></span>
          <div><p>Submitted</p><strong>{formatNumber(summary.submittedStudents)}</strong><small>{formatPercent(summary.completionPercentage)} complete</small></div>
        </article>
      </div>

      <form className={styles.filters} onSubmit={submitSearch}>
        <label className={styles.searchField}>
          <span>Search assessments</span>
          <div>
            <FaSearch aria-hidden="true" />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Assessment, module, class, or teacher"
              maxLength={120}
            />
            <button type="submit">Search</button>
          </div>
        </label>
        <label>
          <span>Term</span>
          <select value={filters.term} onChange={(event) => updateFilter('term', event.target.value)}>
            <option value="">All terms</option>
            {options.terms.map((term) => <option key={term} value={term}>{term}</option>)}
          </select>
        </label>
        <label>
          <span>Class</span>
          <select value={filters.className} onChange={(event) => updateFilter('className', event.target.value)}>
            <option value="">All classes</option>
            {options.classes.map((className) => <option key={className} value={className}>{className}</option>)}
          </select>
        </label>
        <label>
          <span>Subject</span>
          <select value={filters.subject} onChange={(event) => updateFilter('subject', event.target.value)}>
            <option value="">All subjects</option>
            {options.subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
          </select>
        </label>
        <label>
          <span>Completion status</span>
          <select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button className={styles.clearButton} type="button" onClick={clearFilters}>Clear filters</button>
      </form>

      {error && (
        <div className={styles.error} role="alert">
          <FaExclamationTriangle aria-hidden="true" />
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)}>Try again</button>
        </div>
      )}
      {summary.duplicateMarkRecords > 0 && (
        <div className={styles.warning} role="status">
          <FaExclamationTriangle aria-hidden="true" />
          <span>{formatNumber(summary.duplicateMarkRecords)} duplicate mark records detected. Each learner is counted once using the latest valid record.</span>
        </div>
      )}

      {loading && assessments.length === 0 ? (
        <div className={styles.loading} role="status"><FaSyncAlt className={styles.spinning} /> Loading assessment coverage…</div>
      ) : !error && assessments.length === 0 ? (
        <div className={styles.empty}><FaClipboardCheck aria-hidden="true" /><h4>No assessments found</h4><p>Try another filter or create an assessment in the teacher portal.</p></div>
      ) : (
        <div className={styles.assessmentList}>
          {assessments.map((assessment) => {
            const expanded = expandedId === assessment._id;
            const completion = Math.min(100, Math.max(0, Number(assessment.completionPercentage) || 0));
            const status = assessment.status || (assessment.missingStudents === 0 && assessment.expectedStudents > 0 ? 'complete' : assessment.submittedStudents === 0 ? 'not_started' : 'in_progress');
            return (
              <article className={styles.assessmentCard} key={assessment._id}>
                <div className={styles.assessmentHeading}>
                  <div>
                    <div className={styles.assessmentTitle}>
                      <h4>{assessment.assessmentNumber} · {assessment.assessmentType}</h4>
                      <span className={`${styles.statusPill} ${styles[status]}`}>{STATUS_LABELS[status]}</span>
                    </div>
                    <p>{assessment.module} · {assessment.className} · {assessment.term}</p>
                  </div>
                  <strong>{formatPercent(assessment.completionPercentage)}</strong>
                </div>
                <div
                  className={styles.progressTrack}
                  role="progressbar"
                  aria-label={`${assessment.assessmentNumber} completion`}
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-valuenow={completion}
                >
                  <span className={status === 'complete' ? styles.completeProgress : ''} style={{ width: `${completion}%` }} />
                </div>
                <div className={styles.assessmentMeta}>
                  <span>{formatNumber(assessment.submittedStudents)} of {formatNumber(assessment.expectedStudents)} submitted</span>
                  <span>Teacher: {assessment.createdBy?.name || 'Not recorded'}</span>
                </div>
                <div className={styles.badges}>
                  {assessment.missingStudents > 0 && <span className={`${styles.statusPill} ${styles.missing}`}>{formatNumber(assessment.missingStudents)} missing</span>}
                  {assessment.duplicateMarkRecords > 0 && <span className={`${styles.statusPill} ${styles.duplicate}`}><FaExclamationTriangle aria-hidden="true" /> {formatNumber(assessment.duplicateMarkRecords)} duplicates</span>}
                  {assessment.rosterSource === 'current_class' && <span className={`${styles.statusPill} ${styles.legacy}`}><FaInfoCircle aria-hidden="true" /> Legacy class roster</span>}
                </div>
                <button
                  className={styles.learnersButton}
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`assessment-learners-${assessment._id}`}
                  onClick={() => setExpandedId((current) => current === assessment._id ? '' : assessment._id)}
                >
                  <FaUsers aria-hidden="true" /> {expanded ? 'Hide learners' : 'View learners'} {expanded ? <FaChevronUp aria-hidden="true" /> : <FaChevronDown aria-hidden="true" />}
                </button>
                {expanded && <LearnerRoster assessment={assessment} />}
              </article>
            );
          })}
        </div>
      )}

      {data.total > 0 && (
        <div className={styles.pagination}>
          <span>{formatNumber(data.total)} assessments · Page {data.page} of {data.pages}</span>
          <div>
            <button type="button" onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} disabled={data.page <= 1}>Previous</button>
            <button type="button" onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} disabled={data.page >= data.pages}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AssessmentCompletionMonitor;
