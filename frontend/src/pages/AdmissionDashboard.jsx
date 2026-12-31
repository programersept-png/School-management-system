import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaChartBar, FaClipboardCheck, FaCog, FaFileAlt, FaExchangeAlt, FaLock, FaRedo,
  FaUserEdit, FaUserPlus, FaUsers
} from 'react-icons/fa';
import Sidebar from '../components/Sidebar';
import NotificationBell from '../components/NotificationBell';
import ProfilePictureEditor from '../components/ProfilePictureEditor';
import ThemeSwitcher from '../components/ThemeSwitcher';
import api from '../services/api';
import styles from './AdmissionDashboard.module.css';

const documentNames = ['Birth certificate', 'Previous school report', 'Transfer certificate'];
const tabs = [
  { name: 'Dashboard', icon: <FaChartBar /> },
  { name: 'Register Student', icon: <FaUserPlus /> },
  { name: 'Current Students', icon: <FaUsers /> },
  { name: 'Student Records', icon: <FaUsers /> },
  { name: 'Class Assignment', icon: <FaClipboardCheck /> },
  { name: 'Transfers', icon: <FaExchangeAlt /> },
  { name: 'Admission Reports', icon: <FaFileAlt /> },
  { name: 'Profile & Preferences', icon: <FaCog /> }
];

export const createEmptyAdmissionForm = () => ({
  name: '',
  dateOfBirth: '',
  gender: '',
  address: '',
  province: '',
  district: '',
  sector: '',
  cell: '',
  village: '',
  parentGuardianName: '',
  parentGuardianPhone: '',
  parentGuardianEmail: '',
  class: '',
  academicYear: `${new Date().getFullYear()}`,
  academicRecords: '',
  admissionStatus: 'Pending',
  documents: documentNames.map((name) => ({ name, verified: false }))
});

const isValidPersonName = (value) => {
  const name = typeof value === 'string' ? value.trim() : '';
  return name.length >= 2 && name.length <= 120
    && /^\p{L}[\p{L}\p{M} .'-]*$/u.test(name)
    && (name.match(/\p{L}/gu) || []).length >= 2;
};

const isValidAcademicYear = (value) => {
  const match = /^(\d{4})(?:-(\d{4}))?$/.exec(typeof value === 'string' ? value.trim() : '');
  if (!match) return false;
  const startYear = Number(match[1]);
  const endYear = match[2] ? Number(match[2]) : null;
  return startYear >= 1900 && startYear <= 2100 && (endYear === null || endYear === startYear + 1);
};

const isValidPhone = (value) => {
  return typeof value === 'string' && /^\d{10}$/.test(value);
};

const validateAdmissionRecord = (value, { requirePlace = true, directoryMode = false } = {}) => {
  const errors = {};
  const dateOfBirth = typeof value.dateOfBirth === 'string' ? new Date(value.dateOfBirth) : new Date('invalid');
  if (!isValidPersonName(value.name)) errors.name = 'Enter a full name using letters, spaces, apostrophes, periods, or hyphens.';
  if ((!directoryMode || value.dateOfBirth) && (!value.dateOfBirth || Number.isNaN(dateOfBirth.getTime()) || dateOfBirth > new Date())) {
    errors.dateOfBirth = 'Enter a valid date of birth that is not in the future.';
  }
  if ((!directoryMode || value.gender) && !['Female', 'Male', 'Other'].includes(value.gender)) errors.gender = 'Select a gender.';
  if ((!directoryMode || value.academicYear) && !isValidAcademicYear(value.academicYear)) errors.academicYear = 'Use YYYY or a consecutive range such as 2026-2027.';
  ['province', 'district', 'sector', 'cell', 'village'].forEach((field) => {
    const placeValue = typeof value[field] === 'string' ? value[field].trim() : '';
    if (placeValue.length > 120) errors[field] = 'Use 120 characters or fewer.';
    else if (requirePlace && !placeValue) errors[field] = `Enter the ${field}.`;
  });
  if ((!directoryMode || value.parentGuardianName) && !isValidPersonName(value.parentGuardianName)) errors.parentGuardianName = 'Enter a valid parent or guardian name.';
  if ((!directoryMode || value.parentGuardianPhone) && !isValidPhone(value.parentGuardianPhone)) errors.parentGuardianPhone = 'Enter a phone number with exactly 10 digits.';
  const address = typeof value.address === 'string' ? value.address.trim() : '';
  if ((!directoryMode || address) && (address.length < 3 || address.length > 500)) errors.address = 'Enter a home address between 3 and 500 characters.';
  if (typeof value.academicRecords !== 'string' || value.academicRecords.length > 4000) {
    errors.academicRecords = 'Use at most 4,000 characters for academic records or notes.';
  }
  return errors;
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('userInfo') || 'null');
  } catch {
    localStorage.removeItem('userInfo');
    return null;
  }
};

