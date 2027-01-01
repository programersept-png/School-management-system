import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import ProfilePictureEditor from '../components/ProfilePictureEditor';
import api from '../services/api';
import AttendanceSessionPicker from '../components/AttendanceSessionPicker';
import PortalMessages from '../components/PortalMessages';
import ParentSmsComposer from '../components/ParentSmsComposer';
import NotificationBell from '../components/NotificationBell';
import styles from './DeanDisciplineDashboard.module.css';
import {
  FaUsers, FaShieldAlt, FaExclamationTriangle, FaChartBar,
  FaFileAlt, FaEnvelope, FaCog, FaPlus, FaBolt,
  FaInfoCircle, FaClipboardList, FaCheck, FaCheckCircle, FaDownload,
  FaGraduationCap, FaUndo, FaHistory, FaCalendarCheck, FaChevronRight,
  FaBalanceScale, FaSearch, FaTrashAlt, FaChevronDown, FaChevronUp, FaSpinner, FaMobileAlt
} from 'react-icons/fa';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';

const sections = [
  { name: 'Dashboard', icon: <FaShieldAlt /> },
  { name: 'Student Directory', icon: <FaUsers /> },
  { name: 'Discipline Records', icon: <FaClipboardList /> },
  { name: 'Behaviour Marks', icon: <FaBalanceScale /> },
  { name: 'Take Attendance', icon: <FaCalendarCheck /> },
  { name: 'Behaviour Reports', icon: <FaFileAlt /> },
  { name: 'Students at Risk', icon: <FaExclamationTriangle /> },
  { name: 'Incidents Report', icon: <FaFileAlt /> },
  { name: 'Messages', icon: <FaEnvelope /> },
  { name: 'Parent SMS', icon: <FaMobileAlt /> },
  { name: 'Settings', icon: <FaCog /> },
  { name: 'Help & Support', icon: <FaInfoCircle /> }
];
const INCIDENT_CATEGORIES = ['Bullying', 'Disrespect', 'Fighting', 'Lateness', 'Truancy', 'Uniform', 'Theft', 'Property damage', 'Other'];
const CASE_STATUSES = ['Reported', 'Under Review', 'Resolved'];
const WARNING_LEVELS = ['None', 'Verbal', 'Written', 'Final'];

const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('userInfo') || 'null');
  } catch {
    localStorage.removeItem('userInfo');
    return null;
  }
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

