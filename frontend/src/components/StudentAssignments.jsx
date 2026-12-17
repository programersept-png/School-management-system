import React, { createElement, useEffect, useRef, useState } from 'react';
import { FaBookOpen, FaCheckCircle, FaExternalLinkAlt, FaEdit, FaListOl, FaPaperclip, FaTimes } from 'react-icons/fa';
import api from '../services/api';
import styles from '../pages/StudentDashboard.module.css';

const asText = (value) => String(value ?? '').trim();

const getErrorMessage = (error, fallback) => {
  const message = error?.response?.data?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
};

const formatDate = (value) => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const formatFileSize = (size) => {
  const bytes = Number(size);
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size unavailable';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / (1024 ** unitIndex);
  return `${value.toFixed(unitIndex === 0 ? 0 : 1).replace(/\.0$/, '')} ${units[unitIndex]}`;
};

const SAFE_DOCX_ELEMENTS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'table', 'thead',
  'tbody', 'tfoot', 'tr', 'td', 'th', 'strong', 'b', 'em', 'i', 'u', 's', 'sub',
  'sup', 'br', 'span', 'img'
]);
const DROP_DOCX_ELEMENTS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math']);

const safeDocxNodes = (parent) => Array.from(parent.childNodes).map((node, index) => {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const tag = node.tagName.toLowerCase();
  if (DROP_DOCX_ELEMENTS.has(tag)) return null;
  const children = safeDocxNodes(node);
  if (!SAFE_DOCX_ELEMENTS.has(tag)) return createElement(React.Fragment, { key: index }, ...children);
  if (tag === 'img') {
    const source = node.getAttribute('src') || '';
    if (!/^data:image\/(?:png|jpeg|gif|bmp|webp);base64,/i.test(source)) return null;
    return createElement('img', { key: index, src: source, alt: node.getAttribute('alt') || '' });
  }
  const props = { key: index };
  if (tag === 'td' || tag === 'th') {
    ['colspan', 'rowspan'].forEach((attribute) => {
      const value = Number(node.getAttribute(attribute));
      if (Number.isInteger(value) && value > 0 && value <= 100) {
        props[attribute === 'colspan' ? 'colSpan' : 'rowSpan'] = value;
      }
    });
  }
  return createElement(tag, props, ...children);
});

const renderSafeDocxHtml = (html) => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  return safeDocxNodes(parsed.body);
};

