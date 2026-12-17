import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FaCheckCircle, FaExclamationTriangle, FaMagic, FaSave, FaSpinner, FaTimes } from 'react-icons/fa';
import api from '../services/api';
import styles from './ReportCommentGenerator.module.css';

const TERMS = ['Term 1', 'Term 2', 'Term 3'];
const FIELDS = [
  { key: 'strengths', label: 'Strengths', limit: 600, placeholder: 'Evidence-based strengths from recorded results and observations.' },
  { key: 'improvements', label: 'Areas for improvement', limit: 800, placeholder: 'Specific skills or topics to practise next.' },
  { key: 'practicalWork', label: 'Practical work', limit: 600, placeholder: 'Observed practical skills, or a note that evidence is not yet recorded.' },
  { key: 'conduct', label: 'Conduct', limit: 600, placeholder: 'A professional conduct comment supported by school records.' },
  { key: 'classTeacherRemarks', label: 'Class-teacher remarks', limit: 1200, placeholder: 'A short summary for the learner’s report card.', wide: true }
];
const EMPTY_COMMENTS = Object.fromEntries(FIELDS.map((field) => [field.key, '']));
const SOURCE_LABELS = { ai: 'AI draft', template: 'Local template', approved: 'Approved comments' };

const getAcademicYears = () => {
  const now = new Date();
  const start = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return Array.from({ length: 5 }, (_, index) => `${start + index - 2}-${start + index - 1}`);
};

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
};