const downloadCsv = (fileName, rows) => {
  const csv = rows.map((row) => row.map((cell) => {
    const value = String(cell ?? '');
    const safeValue = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safeValue.replace(/"/g, '""')}"`;
  }).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

const DeanDisciplineDashboard = () => {
  const navigate = useNavigate();
  const [userInfo, setUserInfo] = useState(readStoredUser);
  const [activeSection, setActiveSection] = useState('Dashboard');
  const [overview, setOverview] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [atRiskStudents, setAtRiskStudents] = useState([]);
  const [behaviourReport, setBehaviourReport] = useState(null);
  const [messages, setMessages] = useState([]);
  const [profile, setProfile] = useState(null);
  const [students, setStudents] = useState([]);
  const [studentDirectory, setStudentDirectory] = useState([]);
  const [studentDirectorySearch, setStudentDirectorySearch] = useState('');
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [deductionClasses, setDeductionClasses] = useState([]);
  const [deductionAssessments, setDeductionAssessments] = useState([]);
  const [deductionRoster, setDeductionRoster] = useState(null);
  const [deductionHistory, setDeductionHistory] = useState([]);
  const [deductionClass, setDeductionClass] = useState('');
  const [deductionAssessmentId, setDeductionAssessmentId] = useState('');
  const [deductionPoints, setDeductionPoints] = useState('');
  const [deductionReason, setDeductionReason] = useState('');
  const [selectedDeductionStudents, setSelectedDeductionStudents] = useState([]);
  const [deductionAssessmentsLoading, setDeductionAssessmentsLoading] = useState(false);
  const [deductionRosterLoading, setDeductionRosterLoading] = useState(false);
  const [deductionSubmitting, setDeductionSubmitting] = useState(false);
  const [reversingDeductionId, setReversingDeductionId] = useState('');
  const [deductionHistoryOpen, setDeductionHistoryOpen] = useState(false);
  const [deductionFeedback, setDeductionFeedback] = useState('');
  const [restoredStudentId, setRestoredStudentId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [parentSmsRequest, setParentSmsRequest] = useState(null);
  const [parentSmsPrompt, setParentSmsPrompt] = useState(null);
  const [incidentDialogOpen, setIncidentDialogOpen] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [incidentSearch, setIncidentSearch] = useState('');
  const [incidentSeverity, setIncidentSeverity] = useState('all');
  const [actionDrafts, setActionDrafts] = useState({});
  const [caseDrafts, setCaseDrafts] = useState({});
  const [incidentForm, setIncidentForm] = useState({
    studentId: '',
    issue: '',
    category: 'Other',
    severity: 'Minor',
    actionTaken: '',
    caseStatus: 'Reported',
    warningLevel: 'None',
    investigationNotes: ''
  });
  const [settingsForm, setSettingsForm] = useState({ name: '', currentPassword: '', newPassword: '' });
  const [savingSettings, setSavingSettings] = useState(false);

  const token = userInfo?.token;
  const role = userInfo?.role;

  const openPendingParentSms = useCallback((request) => {
    setParentSmsRequest({ ...request, requestKey: Date.now() + '-' + Math.random() });
    setParentSmsPrompt(null);
    setActiveSection('Parent SMS');
  }, []);

  const clearParentSmsRequest = useCallback(() => setParentSmsRequest(null), []);

  const handleRoleMismatch = useCallback((requestError) => {
    const message = requestError.response?.data?.message || '';
    if (requestError.response?.status !== 403 || !/^Role \(.+\) is not allowed to access this resource$/.test(message)) {
      return false;
    }
    localStorage.removeItem('userInfo');
    setUserInfo(null);
    navigate('/', { replace: true });
    return true;
  }, [navigate]);

  useEffect(() => {
    if (!token || role !== 'dean_of_discipline') navigate('/', { replace: true });
  }, [navigate, role, token]);

  useEffect(() => {
    if (!sections.some((section) => section.name === activeSection)) setActiveSection('Dashboard');
  }, [activeSection]);

  useEffect(() => {
    if (!token || role !== 'dean_of_discipline') return undefined;
    let active = true;
    Promise.all([
      api.get('/dean-discipline/profile'),
      api.get('/messages/workspace')
    ]).then(([profileResponse, workspaceResponse]) => {
      if (!active) return;
      setProfile(profileResponse.data);
      setMessages(Array.isArray(workspaceResponse.data.messages) ? workspaceResponse.data.messages : []);
    }).catch((requestError) => {
      if (handleRoleMismatch(requestError)) return;
      if (active) setError(requestError.response?.data?.message || 'Unable to load account and message updates.');
    });
    return () => { active = false; };
  }, [handleRoleMismatch, role, token]);

  useEffect(() => {
    if (!token || role !== 'dean_of_discipline') return undefined;
    let active = true;
    setLoading(true);
    setError('');
    let request;

    switch (activeSection) {
      case 'Dashboard':
        request = api.get('/dean-discipline/overview').then(({ data }) => {
          if (active) setOverview(data);
        });
        break;
      case 'Discipline Records':
      case 'Incidents Report':
        request = api.get('/dean-discipline/incidents').then(({ data }) => {
          if (active) setIncidents(data);
        });
        break;
      case 'Mark Deductions':
        request = Promise.all([
          api.get('/dean-discipline/mark-deductions/options'),
          api.get('/dean-discipline/mark-deductions/history')
        ]).then(([optionsResponse, historyResponse]) => {
          if (active) {
            setDeductionClasses(optionsResponse.data.classes);
            setDeductionHistory(historyResponse.data);
          }
        });
        break;
      case 'Take Attendance':
        request = Promise.resolve();
        break;
      case 'Behaviour Reports':
        request = api.get('/dean-discipline/behaviour-report').then(({ data }) => {
          if (active) setBehaviourReport(data);
        });
        break;
      case 'Students at Risk':
        request = api.get('/dean-discipline/at-risk').then(({ data }) => {
          if (active) setAtRiskStudents(data);
        });
        break;
      case 'Student Directory':
        request = api.get('/student-directory/records').then(({ data }) => {
          if (active) setStudentDirectory(Array.isArray(data) ? data : []);
        });
        break;
      case 'Messages':
      case 'Parent SMS':
        request = Promise.resolve();
        break;
      case 'Settings':
        request = api.get('/dean-discipline/profile').then(({ data }) => {
          if (active) {
            setProfile(data);
            setSettingsForm((current) => ({ ...current, name: data.name || '' }));
          }
        });
        break;
      case 'Help & Support':
      default:
        request = Promise.resolve();
    }

    request.catch((requestError) => {
      if (handleRoleMismatch(requestError)) return;
      if (active) setError(requestError.response?.data?.message || `Unable to load ${activeSection.toLowerCase()}.`);
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [activeSection, handleRoleMismatch, refreshKey, role, token]);

  useEffect(() => {
    if (activeSection !== 'Mark Deductions' || !deductionClass) {
      setDeductionAssessments([]);
      return undefined;
    }
    let active = true;
    setDeductionAssessmentsLoading(true);
    api.get('/dean-discipline/mark-deductions/assessments', { params: { className: deductionClass } })
      .then(({ data }) => {
        if (active) setDeductionAssessments(data);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load class assessments.');
      })
      .finally(() => {
        if (active) setDeductionAssessmentsLoading(false);
      });
    return () => { active = false; };
  }, [activeSection, deductionClass, refreshKey]);

  const unreadMessages = messages.filter((message) => message.direction === 'inbox' && !message.isRead).length;
  const schoolNow = new Date();
  const schoolDate = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kigali', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
  }).format(schoolNow);
  const schoolTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kigali', hour: '2-digit', minute: '2-digit'
  }).format(schoolNow);
  const menuItems = useMemo(() => sections.map((section) => ({
    ...section,
    active: section.name === activeSection,
    badge: section.name === 'Messages' && unreadMessages ? unreadMessages : undefined
  })), [activeSection, unreadMessages]);

  const filteredIncidents = useMemo(() => incidents.filter((incident) => {
    const matchesSearch = `${incident.student?.name || ''} ${incident.student?.class || ''} ${incident.category || ''} ${incident.caseStatus || ''} ${incident.issue || ''}`
      .toLowerCase().includes(incidentSearch.trim().toLowerCase());
    return matchesSearch && (incidentSeverity === 'all' || incident.severity === incidentSeverity);
  }), [incidentSearch, incidentSeverity, incidents]);

  const logout = () => setLogoutDialogOpen(true);
  const confirmLogout = () => {
    localStorage.removeItem('userInfo');
    navigate('/', { replace: true });
  };
  const changeSection = (section) => {
    setActiveSection(section);
    setError('');
    setNotice('');
    setDeductionFeedback('');
  };

  const openIncidentDialog = async () => {
    setError('');
    setIncidentDialogOpen(true);
    if (students.length) return;
    setStudentsLoading(true);
    try {
      const { data } = await api.get('/dean-discipline/students');
      setStudents(data);
      setIncidentForm((current) => ({ ...current, studentId: current.studentId || data[0]?._id || '' }));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load students.');
    } finally {
      setStudentsLoading(false);
    }
  };

  const submitIncident = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.post('/dean-discipline/incident', incidentForm);
      setIncidentDialogOpen(false);
      setIncidentForm({ studentId: '', issue: '', category: 'Other', severity: 'Minor', actionTaken: '', caseStatus: 'Reported', warningLevel: 'None', investigationNotes: '' });
      setNotice('Incident recorded.');
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to record the incident.');
    }
  };

  const saveAction = async (incident) => {
    const actionTaken = actionDrafts[incident._id] ?? incident.actionTaken ?? '';
    const draft = caseDrafts[incident._id] || {};
    const caseStatus = draft.caseStatus ?? incident.caseStatus ?? 'Reported';
    if (caseStatus === 'Resolved' && !actionTaken.trim()) {
      setError('Enter an action before resolving the case.');
      return;
    }
    setError('');
    try {
      await api.patch(`/dean-discipline/incidents/${incident._id}/action`, {
        actionTaken,
        caseStatus,
        warningLevel: draft.warningLevel ?? incident.warningLevel ?? 'None',
        investigationNotes: draft.investigationNotes ?? incident.investigationNotes ?? ''
      });
      setActionDrafts((current) => { const next = { ...current }; delete next[incident._id]; return next; });
      setCaseDrafts((current) => { const next = { ...current }; delete next[incident._id]; return next; });
      setNotice('Disciplinary case updated.');
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update the incident.');
    }
  };

  const refreshDeductionHistory = async () => {
    const { data } = await api.get('/dean-discipline/mark-deductions/history');
    setDeductionHistory(data);
  };

  const loadDeductionRoster = async ({ preserveFeedback = false } = {}) => {
    if (!deductionClass || !deductionAssessmentId) return;
    setError('');
    if (!preserveFeedback) setDeductionFeedback('');
    setDeductionRosterLoading(true);
    try {
      const { data } = await api.get('/dean-discipline/mark-deductions/roster', {
        params: { className: deductionClass, assessmentId: deductionAssessmentId }
      });
      setDeductionRoster(data);
      setSelectedDeductionStudents([]);
      setDeductionPoints('');
      setDeductionReason('');
      setRestoredStudentId('');
      if (!preserveFeedback) setDeductionFeedback(`${data.students.length} student(s) loaded.`);
    } catch (requestError) {
      setDeductionRoster(null);
      setError(requestError.response?.data?.message || 'Unable to load the assessment roster.');
    } finally {
      setDeductionRosterLoading(false);
    }
  };

  const changeDeductionClass = (className) => {
    setDeductionClass(className);
    setDeductionAssessmentId('');
    setDeductionRoster(null);
    setSelectedDeductionStudents([]);
    setDeductionPoints('');
    setDeductionReason('');
    setDeductionFeedback('');
    setRestoredStudentId('');
    setError('');
  };

  const changeDeductionAssessment = (assessmentId) => {
    setDeductionAssessmentId(assessmentId);
    setDeductionRoster(null);
    setSelectedDeductionStudents([]);
    setDeductionPoints('');
    setDeductionReason('');
    setDeductionFeedback('');
    setRestoredStudentId('');
    setError('');
  };

  const toggleDeductionStudent = (studentId) => {
    setSelectedDeductionStudents((current) => current.includes(studentId)
      ? current.filter((id) => id !== studentId)
      : [...current, studentId]);
  };

  const submitDeduction = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    const points = Number(deductionPoints);
    const selectedStudents = (deductionRoster?.students || []).filter((student) => selectedDeductionStudents.includes(student._id));
    if (!deductionAssessmentId || !selectedStudents.length || !Number.isFinite(points) || points <= 0 || !deductionReason.trim()) {
      setError('Select an assessment, at least one student, a positive deduction, and a reason.');
      return;
    }
    const available = Math.min(...selectedStudents.map((student) => Math.min(
      student.mark?.availableDeduction ?? 0,
      student.conduct?.marks ?? 0
    )));
    if (points > available) {
      setError(`The deduction cannot exceed ${available} mark(s) available for the selected students.`);
      return;
    }
    setDeductionSubmitting(true);
    try {
      const { data } = await api.post('/dean-discipline/mark-deductions', {
        assessmentId: deductionAssessmentId,
        reason: deductionReason.trim(),
        records: selectedStudents.map((student) => ({ studentId: student._id, points }))
      });
      const queuedDrafts = Array.isArray(data.parentSmsDrafts) ? data.parentSmsDrafts : [];
      setNotice(data.parentSmsDraftError
        ? data.message + ' Parent SMS drafts could not be saved; prepare them from the Parent SMS tab.'
        : data.message);
      setParentSmsPrompt(queuedDrafts.length ? {
        className: deductionClass,
        draftIds: queuedDrafts.map((draft) => String(draft._id)),
        count: queuedDrafts.length
      } : null);
      setDeductionFeedback('Deductions applied successfully.');
      await Promise.allSettled([
        loadDeductionRoster({ preserveFeedback: true }),
        refreshDeductionHistory()
      ]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to apply the mark deduction.');
    } finally {
      setDeductionSubmitting(false);
    }
  };

  const reverseDeduction = async (deduction, studentId = '') => {
    if (!window.confirm(`Restore ${deduction.points} mark(s) for ${deduction.student?.name || 'this student'}?`)) return;
    setError('');
    setNotice('');
    setReversingDeductionId(deduction._id);
    try {
      const { data } = await api.delete(`/dean-discipline/mark-deductions/${deduction._id}`);
      setNotice(data.message);
      setDeductionFeedback('Deduction restored successfully.');
      await Promise.allSettled([
        loadDeductionRoster({ preserveFeedback: true }),
        refreshDeductionHistory()
      ]);
      if (studentId) setRestoredStudentId(studentId);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to reverse the deduction.');
    } finally {
      setReversingDeductionId('');
    }
  };

  const exportIncidents = () => downloadCsv('discipline-incidents.csv', [
    ['Date', 'Student', 'Student ID', 'Class', 'Category', 'Issue', 'Severity', 'Status', 'Warning', 'Investigation notes', 'Action Taken'],
    ...filteredIncidents.map((incident) => [
      formatDate(incident.date),
      incident.student?.name || '—',
      incident.student?.studentId || '—',
      incident.student?.class || '—',
      incident.category || 'Other',
      incident.issue,
      incident.severity,
      incident.caseStatus || 'Reported',
      incident.warningLevel || 'None',
      incident.investigationNotes || '',
      incident.actionTaken || 'Pending'
    ])
  ]);

  const saveProfilePicture = (profilePic) => {
    setProfile((current) => ({ ...current, profilePic }));
    const updatedUser = { ...userInfo, profilePic };
    setUserInfo(updatedUser);
    localStorage.setItem('userInfo', JSON.stringify(updatedUser));
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setSavingSettings(true);
    const payload = { name: settingsForm.name };
    if (settingsForm.currentPassword || settingsForm.newPassword) {
      payload.currentPassword = settingsForm.currentPassword;
      payload.newPassword = settingsForm.newPassword;
    }
    try {
      const { data } = await api.patch('/dean-discipline/profile', payload);
      setProfile(data);
      const updatedUser = { ...userInfo, name: data.name };
      setUserInfo(updatedUser);
      localStorage.setItem('userInfo', JSON.stringify(updatedUser));
      setSettingsForm((current) => ({ ...current, name: data.name, currentPassword: '', newPassword: '' }));
      setNotice('Settings saved.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const dashboardSection = () => {
    const recentIncidents = overview?.recentIncidents || [];
    const deanName = profile?.name || userInfo.name || 'Dean of Discipline';
    const pieData = [
      { name: 'Good Behaviour', value: overview?.goodBehaviourCount ?? 0, color: '#10b981' },
      { name: 'At Risk', value: overview?.atRiskCount ?? 0, color: '#ef4444' }
    ];
    return (
      <>
        <section className={styles.dashboardWelcome} aria-label="Discipline overview">
          <div>
            <span className={styles.dashboardEyebrow}>Discipline command centre</span>
            <h2>Welcome back, {deanName}.</h2>
            <p>A live view of student wellbeing, behaviour, and school activity.</p>
          </div>
          <div className={styles.dashboardFreshness}>
            <span className={styles.dashboardFreshnessDot} />
            <div><strong>Current school records</strong><small>Student conduct and incident overview</small></div>
          </div>
        </section>

        <div className={styles.dashboardStatsGrid}>
          <DashboardMetric icon={<FaUsers />} title="Total students" value={overview?.totalStudents ?? 0} detail="School population" tone="blue" />
          <DashboardMetric icon={<FaShieldAlt />} title="Good behaviour" value={`${overview?.goodBehaviourRate ?? 0}%`} detail="Current student status" tone="green" />
          <DashboardMetric icon={<FaExclamationTriangle />} title="Disciplinary cases" value={overview?.totalIncidents ?? 0} detail="Recorded incidents" tone="orange" />
          <DashboardMetric icon={<FaUsers />} title="Students at risk" value={overview?.atRiskCount ?? 0} detail="Needs attention" tone="purple" />
        </div>
        <div className={styles.gridRow1}>
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaChartBar />} title="Behaviour overview" />
            <div className={styles.donutWrap}>
              <div className={styles.donutChart}>
                <ResponsiveContainer>
                  <PieChart><Pie data={pieData} innerRadius={55} outerRadius={80} dataKey="value" stroke="none">{pieData.map((item) => <Cell key={item.name} fill={item.color} />)}</Pie></PieChart>
                </ResponsiveContainer>
                <div className={styles.donutTextCenter}><h2>{overview?.goodBehaviourRate ?? 0}%</h2><p>Good Behaviour</p></div>
              </div>
              <div className={styles.chartLegend}>{pieData.map((item) => <div key={item.name} className={styles.legendItem}><span><i className={styles.legendDot} style={{ background: item.color }} />{item.name}</span><strong>{item.value}</strong></div>)}</div>
            </div>
            <p className={styles.chartSummary}>{overview?.minorIncidents ?? 0} minor · {overview?.seriousIncidents ?? 0} serious incidents</p>
          </article>
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaExclamationTriangle />} title="Recent incidents" action={<button type="button" className={styles.linkButton} onClick={() => changeSection('Incidents Report')}>View report →</button>} />
            <RecentIncidentsTable incidents={recentIncidents.slice(0, 5)} />
          </article>
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaBolt />} title="Quick actions" />
            <div className={styles.actionGrid}>
              <button type="button" className={`${styles.actionBtn} ${styles.btnBlue}`} onClick={openIncidentDialog}><FaPlus /> Add incident</button>
              <button type="button" className={`${styles.actionBtn} ${styles.btnGreen}`} onClick={() => changeSection('Take Attendance')}><FaCalendarCheck /> Take attendance</button>
              <button type="button" className={`${styles.actionBtn} ${styles.btnGreen}`} onClick={() => changeSection('Discipline Records')}><FaClipboardList /> Manage records</button>
              <button type="button" className={`${styles.actionBtn} ${styles.btnPurple}`} onClick={() => changeSection('Students at Risk')}><FaUsers /> At-risk students</button>
              <button type="button" className={`${styles.actionBtn} ${styles.btnOrange}`} onClick={() => changeSection('Behaviour Reports')}><FaFileAlt /> Behaviour report</button>
            </div>
          </article>
        </div>
      </>
    );
  };

  const renderSection = () => {
    switch (activeSection) {
      case 'Dashboard':
        return dashboardSection();
      case 'Discipline Records':
        return (
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaClipboardList />} title="Discipline records" action={<button type="button" className={styles.primaryButton} onClick={openIncidentDialog}><FaPlus /> Add incident</button>} />
            <p className={styles.sectionDescription}>Review and update incident records. Records are shown newest first.</p>
            <IncidentsTable
              incidents={incidents}
              editable
              actionDrafts={actionDrafts}
              onActionChange={(id, value) => setActionDrafts((current) => ({ ...current, [id]: value }))}
              caseDrafts={caseDrafts}
              onCaseChange={(id, field, value) => setCaseDrafts((current) => ({ ...current, [id]: { ...(current[id] || {}), [field]: value } }))}
              onSaveAction={saveAction}
            />
          </article>
        );
      case 'Mark Deductions': {
        const rosterStudents = deductionRoster?.students || [];
        const eligibleStudents = rosterStudents.filter((student) => student.mark && student.conduct);
        const selectedStudents = eligibleStudents.filter((student) => selectedDeductionStudents.includes(student._id));
        const availableAssessmentDeduction = selectedStudents.length
          ? Math.min(...selectedStudents.map((student) => student.mark.availableDeduction))
          : 0;
        const availableConductDeduction = selectedStudents.length
          ? Math.min(...selectedStudents.map((student) => student.conduct.marks))
          : 0;
        const availableDeduction = Math.min(availableAssessmentDeduction, availableConductDeduction);
        const allEligibleSelected = eligibleStudents.length > 0 && eligibleStudents.every((student) => selectedDeductionStudents.includes(student._id));
        const assessmentModule = deductionRoster?.assessment?.module || '';
        const canSubmit = selectedStudents.length > 0
          && Number.isFinite(Number(deductionPoints))
          && Number(deductionPoints) > 0
          && Number(deductionPoints) <= availableDeduction
          && Boolean(deductionReason.trim())
          && !deductionSubmitting;
        return (
          <>
            <article className={`${styles.whiteCard} ${styles.deductionCard}`}>
              <div className={styles.deductionCardHeader}>
                <span className={styles.deductionTitleIcon}><FaGraduationCap /></span>
                <div className={styles.deductionCardHeading}>
                  <h2>Manage {assessmentModule || 'Assessment'} Marks</h2>
                  <p>Select a class and assessment{assessmentModule ? ` (${assessmentModule})` : ''}, then apply deductions to both the assessment and conduct scores for that term.</p>
                </div>
                {deductionFeedback && <span className={styles.deductionFeedback} role="status"><FaCheckCircle />{deductionFeedback}</span>}
              </div>
              <div className={styles.deductionFilters}>
                <label>Class<select value={deductionClass} onChange={(event) => changeDeductionClass(event.target.value)}><option value="">Select class</option>{deductionClasses.map((className) => <option key={className} value={className}>{className}</option>)}</select></label>
                <label>Assessment<select value={deductionAssessmentId} onChange={(event) => changeDeductionAssessment(event.target.value)} disabled={!deductionClass || deductionAssessmentsLoading}><option value="">{deductionAssessmentsLoading ? 'Loading assessments…' : 'Select assessment'}</option>{deductionAssessments.map((assessment) => <option key={assessment._id} value={assessment._id}>{assessment.module} · {assessment.testName} · {assessment.term} ({assessment.recordedMarks} marks)</option>)}</select></label>
                <button type="button" className={`${styles.primaryButton} ${styles.loadStudentsButton}`} onClick={() => loadDeductionRoster()} disabled={!deductionClass || !deductionAssessmentId || deductionRosterLoading}>{deductionRosterLoading ? <FaSpinner className={styles.spin} /> : <FaSearch />}{deductionRosterLoading ? 'Loading…' : 'Load Students'}</button>
              </div>
              {deductionClass && !deductionAssessmentsLoading && !deductionAssessments.length && <EmptyState>No assessments are available for this class.</EmptyState>}
              {!deductionRoster && !deductionRosterLoading && deductionClass && deductionAssessmentId && (
                <div className={styles.deductionPlaceholder}><FaUsers /><strong>Ready to load students</strong><span>Choose Load Students to view recorded marks and existing deductions.</span></div>
              )}
              {deductionRoster && !deductionRosterLoading && (
                <form className={styles.deductionForm} onSubmit={submitDeduction}>
                  <div className={styles.deductionSelectionNote} role="status"><FaInfoCircle /><span>Select all applies only to eligible students. {eligibleStudents.length} of {rosterStudents.length} students have both a saved assessment mark and a conduct score for this term. Students without both records cannot receive this deduction yet.</span></div>
                  <div className={styles.tableWrap}><table className={`${styles.table} ${styles.deductionTable}`}>
                    <thead><tr>
                      <th><input type="checkbox" aria-label={`Select all eligible students (${eligibleStudents.length} of ${rosterStudents.length})`} title={`Select all eligible students (${eligibleStudents.length} of ${rosterStudents.length})`} checked={allEligibleSelected} disabled={!eligibleStudents.length} onChange={() => setSelectedDeductionStudents(allEligibleSelected ? [] : eligibleStudents.map((student) => student._id))} /></th>
                      <th>Student</th><th>{assessmentModule || 'Assessment'} Mark</th><th>Conduct score</th><th>Deducted Marks</th><th>Final Mark</th><th>Reason</th><th>Action</th>
                    </tr></thead>
                    <tbody>{rosterStudents.map((student) => {
                      const mark = student.mark;
                      const deductions = mark?.deductions || [];
                      const latestDeduction = deductions[deductions.length - 1];
                      const isSelected = selectedDeductionStudents.includes(student._id);
                      return (
                        <tr key={student._id} className={isSelected ? styles.selectedDeductionRow : ''}>
                          <td><input type="checkbox" aria-label={`Select ${student.name}`} checked={isSelected} onChange={() => toggleDeductionStudent(student._id)} disabled={!mark || !student.conduct || mark.availableDeduction <= 0 || student.conduct.marks <= 0} /></td>
                          <td><strong>{student.name}</strong><small>{student.studentId || 'No student ID'}</small></td>
                          <td>{mark ? `${mark.originalMarks} / ${mark.totalMarks}` : 'No mark'}</td>
                          <td>{student.conduct ? `${student.conduct.marks} / ${student.conduct.maximumMarks}` : <span className={styles.emptyText}>No conduct record for this term</span>}</td>
                          <td>{mark?.deductionTotal ?? 0}</td>
                          <td><span className={mark?.deductionTotal > 0 ? styles.finalMarkDeducted : styles.finalMarkFull}>{mark ? `${mark.marks} / ${mark.totalMarks}` : '—'}</span></td>
                          <td>{latestDeduction ? <><span>{latestDeduction.reason}</span>{deductions.length > 1 && <small>+{deductions.length - 1} earlier deduction(s)</small>}</> : <span className={styles.noDeduction}>No deduction</span>}</td>
                          <td>{latestDeduction ? (
                            <button type="button" className={styles.deleteDeductionButton} aria-label={`Restore deduction for ${student.name}`} title="Restore deduction" disabled={reversingDeductionId === latestDeduction._id} onClick={() => reverseDeduction(latestDeduction, student._id)}>
                              {reversingDeductionId === latestDeduction._id ? <FaSpinner className={styles.spin} /> : <FaTrashAlt />}
                            </button>
                          ) : restoredStudentId === student._id ? <span className={styles.restoredLabel}><FaCheckCircle />Restored</span> : '—'}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table></div>
                  {selectedStudents.length > 0 && (
                    <div className={styles.deductionEditor}>
                      <div className={styles.deductionEditorHeader}>
                        <div><strong>New deduction</strong><span>{selectedStudents.length} student(s) selected · up to {availableDeduction} point(s) from each assessment and conduct score</span></div>
                        <button type="button" className={styles.linkButton} onClick={() => { setSelectedDeductionStudents([]); setDeductionPoints(''); setDeductionReason(''); }}>Cancel</button>
                      </div>
                      <div className={styles.deductionInputs}>
                        <label>Points to deduct<input type="number" min="0.01" max={availableDeduction || undefined} step="0.01" required value={deductionPoints} onChange={(event) => setDeductionPoints(event.target.value)} placeholder="e.g. 5" /></label>
                        <label>Behavior reason<textarea required maxLength="500" rows="3" value={deductionReason} onChange={(event) => setDeductionReason(event.target.value)} placeholder="Describe the behavior or incident" /></label>
                      </div>
                    </div>
                  )}
                  <div className={styles.deductionFooter}>
                    <div className={styles.deductionNote}><FaInfoCircle /><span>Each deduction lowers the assessment score and the student's matching conduct score for {deductionRoster.assessment?.term} ({deductionRoster.assessment?.academicYear}). A conduct record is required.</span></div>
                    <button type="submit" className={`${styles.primaryButton} ${styles.applyDeductionsButton}`} disabled={!canSubmit}>{deductionSubmitting ? <FaSpinner className={styles.spin} /> : <FaCheck />}{deductionSubmitting ? 'Applying…' : 'Apply Deductions'}</button>
                  </div>
                </form>
              )}
            </article>
            {parentSmsPrompt && <aside className={styles.parentSmsFollowup} role="status">
              <span className={styles.parentSmsFollowupIcon}><FaMobileAlt /></span>
              <div><strong>Parent notification drafts are ready</strong><p>{parentSmsPrompt.count} message{parentSmsPrompt.count === 1 ? '' : 's'} were saved to Pending. Do you want to review and send them now?</p></div>
              <div className={styles.parentSmsFollowupActions}>
                <button type="button" className={styles.primaryButton} onClick={() => openPendingParentSms(parentSmsPrompt)}><FaMobileAlt /> Open pending messages</button>
                <button type="button" className={styles.linkButton} onClick={() => setParentSmsPrompt(null)}>Later</button>
              </div>
            </aside>}
            <button type="button" className={styles.historyToggle} onClick={() => setDeductionHistoryOpen((current) => !current)} aria-expanded={deductionHistoryOpen}>
              <FaHistory /><span>Deduction history</span><strong>{deductionHistory.length}</strong>{deductionHistoryOpen ? <FaChevronUp /> : <FaChevronDown />}
            </button>
            {deductionHistoryOpen && (
              <article className={styles.whiteCard}>
                <CardHeading icon={<FaHistory />} title="Deduction history" action={<span className={styles.historyCount}>{deductionHistory.length} record(s)</span>} />
                {deductionHistory.length ? <div className={styles.tableWrap}><table className={styles.table}>
                  <thead><tr><th>Date</th><th>Student</th><th>Class</th><th>Assessment</th><th>Points</th><th>Reason</th><th>Current mark</th><th>Action</th></tr></thead>
                  <tbody>{deductionHistory.map((deduction) => <tr key={deduction._id}><td>{formatDate(deduction.deductedAt)}</td><td>{deduction.student?.name || '—'}<small>{deduction.student?.studentId || ''}</small></td><td>{deduction.student?.class || '—'}</td><td>{deduction.subject} · {deduction.testName}<small>{deduction.term}</small></td><td>-{deduction.points}</td><td>{deduction.reason}<small>By {deduction.deductedByName}</small></td><td>{deduction.currentMarks} / {deduction.totalMarks}</td><td><button type="button" className={styles.secondaryButton} disabled={reversingDeductionId === deduction._id} onClick={() => reverseDeduction(deduction)}><FaUndo /> {reversingDeductionId === deduction._id ? 'Restoring…' : 'Restore'}</button></td></tr>)}</tbody>
                </table></div> : <EmptyState>No behavior mark deductions have been applied.</EmptyState>}
              </article>
            )}
          </>
        );
      }
      case 'Take Attendance':
        return <DeanDisciplineAttendance onParentSmsPrepared={openPendingParentSms} />;
      case 'Behaviour Marks':
        return <DeanConductMarks onParentSmsPrepared={openPendingParentSms} />;
      case 'Behaviour Reports':
        return behaviourReport ? (
          <>
            <div className={styles.statsGrid}>
              <StatCard color="bgBlue" icon={<FaUsers />} title="Students" value={behaviourReport.totalStudents} note="Registered students" />
              <StatCard color="bgOrange" icon={<FaExclamationTriangle />} title="Incidents" value={behaviourReport.totalIncidents} note="All recorded incidents" />
              <StatCard
                color="bgGreen"
                icon={<FaCheckCircle />}
                title="Good behaviour"
                value={`${behaviourReport.behaviourBreakdown
                  .filter((item) => ['Good', 'Excellent'].includes(item._id))
                  .reduce((total, item) => total + item.count, 0)} / ${behaviourReport.totalStudents}`}
                note="Students rated Good or Excellent"
              />
              <StatCard color="bgPurple" icon={<FaFileAlt />} title="Report date" value={formatDate(behaviourReport.generatedAt)} note="Generated from school records" />
            </div>
            <div className={styles.reportGrid}>
              <article className={styles.whiteCard}>
                <CardHeading icon={<FaShieldAlt />} title="Student behaviour statuses" />
                <BreakdownTable heading="Status" items={behaviourReport.behaviourBreakdown} empty="No behaviour statuses are recorded." />
              </article>
              <article className={styles.whiteCard}>
                <CardHeading icon={<FaExclamationTriangle />} title="Incidents by severity" />
                <BreakdownTable heading="Severity" items={behaviourReport.severityBreakdown} empty="No incidents have been recorded." />
              </article>
              <article className={styles.whiteCard}>
                <CardHeading icon={<FaChartBar />} title="Monthly incident totals" />
                <BreakdownTable heading="Month" items={behaviourReport.monthlyIncidents} empty="No monthly incident data is available." />
              </article>
            </div>
          </>
        ) : <EmptyState>No behaviour report is available.</EmptyState>;
      case 'Student Directory': {
        const search = studentDirectorySearch.trim().toLowerCase();
        const filteredDirectory = studentDirectory.filter((student) => (
          `${student.name || ''} ${student.studentId || ''} ${student.class || ''} ${student.parentGuardianName || ''} ${student.parentGuardianPhone || ''}`
            .toLowerCase()
            .includes(search)
        ));
        return (
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaUsers />} title="Student directory" />
            <p className={styles.sectionDescription}>View every registered student and their parent or guardian details.</p>
            <div className={styles.filters}>
              <label>Search<input value={studentDirectorySearch} onChange={(event) => setStudentDirectorySearch(event.target.value)} placeholder="Name, student ID, class, or parent" /></label>
            </div>
            {filteredDirectory.length ? (
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Student ID</th><th>Student</th><th>Class</th><th>Parent / guardian</th><th>Phone</th><th>Email</th><th>Admission</th></tr></thead>
                <tbody>{filteredDirectory.map((student) => (
                  <tr key={student._id}>
                    <td>{student.studentId || '—'}</td>
                    <td><strong>{student.name}</strong></td>
                    <td>{student.class || 'Unassigned'}</td>
                    <td>{student.parentGuardianName || '—'}</td>
                    <td>{student.parentGuardianPhone || '—'}</td>
                    <td>{student.parentGuardianEmail || '—'}</td>
                    <td>{student.admissionNumber || '—'}<small>{student.admissionStatus || student.source}</small></td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <EmptyState>{studentDirectory.length ? 'No students match this search.' : 'No registered students are available.'}</EmptyState>}
          </article>
        );
      }
      case 'Students at Risk':
        return (
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaExclamationTriangle />} title="Students at risk" />
            <p className={styles.sectionDescription}>Students whose recorded behaviour status is not Good or Excellent.</p>
            {atRiskStudents.length ? (
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Student ID</th><th>Name</th><th>Class</th><th>Behaviour status</th><th>Incidents</th></tr></thead>
                <tbody>{atRiskStudents.map((student) => <tr key={student._id}><td>{student.studentId}</td><td>{student.name}</td><td>{student.class}</td><td><span className={styles.statusBadge}>{student.behaviorStatus || 'At Risk'}</span></td><td>{student.incidents}</td></tr>)}</tbody>
              </table></div>
            ) : <EmptyState>No students are currently marked at risk.</EmptyState>}
          </article>
        );
      case 'Incidents Report':
        return (
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaFileAlt />} title="Incidents report" action={<button type="button" className={styles.secondaryButton} onClick={exportIncidents} disabled={!filteredIncidents.length}><FaDownload /> Export CSV</button>} />
            <p className={styles.sectionDescription}>{filteredIncidents.length} incident record(s) match the selected filters.</p>
            <div className={styles.filters}>
              <label>Search<input value={incidentSearch} onChange={(event) => setIncidentSearch(event.target.value)} placeholder="Student, class, or issue" /></label>
              <label>Severity<select value={incidentSeverity} onChange={(event) => setIncidentSeverity(event.target.value)}><option value="all">All severities</option><option value="Minor">Minor</option><option value="Serious">Serious</option></select></label>
            </div>
            <IncidentsTable incidents={filteredIncidents} />
          </article>
        );
      case 'Messages':
        return <PortalMessages onWorkspaceChange={({ messages: nextMessages }) => setMessages(nextMessages)} />;
      case 'Parent SMS':
        return <ParentSmsComposer mode="discipline" pendingRequest={parentSmsRequest} onPendingRequestHandled={clearParentSmsRequest} />;
      case 'Settings':
        return profile ? (
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaCog />} title="Account settings" />
            <ProfilePictureEditor
              value={profile.profilePic || userInfo.profilePic || ''}
              name={profile.name || userInfo.name}
              onSaved={saveProfilePicture}
            />
            <form className={styles.settingsForm} onSubmit={saveSettings}>
              <label>Name<input required value={settingsForm.name} onChange={(event) => setSettingsForm({ ...settingsForm, name: event.target.value })} /></label>
              <label>Email<input value={profile.email || ''} readOnly /></label>
              <h3>Change password</h3>
              <label>Current password<input type="password" autoComplete="current-password" value={settingsForm.currentPassword} onChange={(event) => setSettingsForm({ ...settingsForm, currentPassword: event.target.value })} /></label>
              <label>New password<input type="password" minLength="8" autoComplete="new-password" value={settingsForm.newPassword} onChange={(event) => setSettingsForm({ ...settingsForm, newPassword: event.target.value })} /></label>
              <button type="submit" className={styles.primaryButton} disabled={savingSettings}>{savingSettings ? 'Saving…' : 'Save settings'}</button>
            </form>
          </article>
        ) : <EmptyState>Account settings are unavailable.</EmptyState>;
      case 'Help & Support':
        return (
          <article className={styles.whiteCard}>
            <CardHeading icon={<FaInfoCircle />} title="Help & Support" />
            <div className={styles.helpList}>
              <section><h3>Discipline records</h3><p>Review incidents and update the action taken after follow-up.</p></section>
              <section><h3>Mark deductions</h3><p>Select a class and assessment, load students, then apply a reasoned deduction. The same points are removed from the assessment mark and the matching conduct score. Restoring a deduction restores both scores.</p></section>
              <section><h3>Behaviour reports</h3><p>Review recorded behaviour statuses and incident totals by severity and month.</p></section>
              <section><h3>Students at risk</h3><p>This list uses student behaviour statuses recorded in school records. Contact the relevant student or class team to follow up.</p></section>
              <section><h3>Messages and account</h3><p>Use Messages to contact school staff. Update your profile picture, account name, or password under Settings.</p></section>
            </div>
          </article>
        );
      default:
        return null;
    }
  };

  if (!token || role !== 'dean_of_discipline') return null;

  return (
    <div className={styles.layout}>
      <Sidebar
        userName={profile?.name || userInfo.name || 'Dean of Discipline'}
        userTitle="Dean of Discipline"
        profilePic={userInfo.profilePic || ''}
        menuItems={menuItems}
        onNavigate={changeSection}
        onLogout={logout}
      />
      <main className={styles.mainContent}>
        {activeSection === 'Mark Deductions' ? (
          <header className={styles.deductionHero}>
            <span className={styles.deductionHeroIcon}><FaBalanceScale /></span>
            <div><h1>Mark Deductions</h1><p>Mubuga Technical Secondary School · Dean of Discipline Portal</p></div>
            <NotificationBell />
          </header>
        ) : (
          <header className={`${styles.topHeader} ${activeSection === 'Dashboard' ? styles.dashboardHeader : ''}`}>
            <div className={styles.pageTitle}>
              {activeSection === 'Dashboard' && <span className={styles.schoolEyebrow}>Mubuga Technical Secondary School</span>}
              <h1>{activeSection === 'Dashboard' ? 'Dean of Discipline Portal' : activeSection}</h1>
              <p>{activeSection === 'Dashboard'
                ? 'A live view of student behaviour, conduct cases, and school activity.'
                : 'Mubuga Technical Secondary School · Dean of Discipline Portal'}</p>
            </div>
            {activeSection === 'Dashboard' ? (
              <div className={styles.dashboardHeaderActions}>
                <div className={styles.dashboardDate}>
                  <FaCalendarCheck />
                  <div><span>{schoolDate}</span><small>{schoolTime} · Kigali</small></div>
                </div>
                <NotificationBell />
                <button type="button" className={styles.dashboardProfileButton} onClick={() => changeSection('Settings')} aria-label={`Open account settings for ${profile?.name || userInfo.name || 'Dean of Discipline'}`}>
                  {profile?.profilePic || userInfo.profilePic
                    ? <img src={profile?.profilePic || userInfo.profilePic} alt="" />
                    : <span className={styles.dashboardProfileInitials}>{(profile?.name || userInfo.name || 'Dean').split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span>}
                  <span>{profile?.name || userInfo.name || 'Dean of Discipline'}</span><FaChevronDown />
                </button>
              </div>
            ) : <NotificationBell />}
          </header>
        )}
        {error && <div className={styles.errorBanner} role="alert">{error}</div>}
        {notice && <div className={styles.successBanner} role="status">{notice}</div>}
        {loading ? <article className={styles.whiteCard}><p className={styles.loading}>Loading {activeSection.toLowerCase()}…</p></article> : renderSection()}
      </main>

      {incidentDialogOpen && (
        <div className={styles.dialogBackdrop} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setIncidentDialogOpen(false)}>
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="incident-title">
            <h2 id="incident-title">Record discipline incident</h2>
            <form onSubmit={submitIncident}>
              <label>Student<select required value={incidentForm.studentId} disabled={studentsLoading} onChange={(event) => setIncidentForm({ ...incidentForm, studentId: event.target.value })}><option value="">{studentsLoading ? 'Loading students…' : 'Select student'}</option>{students.map((student) => <option key={student._id} value={student._id}>{student.name} — {student.class}</option>)}</select></label>
              <label>Offence category<select value={incidentForm.category} onChange={(event) => setIncidentForm({ ...incidentForm, category: event.target.value })}>{INCIDENT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
              <label>Issue<input required maxLength="200" value={incidentForm.issue} onChange={(event) => setIncidentForm({ ...incidentForm, issue: event.target.value })} placeholder="Describe the incident" /></label>
              <label>Severity<select value={incidentForm.severity} onChange={(event) => setIncidentForm({ ...incidentForm, severity: event.target.value })}><option>Minor</option><option>Serious</option></select></label>
              <label>Case status<select value={incidentForm.caseStatus} onChange={(event) => setIncidentForm({ ...incidentForm, caseStatus: event.target.value })}>{CASE_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label>
              <label>Warning<select value={incidentForm.warningLevel} onChange={(event) => setIncidentForm({ ...incidentForm, warningLevel: event.target.value })}>{WARNING_LEVELS.map((level) => <option key={level}>{level}</option>)}</select></label>
              <label>Investigation notes<textarea maxLength="2000" rows="3" value={incidentForm.investigationNotes} onChange={(event) => setIncidentForm({ ...incidentForm, investigationNotes: event.target.value })} placeholder="Record findings or follow-up" /></label>
              <label>Action taken<input maxLength="300" value={incidentForm.actionTaken} onChange={(event) => setIncidentForm({ ...incidentForm, actionTaken: event.target.value })} placeholder="Optional" /></label>
              <div className={styles.modalActions}><button type="button" className={styles.secondaryButton} onClick={() => setIncidentDialogOpen(false)}>Cancel</button><button type="submit" className={styles.primaryButton} disabled={studentsLoading || !students.length}>Save incident</button></div>
            </form>
          </section>
        </div>
      )}
      {logoutDialogOpen && (
        <div className={styles.dialogBackdrop} onMouseDown={(event) => event.target === event.currentTarget && setLogoutDialogOpen(false)}>
          <section className={styles.logoutDialog} role="dialog" aria-modal="true" aria-labelledby="logout-title">
            <h2 id="logout-title">Log out of your account?</h2><p>Are you sure you want to log out?</p>
            <div className={styles.modalActions}><button type="button" className={styles.secondaryButton} onClick={() => setLogoutDialogOpen(false)}>Cancel</button><button type="button" className={styles.logoutConfirmButton} onClick={confirmLogout}>Log out</button></div>
          </section>
        </div>
      )}
    </div>
  );
};

const CardHeading = ({ icon, title, action }) => (
  <div className={styles.cardHeader}><div className={styles.cardTitle}>{icon}{title}</div>{action}</div>
);

const StatCard = ({ color, icon, title, value, note }) => (
  <article className={`${styles.statCard} ${styles[color]}`}><span className={styles.statIcon}>{icon}</span><div className={styles.statInfo}><p>{title}</p><h2>{value}</h2><small>{note}</small></div></article>
);

const DashboardMetric = ({ icon, title, value, detail, tone }) => (
  <article className={`${styles.dashboardMetricCard} ${styles[`dashboardTone${tone[0].toUpperCase()}${tone.slice(1)}`]}`}>
    <div className={styles.dashboardMetricTop}>
      <span className={styles.dashboardMetricIcon}>{icon}</span>
      <span className={styles.dashboardLive}><i />Live</span>
    </div>
    <p>{title}</p>
    <strong>{value}</strong>
    <small>{detail}</small>
  </article>
);

const EmptyState = ({ children }) => <div className={styles.emptyState}>{children}</div>;

const RecentIncidentsTable = ({ incidents }) => (
  incidents.length ? <div className={`${styles.tableWrap} ${styles.recentTableWrap}`}><table className={styles.table}>
    <thead><tr><th>Date</th><th>Student</th><th>Offence</th><th>Status</th><th>Action taken</th></tr></thead>
    <tbody>{incidents.map((incident) => <tr key={incident._id}>
      <td>{formatDate(incident.date)}</td>
      <td><strong>{incident.student?.name || '—'}</strong><small>{incident.student?.studentId || ''} · {incident.student?.class || '—'}</small></td>
      <td><strong>{incident.category || 'Other'}</strong><small>{incident.issue}</small></td>
      <td>{incident.caseStatus || 'Reported'}</td>
      <td>{incident.actionTaken || 'Pending'}</td>
    </tr>)}</tbody>
  </table></div> : <EmptyState>No incident records found.</EmptyState>
);

const IncidentsTable = ({ incidents, editable = false, actionDrafts = {}, caseDrafts = {}, onActionChange, onCaseChange, onSaveAction }) => (
  incidents.length ? (
    <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th>Date</th><th>Student ID</th><th>Student</th><th>Class</th><th>Category</th><th>Issue</th><th>Severity</th><th>Case status</th><th>Warning</th><th>Investigation notes</th><th>Action taken</th>{editable && <th>Update</th>}</tr></thead>
      <tbody>{incidents.map((incident) => (
        <tr key={incident._id}>
          <td>{formatDate(incident.date)}</td><td>{incident.student?.studentId || '—'}</td><td>{incident.student?.name || '—'}</td><td>{incident.student?.class || '—'}</td>
          <td>{incident.category || 'Other'}</td><td>{incident.issue}</td>
          <td><span className={incident.severity === 'Serious' ? styles.seriousBadge : styles.statusBadge}>{incident.severity}</span></td>
          <td>{editable ? <select className={styles.actionInput} value={caseDrafts[incident._id]?.caseStatus ?? incident.caseStatus ?? 'Reported'} onChange={(event) => onCaseChange(incident._id, 'caseStatus', event.target.value)} aria-label={`Case status for ${incident.student?.name || 'incident'}`}>{CASE_STATUSES.map((status) => <option key={status}>{status}</option>)}</select> : incident.caseStatus || 'Reported'}</td>
          <td>{editable ? <select className={styles.actionInput} value={caseDrafts[incident._id]?.warningLevel ?? incident.warningLevel ?? 'None'} onChange={(event) => onCaseChange(incident._id, 'warningLevel', event.target.value)} aria-label={`Warning level for ${incident.student?.name || 'incident'}`}>{WARNING_LEVELS.map((level) => <option key={level}>{level}</option>)}</select> : incident.warningLevel || 'None'}</td>
          <td>{editable ? <textarea className={styles.actionInput} maxLength="2000" value={caseDrafts[incident._id]?.investigationNotes ?? incident.investigationNotes ?? ''} onChange={(event) => onCaseChange(incident._id, 'investigationNotes', event.target.value)} aria-label={`Investigation notes for ${incident.student?.name || 'incident'}`} /> : incident.investigationNotes || '—'}</td>
          <td>{editable ? <input className={styles.actionInput} maxLength="300" value={actionDrafts[incident._id] ?? incident.actionTaken ?? ''} onChange={(event) => onActionChange(incident._id, event.target.value)} aria-label={`Action taken for ${incident.student?.name || 'incident'}`} /> : incident.actionTaken || 'Pending'}</td>
          {editable && <td><button type="button" className={styles.viewBtnBlue} onClick={() => onSaveAction(incident)}>Save</button></td>}
        </tr>
      ))}</tbody>
    </table></div>
  ) : <EmptyState>No incident records found.</EmptyState>
);

const BreakdownTable = ({ heading, items = [], empty }) => (
  items.length ? (
    <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th>{heading}</th><th>Count</th></tr></thead>
      <tbody>{items.map((item) => <tr key={item._id}><td>{item._id || 'Not recorded'}</td><td>{item.count}</td></tr>)}</tbody>
    </table></div>
  ) : <EmptyState>{empty}</EmptyState>
);

const getLocalDateValue = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const disciplineAttendanceTypes = [
  { value: 'class', label: 'Class attendance' },
  { value: 'prep', label: 'Prep attendance', subject: 'Prep attendance' },
  { value: 'morning_prep', label: 'Morning prep (étude)', subject: 'Morning prep (étude)' },
  { value: 'evening_prep', label: 'Evening prep (étude)', subject: 'Evening prep (étude)' }
];

const DeanDisciplineAttendance = ({ onParentSmsPrepared }) => {
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [className, setClassName] = useState('');
  const [date, setDate] = useState(getLocalDateValue);
  const [roster, setRoster] = useState([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [behaviorDeductionStudentId, setBehaviorDeductionStudentId] = useState('');
  const [behaviorDeductionPoints, setBehaviorDeductionPoints] = useState('');
  const [behaviorDeductionReason, setBehaviorDeductionReason] = useState('');
  const [behaviorDeductionTerm, setBehaviorDeductionTerm] = useState('Term 1');
  const [behaviorDeductionYear, setBehaviorDeductionYear] = useState(getCurrentAcademicYear);
  const [behaviorDeductionSaving, setBehaviorDeductionSaving] = useState(false);
  const [behaviorDeductionError, setBehaviorDeductionError] = useState('');
  const [behaviorDeductionNotice, setBehaviorDeductionNotice] = useState('');
  const [parentSmsPrompt, setParentSmsPrompt] = useState(null);

  useEffect(() => {
    let active = true;
    api.get('/dean-discipline/attendance/options')
      .then(({ data }) => {
        if (!active) return;
        const availableClasses = Array.isArray(data.classes) ? data.classes : [];
        setClasses(availableClasses);
        setSubjects(Array.isArray(data.subjects) ? data.subjects : []);
        setClassName((current) => current && availableClasses.includes(current) ? current : availableClasses[0] || '');
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load classes.');
      })
      .finally(() => { if (active) setLoadingClasses(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!sessionOpen || !className || !date) {
      setRoster([]);
      return undefined;
    }
    let active = true;
    setLoadingRoster(true);
    setError('');
    api.get('/dean-discipline/attendance', { params: { className, date, subject: session?.subject || '' } })
      .then(({ data }) => { if (active) setRoster(Array.isArray(data) ? data : []); })
      .catch((requestError) => {
        if (active) {
          setRoster([]);
          setError(requestError.response?.data?.message || 'Unable to load this class attendance.');
        }
      })
      .finally(() => { if (active) setLoadingRoster(false); });
    return () => { active = false; };
  }, [className, date, refreshKey, session?.subject, sessionOpen]);

  const updateStudent = (studentId, field, value) => {
    setRoster((current) => current.map((student) => student._id === studentId
      ? { ...student, attendance: { ...student.attendance, [field]: value } }
      : student));
  };

  const setAllAttendanceStatuses = (status) => {
    setRoster((current) => current.map((student) => ({
      ...student,
      attendance: { ...student.attendance, status }
    })));
  };

  const openBehaviorDeduction = (student) => {
    setBehaviorDeductionError('');
    setBehaviorDeductionNotice('');
    setBehaviorDeductionStudentId(String(student._id));
    setBehaviorDeductionPoints('');
    setBehaviorDeductionReason(`${student.attendance?.status || 'Attendance'} during ${session?.subject || 'class attendance'}`);
  };

  const applyBehaviorDeduction = async (student) => {
    const points = Number(behaviorDeductionPoints);
    const reason = behaviorDeductionReason.trim();
    if (!Number.isFinite(points) || points <= 0 || points > 40 || !reason || reason.length > 500
      || !/^\d{4}-\d{4}$/.test(behaviorDeductionYear)) {
      setBehaviorDeductionError('Enter a valid academic year, a positive deduction of 40 marks or fewer, and a reason of 500 characters or fewer.');
      return;
    }
    setBehaviorDeductionSaving(true);
    setBehaviorDeductionError('');
    setBehaviorDeductionNotice('');
    let attendanceSaved = false;
    try {
      await api.post('/dean-discipline/attendance', {
        className,
        date,
        subject: session?.subject || '',
        records: [{
          studentId: student._id,
          status: student.attendance?.status || 'Present',
          remarks: student.attendance?.remarks || ''
        }]
      });
      attendanceSaved = true;
      const { data } = await api.post('/dean-discipline/conduct/deductions', {
        studentId: student._id,
        className,
        term: behaviorDeductionTerm,
        academicYear: behaviorDeductionYear,
        points,
        reason
      });
      const drafts = Array.isArray(data.parentSmsDrafts) ? data.parentSmsDrafts : [];
      setBehaviorDeductionNotice(data.parentSmsDraftError
        ? `${data.message} The deduction is in Behaviour Marks history, but its parent SMS draft could not be saved.`
        : drafts.length
          ? `${data.message} It is now in Behaviour Marks history and Parent SMS Pending.`
          : data.message);
      setParentSmsPrompt(drafts.length ? {
        className,
        draftIds: drafts.map((draft) => String(draft._id)),
        count: drafts.length
      } : null);
      setBehaviorDeductionStudentId('');
      setBehaviorDeductionPoints('');
      setBehaviorDeductionReason('');
    } catch (requestError) {
      const message = requestError.response?.data?.message || 'Unable to deduct behaviour marks.';
      setBehaviorDeductionError(attendanceSaved ? `Attendance was saved. ${message}` : message);
    } finally {
      setBehaviorDeductionSaving(false);
    }
  };

  const saveAttendance = async (event) => {
    event.preventDefault();
    if (!className || !date || !roster.length || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const records = roster.map((student) => ({
        studentId: student._id,
        status: student.attendance?.status || 'Present',
        remarks: student.attendance?.remarks || ''
      }));
      const { data } = await api.post('/dean-discipline/attendance', { className, date, subject: session?.subject || '', records });
      setNotice(`${data.saved} attendance record(s) saved for ${className}${session?.subject ? ` (${session.subject})` : ''}.${data.notifiedHeadmasters ? ' The Headmaster has been notified.' : ''}`);
      setSessionOpen(false);
      setRoster([]);
      setHistoryRefreshKey((current) => current + 1);
      window.setTimeout(() => setNotice(''), 4000);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className={styles.whiteCard}>
      <AttendanceSessionPicker endpoint="/dean-discipline/attendance/history" classes={classes} subjects={subjects} sessionTypes={disciplineAttendanceTypes} active={sessionOpen} activeSession={session} refreshKey={historyRefreshKey} onSelect={(nextSession) => { setNotice(''); setSession(nextSession); setClassName(nextSession.className); setDate(nextSession.date); setSessionOpen(true); setError(''); }} onBack={() => { setSessionOpen(false); setRoster([]); }} />
      {notice && <p className={styles.successBanner} role="status">{notice}</p>}
      {behaviorDeductionNotice && <p className={styles.successBanner} role="status">{behaviorDeductionNotice}</p>}
      {parentSmsPrompt && <aside className={styles.parentSmsFollowup} role="status">
        <span className={styles.parentSmsFollowupIcon}><FaMobileAlt /></span>
        <div><strong>Parent notification draft is ready</strong><p>{parentSmsPrompt.count} message{parentSmsPrompt.count === 1 ? '' : 's'} were saved to Pending.</p></div>
        <div className={styles.parentSmsFollowupActions}>
          <button type="button" className={styles.primaryButton} onClick={() => onParentSmsPrepared?.(parentSmsPrompt)}><FaMobileAlt /> Open pending messages</button>
          <button type="button" className={styles.linkButton} onClick={() => setParentSmsPrompt(null)}>Later</button>
        </div>
      </aside>}
      {sessionOpen && <>
      <CardHeading icon={<FaCalendarCheck />} title={`Take attendance${session?.subject ? ` · ${session.subject}` : ''}`} />
      <p className={styles.sectionDescription}>Choose a class and date, then record each student as present, absent, or late.</p>
      <div className={styles.filters}>
        <label>Class<select required value={className} onChange={(event) => { setClassName(event.target.value); setNotice(''); }} disabled={loadingClasses || !classes.length}>
          <option value="">{loadingClasses ? 'Loading classes…' : 'Select a class'}</option>
          {classes.map((name) => <option key={name} value={name}>{name}</option>)}
        </select></label>
        <label>Date<input required type="date" value={date} onChange={(event) => { setDate(event.target.value); setNotice(''); }} /></label>
      </div>
      {!loadingRoster && roster.length > 0 && <div className={styles.attendanceBulk} role="group" aria-label="Set attendance for the whole class">
        <span>Set all {roster.length} students to</span>
        {['Present', 'Absent', 'Late'].map((status) => <button key={status} type="button" className={`${styles.attendanceBulkButton} ${styles[`attendanceBulk${status}`]}`} onClick={() => setAllAttendanceStatuses(status)}>{status}</button>)}
      </div>}
      {error && <p className={styles.errorBanner} role="alert">{error}</p>}
      {loadingRoster ? <p className={styles.loading}>Loading class attendance…</p> : roster.length ? (
        <form onSubmit={saveAttendance}>
          <div className={styles.tableWrap}><table className={styles.table}>
            <thead><tr><th>Student ID</th><th>Student</th><th>Attendance</th><th>Remarks</th><th>Behaviour marks</th></tr></thead>
            <tbody>{roster.map((student) => (
              <React.Fragment key={student._id}>
                <tr>
                  <td>{student.studentId}</td>
                  <td>{student.name}</td>
                  <td><select className={styles.attendanceStatus} aria-label={`Attendance status for ${student.name}`} value={student.attendance?.status || 'Present'} onChange={(event) => updateStudent(student._id, 'status', event.target.value)}>
                    {['Present', 'Absent', 'Late'].map((status) => <option key={status} value={status}>{status}</option>)}
                  </select></td>
                  <td><input className={styles.attendanceRemark} aria-label={`Remarks for ${student.name}`} maxLength="250" value={student.attendance?.remarks || ''} onChange={(event) => updateStudent(student._id, 'remarks', event.target.value)} placeholder="Optional remark" /></td>
                  <td><button type="button" className={styles.attendanceDeductionButton} onClick={() => openBehaviorDeduction(student)} disabled={behaviorDeductionSaving}>Deduct behaviour marks</button></td>
                </tr>
              </React.Fragment>
            ))}</tbody>
          </table></div>
          <div className={styles.attendanceFooter}>
            <span>{roster.length} student(s) in {className}</span>
            <button type="submit" className={styles.primaryButton} disabled={saving || loadingRoster}>{saving ? 'Saving…' : 'Save attendance'}</button>
          </div>
        </form>
      ) : <EmptyState>{loadingClasses ? 'Loading classes…' : !classes.length ? 'No classes are available.' : className ? 'No students are enrolled in this class.' : 'Select a class to view its students.'}</EmptyState>}
      </>}
      {behaviorDeductionStudentId && (() => {
        const student = roster.find((item) => String(item._id) === behaviorDeductionStudentId);
        if (!student) return null;
        return (
          <div className={styles.dialogBackdrop} role="presentation" onMouseDown={(event) => {
            if (event.target === event.currentTarget && !behaviorDeductionSaving) setBehaviorDeductionStudentId('');
          }}>
            <section
              className={`${styles.modal} ${styles.attendanceDeductionDialog}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="attendance-deduction-title"
              aria-describedby="attendance-deduction-description"
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !behaviorDeductionSaving) setBehaviorDeductionStudentId('');
              }}
            >
              <h2 id="attendance-deduction-title">Deduct behaviour marks</h2>
              <p id="attendance-deduction-description" className={styles.attendanceDeductionIntro}>
                Record a conduct score deduction for {student.name}. The parent notification will be added to Pending.
              </p>
              <form className={styles.attendanceDeductionForm} onSubmit={(event) => {
                event.preventDefault();
                applyBehaviorDeduction(student);
              }}>
                <label>Term<select autoFocus value={behaviorDeductionTerm} onChange={(event) => setBehaviorDeductionTerm(event.target.value)} disabled={behaviorDeductionSaving}>{['Term 1', 'Term 2', 'Term 3'].map((termName) => <option key={termName}>{termName}</option>)}</select></label>
                <label>Academic year<input required maxLength="9" pattern="\\d{4}-\\d{4}" placeholder="2026-2027" value={behaviorDeductionYear} onChange={(event) => setBehaviorDeductionYear(event.target.value)} disabled={behaviorDeductionSaving} /></label>
                <label>Marks to deduct<input required type="number" min="0.01" max="40" step="0.01" value={behaviorDeductionPoints} onChange={(event) => setBehaviorDeductionPoints(event.target.value)} disabled={behaviorDeductionSaving} /></label>
                <label className={styles.attendanceDeductionReason}>Reason<textarea required maxLength="500" rows="3" value={behaviorDeductionReason} onChange={(event) => setBehaviorDeductionReason(event.target.value)} disabled={behaviorDeductionSaving} /></label>
                {behaviorDeductionError && <p className={styles.errorBanner} role="alert">{behaviorDeductionError}</p>}
                <div className={`${styles.modalActions} ${styles.attendanceDeductionActions}`}>
                  <button type="button" className={styles.secondaryButton} onClick={() => { setBehaviorDeductionStudentId(''); setBehaviorDeductionError(''); }} disabled={behaviorDeductionSaving}>Cancel</button>
                  <button type="submit" className={styles.primaryButton} disabled={behaviorDeductionSaving}>{behaviorDeductionSaving ? 'Saving…' : 'Deduct marks'}</button>
                </div>
              </form>
            </section>
          </div>
        );
      })()}
    </article>
  );
};

