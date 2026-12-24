import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaArrowRight, FaCheckCircle, FaClock, FaFileAlt, FaFilter, FaReceipt,
  FaRedo, FaTrophy
} from 'react-icons/fa';
import { onlineAssessmentApi, formatAssessmentDate, formatDuration, getOnlineAssessmentError } from '../../services/onlineAssessments';
import { HtmlContent, StatusBadge } from './OnlineAssessmentShared';
import styles from './StudentAssessmentList.module.css';

const FILTERS = [
  { value: 'all', label: 'All assessments' },
  { value: 'active', label: 'To do' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'results', label: 'Results' }
];

export const getStudentAssessmentState = (assessment, now = Date.now()) => {
  const submission = assessment.submission;
  if (assessment.resultsPublishedAt && submission) return { key: 'published', label: 'Result published', tone: 'green' };
  if (submission?.status === 'submitted' && submission.reviewStatus === 'reviewed') return { key: 'reviewed', label: 'Reviewed', tone: 'purple' };
  if (submission?.status === 'submitted') return { key: 'submitted', label: 'Submitted', tone: 'blue' };
  if (assessment.status === 'closed') return { key: 'closed', label: 'Closed', tone: 'neutral' };
  if (assessment.status === 'open' && assessment.openAt && new Date(assessment.openAt).getTime() > now) {
    return { key: 'scheduled', label: 'Scheduled', tone: 'amber' };
  }
  if (assessment.status === 'open') return { key: 'open', label: 'Open', tone: 'green' };
  return { key: 'draft', label: 'Not available', tone: 'neutral' };
};

const StudentOnlineAssessments = () => {
  const navigate = useNavigate();
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    onlineAssessmentApi.studentList()
      .then((data) => {
        if (active) setAssessments(Array.isArray(data) ? data : []);
      })
      .catch((loadError) => {
        if (active) setError(getOnlineAssessmentError(loadError, 'Unable to load online assessments.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [retryKey]);

  const counts = useMemo(() => assessments.reduce((result, assessment) => {
    const state = getStudentAssessmentState(assessment);
    result.all += 1;
    if (['open', 'scheduled'].includes(state.key)) result.active += 1;
    if (['submitted', 'reviewed'].includes(state.key)) result.submitted += 1;
    if (state.key === 'published') result.results += 1;
    return result;
  }, { all: 0, active: 0, submitted: 0, results: 0 }), [assessments]);

  const visibleAssessments = useMemo(() => assessments.filter((assessment) => {
    const state = getStudentAssessmentState(assessment);
    if (filter === 'active') return ['open', 'scheduled'].includes(state.key);
    if (filter === 'submitted') return ['submitted', 'reviewed'].includes(state.key);
    if (filter === 'results') return state.key === 'published';
    return true;
  }), [assessments, filter]);

  const actionFor = (assessment) => {
    const state = getStudentAssessmentState(assessment);
    if (state.key === 'published') {
      return { label: 'View result', icon: <FaTrophy />, path: `/student/assessments/${assessment._id}?view=result`, disabled: false };
    }
    if (assessment.submission?.status === 'submitted') {
      return { label: 'View receipt', icon: <FaReceipt />, path: `/student/assessments/${assessment._id}`, disabled: false };
    }
    if (state.key === 'scheduled') {
      return { label: `Opens ${formatAssessmentDate(assessment.openAt, true)}`, icon: <FaClock />, path: '', disabled: true };
    }
    if (state.key === 'open') {
      return {
        label: assessment.submission ? 'Continue' : 'Start',
        icon: <FaArrowRight />,
        path: `/student/assessments/${assessment._id}`,
        disabled: false
      };
    }
    return { label: 'Unavailable', icon: <FaFileAlt />, path: '', disabled: true };
  };

  return (
    <section className={styles.page} aria-labelledby="student-online-assessments-title">
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>Assessment workspace</span>
          <h2 id="student-online-assessments-title">Online Assessments</h2>
          <p>Complete assessments, track submissions, and view published results and teacher feedback.</p>
        </div>
        <button type="button" className={styles.refreshButton} onClick={() => setRetryKey((key) => key + 1)} disabled={loading}>
          <FaRedo /> Refresh
        </button>
      </header>

      <div className={styles.filterBar} role="group" aria-label="Filter assessments">
        <FaFilter aria-hidden="true" />
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            className={filter === item.value ? styles.filterActive : styles.filterButton}
            aria-pressed={filter === item.value}
            onClick={() => setFilter(item.value)}
          >
            {item.label}<span>{counts[item.value]}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setRetryKey((key) => key + 1)}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className={styles.loadingCard} role="status"><FaClock className={styles.spinner} /> Loading your online assessments…</div>
      ) : visibleAssessments.length ? (
        <div className={styles.assessmentGrid}>
          {visibleAssessments.map((assessment) => {
            const state = getStudentAssessmentState(assessment);
            const action = actionFor(assessment);
            const published = state.key === 'published';
            return (
              <article className={styles.assessmentCard} key={assessment._id}>
                <div className={styles.cardTop}>
                  <div className={styles.subjectIcon}><FaFileAlt /></div>
                  <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
                </div>
                <h3>{assessment.title}</h3>
                <p className={styles.moduleLine}>{assessment.module} · {assessment.className}</p>
                <dl className={styles.metaGrid}>
                  <div><dt>Topic</dt><dd>{assessment.topic || `${assessment.assessmentType} · ${assessment.assessmentNumber}`}</dd></div>
                  <div><dt>Marks</dt><dd>{assessment.maximumMarks}</dd></div>
                  <div><dt>Duration</dt><dd>{formatDuration(assessment.durationMinutes)}</dd></div>
                  <div><dt>Deadline</dt><dd>{formatAssessmentDate(assessment.deadlineAt, true)}</dd></div>
                </dl>
                {assessment.description && <HtmlContent html={assessment.description} className={styles.description} />}
                {published && (
                  <div className={styles.resultSummary} aria-label="Published result">
                    <FaTrophy />
                    <span><small>Your result</small><strong>{assessment.submission?.score ?? '—'} / {assessment.maximumMarks}</strong></span>
                  </div>
                )}
                {assessment.submission?.status === 'submitted' && !published && (
                  <p className={styles.submittedNote}><FaCheckCircle /> Submitted {formatAssessmentDate(assessment.submission.submittedAt, true)}{assessment.submission.isLate ? ' · Late' : ''}. {assessment.submission.reviewStatus === 'reviewed' ? 'Teacher review is complete; results are waiting to be published.' : 'Your teacher will review any AI suggestions and confirm the mark before publishing the result.'}</p>
                )}
                <div className={styles.cardFooter}>
                  <span>{assessment.questionCount || 0} question{assessment.questionCount === 1 ? '' : 's'}</span>
                  <button
                    type="button"
                    className={styles.actionButton}
                    disabled={action.disabled}
                    onClick={() => action.path && navigate(action.path)}
                  >
                    {action.icon}{action.label}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className={styles.emptyState}>
          <FaFileAlt />
          <h3>{assessments.length ? 'No assessments in this view' : 'No online assessments yet'}</h3>
          <p>{assessments.length ? 'Choose another filter to see your assessments.' : 'Assessments assigned by your teachers will appear here.'}</p>
        </div>
      )}
    </section>
  );
};

export default StudentOnlineAssessments;