const ReportCommentGenerator = ({ student, initialTerm = 'Term 1', initialAcademicYear, onClose, onApproved, onRecordLoaded }) => {
  const [term, setTerm] = useState(TERMS.includes(initialTerm) ? initialTerm : 'Term 1');
  const [academicYear, setAcademicYear] = useState(getAcademicYears().includes(initialAcademicYear) ? initialAcademicYear : getAcademicYears()[2]);
  const [comments, setComments] = useState(EMPTY_COMMENTS);
  const [savedSnapshot, setSavedSnapshot] = useState(JSON.stringify(EMPTY_COMMENTS));
  const [source, setSource] = useState('');
  const [warning, setWarning] = useState('');
  const [context, setContext] = useState(null);
  const [approvedRecord, setApprovedRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const dialogRef = useRef(null);
  const requestSequence = useRef(0);
  const academicYears = useMemo(getAcademicYears, []);
  const dirty = JSON.stringify(comments) !== savedSnapshot;
  const busy = loading || generating || saving;
  const closeRef = useRef(onClose);
  const recordLoadedRef = useRef(onRecordLoaded);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  recordLoadedRef.current = onRecordLoaded;
  busyRef.current = busy;

  const loadApproved = useCallback(async (nextTerm = term, nextAcademicYear = academicYear) => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setLoadFailed(false);
    setError('');
    setFieldErrors({});
    setConfirming(false);
    try {
      const { data } = await api.get('/teacher/report-comments', {
        params: { studentId: student._id, academicYear: nextAcademicYear, term: nextTerm }
      });
      if (sequence !== requestSequence.current) return;
      const nextComments = data.record?.comments || EMPTY_COMMENTS;
      setComments(nextComments);
      setSavedSnapshot(JSON.stringify(nextComments));
      setApprovedRecord(data.record);
      setSource(data.record ? 'approved' : '');
      setWarning('');
      setContext(null);
      if (data.record) recordLoadedRef.current?.(data.record);
    } catch (requestError) {
      if (sequence !== requestSequence.current) return;
      setComments(EMPTY_COMMENTS);
      setSavedSnapshot(JSON.stringify(EMPTY_COMMENTS));
      setApprovedRecord(null);
      setSource('');
      setContext(null);
      setLoadFailed(true);
      setError(requestError.response?.data?.message || 'Unable to load approved comments. Try again before saving.');
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [academicYear, student._id, term]);

  useEffect(() => {
    loadApproved();
  }, [loadApproved]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => dialogRef.current?.focus());
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busyRef.current) closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  const requestClose = () => {
    if (busy) return;
    if (dirty && !window.confirm('Discard your unapproved comment changes?')) return;
    onClose();
  };

  const changeScope = (nextTerm, nextAcademicYear) => {
    if (busy) return;
    if (dirty && !window.confirm('Changing the report term or year will discard unapproved edits. Continue?')) return;
    setTerm(nextTerm);
    setAcademicYear(nextAcademicYear);
  };

  const updateComment = (key, value) => {
    setComments((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: '' }));
    setConfirming(false);
    setError('');
  };

  const generateSuggestions = async () => {
    const sequence = ++requestSequence.current;
    setGenerating(true);
    setLoadFailed(false);
    setError('');
    setWarning('');
    setFieldErrors({});
    setConfirming(false);
    try {
      const { data } = await api.post('/teacher/report-comments/suggestions', {
        studentId: student._id,
        academicYear,
        term
      });
      if (sequence !== requestSequence.current) return;
      const nextComments = Object.fromEntries(FIELDS.map((field) => [field.key, data.suggestions?.[field.key] || '']));
      setComments(nextComments);
      setSavedSnapshot(JSON.stringify(EMPTY_COMMENTS));
      setApprovedRecord(null);
      setSource(data.source || 'template');
      setWarning(data.warning || '');
      setContext(data.context || null);
    } catch (requestError) {
      if (sequence !== requestSequence.current) return;
      const fields = requestError.response?.data?.fields || {};
      setFieldErrors(fields);
      setError(requestError.response?.data?.message || 'Unable to generate comment suggestions. Try again.');
    } finally {
      if (sequence === requestSequence.current) setGenerating(false);
    }
  };

  const beginApproval = () => {
    const errors = {};
    FIELDS.forEach((field) => {
      if (comments[field.key].length > field.limit) errors[field.key] = `Use ${field.limit} characters or fewer.`;
    });
    if (!Object.values(comments).some((value) => value.trim())) errors._form = 'Write or generate at least one comment before approving.';
    setFieldErrors(errors);
    setError(errors._form || '');
    if (Object.keys(errors).length) {
      const firstField = FIELDS.find((field) => errors[field.key]);
      if (firstField) document.getElementById(`report-comment-${firstField.key}`)?.focus();
      return;
    }
    setConfirming(true);
  };

  const approveComments = async () => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post('/teacher/report-comments/approve', {
        studentId: student._id,
        academicYear,
        term,
        comments
      });
      setComments(data.record.comments);
      setSavedSnapshot(JSON.stringify(data.record.comments));
      setApprovedRecord(data.record);
      setSource('approved');
      setWarning('');
      setConfirming(false);
      onApproved(data.record);
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fields || {});
      setError(requestError.response?.data?.message || 'Unable to save approved comments. Your edits are still here.');
      setConfirming(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.backdrop} onMouseDown={(event) => {
      if (event.target === event.currentTarget) requestClose();
    }}>
      <section
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-comment-title"
        aria-describedby="report-comment-policy"
        tabIndex={-1}
      >
        <header className={styles.header}>
          <div className={styles.titleIcon}><FaMagic aria-hidden="true" /></div>
          <div>
            <span>AI Report Card Comment Generator</span>
            <h2 id="report-comment-title">Review comments for {student.name}</h2>
            <p>{student.class || 'Class not assigned'}{student.studentId ? ` · ${student.studentId}` : ''}</p>
          </div>
          <button type="button" className={styles.closeButton} onClick={requestClose} disabled={busy} aria-label="Close comment generator"><FaTimes /></button>
        </header>

        <div className={styles.body}>
          <p id="report-comment-policy" className={styles.policy}>
            Suggestions use recorded results, attendance totals, conduct scores, and practical evidence where available. Student identifiers and sensitive narratives are not sent to the AI provider. Nothing is saved until you review and approve it.
          </p>

          <div className={styles.scopeFields}>
            <label htmlFor="report-comment-term"><span>Term</span>
              <select id="report-comment-term" value={term} disabled={busy} onChange={(event) => changeScope(event.target.value, academicYear)}>
                {TERMS.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label htmlFor="report-comment-year"><span>Academic year</span>
              <select id="report-comment-year" value={academicYear} disabled={busy} onChange={(event) => changeScope(term, event.target.value)}>
                {academicYears.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <div className={styles.sourceBadge}>{loading ? 'Loading…' : SOURCE_LABELS[source] || 'No approved comments'}</div>
          </div>

          {error && <p className={styles.error} role="alert"><FaExclamationTriangle /> {error}{loadFailed && <button type="button" onClick={() => loadApproved()}>Retry</button>}</p>}
          {warning && <p className={styles.warning} role="status"><FaExclamationTriangle /> {warning}</p>}
          {loading ? <p className={styles.loading} role="status"><FaSpinner className={styles.spinner} /> Loading approved comments…</p> : (
            <>
              {approvedRecord && (
                <p className={styles.approvalStatus}><FaCheckCircle /> Approved by {approvedRecord.approvedByName || 'teacher'} on {formatDate(approvedRecord.approvedAt)} · Revision {approvedRecord.revision}</p>
              )}
              {context && (
                <dl className={styles.contextSummary} aria-label="Data used for suggestions">
                  <div><dt>Assessments</dt><dd>{context.overall?.assessmentCount ?? 0}</dd></div>
                  <div><dt>Weighted result</dt><dd>{Number.isFinite(context.overall?.percentage) ? `${context.overall.percentage.toFixed(1)}%` : 'N/A'}</dd></div>
                  <div><dt>Attendance days</dt><dd>{context.attendance?.total ?? 0}</dd></div>
                  <div><dt>Practical evidence</dt><dd>{context.practical?.assessmentCount ?? 0} assessment(s)</dd></div>
                </dl>
              )}

              <div className={styles.commentGrid}>
                {FIELDS.map((field) => (
                  <label className={`${styles.commentField} ${field.wide ? styles.wideField : ''}`} key={field.key} htmlFor={`report-comment-${field.key}`}>
                    <span>{field.label}<small>{comments[field.key].length} / {field.limit}</small></span>
                    <textarea
                      id={`report-comment-${field.key}`}
                      value={comments[field.key]}
                      onChange={(event) => updateComment(field.key, event.target.value)}
                      placeholder={field.placeholder}
                      rows={field.wide ? 4 : 3}
                      maxLength={field.limit + 100}
                      aria-invalid={Boolean(fieldErrors[field.key])}
                      aria-describedby={fieldErrors[field.key] ? `report-comment-${field.key}-error` : undefined}
                    />
                    {fieldErrors[field.key] && <small id={`report-comment-${field.key}-error`} className={styles.fieldError} role="alert">{fieldErrors[field.key]}</small>}
                  </label>
                ))}
              </div>
            </>
          )}

          {confirming && (
            <div className={styles.confirmation} role="alert">
              <FaCheckCircle />
              <div><strong>Approve these reviewed comments?</strong><p>They will replace your previous approved comments for {term}, {academicYear}, and become available on report cards.</p></div>
              <button type="button" className={styles.secondaryButton} onClick={() => setConfirming(false)} disabled={saving}>Keep editing</button>
              <button type="button" className={styles.primaryButton} onClick={approveComments} disabled={saving}>
                {saving ? <FaSpinner className={styles.spinner} /> : <FaSave />} {saving ? 'Approving…' : 'Confirm approval'}
              </button>
            </div>
          )}
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.secondaryButton} onClick={requestClose} disabled={busy}>Cancel</button>
          <div>
            <button type="button" className={styles.secondaryButton} onClick={generateSuggestions} disabled={busy || confirming}>
              {generating ? <FaSpinner className={styles.spinner} /> : <FaMagic />} {generating ? 'Generating…' : dirty ? 'Regenerate suggestions' : 'Generate suggestions'}
            </button>
            <button type="button" className={styles.primaryButton} onClick={beginApproval} disabled={busy || confirming || !Object.values(comments).some((value) => value.trim())}>
              <FaCheckCircle /> Review &amp; approve
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
};

export default ReportCommentGenerator;
