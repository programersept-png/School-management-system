import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FaArrowLeft, FaArrowRight, FaCheckCircle, FaClipboardList, FaClock, FaEdit,
  FaExclamationTriangle, FaEye, FaFileAlt, FaMagic, FaPlus, FaRedo,
  FaTrophy, FaUsers
} from 'react-icons/fa';
import { onlineAssessmentApi, formatAssessmentDate, getOnlineAssessmentError } from '../../services/onlineAssessments';
import { toLocalDateTimeInput } from '../../services/onlineAssessmentValidation';
import { ConfirmDialog, FieldError, StatusBadge } from './OnlineAssessmentShared';
import AssessmentAuthoringDialog from './AssessmentAuthoringDialog';
import SubmissionReviewDialog from './SubmissionReviewDialog';
import styles from './TeacherOnlineAssessments.module.css';

const statusMeta = (status) => ({
  draft: { label: 'Draft', tone: 'neutral' },
  open: { label: 'Open', tone: 'green' },
  closed: { label: 'Closed', tone: 'amber' },
  published: { label: 'Published', tone: 'purple' }
}[status] || { label: status || 'Unknown', tone: 'neutral' });

const rowMeta = (row) => {
  if (row.state === 'not_submitted') {
    return { submission: 'Not submitted', ai: '—', action: 'Wait', tone: 'neutral', actionLabel: 'Waiting for student' };
  }
  if (row.state === 'processing') {
    return { submission: 'Submitted', ai: 'Processing', action: 'Wait', tone: 'amber', actionLabel: 'AI review processing' };
  }
  if (row.state === 'reviewed') {
    return { submission: 'Submitted', ai: row.submission?.aiSuggestion?.status === 'ready' ? 'Ready' : 'Reviewed', action: 'View review', tone: 'green', actionLabel: 'View saved review' };
  }
  return {
    submission: 'Submitted',
    ai: row.submission?.aiSuggestion?.status === 'ready' ? 'Ready' : row.submission?.aiSuggestion?.status === 'error' ? 'Error' : 'Not run',
    action: 'Review',
    tone: 'blue',
    actionLabel: 'Review submission'
  };
};

