import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FaCalendarAlt, FaCalendarCheck, FaChevronRight, FaPlus, FaTimes } from 'react-icons/fa';
import api from '../services/api';
import styles from './AttendanceSessionPicker.module.css';

const localDate = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const AttendanceSessionPicker = ({ endpoint, classes = [], subjects = [], sessionTypes = [], onSelect, active = false, activeSession, onBack, refreshKey = 0 }) => {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ date: localDate(), className: '', subject: '', attendanceType: sessionTypes.length ? 'class' : '' });
  const options = useMemo(() => subjects.filter((item) => item.className === form.className), [form.className, subjects]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(endpoint);
      setHistory(Array.isArray(data) ? data : []);
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load attendance history.');
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => { loadHistory(); }, [loadHistory, refreshKey]);

  const selectSession = (session) => {
    const savedType = sessionTypes.find((type) => type.subject && type.subject === session.subject);
    const nextSession = {
      date: new Date(session.date).toISOString().slice(0, 10),
      className: session.className || '',
      subject: session.subject || '',
      attendanceType: savedType?.value || (sessionTypes.length ? 'class' : '')
    };
    setForm(nextSession);
    onSelect(nextSession);
  };

  if (active) return <div className={styles.activeBar}>
    <div><strong>{activeSession?.className}</strong><span>{activeSession?.subject} · {activeSession?.date}</span></div>
    <button type="button" onClick={() => { loadHistory(); onBack?.(); }}><FaCalendarAlt /> Attendance history</button>
  </div>;

  return <section className={styles.history} aria-labelledby="attendance-history-heading">
    <header><div><span>Daily registers</span><h3 id="attendance-history-heading">Attendance history</h3></div><button type="button" className={styles.newButton} onClick={() => { setForm({ date: localDate(), className: classes[0] || '', subject: '', attendanceType: sessionTypes.length ? 'class' : '' }); setOpen(true); }}><FaPlus /> New attendance</button></header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.list}>
      {loading ? <p className={styles.empty}>Loading attendance history…</p> : history.length ? history.map((session, index) => <button type="button" className={styles.record} key={`${session.date}-${session.className}-${session.subject}-${index}`} onClick={() => selectSession(session)}>
        <span className={styles.date}><FaCalendarCheck /><strong>{new Date(session.date).toLocaleDateString()}</strong></span>
        <span><small>Class</small><strong>{session.className || '—'}</strong></span><span><small>Subject</small><strong>{session.subject || '—'}</strong></span>
        <span className={styles.counts}>{session.total} students · {session.present} present · {session.absent} absent · {session.late} late</span><FaChevronRight />
      </button>) : <p className={styles.empty}>No attendance records yet. Start a new attendance session.</p>}
    </div>
    {open && <div className={styles.backdrop} onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}>
      <form className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="new-attendance-heading" onSubmit={(event) => { event.preventDefault(); onSelect(form); setOpen(false); }}>
        <header><div><span>Attendance register</span><h3 id="new-attendance-heading">New attendance</h3></div><button type="button" aria-label="Close" onClick={() => setOpen(false)}><FaTimes /></button></header>
        <label>Date<input type="date" value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))} required /></label>
        <label>Class<select value={form.className} onChange={(event) => setForm((current) => ({
          ...current,
          className: event.target.value,
          subject: sessionTypes.find((type) => type.value === current.attendanceType)?.subject || ''
        }))} required><option value="">Select class</option>{classes.map((name) => <option key={name}>{name}</option>)}</select></label>
        {sessionTypes.length > 0 && <label>Attendance type<select value={form.attendanceType} onChange={(event) => {
          const selectedType = sessionTypes.find((type) => type.value === event.target.value);
          setForm((current) => ({
            ...current,
            attendanceType: event.target.value,
            subject: selectedType?.subject || ''
          }));
        }} required><option value="">Select attendance type</option>{sessionTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label>}
        {(!sessionTypes.length || form.attendanceType === 'class') && <label>Subject<select value={form.subject} onChange={(event) => setForm((current) => ({ ...current, subject: event.target.value }))} required disabled={!form.className}><option value="">Select subject</option>{options.map((item) => <option key={`${item.className}-${item.name}`} value={item.name}>{item.name}</option>)}</select></label>}
        {(!sessionTypes.length || form.attendanceType === 'class') && !options.length && form.className && <p className={styles.hint}>No subjects are assigned to this class.</p>}
        <footer><button type="button" onClick={() => setOpen(false)}>Cancel</button><button type="submit" disabled={!form.date || !form.className || (sessionTypes.length > 0 && !form.attendanceType) || ((sessionTypes.length === 0 || form.attendanceType === 'class') && !form.subject)}>Load students</button></footer>
      </form>
    </div>}
  </section>;
};

export default AttendanceSessionPicker;
