import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FaCalendarAlt,
  FaCheckCircle,
  FaClipboardCheck,
  FaExclamationTriangle,
  FaFilter,
  FaInfoCircle,
  FaSave,
  FaSyncAlt,
  FaUserClock,
  FaUsers
} from 'react-icons/fa';
import api from '../services/api';
import AttendanceSessionPicker from './AttendanceSessionPicker';
import styles from './DeanAttendanceDeductions.module.css';

const ENDPOINT = '/dean-studies/attendance-deductions';
const STATUSES = ['Present', 'Late', 'Absent'];
const EMPTY_OPTIONS = { classes: [], subjects: [], assessments: [] };

const getDateKey = (date = new Date()) => (
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
);

const formatMark = (value) => (
  Number.isFinite(Number(value))
    ? Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })
    : '—'
);

const getErrorMessage = (error, fallback) => error.response?.data?.message || fallback;

const DeanAttendanceDeductions = ({ refreshKey = 0, onSaved }) => {
  const [options, setOptions] = useState(EMPTY_OPTIONS);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');
  const [className, setClassName] = useState('');
  const [sessionActive, setSessionActive] = useState(false);
  const [session, setSession] = useState(null);
  const [date, setDate] = useState(getDateKey);
  const [assessmentId, setAssessmentId] = useState('');
  const [bulkStatus, setBulkStatus] = useState('Present');
  const [lateDeduction, setLateDeduction] = useState('1');
  const [absentDeduction, setAbsentDeduction] = useState('');
  const [roster, setRoster] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [formError, setFormError] = useState('');
  const [rowErrors, setRowErrors] = useState({});
  const [requestKey, setRequestKey] = useState(0);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const statusRefs = useRef(new Map());
  const lateDeductionRef = useRef(null);
  const absentDeductionRef = useRef(null);
  const confirmationRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setOptionsLoading(true);
    setOptionsError('');
    api.get(`${ENDPOINT}/options`, { signal: controller.signal })
      .then(({ data }) => {
        if (active) setOptions({ classes: data.classes || [], subjects: data.subjects || [], assessments: data.assessments || [] });
      })
      .catch((requestError) => {
        if (active && requestError.code !== 'ERR_CANCELED') {
          setOptionsError(getErrorMessage(requestError, 'Unable to load attendance options.'));
        }
      })
      .finally(() => {
        if (active) setOptionsLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [refreshKey, requestKey]);

  useEffect(() => {
    if (!className || !sessionActive) {
      setRoster(null);
      setEntries([]);
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    const params = { className, date, subject: session?.subject || '' };
    if (assessmentId) params.assessmentId = assessmentId;
    api.get(`${ENDPOINT}/roster`, { params, signal: controller.signal })
      .then(({ data }) => {
        if (!active) return;
        setRoster(data);
        setEntries((data.students || []).map((student) => ({
          ...student,
          status: student.attendance?.status || 'Present',
          remarks: student.attendance?.remarks || ''
        })));
      })
      .catch((requestError) => {
        if (active && requestError.code !== 'ERR_CANCELED') {
          setError(getErrorMessage(requestError, 'Unable to load the attendance roster.'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [assessmentId, className, date, refreshKey, requestKey, session?.subject, sessionActive]);

  useEffect(() => {
    setConfirmed(false);
  }, [absentDeduction, assessmentId, entries, lateDeduction]);

  const assessments = useMemo(() => (
    options.assessments.filter((assessment) => (
      assessment.className === className && (!session?.subject || assessment.module === session.subject)
    ))
  ), [className, options.assessments, session?.subject]);

  const selectedAssessment = useMemo(() => (
    options.assessments.find((assessment) => assessment._id === assessmentId) || roster?.assessment || null
  ), [assessmentId, options.assessments, roster]);

  const updateEntry = (studentId, field, value) => {
    setEntries((current) => current.map((entry) => (
      entry._id === studentId ? { ...entry, [field]: value } : entry
    )));
    setAttempted(false);
    setFormError('');
    setRowErrors({});
    setNotice('');
  };

  const getDeduction = (entry) => {
    if (!assessmentId || !entry.mark || !entry.status || entry.status === 'Present') return 0;
    if (entry.status === 'Absent' && absentDeduction === '') {
      return Number(entry.mark.availableAttendanceDeduction) || 0;
    }
    const value = Number(entry.status === 'Absent' ? absentDeduction : lateDeduction);
    return Number.isFinite(value) && value > 0 ? value : 0;
  };

  const getProjectedMark = (entry) => {
    if (!entry.mark) return null;
    const current = Number(entry.mark.finalMarks) || 0;
    const restored = ['Present', 'Late', 'Absent'].includes(entry.status)
      ? Number(entry.mark.currentAttendanceDeductionPoints) || 0
      : 0;
    const maximum = Number(entry.mark.totalMarks ?? 100);
    return Math.max(0, Math.min(maximum, current + restored - getDeduction(entry)));
  };

  const missingMarks = entries.filter((entry) => (
    assessmentId && ['Late', 'Absent'].includes(entry.status) && !entry.mark
  ));
  const reversals = entries.filter((entry) => (
    assessmentId && entry.status === 'Present' && Number(entry.mark?.currentAttendanceDeductionPoints) > 0
  ));
  const hasMarkChanges = Boolean(assessmentId && entries.some((entry) => (
    entry.status && entry.mark && (getDeduction(entry) > 0 || Number(entry.mark.currentAttendanceDeductionPoints) > 0)
  )));

  const resetFeedback = () => {
    setAttempted(false);
    setFormError('');
    setRowErrors({});
    setNotice('');
    setConfirmed(false);
  };

  const handleClassChange = (value) => {
    setClassName(value);
    setAssessmentId('');
    setRoster(null);
    setEntries([]);
    resetFeedback();
  };

  const handleAssessmentChange = (value) => {
    setAssessmentId(value);
    setRoster(null);
    setEntries([]);
    resetFeedback();
  };

  const markAllWithStatus = (status = bulkStatus) => {
    setEntries((current) => current.map((entry) => ({ ...entry, status })));
    resetFeedback();
  };

  const validate = () => {
    const nextRowErrors = {};
    let message = '';
    if (!className) message = 'Choose a class before saving attendance.';
    else if (!entries.length) message = 'There are no students in this class to mark.';
    else {
      for (const entry of entries) {
        if (!entry.status) nextRowErrors[entry._id] = 'Choose Present, Late, or Absent.';
      }
      if (Object.keys(nextRowErrors).length) message = 'Choose an attendance status for every student.';
    }

    if (!message && assessmentId) {
      const hasLate = entries.some((entry) => entry.status === 'Late');
      const hasAbsent = entries.some((entry) => entry.status === 'Absent');
      const latePoints = Number(lateDeduction);
      const absentPoints = Number(absentDeduction);
      if (hasLate && (!Number.isFinite(latePoints) || latePoints <= 0 || latePoints > 100000)) {
        message = 'Enter a positive late deduction of 100,000 marks or fewer.';
        lateDeductionRef.current?.focus();
      } else if (hasAbsent && absentDeduction !== '' && (!Number.isFinite(absentPoints) || absentPoints <= 0 || absentPoints > 100000)) {
        message = 'Enter a positive absent deduction, or leave it blank to remove all remaining marks.';
        absentDeductionRef.current?.focus();
      } else {
        for (const entry of entries) {
          if (!entry.mark || !['Late', 'Absent'].includes(entry.status)) continue;
          const available = Number(entry.mark.availableAttendanceDeduction) || 0;
          if (getDeduction(entry) > available) {
            nextRowErrors[entry._id] = `Deduction exceeds the ${formatMark(available)} available mark(s).`;
            message = 'One or more deductions exceed the marks available for that student.';
          }
        }
      }
    }

    if (!message && hasMarkChanges && !confirmed) {
      message = 'Confirm the attendance statuses and mark changes before saving.';
      confirmationRef.current?.focus();
    }

    setFormError(message);
    setRowErrors(nextRowErrors);
    setAttempted(true);
    if (Object.keys(nextRowErrors).length) {
      const firstInvalid = entries.find((entry) => nextRowErrors[entry._id]);
      if (firstInvalid) statusRefs.current.get(firstInvalid._id)?.focus();
    }
    return !message;
  };

  const saveAttendance = async (event) => {
    event.preventDefault();
    setNotice('');
    if (!validate()) return;
    setSaving(true);
    setFormError('');
    const payload = {
      className,
      date,
      subject: session?.subject || '',
      records: entries.map((entry) => ({
        studentId: entry._id,
        status: entry.status,
        remarks: entry.remarks.trim()
      }))
    };
    if (assessmentId) {
      payload.assessmentId = assessmentId;
      payload.lateDeduction = Number(lateDeduction);
      payload.absentDeduction = absentDeduction === '' ? null : Number(absentDeduction);
    }
    try {
      const { data } = await api.post(ENDPOINT, payload);
      const skippedText = data.skipped?.length
        ? ` Skipped: ${data.skipped.map((item) => item.name).join(', ')}.`
        : '';
      setNotice(`${data.message}${skippedText}`);
      setRequestKey((value) => value + 1);
      setSessionActive(false);
      setRoster(null);
      setEntries([]);
      setHistoryRefreshKey((value) => value + 1);
      window.setTimeout(() => setNotice(''), 4000);
      onSaved?.();
    } catch (saveError) {
      setFormError(getErrorMessage(saveError, 'Unable to save attendance and deductions.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.workspace}>
      <section className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>Daily academic register</span>
          <h3>Attendance & mark deductions</h3>
          <p>Record Present, Late, or Absent, then optionally deduct marks from one assessment. Original marks and deduction history are preserved.</p>
        </div>
        <span className={styles.heroIcon}><FaClipboardCheck /></span>
      </section>

      <section className={styles.panel} aria-labelledby="attendance-filters-title">
        <AttendanceSessionPicker endpoint={`${ENDPOINT}/history`} classes={options.classes} subjects={options.subjects} active={sessionActive} activeSession={session} refreshKey={historyRefreshKey} onSelect={(nextSession) => { setNotice(''); setSession(nextSession); setClassName(nextSession.className); setDate(nextSession.date); setAssessmentId(''); setSessionActive(true); }} onBack={() => { setSessionActive(false); setRoster(null); setEntries([]); }} />
        {notice && <p className={styles.success} role="status"><FaCheckCircle /> {notice}</p>}
        {sessionActive && <>
        <div className={styles.registerHeader}>
          <div><span>Class register</span><h3>Take student attendance</h3><p>{className} · {session?.subject || 'All subjects'} · {date}</p></div>
          <span className={styles.registerIcon}><FaClipboardCheck /></span>
        </div>
        <div className={styles.panelHeading}>
          <div><FaFilter /><h4 id="attendance-filters-title">Register settings</h4></div>
          <span>{entries.length ? `${entries.length} student(s)` : 'No roster loaded'}</span>
        </div>
        <div className={styles.filters}>
          <label>
            <span>Class</span>
            <select value={className} onChange={(event) => handleClassChange(event.target.value)} disabled={optionsLoading || saving}>
              <option value="">Choose a class</option>
              {options.classes.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <label>
            <span>Attendance date</span>
            <div className={styles.dateControl}><FaCalendarAlt /><input type="date" value={date} max={getDateKey()} onChange={(event) => { setDate(event.target.value); resetFeedback(); }} disabled={saving} /></div>
          </label>
          <label>
            <span>Subject</span>
            <select value={session?.subject || ''} onChange={(event) => { const subject = event.target.value; setSession((current) => ({ ...current, subject })); setAssessmentId(''); resetFeedback(); }} disabled={!className || optionsLoading || saving}>
              <option value="">Choose a subject</option>
              {options.subjects.filter((item) => item.className === className).map((item) => <option key={`${item.className}-${item.name}`} value={item.name}>{item.name}</option>)}
            </select>
          </label>
          <label>
            <span>Assessment for deductions (optional)</span>
            <select value={assessmentId} onChange={(event) => handleAssessmentChange(event.target.value)} disabled={!className || optionsLoading || saving}>
              <option value="">Attendance only — no mark changes</option>
              {assessments.map((assessment) => (
                <option key={assessment._id} value={assessment._id}>
                  {assessment.module} · {assessment.assessmentType} {assessment.assessmentNumber} · {assessment.term}
                </option>
              ))}
            </select>
          </label>
        </div>
        {optionsError && <div className={styles.error} role="alert"><FaExclamationTriangle /><span>{optionsError}</span><button type="button" onClick={() => setRequestKey((value) => value + 1)}>Try again</button></div>}
        {!optionsError && !optionsLoading && !className && <p className={styles.hint}><FaInfoCircle /> Select a class to load its attendance roster.</p>}
        </>}
      </section>

      {sessionActive && className && (
        <form className={styles.panel} onSubmit={saveAttendance} noValidate>
          <div className={styles.panelHeading}>
            <div><FaUsers /><h4>{className} attendance roster</h4></div>
            <div className={styles.headingActions}>
              <label className={styles.bulkStatusControl}>
                <span>Set all students to</span>
                <select aria-label="Bulk attendance status" value={bulkStatus} onChange={(event) => { setBulkStatus(event.target.value); markAllWithStatus(event.target.value); }} disabled={!entries.length || saving}>
                  {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </label>
              <button type="button" className={styles.secondaryButton} onClick={() => { setBulkStatus('Present'); markAllWithStatus('Present'); }} disabled={!entries.length || saving}>
                <FaCheckCircle /> Mark all present
              </button>
              <button type="button" className={styles.secondaryButton} onClick={() => setRequestKey((value) => value + 1)} disabled={saving}><FaSyncAlt className={loading ? styles.spinning : ''} /> Refresh roster</button>
            </div>
          </div>
          <p className={styles.bulkHint}>After applying a status, add any student-specific reason in that student&apos;s Remark field.</p>

          {selectedAssessment && (
            <div className={styles.penaltySettings}>
              <div className={styles.settingIntro}>
                <strong>Deduction rules</strong>
                <span>{selectedAssessment.module} · {selectedAssessment.assessmentType} {selectedAssessment.assessmentNumber} · Maximum {formatMark(selectedAssessment.maximumMarks)}</span>
              </div>
              <label>
                <span>Late deduction (marks)</span>
                <input ref={lateDeductionRef} type="number" min="0.01" max="100000" step="0.01" value={lateDeduction} onChange={(event) => { setLateDeduction(event.target.value); setAttempted(false); setFormError(''); }} disabled={saving} aria-invalid={attempted && Boolean(formError.includes('late deduction'))} />
              </label>
              <label>
                <span>Absent deduction (marks)</span>
                <input ref={absentDeductionRef} type="number" min="0.01" max="100000" step="0.01" value={absentDeduction} onChange={(event) => { setAbsentDeduction(event.target.value); setAttempted(false); setFormError(''); }} placeholder="All remaining marks" disabled={saving} aria-invalid={attempted && Boolean(formError.includes('absent deduction'))} />
                <small>Leave blank to remove all remaining marks for absent students.</small>
              </label>
            </div>
          )}

          {!assessmentId && className && <p className={styles.hint}><FaInfoCircle /> Attendance will save without changing marks. Choose an assessment above to apply late or absent deductions.</p>}
          {loading && <div className={styles.loading} role="status"><FaSyncAlt className={styles.spinning} /> Loading the class roster…</div>}
          {error && <div className={styles.error} role="alert"><FaExclamationTriangle /><span>{error}</span><button type="button" onClick={() => setRequestKey((value) => value + 1)}>Try again</button></div>}
          {!loading && !error && !entries.length && <div className={styles.empty}><FaUsers /><strong>No students found</strong><span>This class has no student records yet.</span></div>}

          {!loading && !error && entries.length > 0 && (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className={styles.srOnly}>Attendance and assessment mark deductions for {className}</caption>
                <thead>
                  <tr><th scope="col">Student</th><th scope="col">Attendance</th><th scope="col">Remark</th><th scope="col">Current mark</th><th scope="col">Deduction</th><th scope="col">Projected final</th></tr>
                </thead>
                <tbody>
                  {entries.map((entry) => {
                    const deduction = getDeduction(entry);
                    const projected = getProjectedMark(entry);
                    const rowError = rowErrors[entry._id];
                    const errorId = `attendance-error-${entry._id}`;
                    return (
                      <tr key={entry._id} data-status={entry.status || 'Unmarked'}>
                        <td><strong>{entry.name}</strong><small>{entry.studentId || 'No student ID'}{entry.stream ? ` · ${entry.stream}` : ''}</small></td>
                        <td>
                          <select
                            ref={(node) => { if (node) statusRefs.current.set(entry._id, node); else statusRefs.current.delete(entry._id); }}
                            aria-label={`Attendance for ${entry.name}`}
                            aria-invalid={Boolean(rowError)}
                            aria-describedby={rowError ? errorId : undefined}
                            value={entry.status}
                            onChange={(event) => updateEntry(entry._id, 'status', event.target.value)}
                            disabled={saving}
                          >
                            <option value="">Choose status</option>
                            {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                          </select>
                          {entry.attendance?.source && <small className={styles.source}>Saved by {entry.attendance.markedByRole === 'dean_of_studies' ? 'Dean of Studies' : 'school staff'}</small>}
                          {rowError && <small id={errorId} className={styles.rowError}>{rowError}</small>}
                        </td>
                        <td><input aria-label={`Remark for ${entry.name}`} value={entry.remarks} maxLength={250} placeholder={entry.status === 'Absent' ? 'Reason for absence' : entry.status === 'Late' ? 'Reason for late arrival' : 'Optional note'} onChange={(event) => updateEntry(entry._id, 'remarks', event.target.value)} disabled={saving} /></td>
                        <td>
                          {entry.mark ? (
                            <><strong>{formatMark(entry.mark.finalMarks)} / {formatMark(entry.mark.totalMarks)}</strong><small>Original {formatMark(entry.mark.originalMarks)} · Deducted {formatMark(entry.mark.deductionTotal)}</small></>
                          ) : <span className={styles.noMark}>{assessmentId ? 'No mark recorded' : 'No assessment selected'}</span>}
                        </td>
                        <td><span className={deduction > 0 ? styles.deductionValue : styles.muted}>−{formatMark(deduction)}</span>{entry.status === 'Absent' && absentDeduction === '' && entry.mark && <small>All remaining</small>}</td>
                        <td><strong className={projected === 0 ? styles.zeroMark : styles.projectedMark}>{projected === null ? '—' : `${formatMark(projected)} / ${formatMark(entry.mark.totalMarks)}`}</strong>{entry.mark && Number(entry.mark.currentAttendanceDeductionPoints) > 0 && entry.status === 'Present' && <small className={styles.restored}>Restores {formatMark(entry.mark.currentAttendanceDeductionPoints)}</small>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {missingMarks.length > 0 && <p className={styles.warning}><FaExclamationTriangle /> No mark exists for {missingMarks.map((entry) => entry.name).join(', ')}. Their attendance will save, but no deduction can be applied.</p>}
          {reversals.length > 0 && <p className={styles.hint}><FaCheckCircle /> Changing to Present restores {reversals.length} linked attendance deduction(s). Manual discipline deductions are not removed.</p>}
          {hasMarkChanges && (
            <label className={styles.confirmation}>
              <input ref={confirmationRef} type="checkbox" checked={confirmed} onChange={(event) => { setConfirmed(event.target.checked); setAttempted(false); setFormError(''); }} disabled={saving} />
              <span>I confirm these attendance statuses and the mark deductions or restorations shown above.</span>
            </label>
          )}
          {formError && <p className={styles.error} role="alert"><FaExclamationTriangle /> {formError}</p>}
          <div className={styles.actions}>
            <span><FaUserClock /> Saving updates the roster and linked deductions together.</span>
            <button type="submit" className={styles.primaryButton} disabled={saving || loading || !className || !entries.length}>
              {saving ? <FaSyncAlt className={styles.spinning} /> : <FaSave />}
              {saving ? 'Saving…' : assessmentId ? 'Save attendance & deductions' : 'Save attendance'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default DeanAttendanceDeductions;