const TeacherOnlineAssessments = ({ moduleAssignments = [] }) => {
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [authoringAssessment, setAuthoringAssessment] = useState(undefined);
  const [selectedId, setSelectedId] = useState('');
  const [submissionsData, setSubmissionsData] = useState(null);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [submissionsError, setSubmissionsError] = useState('');
  const [reviewRow, setReviewRow] = useState(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopenDeadline, setReopenDeadline] = useState(() => toLocalDateTimeInput(Date.now() + 24 * 60 * 60 * 1000));
  const [reopenErrors, setReopenErrors] = useState({});
  const [busy, setBusy] = useState('');

  const loadAssessments = useCallback(async ({ background = false } = {}) => {
    if (!background) setLoading(true);
    setError('');
    try {
      const data = await onlineAssessmentApi.teacherList();
      setAssessments(Array.isArray(data) ? data : []);
    } catch (loadError) {
      setError(getOnlineAssessmentError(loadError, 'Unable to load online assessments.'));
    } finally {
      if (!background) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAssessments();
  }, [loadAssessments, retryKey]);

  const loadSubmissions = useCallback(async (assessmentId, { background = false } = {}) => {
    if (!background) setSubmissionsLoading(true);
    setSubmissionsError('');
    try {
      const data = await onlineAssessmentApi.teacherSubmissions(assessmentId);
      setSubmissionsData(data);
      setAssessments((current) => current.map((assessment) => (
        assessment._id === assessmentId ? { ...assessment, ...data.assessment } : assessment
      )));
    } catch (loadError) {
      setSubmissionsError(getOnlineAssessmentError(loadError, 'Unable to load submissions.'));
    } finally {
      if (!background) setSubmissionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) return undefined;
    loadSubmissions(selectedId);
    return undefined;
  }, [selectedId, loadSubmissions]);

  const hasProcessing = useMemo(() => submissionsData?.students?.some((row) => row.state === 'processing'), [submissionsData]);
  useEffect(() => {
    if (!selectedId || !hasProcessing) return undefined;
    const timer = window.setInterval(() => loadSubmissions(selectedId, { background: true }), 5000);
    return () => window.clearInterval(timer);
  }, [hasProcessing, loadSubmissions, selectedId]);

  const counts = useMemo(() => assessments.reduce((result, assessment) => {
    result[assessment.status] = (result[assessment.status] || 0) + 1;
    result.submitted += Number(assessment.counts?.submitted || 0);
    result.reviewed += Number(assessment.counts?.reviewed || 0);
    return result;
  }, { draft: 0, open: 0, closed: 0, published: 0, submitted: 0, reviewed: 0 }), [assessments]);

  const selectedAssessment = submissionsData?.assessment || assessments.find((assessment) => assessment._id === selectedId) || null;
  const submittedCount = Number(selectedAssessment?.counts?.submitted ?? submissionsData?.students?.filter((row) => row.submission?.status === 'submitted').length ?? 0);
  const reviewedCount = Number(selectedAssessment?.counts?.reviewed ?? submissionsData?.students?.filter((row) => row.state === 'reviewed').length ?? 0);
  const canPublish = submittedCount > 0 && reviewedCount >= submittedCount && ['open', 'closed'].includes(selectedAssessment?.status);

  const replaceAssessment = (updatedAssessment) => {
    setAssessments((current) => {
      const exists = current.some((assessment) => assessment._id === updatedAssessment._id);
      return exists
        ? current.map((assessment) => assessment._id === updatedAssessment._id ? { ...assessment, ...updatedAssessment } : assessment)
        : [{ ...updatedAssessment, counts: updatedAssessment.counts || { assigned: 0, total: 0, submitted: 0, reviewed: 0, aiReady: 0, aiProcessing: 0 } }, ...current];
    });
  };

  const handleSaved = (assessment, { opened, message }) => {
    replaceAssessment(assessment);
    setAuthoringAssessment(undefined);
    setNotice(message);
    loadAssessments({ background: true });
    if (opened) setSelectedId(assessment._id);
  };

  const openAssessment = async (assessment) => {
    setBusy(`open:${assessment._id}`);
    setError('');
    setNotice('');
    try {
      const data = await onlineAssessmentApi.teacherOpen(assessment._id);
      replaceAssessment(data.assessment);
      setNotice(data.message || 'Assessment opened.');
      setSelectedId(assessment._id);
      loadAssessments({ background: true });
    } catch (openError) {
      setError(getOnlineAssessmentError(openError, 'Unable to open this assessment.'));
    } finally {
      setBusy('');
    }
  };

  const updateSubmissionRow = (studentId, submission) => {
    setSubmissionsData((current) => current ? {
      ...current,
      students: current.students.map((row) => row.student._id === studentId ? {
        ...row,
        submission,
        state: submission.review?.status === 'reviewed'
          ? 'reviewed'
          : submission.aiSuggestion?.status === 'processing' ? 'processing' : 'ready'
      } : row)
    } : current);
    setReviewRow((current) => current ? { ...current, submission } : current);
  };

  const handlePublish = async () => {
    if (!selectedAssessment || !canPublish) return;
    setBusy('publish');
    setError('');
    try {
      const data = await onlineAssessmentApi.teacherPublish(selectedAssessment._id);
      replaceAssessment(data.assessment);
      setSubmissionsData((current) => current ? { ...current, assessment: data.assessment } : current);
      setPublishOpen(false);
      setNotice(`${data.message || 'Results published.'} ${data.publishedCount || submittedCount} result(s) published.`);
      loadAssessments({ background: true });
      loadSubmissions(selectedAssessment._id, { background: true });
    } catch (publishError) {
      setError(getOnlineAssessmentError(publishError, 'Unable to publish results.'));
      setPublishOpen(false);
    } finally {
      setBusy('');
    }
  };

  const openReopenDialog = () => {
    setReopenReason('');
    setReopenErrors({});
    setReopenDeadline(toLocalDateTimeInput(Date.now() + 24 * 60 * 60 * 1000));
    setReopenOpen(true);
  };

  const handleReopen = async () => {
    const nextErrors = {};
    const reason = reopenReason.trim();
    const deadline = reopenDeadline ? new Date(reopenDeadline) : null;
    if (!reason) nextErrors.reason = 'Enter a reason for reopening.';
    else if (reason.length > 1000) nextErrors.reason = 'Reason must be 1,000 characters or fewer.';
    if (!deadline || Number.isNaN(deadline.getTime())) nextErrors.deadline = 'Enter a valid new deadline.';
    else if (deadline <= new Date()) nextErrors.deadline = 'The new deadline must be in the future.';
    setReopenErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      document.getElementById(nextErrors.reason ? 'online-reopen-reason' : 'online-reopen-deadline')?.focus();
      return;
    }
    setBusy('reopen');
    setError('');
    try {
      const data = await onlineAssessmentApi.teacherReopen(selectedAssessment._id, {
        reason,
        newDeadlineAt: deadline.toISOString()
      });
      replaceAssessment(data.assessment);
      setSubmissionsData((current) => current ? { ...current, assessment: data.assessment } : current);
      setReopenOpen(false);
      setNotice(`${data.message || 'Assessment reopened.'} ${data.reopenedSubmissions || 0} submission(s) reset for another attempt.`);
      loadAssessments({ background: true });
      loadSubmissions(selectedAssessment._id, { background: true });
    } catch (reopenError) {
      setError(getOnlineAssessmentError(reopenError, 'Unable to reopen this assessment.'));
      setReopenOpen(false);
    } finally {
      setBusy('');
    }
  };

  if (selectedAssessment && selectedId) {
    const meta = statusMeta(selectedAssessment.status);
    return (
      <section className={styles.page} aria-labelledby="teacher-submissions-title">
        <button type="button" className={styles.backButton} onClick={() => { setSelectedId(''); setSubmissionsData(null); setReviewRow(null); }}><FaArrowLeft /> All online assessments</button>
        <header className={styles.submissionHeader}>
          <div className={styles.submissionTitle}>
            <span className={styles.pageIcon}><FaClipboardList /></span>
            <div><span className={styles.eyebrow}>Submission dashboard</span><h2 id="teacher-submissions-title">{selectedAssessment.title}</h2><p>{selectedAssessment.module} · {selectedAssessment.className} · {selectedAssessment.assessmentType} {selectedAssessment.assessmentNumber} · {selectedAssessment.term}</p></div>
          </div>
          <div className={styles.submissionHeaderActions}>
            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
            {['published', 'closed'].includes(selectedAssessment.status) && <button type="button" className={styles.secondaryButton} onClick={openReopenDialog}><FaRedo /> Reopen</button>}
            <button type="button" className={styles.primaryButton} onClick={() => setPublishOpen(true)} disabled={!canPublish || busy === 'publish'}><FaTrophy /> Publish results</button>
          </div>
        </header>

        <div className={styles.submissionStats}>
          <article><FaUsers /><span>Assigned<strong>{selectedAssessment.counts?.assigned ?? submissionsData?.students?.length ?? 0}</strong></span></article>
          <article><FaFileAlt /><span>Submitted<strong>{submittedCount}</strong></span></article>
          <article><FaMagic /><span>AI ready<strong>{selectedAssessment.counts?.aiReady ?? 0}</strong></span></article>
          <article><FaCheckCircle /><span>Reviewed<strong>{reviewedCount}</strong></span></article>
          <article><FaClock /><span>AI processing<strong>{selectedAssessment.counts?.aiProcessing ?? 0}</strong></span></article>
        </div>

        {error && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /><span>{error}</span><button type="button" onClick={() => loadSubmissions(selectedId)}>Retry</button></div>}
        {notice && <div className={styles.successBanner} role="status"><FaCheckCircle />{notice}</div>}
        {selectedAssessment.status === 'published' && <div className={styles.publishedBanner}><FaTrophy /><span><strong>Results are published.</strong> Students can view their score, correct answers, rubric, and feedback.{selectedAssessment.resultsPublishedAt ? ` Published ${formatAssessmentDate(selectedAssessment.resultsPublishedAt, true)}.` : ''}</span></div>}
        {!canPublish && ['open', 'closed'].includes(selectedAssessment.status) && <div className={styles.infoBanner}><FaClock /><span>{submittedCount === 0 ? 'Publishing becomes available after at least one student submits.' : `${submittedCount - reviewedCount} submitted assessment(s) still need teacher review.`}</span></div>}

        {submissionsLoading ? (
          <div className={styles.loadingCard} role="status"><FaClock className={styles.spinner} /> Loading student submissions…</div>
        ) : submissionsError ? (
          <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /><span>{submissionsError}</span><button type="button" onClick={() => loadSubmissions(selectedId)}>Retry</button></div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.submissionTable}>
              <thead><tr><th>Student</th><th>Submission status</th><th>AI status</th><th>Review state</th><th>Teacher action</th></tr></thead>
              <tbody>
                {submissionsData?.students?.map((row) => {
                  const rowState = rowMeta(row);
                  return (
                    <tr key={row.student._id}>
                      <td><strong>{row.student.name}</strong><small>{row.student.studentId || 'No ID'} · {row.student.class || '—'}</small></td>
                      <td>{rowState.submission}{row.submission?.isLate && <small className={styles.lateText}>Late</small>}</td>
                      <td><StatusBadge tone={rowState.ai === 'Processing' ? 'amber' : rowState.ai === 'Ready' ? 'purple' : 'neutral'}>{rowState.ai}</StatusBadge></td>
                      <td><StatusBadge tone={rowState.tone}>{row.state === 'not_submitted' ? 'Pending' : row.state === 'processing' ? 'Wait' : row.state === 'ready' ? 'Needs review' : 'Reviewed'}</StatusBadge></td>
                      <td>{row.submission ? <button type="button" className={styles.reviewButton} onClick={() => setReviewRow(row)}>{rowState.action} <FaArrowRight /></button> : <span className={styles.waitingText}>{rowState.actionLabel}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!submissionsData?.students?.length && <div className={styles.emptyState}>No students are assigned to this assessment.</div>}
          </div>
        )}

        {reviewRow && <SubmissionReviewDialog assessment={selectedAssessment} row={reviewRow} onClose={() => setReviewRow(null)} onUpdated={updateSubmissionRow} onRequestReopen={() => { setReviewRow(null); openReopenDialog(); }} />}
        {publishOpen && (
          <ConfirmDialog
            title="Publish assessment results?"
            description="All submitted work has been reviewed. Publishing releases scores, correct answers, rubrics, and feedback to students and records the marks."
            confirmLabel={busy === 'publish' ? 'Publishing…' : 'Publish results'}
            onConfirm={handlePublish}
            onClose={() => !busy && setPublishOpen(false)}
            busy={busy === 'publish'}
          >
            <p className={styles.confirmText}>{submittedCount} submitted result(s) will be published for {selectedAssessment.title}.</p>
          </ConfirmDialog>
        )}
        {reopenOpen && (
          <ConfirmDialog
            title="Reopen this assessment?"
            description="Reopening hides published results, resets submitted work to drafts, and preserves previous attempts. Students can answer again until the new deadline."
            confirmLabel={busy === 'reopen' ? 'Reopening…' : 'Reopen assessment'}
            onConfirm={handleReopen}
            onClose={() => !busy && setReopenOpen(false)}
            busy={busy === 'reopen'}
            destructive
          >
            <div className={styles.reopenForm}>
              <label className={styles.field}>Reason for reopening
                <textarea id="online-reopen-reason" value={reopenReason} onChange={(event) => { setReopenReason(event.target.value); setReopenErrors((current) => ({ ...current, reason: '' })); }} rows={4} maxLength={1000} aria-invalid={Boolean(reopenErrors.reason)} aria-describedby={reopenErrors.reason ? 'online-reopen-reason-error' : undefined} />
                <FieldError id="online-reopen-reason-error">{reopenErrors.reason}</FieldError>
              </label>
              <label className={styles.field}>New deadline
                <input id="online-reopen-deadline" type="datetime-local" value={reopenDeadline} onChange={(event) => { setReopenDeadline(event.target.value); setReopenErrors((current) => ({ ...current, deadline: '' })); }} aria-invalid={Boolean(reopenErrors.deadline)} aria-describedby={reopenErrors.deadline ? 'online-reopen-deadline-error' : undefined} />
                <FieldError id="online-reopen-deadline-error">{reopenErrors.deadline}</FieldError>
              </label>
            </div>
          </ConfirmDialog>
        )}
      </section>
    );
  }

  return (
    <section className={styles.page} aria-labelledby="teacher-online-assessments-title">
      <header className={styles.pageHeader}>
        <div><span className={styles.eyebrow}>Digital assessment workspace</span><h2 id="teacher-online-assessments-title">Online Assessments</h2><p>Author CAT and COCA assessments, monitor submissions, review with AI assistance, and publish results.</p></div>
        <div className={styles.pageHeaderActions}>
          <button type="button" className={styles.secondaryButton} onClick={() => loadAssessments({ background: true })} disabled={loading}><FaRedo /> Refresh</button>
          <button type="button" className={styles.primaryButton} onClick={() => setAuthoringAssessment(null)} disabled={!moduleAssignments.length}><FaPlus /> Create Online Assessment</button>
        </div>
      </header>

      {!moduleAssignments.length && <div className={styles.warningBanner}><FaExclamationTriangle /><span>No modules are assigned to your account. Contact the Dean of Studies to create online assessments.</span></div>}
      {error && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /><span>{error}</span><button type="button" onClick={() => setRetryKey((key) => key + 1)}>Retry</button></div>}
      {notice && <div className={styles.successBanner} role="status"><FaCheckCircle />{notice}</div>}

      <div className={styles.countsGrid} aria-label="Online assessment status counts">
        <article><span className={styles.countIconNeutral}><FaEdit /></span><div><small>Drafts</small><strong>{counts.draft}</strong></div></article>
        <article><span className={styles.countIconGreen}><FaClock /></span><div><small>Open</small><strong>{counts.open}</strong></div></article>
        <article><span className={styles.countIconBlue}><FaFileAlt /></span><div><small>Submitted</small><strong>{counts.submitted}</strong></div></article>
        <article><span className={styles.countIconPurple}><FaMagic /></span><div><small>Reviewed</small><strong>{counts.reviewed}</strong></div></article>
        <article><span className={styles.countIconAmber}><FaTrophy /></span><div><small>Published</small><strong>{counts.published}</strong></div></article>
      </div>

      {loading ? (
        <div className={styles.loadingCard} role="status"><FaClock className={styles.spinner} /> Loading online assessments…</div>
      ) : assessments.length ? (
        <div className={styles.assessmentList}>
          {assessments.map((assessment) => {
            const meta = statusMeta(assessment.status);
            const assessmentCounts = assessment.counts || {};
            return (
              <article className={styles.assessmentCard} key={assessment._id}>
                <div className={styles.assessmentCardMain}>
                  <div className={styles.assessmentCardTop}>
                    <div><span className={styles.assessmentType}>{assessment.assessmentType} · {assessment.assessmentNumber}</span><h3>{assessment.title}</h3><p>{assessment.module} · {assessment.className} · {assessment.term}</p></div>
                    <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                  </div>
                  <div className={styles.assessmentCardMeta}>
                    <span><strong>{assessment.maximumMarks}</strong> marks</span>
                    <span><strong>{assessment.questions?.length || 0}</strong> questions</span>
                    <span><strong>{assessmentCounts.assigned ?? 0}</strong> assigned</span>
                    <span><strong>{assessmentCounts.submitted ?? 0}</strong> submitted</span>
                    <span><strong>{assessmentCounts.reviewed ?? 0}</strong> reviewed</span>
                    <span>Deadline <strong>{formatAssessmentDate(assessment.deadlineAt, true)}</strong></span>
                  </div>
                  {assessment.status === 'published' && <div className={styles.publishedInline}><FaTrophy /> Results published{assessment.resultsPublishedAt ? ` ${formatAssessmentDate(assessment.resultsPublishedAt, true)}` : ''}</div>}
                </div>
                <div className={styles.assessmentCardActions}>
                  {assessment.status === 'draft' && (
                    <>
                      <button type="button" className={styles.secondaryButton} onClick={() => setAuthoringAssessment(assessment)}><FaEdit /> Edit draft</button>
                      <button type="button" className={styles.primaryButton} onClick={() => openAssessment(assessment)} disabled={busy === `open:${assessment._id}`}>{busy === `open:${assessment._id}` ? 'Opening…' : 'Open assessment'} <FaArrowRight /></button>
                    </>
                  )}
                  {assessment.status !== 'draft' && <button type="button" className={styles.primaryButton} onClick={() => setSelectedId(assessment._id)}><FaEye /> Submissions <FaArrowRight /></button>}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className={styles.emptyState}><FaClipboardList /><h3>No online assessments yet</h3><p>Create your first online assessment to set questions, open it to a class, and collect digital submissions.</p><button type="button" className={styles.primaryButton} onClick={() => setAuthoringAssessment(null)} disabled={!moduleAssignments.length}><FaPlus /> Create Online Assessment</button></div>
      )}

      {authoringAssessment !== undefined && (
        <AssessmentAuthoringDialog
          assessment={authoringAssessment}
          moduleAssignments={moduleAssignments}
          onClose={() => setAuthoringAssessment(undefined)}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
};

export default TeacherOnlineAssessments;