const StudentAssignments = () => {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [downloadStates, setDownloadStates] = useState({});
  const [answerDrafts, setAnswerDrafts] = useState({});
  const [submissionStates, setSubmissionStates] = useState({});
  const [reviewStates, setReviewStates] = useState({});
  const [editingAnswers, setEditingAnswers] = useState({});
  const [preview, setPreview] = useState(null);
  const openObjectUrls = useRef(new Set());

  useEffect(() => () => {
    openObjectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    openObjectUrls.current.clear();
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get('/student/homework')
      .then(({ data }) => {
        if (!active) return;
        if (!Array.isArray(data)) {
          setError('Homework information came back in an unexpected format. Please try again.');
          return;
        }
        setAssignments(data);
        setAnswerDrafts(Object.fromEntries(data.map((assignment) => [assignment._id, assignment.submission?.answer || ''])));
      })
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError, 'Unable to load your homework. Please try again.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [retryKey]);

  const handleOpenAttachment = async (assignment) => {
    const homeworkId = asText(assignment._id);
    if (!homeworkId || downloadStates[assignment._id]?.status === 'opening') return;
    const mimeType = asText(assignment.attachment?.mimeType).toLowerCase();
    const originalName = asText(assignment.attachment?.originalName).toLowerCase();
    setDownloadStates((current) => ({
      ...current,
      [assignment._id]: { status: 'opening', message: '' }
    }));
    setPreview({ title: assignment.attachment?.originalName || assignment.title, kind: 'loading', content: null });
    try {
      const { data } = await api.get(`/student/homework/${encodeURIComponent(homeworkId)}/attachment?inline=true`, {
        responseType: 'blob'
      });
      const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
      let nextPreview;
      if (mimeType === 'application/pdf') {
        const url = URL.createObjectURL(blob);
        openObjectUrls.current.add(url);
        nextPreview = { title: assignment.attachment?.originalName, kind: 'pdf', url };
      } else if (mimeType.startsWith('image/')) {
        const url = URL.createObjectURL(blob);
        openObjectUrls.current.add(url);
        nextPreview = { title: assignment.attachment?.originalName, kind: 'image', url };
      } else if (mimeType === 'text/plain' || mimeType === 'text/csv' || mimeType === 'application/csv') {
        nextPreview = { title: assignment.attachment?.originalName, kind: 'text', content: await blob.text() };
      } else if (originalName.endsWith('.docx')) {
        const mammothModule = await import('mammoth/mammoth.browser');
        const mammoth = mammothModule.default || mammothModule;
        const result = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
        nextPreview = { title: assignment.attachment?.originalName, kind: 'docx', content: renderSafeDocxHtml(result.value) };
      } else {
        nextPreview = {
          title: assignment.attachment?.originalName,
          kind: 'unsupported',
          content: 'This file type cannot be previewed in the portal yet. Ask your teacher to share it as a PDF or Word (.docx) document.'
        };
      }
      setPreview(nextPreview);
      setDownloadStates((current) => ({
        ...current,
        [assignment._id]: nextPreview.kind === 'unsupported'
          ? { status: 'error', message: 'This file type is not supported in the portal viewer.' }
          : { status: 'success', message: 'Document opened in the portal.' }
      }));
    } catch (openError) {
      setPreview({
        title: assignment.attachment?.originalName || assignment.title,
        kind: 'unsupported',
        content: 'We could not preview this document. Ask your teacher to upload it again as a PDF or Word (.docx) file.'
      });
      setDownloadStates((current) => ({
        ...current,
        [assignment._id]: {
          status: 'error',
          message: getErrorMessage(openError, 'Unable to open this document in the portal.')
        }
      }));
    }
  };

  const handleSubmitAnswer = async (event, assignment) => {
    event.preventDefault();
    const answer = asText(answerDrafts[assignment._id]);
    if (!answer) {
      setAnswerDrafts((current) => ({ ...current, [assignment._id]: '' }));
      setSubmissionStates((current) => ({
        ...current,
        [assignment._id]: { status: 'error', message: 'Write your answer before submitting.', invalid: true }
      }));
      document.getElementById(`homework-answer-${assignment._id}`)?.focus();
      return;
    }
    if (answer.length > 5000 || submissionStates[assignment._id]?.status === 'saving') return;

    setSubmissionStates((current) => ({
      ...current,
      [assignment._id]: { status: 'saving', message: '', invalid: false }
    }));
    try {
      const { data } = await api.post(`/student/homework/${encodeURIComponent(assignment._id)}/submission`, { answer });
      setAssignments((current) => current.map((item) => (
        item._id === assignment._id ? { ...item, submission: data.submission } : item
      )));
      setAnswerDrafts((current) => ({ ...current, [assignment._id]: data.submission.answer }));
      setEditingAnswers((current) => ({ ...current, [assignment._id]: false }));
      setReviewStates((current) => ({ ...current, [assignment._id]: { status: 'idle', message: '' } }));
      setSubmissionStates((current) => ({
        ...current,
        [assignment._id]: { status: 'success', message: data.message || 'Your answer was submitted to your teacher.', invalid: false }
      }));
    } catch (submitError) {
      setSubmissionStates((current) => ({
        ...current,
        [assignment._id]: { status: 'error', message: getErrorMessage(submitError, 'Unable to submit your answer. Please try again.'), invalid: false }
      }));
    }
  };

  const handleReviewGrade = async (assignment) => {
    const homeworkId = asText(assignment._id);
    if (!homeworkId || reviewStates[homeworkId]?.status === 'saving') return;
    setReviewStates((current) => ({
      ...current,
      [homeworkId]: { status: 'saving', message: '' }
    }));
    try {
      const { data } = await api.post(`/student/homework/${encodeURIComponent(homeworkId)}/grade/review`);
      setAssignments((current) => current.map((item) => (
        item._id === homeworkId ? { ...item, submission: data.submission } : item
      )));
      setReviewStates((current) => ({
        ...current,
        [homeworkId]: { status: 'success', message: data.message || 'Provisional result marked as reviewed.' }
      }));
    } catch (reviewError) {
      setReviewStates((current) => ({
        ...current,
        [homeworkId]: {
          status: 'error',
          message: getErrorMessage(reviewError, 'Unable to record your result review.')
        }
      }));
    }
  };

  const editAnswer = (assignment) => {
    setEditingAnswers((current) => ({ ...current, [assignment._id]: true }));
    setReviewStates((current) => ({ ...current, [assignment._id]: { status: 'idle', message: '' } }));
    setSubmissionStates((current) => ({ ...current, [assignment._id]: { status: 'idle', message: '', invalid: false } }));
  };

  const cancelAnswerEdit = (assignment) => {
    setAnswerDrafts((current) => ({ ...current, [assignment._id]: assignment.submission?.answer || '' }));
    setEditingAnswers((current) => ({ ...current, [assignment._id]: false }));
    setReviewStates((current) => ({ ...current, [assignment._id]: { status: 'idle', message: '' } }));
    setSubmissionStates((current) => ({ ...current, [assignment._id]: { status: 'idle', message: '', invalid: false } }));
  };

  const closePreview = () => {
    if (preview?.url) {
      URL.revokeObjectURL(preview.url);
      openObjectUrls.current.delete(preview.url);
    }
    setPreview(null);
  };

  useEffect(() => {
    if (!preview) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (preview.url) {
          URL.revokeObjectURL(preview.url);
          openObjectUrls.current.delete(preview.url);
        }
        setPreview(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [preview]);

  return (
    <>
    <article className={`${styles.whiteCard} ${styles.assignmentsCard}`}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Homework &amp; assignments</h2>
          <p>Open documents shared by your teachers, read the instructions, then write and submit your answer.</p>
        </div>
        <span className={styles.assignmentsHeadingIcon} aria-hidden="true"><FaBookOpen /></span>
      </div>

      {loading && <p className={styles.emptyState} role="status">Loading your homework…</p>}
      {!loading && error && (
        <div className={styles.errorBanner} role="alert">
          <span>{error}</span>
          <button type="button" className={styles.secondaryButton} onClick={() => setRetryKey((current) => current + 1)}>Retry</button>
        </div>
      )}
      {!loading && !error && assignments.length === 0 && (
        <div className={styles.emptyState}>No homework has been assigned to you yet.</div>
      )}
      {!loading && !error && assignments.length > 0 && (
        <ul className={styles.assignmentList} aria-label="Received homework">
          {assignments.map((assignment) => {
            const downloadState = downloadStates[assignment._id] || { status: 'idle', message: '' };
            const submissionState = submissionStates[assignment._id] || { status: 'idle', message: '', invalid: false };
            const isSavingAnswer = submissionState.status === 'saving';
            const grade = assignment.submission?.grade;
            const reviewState = reviewStates[assignment._id] || { status: 'idle', message: '' };
            const hasOfficialGrade = grade?.status === 'approved';
            const isEditingAnswer = !hasOfficialGrade && (!assignment.submission || editingAnswers[assignment._id]
              || isSavingAnswer || submissionState.status === 'error');
            const headingId = `student-homework-${assignment._id}`;
            const audience = assignment.audience || (assignment.targetType === 'student' ? 'Individual assignment' : 'Whole class');
            return (
              <li key={assignment._id}>
                <article className={styles.assignmentCard} aria-labelledby={headingId}>
                  <div className={styles.assignmentCardHeading}>
                    <div>
                      <span className={styles.assignmentModuleLabel}>
                        {assignment.module?.name || 'Module unavailable'}{assignment.module?.code ? ` · ${assignment.module.code}` : ''}
                      </span>
                      <h3 id={headingId}>{assignment.title}</h3>
                    </div>
                    <span className={styles.assignmentAudienceBadge}>{audience}</span>
                  </div>

                  <dl className={styles.assignmentMetadata}>
                    <div>
                      <dt>Teacher</dt>
                      <dd>{assignment.createdBy?.name || 'Teacher not listed'}</dd>
                    </div>
                    <div>
                      <dt>Class</dt>
                      <dd>{assignment.className || '—'}</dd>
                    </div>
                    <div>
                      <dt>Audience</dt>
                      <dd>{audience}</dd>
                    </div>
                    <div>
                      <dt>Assigned</dt>
                      <dd><time dateTime={assignment.createdAt || undefined}>{formatDate(assignment.createdAt)}</time></dd>
                    </div>
                  </dl>

                  <div className={styles.assignmentInstructions}>
                    <h4>Instructions</h4>
                    <p>
                      {assignment.instructions || (assignment.attachment
                        ? 'No written instructions were provided. Open the attachment for this homework.'
                        : 'No instructions or attachment were provided.')}
                    </p>
                  </div>

                  {assignment.attachment && (
                    <div className={styles.assignmentAttachment}>
                      <FaPaperclip aria-hidden="true" />
                      <div className={styles.assignmentAttachmentInfo}>
                        <strong>{assignment.attachment.originalName}</strong>
                        <span>{formatFileSize(assignment.attachment.size)}{assignment.attachment.mimeType ? ` · ${assignment.attachment.mimeType}` : ''}</span>
                        {downloadState.status === 'error' && <span className={styles.assignmentDownloadError} role="alert">{downloadState.message}</span>}
                        {downloadState.status === 'success' && <span className={styles.assignmentDownloadStatus} role="status">{downloadState.message}</span>}
                      </div>
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={() => handleOpenAttachment(assignment)}
                        disabled={downloadState.status === 'opening'}
                        aria-busy={downloadState.status === 'opening'}
                        aria-label={`Open attachment for ${assignment.title}`}
                      >
                        <FaExternalLinkAlt aria-hidden="true" />
                        {downloadState.status === 'opening' ? 'Opening…' : 'Open in portal'}
                      </button>
                    </div>
                  )}

                  {!isEditingAnswer && assignment.submission && (
                    <div className={styles.assignmentSubmittedCard} role="status" aria-live="polite">
                      <span className={styles.assignmentSubmittedIcon} aria-hidden="true"><FaCheckCircle /></span>
                      <div className={styles.assignmentSubmittedContent}>
                        <h4>{hasOfficialGrade ? 'Official result confirmed' : 'Answer submitted to your teacher'}</h4>
                        <p>{hasOfficialGrade
                          ? 'Your teacher confirmed this result and sent you a notification.'
                          : `${submissionState.message || 'Your teacher can now read your answer.'} You’re still on this assignment.`}</p>
                        <span>Last submitted {formatDate(assignment.submission.submittedAt)}</span>
                        <details className={styles.assignmentSubmittedAnswer}>
                          <summary>View submitted answer</summary>
                          <p>{assignment.submission.answer}</p>
                        </details>
                        {grade && (
                          <div className={`${styles.assignmentGradeCard} ${hasOfficialGrade ? styles.assignmentGradeOfficial : ''}`}>
                            <div className={styles.assignmentGradeHeading}>
                              <strong>{hasOfficialGrade ? 'Official mark' : grade.status === 'ready' ? 'Provisional AI result' : 'AI grading status'}</strong>
                              {grade.status === 'ready' && !hasOfficialGrade && <span>Not official yet</span>}
                            </div>
                            {grade.status === 'ready' && !hasOfficialGrade && (
                              <>
                                <p className={styles.assignmentGradeScore}>{grade.suggestedMarks} / {grade.maximumMarks}</p>
                                {grade.feedback && <p>{grade.feedback}</p>}
                                <p className={styles.assignmentGradeHint}>
                                  {grade.studentReviewedAt
                                    ? 'You reviewed this provisional result. Your teacher can now confirm the official mark.'
                                    : 'Review the score and feedback, then confirm you have seen it. Your teacher will review it afterward.'}
                                </p>
                                {!grade.studentReviewedAt && (
                                  <button
                                    type="button"
                                    className={styles.primaryButton}
                                    onClick={() => handleReviewGrade(assignment)}
                                    disabled={reviewState.status === 'saving'}
                                    aria-busy={reviewState.status === 'saving'}
                                  >
                                    {reviewState.status === 'saving' ? 'Recording review…' : 'I have reviewed this result'}
                                  </button>
                                )}
                              </>
                            )}
                            {hasOfficialGrade && (
                              <>
                                <p className={styles.assignmentGradeScore}>{grade.approvedMarks} / {grade.maximumMarks}</p>
                                {grade.approvedFeedback && <p>{grade.approvedFeedback}</p>}
                                <p className={styles.assignmentGradeHint}>This answer is now locked because its official mark has been confirmed.</p>
                              </>
                            )}
                            {['pending', 'processing'].includes(grade.status) && (
                              <p>AI is reviewing your answer. You will receive a message when the provisional result is ready.</p>
                            )}
                            {grade.status === 'failed' && (
                              <p>{grade.error || 'AI grading is unavailable right now.'} Your teacher can still review your answer manually.</p>
                            )}
                            {reviewState.message && (
                              <p className={styles.assignmentGradeNotice} role={reviewState.status === 'error' ? 'alert' : 'status'}>
                                {reviewState.message}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                      {!hasOfficialGrade && (
                        <button type="button" className={styles.secondaryButton} onClick={() => editAnswer(assignment)}>
                          <FaEdit aria-hidden="true" /> Edit answer
                        </button>
                      )}
                    </div>
                  )}

                  {isEditingAnswer && (
                    <form className={styles.assignmentAnswerForm} onSubmit={(event) => handleSubmitAnswer(event, assignment)} noValidate>
                      <details className={styles.assignmentAnswerGuide}>
                        <summary><FaListOl aria-hidden="true" /> How to write your answer</summary>
                        <ol>
                          <li><strong>Answer the question directly.</strong> State your main point in the first sentence.</li>
                          <li><strong>Explain in your own words.</strong> Give reasons and show that you understand the topic.</li>
                          <li><strong>Add an example.</strong> Use a real or sensible example to support your answer.</li>
                          <li><strong>Finish clearly.</strong> End with a short conclusion, then check your spelling before submitting.</li>
                        </ol>
                        <p><strong>Sentence starters:</strong> “The main lesson is…” “This matters because…” “For example…” “In conclusion…”</p>
                      </details>
                      <label htmlFor={`homework-answer-${assignment._id}`}>Your answer</label>
                      <textarea
                        id={`homework-answer-${assignment._id}`}
                        value={answerDrafts[assignment._id] || ''}
                        onChange={(event) => {
                          const value = event.target.value;
                          setAnswerDrafts((current) => ({ ...current, [assignment._id]: value }));
                          setEditingAnswers((current) => ({ ...current, [assignment._id]: true }));
                          setSubmissionStates((current) => ({ ...current, [assignment._id]: { status: 'idle', message: '', invalid: false } }));
                        }}
                        className={submissionState.invalid ? styles.assignmentAnswerInvalid : ''}
                        maxLength={5000}
                        rows={5}
                        placeholder="Type your answer here…"
                        aria-describedby={`homework-answer-guide-${assignment._id} homework-answer-status-${assignment._id}`}
                        aria-invalid={submissionState.invalid}
                        autoFocus={Boolean(assignment.submission && editingAnswers[assignment._id])}
                        required
                      />
                      <span id={`homework-answer-guide-${assignment._id}`} className={styles.visuallyHidden}>
                        Answer directly, explain in your own words, add an example, and finish with a conclusion. Maximum 5,000 characters.
                      </span>
                      <div className={styles.assignmentAnswerFooter}>
                        <span>{(answerDrafts[assignment._id] || '').length}/5000 characters</span>
                        <div className={styles.assignmentAnswerActions}>
                          {assignment.submission && (
                            <button type="button" className={styles.secondaryButton} onClick={() => cancelAnswerEdit(assignment)} disabled={isSavingAnswer}>
                              Cancel
                            </button>
                          )}
                          <button
                            type="submit"
                            className={styles.primaryButton}
                            disabled={isSavingAnswer}
                            aria-busy={isSavingAnswer}
                          >
                            {isSavingAnswer
                              ? 'Submitting…'
                              : assignment.submission ? 'Update answer' : 'Submit to teacher'}
                          </button>
                        </div>
                      </div>
                      <p
                        id={`homework-answer-status-${assignment._id}`}
                        className={`${styles.assignmentSubmissionStatus} ${submissionState.status === 'error' ? styles.assignmentSubmissionError : ''}`}
                        role={submissionState.status === 'error' ? 'alert' : 'status'}
                      >
                        {submissionState.message || ''}
                      </p>
                    </form>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </article>
    {preview && (
      <div className={styles.documentPreviewBackdrop} onMouseDown={(event) => {
        if (event.target === event.currentTarget) closePreview();
      }}>
        <section className={styles.documentPreviewDialog} role="dialog" aria-modal="true" aria-labelledby="homework-document-preview-title">
          <header className={styles.documentPreviewHeader}>
            <div>
              <span>Homework document</span>
              <h2 id="homework-document-preview-title">{preview.title}</h2>
            </div>
            <button type="button" className={styles.documentPreviewClose} onClick={closePreview} aria-label="Close document preview">
              <FaTimes aria-hidden="true" />
            </button>
          </header>
          <div className={styles.documentPreviewBody}>
            {preview.kind === 'loading' && <p role="status">Opening document…</p>}
            {preview.kind === 'pdf' && <iframe title={preview.title} src={preview.url} />}
            {preview.kind === 'image' && <img src={preview.url} alt={preview.title} />}
            {preview.kind === 'text' && <pre>{preview.content}</pre>}
            {preview.kind === 'docx' && <div className={styles.docxPreview}>{preview.content}</div>}
            {preview.kind === 'unsupported' && <p className={styles.documentPreviewNotice} role="status">{preview.content}</p>}
          </div>
        </section>
      </div>
    )}
    </>
  );
};

export default StudentAssignments;