const exportCsv = (records) => {
  const columns = ['Admission number', 'Student', 'Date of birth', 'Gender', 'Class', 'Academic year', 'Student phone', 'Province', 'District', 'Sector', 'Cell', 'Village', 'Guardian', 'Guardian phone', 'Status'];
  const rows = records.map((record) => [
    record.admissionNumber, record.name, formatDate(record.dateOfBirth), record.gender,
    record.class, record.academicYear, record.studentPhone, record.province, record.district,
    record.sector, record.cell, record.village, record.parentGuardianName, record.parentGuardianPhone,
    record.admissionStatus
  ]);
  const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value || '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'admission-report.csv';
  link.click();
  URL.revokeObjectURL(link.href);
};

export const AdmissionRecordForm = ({ value, onChange, classes, onSubmit, submitLabel, submitting, onCancel, editMode = false, directoryMode = false }) => {
  const [fieldErrors, setFieldErrors] = useState({});
  const setField = (field, fieldValue) => onChange((current) => ({ ...current, [field]: fieldValue }));
  const updateField = (field, fieldValue) => {
    setField(field, fieldValue);
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };
  const fieldError = (field) => fieldErrors[field] && (
    <small id={`admission-${field}-error`} className={styles.fieldError} role="alert">{fieldErrors[field]}</small>
  );
  const fieldValidationProps = (field) => ({
    'aria-invalid': Boolean(fieldErrors[field]),
    'aria-describedby': fieldErrors[field] ? `admission-${field}-error` : undefined
  });
  const handleFormSubmit = (event) => {
    const nextErrors = validateAdmissionRecord(value, { requirePlace: !editMode, directoryMode });
    setFieldErrors(nextErrors);
    const firstInvalidField = Object.keys(nextErrors)[0];
    if (firstInvalidField) {
      event.preventDefault();
      event.currentTarget.querySelector(`[data-admission-field="${firstInvalidField}"]`)?.focus();
      return;
    }
    onSubmit(event);
  };
  const updateDocument = (name, verified) => setField('documents', value.documents.map((document) => (
    document.name === name ? { ...document, verified } : document
  )));

  return (
    <form className={styles.form} onSubmit={handleFormSubmit} noValidate>
      <div className={styles.formGrid}>
        <label>Student full name
          <input data-admission-field="name" required maxLength="120" value={value.name} onChange={(event) => updateField('name', event.target.value)} {...fieldValidationProps('name')} />
          {fieldError('name')}
        </label>
        <label>Date of birth
          <input data-admission-field="dateOfBirth" required={!directoryMode} type="date" max={new Date().toISOString().slice(0, 10)} value={value.dateOfBirth ? value.dateOfBirth.slice(0, 10) : ''} onChange={(event) => updateField('dateOfBirth', event.target.value)} {...fieldValidationProps('dateOfBirth')} />
          {fieldError('dateOfBirth')}
        </label>
        <label>Gender
          <select data-admission-field="gender" required={!directoryMode} value={value.gender} onChange={(event) => updateField('gender', event.target.value)} {...fieldValidationProps('gender')}>
            <option value="">Select gender</option><option>Female</option><option>Male</option><option>Other</option>
          </select>
          {fieldError('gender')}
        </label>
        <label>Academic year
          <input data-admission-field="academicYear" required={!directoryMode} maxLength="20" placeholder="e.g. 2026" value={value.academicYear} onChange={(event) => updateField('academicYear', event.target.value)} {...fieldValidationProps('academicYear')} />
          {fieldError('academicYear')}
        </label>
        <label>Parent / guardian name
          <input data-admission-field="parentGuardianName" required={!directoryMode} maxLength="120" value={value.parentGuardianName} onChange={(event) => updateField('parentGuardianName', event.target.value)} {...fieldValidationProps('parentGuardianName')} />
          {fieldError('parentGuardianName')}
        </label>
        <label>Parent / guardian phone
          <input data-admission-field="parentGuardianPhone" required={!directoryMode} type="tel" inputMode="numeric" pattern="[0-9]{10}" minLength={directoryMode ? undefined : 10} maxLength="10" placeholder="10-digit phone number" value={value.parentGuardianPhone} onChange={(event) => updateField('parentGuardianPhone', event.target.value.replace(/\D/g, '').slice(0, 10))} {...fieldValidationProps('parentGuardianPhone')} />
          {fieldError('parentGuardianPhone')}
        </label>
        <label>Parent / guardian email <span className={styles.optional}>Optional</span>
          <input data-admission-field="parentGuardianEmail" type="text" inputMode="email" autoComplete="email" maxLength="254" value={value.parentGuardianEmail} onChange={(event) => updateField('parentGuardianEmail', event.target.value)} />
        </label>
        <label>Class <span className={styles.optional}>Can assign later</span>
          <select value={value.class} onChange={(event) => setField('class', event.target.value)}>
            <option value="">Unassigned</option>
            {classes.map((className) => <option key={className} value={className}>{className}</option>)}
          </select>
        </label>
        <label className={styles.fullWidth}>Home address
          <textarea data-admission-field="address" required={!directoryMode} maxLength="500" rows="2" value={value.address} onChange={(event) => updateField('address', event.target.value)} {...fieldValidationProps('address')} />
          {fieldError('address')}
        </label>
        <fieldset className={`${styles.placeDetails} ${styles.fullWidth}`}>
          <legend>Place details</legend>
          <div>
            {['province', 'district', 'sector', 'cell', 'village'].map((field) => (
              <label key={field}>{field[0].toUpperCase() + field.slice(1)}
                <input
                  data-admission-field={field}
                  required={!editMode}
                  maxLength="120"
                  value={value[field] || ''}
                  onChange={(event) => updateField(field, event.target.value)}
                  {...fieldValidationProps(field)}
                />
                {fieldError(field)}
              </label>
            ))}
          </div>
        </fieldset>
        <label className={styles.fullWidth}>Previous academic records / notes
          <textarea data-admission-field="academicRecords" maxLength="4000" rows="3" value={value.academicRecords} onChange={(event) => updateField('academicRecords', event.target.value)} {...fieldValidationProps('academicRecords')} />
          {fieldError('academicRecords')}
        </label>
      </div>
      {!directoryMode && <fieldset className={styles.documents}>
        <legend>Document verification</legend>
        <p>Mark documents that have been received and verified.</p>
        <div className={styles.documentList}>
          {documentNames.map((name) => {
            const document = value.documents.find((item) => item.name === name);
            return (
              <label key={name}>
                <input type="checkbox" checked={Boolean(document?.verified)} onChange={(event) => updateDocument(name, event.target.checked)} />
                <span>{name}</span>
              </label>
            );
          })}
        </div>
      </fieldset>}
      {editMode && !directoryMode && (
        <label className={styles.statusField}>Admission status
          <select value={value.admissionStatus} onChange={(event) => setField('admissionStatus', event.target.value)}>
            <option>Pending</option><option>Approved</option><option>Rejected</option>
          </select>
        </label>
      )}
      <div className={styles.formActions}>
        {onCancel && <button type="button" className={styles.secondaryButton} onClick={onCancel}>Cancel</button>}
        <button type="submit" className={styles.primaryButton} disabled={submitting}>{submitting ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
};

const AdmissionDashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState(readStoredUser);
  const [activeTab, setActiveTab] = useState('Dashboard');
  const [records, setRecords] = useState([]);
  const [currentStudents, setCurrentStudents] = useState([]);
  const [currentStudentsLoading, setCurrentStudentsLoading] = useState(false);
  const [currentStudentsError, setCurrentStudentsError] = useState('');
  const [classes, setClasses] = useState([]);
  const [profile, setProfile] = useState(null);
  const [settingsForm, setSettingsForm] = useState({ name: '', currentPassword: '', newPassword: '' });
  const [savingSettings, setSavingSettings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [form, setForm] = useState(createEmptyAdmissionForm);
  const [editing, setEditing] = useState(null);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [classDrafts, setClassDrafts] = useState({});
  const [transfer, setTransfer] = useState({ admissionId: '', direction: 'Inbound', schoolName: '', transferDate: '', details: '' });

  useEffect(() => {
    const syncSession = () => {
      const current = readStoredUser();
      setUser(current);
      if (!current?.token || current.role !== 'admission_officer') navigate('/', { replace: true });
    };
    window.addEventListener('storage', syncSession);
    window.addEventListener('auth-session-expired', syncSession);
    return () => {
      window.removeEventListener('storage', syncSession);
      window.removeEventListener('auth-session-expired', syncSession);
    };
  }, [navigate]);

  useEffect(() => {
    if (!user?.token || user.role !== 'admission_officer') {
      navigate('/', { replace: true });
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      api.get('/admission/records'),
      api.get('/admission/classes'),
      api.get('/admission/profile')
    ])
      .then(([recordResponse, classResponse, profileResponse]) => {
        if (!Array.isArray(recordResponse.data) || !Array.isArray(classResponse.data)) {
          throw new Error('The server returned admission data in an unexpected format.');
        }
        if (active) {
          setRecords(recordResponse.data);
          setClasses(classResponse.data);
          setProfile(profileResponse.data);
          setSettingsForm((current) => ({ ...current, name: profileResponse.data.name || '' }));
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || 'Unable to load admission records.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [navigate, refreshKey, user?.role, user?.token]);

  useEffect(() => {
    if (activeTab !== 'Current Students' || !user?.token || user.role !== 'admission_officer') return undefined;
    let active = true;
    setCurrentStudentsLoading(true);
    setCurrentStudentsError('');
    api.get('/admission/students')
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('The server returned current student data in an unexpected format.');
        if (active) setCurrentStudents(data);
      })
      .catch((requestError) => {
        if (active) setCurrentStudentsError(requestError.response?.data?.message || requestError.message || 'Unable to load current students.');
      })
      .finally(() => { if (active) setCurrentStudentsLoading(false); });
    return () => { active = false; };
  }, [activeTab, refreshKey, user?.role, user?.token]);

  const filteredRecords = useMemo(() => records.filter((record) => {
    const matchesSearch = `${record.name} ${record.admissionNumber} ${record.parentGuardianName} ${record.class || ''}`.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && (statusFilter === 'All' || record.admissionStatus === statusFilter);
  }), [records, search, statusFilter]);

  const filteredCurrentStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return currentStudents.filter((student) => (
      `${student.studentId || ''} ${student.name || ''} ${student.email || ''} ${student.class || ''} ${student.stream || ''}`
        .toLowerCase()
        .includes(query)
    ));
  }, [currentStudents, search]);

  const updateRecord = (record) => setRecords((current) => current.map((item) => item._id === record._id ? record : item));
  const showError = (requestError, fallback) => setError(requestError.response?.data?.message || fallback);

  const registerStudent = async (event) => {
    event.preventDefault();
    setSubmitting(true); setError(''); setSuccess('');
    try {
      const { data } = await api.post('/admission/records', form);
      setRecords((current) => [data, ...current]);
      setForm(createEmptyAdmissionForm());
      setSuccess(`${data.name} registered with admission number ${data.admissionNumber}.`);
      setActiveTab('Student Records');
    } catch (requestError) {
      showError(requestError, 'Unable to register this student.');
    } finally { setSubmitting(false); }
  };

  const saveRecord = async (event) => {
    event.preventDefault();
    setSubmitting(true); setError(''); setSuccess('');
    try {
      const { data } = await api.patch(`/admission/records/${editing._id}`, editing);
      updateRecord(data);
      setEditing(null);
      setRefreshKey((current) => current + 1);
      setSuccess(`Admission record ${data.admissionNumber} updated.`);
    } catch (requestError) {
      showError(requestError, 'Unable to update this admission record.');
    } finally { setSubmitting(false); }
  };

  const patchRecord = async (id, updates, successMessage) => {
    setSubmitting(true); setError(''); setSuccess('');
    try {
      const { data } = await api.patch(`/admission/records/${id}`, updates);
      updateRecord(data);
      setRefreshKey((current) => current + 1);
      setSuccess(successMessage(data));
    } catch (requestError) {
      showError(requestError, 'Unable to update this admission record.');
    } finally { setSubmitting(false); }
  };

  const updateAdmissionStatus = (record, admissionStatus) => patchRecord(
    record._id,
    { admissionStatus },
    (updated) => `${updated.name}'s admission marked ${admissionStatus.toLowerCase()}.`
  );

  const recordTransfer = async (event) => {
    event.preventDefault();
    setSubmitting(true); setError(''); setSuccess('');
    try {
      const { data } = await api.post(`/admission/records/${transfer.admissionId}/transfers`, transfer);
      updateRecord(data);
      setTransfer({ admissionId: '', direction: 'Inbound', schoolName: '', transferDate: '', details: '' });
      setSuccess(`${data.name}'s transfer was recorded.`);
    } catch (requestError) {
      showError(requestError, 'Unable to record this transfer.');
    } finally { setSubmitting(false); }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setSavingSettings(true);
    setError('');
    setSuccess('');
    try {
      const payload = { name: settingsForm.name };
      if (settingsForm.currentPassword || settingsForm.newPassword) {
        payload.currentPassword = settingsForm.currentPassword;
        payload.newPassword = settingsForm.newPassword;
      }
      const { data } = await api.patch('/admission/profile', payload);
      setProfile(data);
      setSettingsForm((current) => ({
        ...current,
        name: data.name || '',
        currentPassword: '',
        newPassword: ''
      }));
      const updatedUser = { ...user, name: data.name, profilePic: data.profilePic ?? user.profilePic ?? '' };
      localStorage.setItem('userInfo', JSON.stringify(updatedUser));
      setUser(updatedUser);
      setSuccess('Profile settings saved.');
    } catch (requestError) {
      showError(requestError, 'Unable to save profile settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const saveProfilePicture = (profilePic) => {
    setProfile((current) => ({ ...current, profilePic }));
    const updatedUser = { ...user, profilePic };
    localStorage.setItem('userInfo', JSON.stringify(updatedUser));
    setUser(updatedUser);
  };

  const logout = () => setLogoutDialogOpen(true);

  const confirmLogout = () => {
    localStorage.removeItem('userInfo');
    setUser(null);
    navigate('/', { replace: true });
  };

  if (!user?.token || user.role !== 'admission_officer') return null;

  const pendingCount = records.filter((record) => record.admissionStatus === 'Pending').length;
  const approvedCount = records.filter((record) => record.admissionStatus === 'Approved').length;
  const unassignedCount = records.filter((record) => !record.class).length;
  const studentTable = (rows, includeActions = false) => (
    <div className={styles.tableWrap}>
      <table>
        <thead><tr><th>Admission no.</th><th>Student</th><th>Class</th><th>Academic year</th><th>Student phone</th><th>Place details</th><th>Guardian contact</th><th>Status</th>{includeActions && <><th>Decision</th><th>Action</th></>}</tr></thead>
        <tbody>{rows.map((record) => (
          <tr key={record._id}>
            <td><strong>{record.admissionNumber}</strong><small>{formatDate(record.createdAt)}</small></td>
            <td><strong>{record.name}</strong><small>{record.gender} · Born {formatDate(record.dateOfBirth)}</small></td>
            <td>{record.class || 'Unassigned'}</td>
            <td>{record.academicYear}</td>
            <td>{record.studentPhone || '—'}</td>
            <td>{[record.province, record.district, record.sector, record.cell, record.village].filter(Boolean).join(', ') || '—'}</td>
            <td>{record.parentGuardianName}<small>{record.parentGuardianPhone}</small></td>
            <td><span className={`${styles.status} ${styles[`status${record.admissionStatus}`]}`}>{record.admissionStatus}</span></td>
            {includeActions && <>
              <td><div className={styles.admissionDecisionActions}>
                {['Pending', 'Approved', 'Rejected'].map((admissionStatus) => <button key={admissionStatus} type="button" className={`${styles.admissionDecisionButton} ${styles[`decision${admissionStatus}`]}`} aria-label={`${admissionStatus} admission for ${record.name}`} aria-pressed={record.admissionStatus === admissionStatus} disabled={submitting || record.admissionStatus === admissionStatus} onClick={() => updateAdmissionStatus(record, admissionStatus)}>{admissionStatus}</button>)}
              </div></td>
              <td><button type="button" className={styles.textButton} onClick={() => setEditing({ ...record, dateOfBirth: record.dateOfBirth?.slice(0, 10), documents: record.documents || [] })}><FaUserEdit /> Edit</button></td>
            </>}
          </tr>
        ))}</tbody>
      </table>
      {!rows.length && <p className={styles.emptyState}>No admission records match your search.</p>}
    </div>
  );

  return (
    <div className={styles.layout}>
      <Sidebar userName={user.name || 'Admission Officer'} userTitle="Admission Officer" profilePic={user.profilePic || ''} menuItems={tabs.map((tab) => ({ ...tab, active: activeTab === tab.name }))} onNavigate={(name) => { setActiveTab(name); setError(''); setSuccess(''); }} onLogout={logout} />
      <main className={styles.main}>
        <header className={styles.header}>
          <div><span className={styles.eyebrow}>Student services</span><h1>{activeTab}</h1><p>Manage student admissions, records, class placements, and transfers.</p></div>
          <div className={styles.headerRight}><NotificationBell /><button type="button" className={styles.secondaryButton} onClick={() => setRefreshKey((current) => current + 1)} disabled={loading}><FaRedo /> Refresh</button><span className={styles.userChip}>{user.name || 'Admission Officer'}</span></div>
        </header>
        {error && <div className={styles.alertError} role="alert">{error}</div>}
        {success && <div className={styles.alertSuccess} role="status">{success}</div>}
        {loading ? <section className={styles.panel}><p className={styles.emptyState}>Loading admission records…</p></section> : (
          <>
            {activeTab === 'Dashboard' && (
              <>
                <section className={styles.welcome}><div><span>Admissions workspace</span><h2>Every student journey starts here.</h2><p>Register students, check their documents, and keep class placements up to date.</p></div><button type="button" className={styles.primaryButton} onClick={() => setActiveTab('Register Student')}><FaUserPlus /> Register student</button></section>
                <section className={styles.stats}>
                  <article><span>Total admission records</span><strong>{records.length}</strong><small>All academic years</small></article>
                  <article><span>Pending review</span><strong>{pendingCount}</strong><small>Applications awaiting a decision</small></article>
                  <article><span>Approved</span><strong>{approvedCount}</strong><small>Approved admissions</small></article>
                  <article><span>Need class assignment</span><strong>{unassignedCount}</strong><small>Students without a class</small></article>
                </section>
                <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Recent admissions</h2><p>Latest student records added to the system.</p></div><button type="button" className={styles.textButton} onClick={() => setActiveTab('Student Records')}>View records</button></div>{studentTable(records.slice(0, 6))}</section>
              </>
            )}
            {activeTab === 'Register Student' && <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Register a new student</h2><p>A unique admission number is generated when the record is saved.</p></div></div><AdmissionRecordForm value={form} onChange={setForm} classes={classes} onSubmit={registerStudent} submitLabel="Register student" submitting={submitting} /></section>}
            {activeTab === 'Current Students' && (
              <section className={styles.panel}>
                <div className={styles.panelHeading}><div><h2>Current students</h2><p>Students with active accounts in the school system.</p></div></div>
                <div className={styles.filters}><input aria-label="Search current students" placeholder="Search name, student ID, email, class…" value={search} onChange={(event) => setSearch(event.target.value)} /><span>{filteredCurrentStudents.length} students</span></div>
                {currentStudentsError && <div className={styles.alertError} role="alert">{currentStudentsError}</div>}
                {currentStudentsLoading ? <p className={styles.emptyState}>Loading current students…</p> : (
                  <div className={styles.tableWrap}>
                    <table>
                      <thead><tr><th>Student ID</th><th>Student</th><th>Class</th><th>Stream</th><th>Email</th><th>Registered</th></tr></thead>
                      <tbody>{filteredCurrentStudents.map((student) => (
                        <tr key={student._id}>
                          <td><strong>{student.studentId}</strong></td>
                          <td>{student.name}</td>
                          <td>{student.class || 'Unassigned'}</td>
                          <td>{student.stream || '—'}</td>
                          <td>{student.email}</td>
                          <td>{formatDate(student.registeredAt)}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                    {!filteredCurrentStudents.length && !currentStudentsError && <p className={styles.emptyState}>{search ? 'No current students match your search.' : 'No current students are registered in the system.'}</p>}
                  </div>
                )}
              </section>
            )}
            {activeTab === 'Student Records' && (
              <section className={styles.panel}>
                <div className={styles.panelHeading}><div><h2>Student records</h2><p>Review and update student details, documents, and admission decisions.</p></div></div>
                <div className={styles.filters}><input aria-label="Search student records" placeholder="Search name, admission number, guardian…" value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="Filter by admission status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All</option><option>Pending</option><option>Approved</option><option>Rejected</option></select></div>
                {studentTable(filteredRecords, true)}
              </section>
            )}
            {activeTab === 'Class Assignment' && (
              <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Class assignment</h2><p>Place each student in a class for their selected academic year.</p></div></div>
                {!classes.length && <div className={styles.alertError} role="alert">No school classes are available. Ask the headmaster to create classes first.</div>}
                <div className={styles.tableWrap}><table><thead><tr><th>Admission no.</th><th>Student</th><th>Academic year</th><th>Class</th><th /></tr></thead><tbody>
                  {records.map((record) => <tr key={record._id}><td><strong>{record.admissionNumber}</strong></td><td>{record.name}</td><td>{record.academicYear}</td><td><select aria-label={`Class for ${record.name}`} value={classDrafts[record._id] ?? record.class} onChange={(event) => setClassDrafts((current) => ({ ...current, [record._id]: event.target.value }))}><option value="">Unassigned</option>{classes.map((className) => <option key={className}>{className}</option>)}</select></td><td><button type="button" className={styles.smallButton} disabled={submitting || !(classDrafts[record._id] ?? record.class)} onClick={() => patchRecord(record._id, { class: classDrafts[record._id] ?? record.class }, (updated) => `${updated.name} assigned to ${updated.class}.`)}>Save</button></td></tr>)}
                </tbody></table>{!records.length && <p className={styles.emptyState}>No student records are available.</p>}</div>
              </section>
            )}
            {activeTab === 'Transfers' && (
              <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Record a student transfer</h2><p>Keep inbound and outbound transfer history with the student record.</p></div></div>
                <form className={styles.form} onSubmit={recordTransfer}><div className={styles.formGrid}>
                  <label>Student<select required value={transfer.admissionId} onChange={(event) => setTransfer((current) => ({ ...current, admissionId: event.target.value }))}><option value="">Select a student</option>{records.map((record) => <option key={record._id} value={record._id}>{record.admissionNumber} · {record.name}</option>)}</select></label>
                  <label>Transfer direction<select value={transfer.direction} onChange={(event) => setTransfer((current) => ({ ...current, direction: event.target.value }))}><option>Inbound</option><option>Outbound</option></select></label>
                  <label>School name<input required maxLength="160" value={transfer.schoolName} onChange={(event) => setTransfer((current) => ({ ...current, schoolName: event.target.value }))} /></label>
                  <label>Transfer date<input required type="date" max={new Date().toISOString().slice(0, 10)} value={transfer.transferDate} onChange={(event) => setTransfer((current) => ({ ...current, transferDate: event.target.value }))} /></label>
                  <label className={styles.fullWidth}>Notes<textarea rows="3" maxLength="1000" value={transfer.details} onChange={(event) => setTransfer((current) => ({ ...current, details: event.target.value }))} /></label>
                </div><div className={styles.formActions}><button type="submit" className={styles.primaryButton} disabled={submitting || !records.length}>{submitting ? 'Saving…' : 'Save transfer'}</button></div></form>
                <div className={styles.transferList}><h3>Transfer history</h3>{records.flatMap((record) => (record.transfers || []).map((item) => ({ ...item, studentName: record.name, admissionNumber: record.admissionNumber }))).length ? records.flatMap((record) => (record.transfers || []).map((item, index) => <article key={`${record._id}-${index}`}><strong>{record.name} · {item.direction}</strong><span>{record.admissionNumber} · {item.schoolName} · {formatDate(item.transferDate)}</span>{item.details && <p>{item.details}</p>}</article>)) : <p className={styles.emptyState}>No student transfers have been recorded.</p>}</div>
              </section>
            )}
            {activeTab === 'Admission Reports' && (
              <section className={styles.panel}><div className={styles.panelHeading}><div><h2>Admission report</h2><p>Filter admissions by status and export the current list as CSV.</p></div><button type="button" className={styles.primaryButton} onClick={() => exportCsv(filteredRecords)}><FaFileAlt /> Export CSV</button></div>
                <div className={styles.filters}><input aria-label="Search admission report" placeholder="Search name, admission number, guardian…" value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="Filter admission report by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All</option><option>Pending</option><option>Approved</option><option>Rejected</option></select><span>{filteredRecords.length} of {records.length} records</span></div>
                {studentTable(filteredRecords)}
              </section>
            )}
            {activeTab === 'Profile & Preferences' && (
              <div className={styles.settingsGrid}>
                <section className={styles.panel}>
                  <div className={styles.panelHeading}><div><h2>Profile information</h2><p>Update your personal account details.</p></div></div>
                  <ProfilePictureEditor
                    value={profile?.profilePic || user.profilePic || ''}
                    name={profile?.name || user.name}
                    onSaved={saveProfilePicture}
                  />
                  <form className={styles.profileForm} onSubmit={saveProfile}>
                    <label>Display name
                      <input required maxLength="120" value={settingsForm.name} onChange={(event) => setSettingsForm((current) => ({ ...current, name: event.target.value }))} />
                    </label>
                    <label>Email address
                      <input type="email" value={profile?.email || user.email || ''} readOnly disabled />
                    </label>
                    <h3><FaLock /> Change password</h3>
                    <label>Current password
                      <input type="password" autoComplete="current-password" value={settingsForm.currentPassword} onChange={(event) => setSettingsForm((current) => ({ ...current, currentPassword: event.target.value }))} placeholder="Required only when changing password" />
                    </label>
                    <label>New password
                      <input type="password" minLength="8" maxLength="72" autoComplete="new-password" value={settingsForm.newPassword} onChange={(event) => setSettingsForm((current) => ({ ...current, newPassword: event.target.value }))} placeholder="8 to 72 characters" />
                    </label>
                    <button type="submit" className={styles.primaryButton} disabled={savingSettings}>{savingSettings ? 'Saving…' : 'Save changes'}</button>
                  </form>
                </section>
                <section className={styles.panel}>
                  <div className={styles.panelHeading}><div><h2>Preferences</h2><p>Choose how the system appearance is displayed.</p></div></div>
                  <ThemeSwitcher />
                  <div className={styles.accountFacts}>
                    <div><span>Role</span><strong>Admission Officer</strong></div>
                    <div><span>Email</span><strong>{profile?.email || user.email || '—'}</strong></div>
                    <div><span>Profile picture</span><strong>{profile?.profilePic || user.profilePic ? 'Uploaded' : 'Initials fallback'}</strong></div>
                  </div>
                  <p className={styles.settingsNote}>Your email and role are managed by school administration. Password changes require your current password.</p>
                </section>
              </div>
            )}
          </>
        )}
      </main>
      {logoutDialogOpen && <div className={styles.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) setLogoutDialogOpen(false); }}><section className={styles.logoutDialog} role="dialog" aria-modal="true" aria-labelledby="logout-title" onKeyDown={(event) => { if (event.key === 'Escape') setLogoutDialogOpen(false); }}><h2 id="logout-title">Log out of your account?</h2><p>Are you sure you want to log out?</p><div className={styles.logoutActions}><button type="button" className={styles.secondaryButton} autoFocus onClick={() => setLogoutDialogOpen(false)}>Cancel</button><button type="button" className={styles.primaryButton} onClick={confirmLogout}>Log out</button></div></section></div>}
      {editing && <div className={styles.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setEditing(null); }}><section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="edit-title"><div className={styles.panelHeading}><div><h2 id="edit-title">Update student record</h2><p>{editing.admissionNumber}</p></div><button type="button" className={styles.closeButton} aria-label="Close" onClick={() => setEditing(null)}>×</button></div><AdmissionRecordForm value={editing} onChange={setEditing} classes={classes} onSubmit={saveRecord} submitLabel="Save changes" submitting={submitting} onCancel={() => setEditing(null)} editMode /></section></div>}
    </div>
  );
};

export default AdmissionDashboard;