const getCurrentAcademicYear = () => {
  const date = new Date();
  const start = date.getMonth() >= 8 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start}-${start + 1}`;
};

const DeanConductMarks = ({ onParentSmsPrepared }) => {
  const [classes, setClasses] = useState([]);
  const [className, setClassName] = useState('');
  const [term, setTerm] = useState('Term 1');
  const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear);
  const [classSelected, setClassSelected] = useState(false);
  const [classSelectionOpen, setClassSelectionOpen] = useState(false);
  const [classSelectionForm, setClassSelectionForm] = useState({ className: '', term: 'Term 1', academicYear: getCurrentAcademicYear() });
  const [classSelectionError, setClassSelectionError] = useState('');
  const [students, setStudents] = useState([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [deductionDrafts, setDeductionDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingStudentId, setSavingStudentId] = useState('');
  const [reversingId, setReversingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [parentSmsPrompt, setParentSmsPrompt] = useState(null);
  const [parentSmsDraftsByStudent, setParentSmsDraftsByStudent] = useState({});
  const [refreshKey, setRefreshKey] = useState(0);
  const [historySessions, setHistorySessions] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    let active = true;
    api.get('/dean-discipline/conduct/options').then(({ data }) => {
      if (!active) return;
      const options = Array.isArray(data.classes) ? data.classes : [];
      setClasses(options);
      setStudentSearch('');
    }).catch((requestError) => {
      if (active) setError(requestError.response?.data?.message || 'Unable to load classes.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setHistoryLoading(true);
    setHistoryError('');
    api.get('/dean-discipline/conduct/history')
      .then(({ data }) => { if (active) setHistorySessions(Array.isArray(data.sessions) ? data.sessions : []); })
      .catch((requestError) => {
        if (active) setHistoryError(requestError.response?.data?.message || 'Unable to load behaviour marks history.');
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    if (!className || !classSelected) { setStudents([]); setDeductionDrafts({}); return undefined; }
    let active = true;
    setLoading(true);
    setError('');
    api.get('/dean-discipline/conduct/roster', { params: { className, term, academicYear } })
      .then(({ data }) => {
        if (!active) return;
        const roster = Array.isArray(data.students) ? data.students : [];
        setStudents(roster);
        setDeductionDrafts((current) => Object.fromEntries(roster.map((student) => [
          String(student._id), current[String(student._id)] || { points: '', reason: '' }
        ])));
      })
      .catch((requestError) => { if (active) { setStudents([]); setError(requestError.response?.data?.message || 'Unable to load behaviour marks.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [className, term, academicYear, refreshKey, classSelected]);

  const openClassSelection = () => {
    setClassSelectionError('');
    setClassSelectionForm({
      className: classSelected && classes.includes(className) ? className : classes[0] || '',
      term,
      academicYear
    });
    setClassSelectionOpen(true);
  };

  const loadClassSelection = (event) => {
    event.preventDefault();
    if (!classes.includes(classSelectionForm.className)) {
      setClassSelectionError('Select a class from the school class list.');
      return;
    }
    if (!/^\d{4}-\d{4}$/.test(classSelectionForm.academicYear)) {
      setClassSelectionError('Enter the academic year as YYYY-YYYY, for example 2026-2027.');
      return;
    }
    setClassName(classSelectionForm.className);
    setTerm(classSelectionForm.term);
    setAcademicYear(classSelectionForm.academicYear);
    setClassSelected(true);
    setStudents([]);
    setDeductionDrafts({});
    setStudentSearch('');
    setRefreshKey((value) => value + 1);
    setClassSelectionOpen(false);
    setClassSelectionError('');
  };

  const updateDeductionDraft = (studentId, field, value) => {
    setDeductionDrafts((current) => ({
      ...current,
      [studentId]: { ...(current[studentId] || { points: '', reason: '' }), [field]: value }
    }));
  };

  const applyDeduction = async (student) => {
    const studentId = String(student._id);
    const draft = deductionDrafts[studentId] || { points: '', reason: '' };
    const points = Number(draft.points);
    const reason = typeof draft.reason === 'string' ? draft.reason.trim() : '';
    const availableMarks = student.conduct?.marks ?? 40;
    if (!Number.isFinite(points) || points <= 0 || points > availableMarks || !reason) return;
    setSavingStudentId(studentId); setError(''); setNotice('');
    try {
      const { data } = await api.post('/dean-discipline/conduct/deductions', { studentId, className, term, academicYear, points, reason });
      const queuedDrafts = Array.isArray(data.parentSmsDrafts) ? data.parentSmsDrafts : [];
      const parentSmsDraft = queuedDrafts.find((item) => String(item.student) === studentId) || queuedDrafts[0];
      if (parentSmsDraft) {
        const draftKey = `${academicYear}|${term}|${className}|${studentId}`;
        setParentSmsDraftsByStudent((current) => ({ ...current, [draftKey]: parentSmsDraft }));
      }
      setNotice(data.parentSmsDraftError
        ? data.message + ' Parent SMS drafts could not be saved; prepare one from the Parent SMS tab.'
        : queuedDrafts.length
          ? data.message + ' Parent SMS was added to Pending.'
          : data.message);
      setParentSmsPrompt(queuedDrafts.length ? {
        className,
        draftIds: queuedDrafts.map((item) => String(item._id)),
        count: queuedDrafts.length
      } : null);
      setDeductionDrafts((current) => ({ ...current, [studentId]: { points: '', reason: '' } }));
      setStudents((current) => current.map((item) => (
        String(item._id) === studentId
          ? {
              ...item,
              conduct: {
                ...item.conduct,
                marks: data.marks,
                maximumMarks: data.maximumMarks,
                deductions: [...(item.conduct?.deductions || []), {
                  id: data.deductionId,
                  points,
                  reason,
                  deductedAt: new Date().toISOString(),
                  reversed: false
                }]
              }
            }
          : item
      )));
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save this conduct deduction.');
    } finally { setSavingStudentId(''); }
  };

  const restoreDeduction = async (deduction) => {
    setReversingId(deduction.id); setError(''); setNotice('');
    try {
      const { data } = await api.delete(`/dean-discipline/conduct/deductions/${deduction.id}`);
      setNotice(data.message);
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to restore this deduction.');
    } finally { setReversingId(''); }
  };

  const searchText = studentSearch.trim().toLowerCase();
  const visibleStudents = students.filter((student) => (
    `${student.name || ''} ${student.studentId || ''}`.toLowerCase().includes(searchText)
  ));
  const history = students.flatMap((student) => (student.conduct?.deductions || []).map((item) => ({ ...item, studentName: student.name, studentCode: student.studentId })));
  return (
    <div className={styles.conductManagement}>
      <article className={styles.whiteCard}>
        <CardHeading icon={<FaBalanceScale />} title="Behaviour Marks / Conduite" />
        <p className={styles.sectionDescription}>Manage each learner’s conduct score. Every learner starts at 40/40; record a deduction with its reason and restore it if reversed.</p>
        {!classSelected && <section className={styles.conductHistoryPanel} aria-labelledby="conduct-history-heading">
          <header>
            <div><span>Behaviour registers</span><h3 id="conduct-history-heading">Behaviour marks history</h3></div>
            <button type="button" className={styles.primaryButton} onClick={openClassSelection} disabled={!classes.length}><FaPlus /> New behaviour marks</button>
          </header>
          {historyError && <p className={styles.errorBanner} role="alert">{historyError}</p>}
          {historyLoading ? <p className={styles.loading}>Loading behaviour marks history…</p> : historySessions.length ? <div className={styles.conductHistorySessions}>
            {historySessions.map((session) => <button
              type="button"
              className={styles.conductHistorySession}
              key={`${session.className}-${session.term}-${session.academicYear}`}
              onClick={() => {
                setClassName(session.className);
                setTerm(session.term);
                setAcademicYear(session.academicYear);
                setStudentSearch('');
                setClassSelected(true);
                setRefreshKey((value) => value + 1);
              }}
            >
              <span className={styles.conductHistoryDate}><FaCalendarCheck /><strong>{session.lastUpdatedAt ? formatDate(session.lastUpdatedAt) : '—'}</strong></span>
              <span><small>Class</small><strong>{session.className}</strong></span>
              <span><small>Term / academic year</small><strong>{session.term} · {session.academicYear}</strong></span>
              <span className={styles.conductHistoryCounts}>{session.studentCount} learners · {session.deductionCount} deduction(s) · {Number(session.deductedPoints || 0).toFixed(2)} points active{session.restoredCount ? ` · ${session.restoredCount} restored` : ''}</span>
              <FaChevronRight />
            </button>)}
          </div> : <p className={styles.conductHistoryEmpty}>No behaviour mark records yet. Start a new class register to record marks.</p>}
        </section>}
        {classSelected && <div className={styles.conductClassSelector}>
          <div>
            <span>Student roster</span>
            <strong>{classSelected ? `${className} · ${term} · ${academicYear}` : 'Choose a class to load learners'}</strong>
          </div>
          <div className={styles.conductSessionActions}>
            <button type="button" className={styles.secondaryButton} onClick={() => { setClassSelected(false); setStudents([]); setStudentSearch(''); }}><FaHistory /> Behaviour history</button>
            <button type="button" className={styles.primaryButton} onClick={openClassSelection} disabled={!classes.length}>Change selection</button>
          </div>
        </div>}
        {error && <p className={styles.errorBanner} role="alert">{error}</p>}
        {notice && <p className={styles.successBanner} role="status">{notice}</p>}
        {parentSmsPrompt && <aside className={styles.parentSmsFollowup} role="status">
          <span className={styles.parentSmsFollowupIcon}><FaMobileAlt /></span>
          <div><strong>Parent notification draft is ready</strong><p>It was saved to Pending. Do you want to review and send it now?</p></div>
          <div className={styles.parentSmsFollowupActions}>
            <button type="button" className={styles.primaryButton} onClick={() => onParentSmsPrepared?.(parentSmsPrompt)}><FaMobileAlt /> Open pending message</button>
            <button type="button" className={styles.linkButton} onClick={() => setParentSmsPrompt(null)}>Later</button>
          </div>
        </aside>}
        {classSelected && <div className={styles.conductSummary}><strong>Maximum marks: 40</strong><span>Remaining marks: shown beside each learner</span></div>}
        {classSelected && <div className={styles.conductRosterToolbar}>
          <label className={styles.conductRosterSearch}>Search learners in {className}
            <input
              type="search"
              aria-label={`Search learners in ${className}`}
              value={studentSearch}
              onChange={(event) => setStudentSearch(event.target.value)}
              placeholder="Name or student ID"
              disabled={loading || !students.length}
            />
          </label>
          <span>{visibleStudents.length} of {students.length} learner(s)</span>
        </div>}
        {classSelected && (
          loading ? <p className={styles.loading}>Loading behaviour marks…</p> : visibleStudents.length ? (
          <div className={styles.tableWrap}><table className={`${styles.table} ${styles.conductMarksTable}`}>
            <thead><tr><th>Class</th><th>Student</th><th>Behaviour / Conduite</th><th>Marks to deduct</th><th>Reason / description</th><th>Action</th><th>Deduction history</th></tr></thead>
            <tbody>{visibleStudents.map((student) => {
              const studentKey = String(student._id);
              const draft = deductionDrafts[studentKey] || { points: '', reason: '' };
              const conduct = student.conduct || { marks: 40, maximumMarks: 40, deductions: [] };
              const availableMarks = conduct.marks ?? 40;
              const deductionPoints = Number(draft.points);
              const savedSmsDraft = parentSmsDraftsByStudent[`${academicYear}|${term}|${className}|${studentKey}`];
              const canApplyDeduction = Number.isFinite(deductionPoints)
                && deductionPoints > 0
                && deductionPoints <= availableMarks
                && Boolean(draft.reason.trim());
              return (
                <tr key={student._id}>
                  <td data-label="Class">{student.class}</td>
                  <td data-label="Student"><strong>{student.name}</strong><small>{student.studentId || 'No student ID'}</small></td>
                  <td data-label="Behaviour / Conduite"><strong>{conduct.marks} / {conduct.maximumMarks}</strong><small>Remaining marks</small></td>
                  <td data-label="Marks to deduct"><input aria-label={`Marks to deduct for ${student.name}`} type="number" min="0.01" max={availableMarks} step="0.01" value={draft.points} onChange={(event) => updateDeductionDraft(studentKey, 'points', event.target.value)} placeholder="e.g. 5" disabled={savingStudentId === studentKey} /></td>
                  <td data-label="Reason / description"><textarea aria-label={`Reason for ${student.name}`} maxLength="500" rows="2" value={draft.reason} onChange={(event) => updateDeductionDraft(studentKey, 'reason', event.target.value)} placeholder="Explain the disciplinary incident" disabled={savingStudentId === studentKey} /></td>
                  <td data-label="Action"><div className={styles.conductActionStack}>
                    <button type="button" className={styles.primaryButton} disabled={!canApplyDeduction || Boolean(savingStudentId)} onClick={() => applyDeduction(student)}>{savingStudentId === studentKey ? 'Saving…' : 'Apply deduction'}</button>
                    {savedSmsDraft && (savedSmsDraft.parentGuardianPhone
                      ? <button type="button" className={styles.primaryButton} onClick={() => onParentSmsPrepared?.({ className, draftIds: [String(savedSmsDraft._id)], count: 1 })}><FaMobileAlt /> Review pending SMS</button>
                      : <span className={styles.parentSmsUnavailable}>Parent phone number is not recorded.</span>)}
                  </div></td>
                  <td data-label="Deduction history">{conduct.deductions.length ? conduct.deductions.map((deduction) => <div className={styles.conductHistoryItem} key={deduction.id}>
                    <span>−{deduction.points} · {deduction.reason}</span>{deduction.reversed ? <small>Restored · {formatDate(deduction.deductedAt)}</small> : <button type="button" className={styles.secondaryButton} disabled={reversingId === deduction.id} onClick={() => restoreDeduction(deduction)}><FaUndo /> Restore</button>}
                  </div>) : <span className={styles.noDeduction}>No deductions · 40/40</span>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ) : <EmptyState>{students.length ? 'No learners match your search.' : 'No students are enrolled in this class.'}</EmptyState>)}
        {classSelected && history.length > 0 && <p className={styles.conductHistoryCount}>Showing {history.length} conduct deduction record(s) for {term}, {academicYear}.</p>}
      </article>
      {classSelectionOpen && <div className={styles.dialogBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setClassSelectionOpen(false); }}>
        <section className={`${styles.modal} ${styles.conductClassDialog}`} role="dialog" aria-modal="true" aria-labelledby="conduct-class-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape') setClassSelectionOpen(false); }}>
          <p className={styles.attendanceDeductionIntro}>Behaviour marks register</p>
          <h2 id="conduct-class-dialog-title">Select class</h2>
          <p className={styles.attendanceDeductionIntro}>Choose a class, term, and academic year, then load its students.</p>
          <form className={styles.conductClassForm} onSubmit={loadClassSelection}>
            <label>Class
              <select autoFocus required value={classSelectionForm.className} onChange={(event) => setClassSelectionForm((current) => ({ ...current, className: event.target.value }))}>
                <option value="">Select class</option>
                {classes.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>Term
              <select required value={classSelectionForm.term} onChange={(event) => setClassSelectionForm((current) => ({ ...current, term: event.target.value }))}>
                {['Term 1', 'Term 2', 'Term 3'].map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>Academic year
              <input required value={classSelectionForm.academicYear} maxLength={9} pattern="[0-9]{4}-[0-9]{4}" placeholder="2026-2027" onChange={(event) => setClassSelectionForm((current) => ({ ...current, academicYear: event.target.value }))} />
            </label>
            {classSelectionError && <p className={styles.errorBanner} role="alert">{classSelectionError}</p>}
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => { setClassSelectionOpen(false); setClassSelectionError(''); }}>Cancel</button>
              <button type="submit" className={styles.primaryButton} disabled={!classSelectionForm.className || !classes.length}>Load students</button>
            </div>
          </form>
        </section>
      </div>}
    </div>
  );
};

export default DeanDisciplineDashboard;
