import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import LearnerAssessmentReport from '../components/LearnerAssessmentReport';
import ReportsModule from '../components/ReportsModule';
import AssessmentCompletionMonitor from '../components/AssessmentCompletionMonitor';
import DeanAttendanceDeductions from '../components/DeanAttendanceDeductions';
import ProfilePictureEditor from '../components/ProfilePictureEditor';
import StudentSupportPlans from '../components/StudentSupportPlans';
import NotificationBell from '../components/NotificationBell';
import api from '../services/api';
import { downloadClassPerformance, printAllClassPerformance, printClassPerformance } from '../utils/classPerformance';
import PortalMessages from '../components/PortalMessages';
import styles from './DeanStudiesDashboard.module.css';
import {
  FaArrowRight,
  FaBell,
  FaBookOpen,
  FaCalendarAlt,
  FaChartBar,
  FaChartLine,
  FaCheckCircle,
  FaChevronDown,
  FaClipboardCheck,
  FaCog,
  FaDownload,
  FaEnvelope,
  FaExclamationTriangle,
  FaFileAlt,
  FaFilter,
  FaGraduationCap,
  FaInfoCircle,
  FaLock,
  FaPaperPlane,
  FaPlus,
  FaSchool,
  FaSearch,
  FaSignOutAlt,
  FaSyncAlt,
  FaTimes,
  FaTrophy,
  FaUserClock,
  FaUserGraduate,
  FaUsers
} from 'react-icons/fa';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';

const SECTION_DETAILS = {
  Dashboard: 'A live view of academic performance, attendance coverage, and school activity.',
  'Academic Reports': 'Export a performance summary built from recorded assessment marks.',
  'Reports Module': 'Generate categorized attendance, assessment, termly, and annual school reports.',
  'Marks Management': 'Review recorded marks, assessment totals, and teacher submissions.',
  'Attendance & Deductions': 'Record class attendance and apply reversible mark deductions for late or absent students.',
  'Assessment Completion': 'Find missing assessment submissions from assigned learner rosters.',
  'Performance Analysis': 'Compare normalized subject, term, and class performance.',
  'Student Support': 'Create and track focused academic support plans for learners.',
  'Curriculum & Subjects': 'Assign multiple teachers to modules in each class. Assessment marks from those teachers feed the learner report cards.',
  'Student Records': 'Search students and maintain their current class assignments.',
  Classes: 'Assign one class teacher as the class leader. Module teacher assignments are managed separately.',
  'Teachers Overview': 'Review new teacher account requests, assign teachers, and see recorded academic activity.',
  'Class Performance': 'Compare current class performance from valid mark records.',
  'Alerts & Notifications': 'Review academic attention items and account notifications.',
  Messages: 'Communicate with school leadership and teaching staff.',
  Settings: 'Manage your dean account profile and password.',
  'Help & Support': 'Understand how the portal calculates and displays academic data.'
};

const getInitials = (name = '') => name
  .split(/\s+/)
  .filter(Boolean)
  .map((part) => part[0])
  .join('')
  .slice(0, 2)
  .toUpperCase();

const formatNumber = (value) => Number(value || 0).toLocaleString();
const formatPercent = (value) => (
  value === null || value === undefined || !Number.isFinite(value) ? '—' : `${value}%`
);
const formatDate = (value, options = { day: '2-digit', month: 'short', year: 'numeric' }) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-GB', options).format(date);
};
const formatDateTime = (value) => formatDate(value, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});
const getErrorMessage = (error, fallback) => (
  error.response?.data?.message || fallback
);
const compactParams = (filters) => Object.fromEntries(
  Object.entries(filters).filter(([, value]) => value !== '' && value !== null && value !== undefined)
);

const useReducedMotion = () => {
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reducedMotion;
};

const Panel = ({ title, icon, action, children, className = '', ...props }) => {
  const titleId = useId();
  return (
    <section className={`${styles.panel} ${className}`} aria-labelledby={titleId} {...props}>
      {(title || action) && (
        <div className={styles.panelHeader}>
          <div className={styles.panelTitle}>
            {icon && <span className={styles.panelIcon} aria-hidden="true">{icon}</span>}
            <h3 id={titleId}>{title}</h3>
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
};

const StateView = ({ loading, error, onRetry, empty, emptyTitle = 'No records yet', emptyText = 'Data will appear here when it is available.', children }) => {
  if (loading) {
    return (
      <div className={styles.loadingState} role="status" aria-label="Loading data">
        <div className={styles.skeletonWide} />
        <div className={styles.skeletonRow} />
        <div className={styles.skeletonRow} />
        <div className={styles.skeletonRowShort} />
        <span>Loading live school data…</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className={styles.errorState} role="alert">
        <FaExclamationTriangle aria-hidden="true" />
        <div><h3>Unable to load this section</h3><p>{error}</p></div>
        {onRetry && <button type="button" className={styles.secondaryButton} onClick={onRetry}><FaSyncAlt /> Try again</button>}
      </div>
    );
  }
  if (empty) {
    return (
      <div className={styles.emptyState}>
        <FaInfoCircle aria-hidden="true" />
        <h3>{emptyTitle}</h3>
        <p>{emptyText}</p>
      </div>
    );
  }
  return children;
};

const StatCard = ({ label, value, detail, icon, tone = 'blue', delay = 0, reducedMotion }) => (
  <article className={`${styles.statCard} ${styles[`tone${tone}`]}`} style={{ animationDelay: reducedMotion ? '0ms' : `${delay}ms` }}>
    <div className={styles.statCardTop}>
      <span className={styles.statIcon}>{icon}</span>
      <span className={styles.liveLabel}><span /> Live</span>
    </div>
    <p>{label}</p>
    <strong>{value}</strong>
    <small>{detail}</small>
  </article>
);

const Pagination = ({ page, pages, total, onChange }) => {
  if (!total) return null;
  return (
    <div className={styles.pagination}>
      <span>{formatNumber(total)} records · Page {page} of {pages}</span>
      <div>
        <button type="button" className={styles.secondaryButton} disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
        <button type="button" className={styles.secondaryButton} disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
      </div>
    </div>
  );
};

const TableWrap = ({ label, children }) => (
  <div className={styles.tableWrap} role="region" aria-label={label} tabIndex={0}>
    {children}
  </div>
);

const ConfirmDialog = ({ open, title, description, confirmLabel, onConfirm, onClose }) => {
  const dialogRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    const focusable = dialog?.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    focusable?.[0]?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab' || !focusable?.length) return;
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
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [onClose, open]);

  if (!open) return null;
  return (
    <div className={styles.dialogBackdrop} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={styles.logoutDialog} role="dialog" aria-modal="true" aria-labelledby="logout-title" ref={dialogRef}>
        <div className={styles.dialogIcon}><FaSignOutAlt aria-hidden="true" /></div>
        <h2 id="logout-title">{title}</h2>
        <p>{description}</p>
        <div className={styles.dialogActions}>
          <button type="button" className={styles.cancelButton} onClick={onClose}>Cancel</button>
          <button type="button" className={styles.logoutButton} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </section>
    </div>
  );
};

const FilterSelect = ({ label, value, onChange, options, allLabel = 'All' }) => (
  <label className={styles.filterField}>
    <span>{label}</span>
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{allLabel}</option>
      {options.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>
  </label>
);

const ReportBuilder = ({ options, performance, summary }) => {
  const [filters, setFilters] = useState({ term: '', className: '', subject: '' });
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const exportReport = async (event) => {
    event.preventDefault();
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const response = await api.get('/dean-studies/reports/export', {
        params: { reportType: summary ? 'summary' : 'marks', ...compactParams(filters) },
        responseType: 'blob'
      });
      if (response.data.type?.includes('application/json')) {
        const payload = JSON.parse(await response.data.text());
        throw new Error(payload.message || 'Unable to generate this report.');
      }
      const url = URL.createObjectURL(new Blob([response.data], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `mubuga-${summary ? 'performance-summary' : 'marks-register'}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice('Your CSV report was generated from the current database.');
    } catch (exportError) {
      setError(getErrorMessage(exportError, 'Unable to generate this report.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className={styles.reportLayout}>
      <Panel title={summary ? 'Performance summary report' : 'Detailed marks register'} icon={<FaFileAlt />}>
        <p className={styles.panelDescription}>
          {summary
            ? 'Includes normalized averages, mark pass rates, and subject and term breakdowns.'
            : 'Includes student IDs, classes, assessments, raw marks, totals, percentages, and recording teachers.'}
        </p>
        <form className={styles.reportForm} onSubmit={exportReport}>
          <FilterSelect label="Academic term" value={filters.term} onChange={(term) => setFilters({ ...filters, term })} options={options.terms || []} allLabel="All recorded terms" />
          <FilterSelect label="Class" value={filters.className} onChange={(className) => setFilters({ ...filters, className })} options={options.classes || []} allLabel="All classes" />
          <FilterSelect label="Subject" value={filters.subject} onChange={(subject) => setFilters({ ...filters, subject })} options={options.subjects || []} allLabel="All subjects" />
          <div className={styles.exportFormat}>
            <span>Export format</span>
            <strong><FaFileAlt /> CSV spreadsheet</strong>
          </div>
          {error && <p className={styles.errorNote} role="alert">{error}</p>}
          {notice && <p className={styles.successNote} role="status">{notice}</p>}
          <button type="submit" className={styles.primaryButton} disabled={exporting}>
            {exporting ? <FaSyncAlt className={styles.spinning} /> : <FaDownload />}
            {exporting ? 'Generating report…' : 'Generate CSV report'}
          </button>
        </form>
      </Panel>
      <Panel title="Current report scope" icon={<FaClipboardCheck />}>
        <div className={styles.metricGrid}>
          <div><span>Valid mark records</span><strong>{formatNumber(performance?.markRecords)}</strong></div>
          <div><span>Students with marks</span><strong>{formatNumber(performance?.studentsWithMarks)}</strong></div>
          <div><span>Recorded terms</span><strong>{formatNumber(options.terms?.length)}</strong></div>
        </div>
        <div className={styles.infoCallout}>
          <FaInfoCircle />
          <p>Report cards are saved to shared history after generation so the Headmaster and Dean of Studies can reopen and review them later.</p>
        </div>
        <div className={styles.reportChecklist}>
          <span><FaCheckCircle /> Percentages use each mark’s recorded total.</span>
          <span><FaCheckCircle /> Invalid totals are excluded from performance summaries.</span>
          <span><FaCheckCircle /> Class filters use each student’s current class.</span>
        </div>
      </Panel>
    </div>
  );
};

const DeanStudiesDashboard = () => {
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const [userInfo, setUserInfo] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('userInfo') || 'null');
    } catch {
      localStorage.removeItem('userInfo');
      return null;
    }
  });
  const [activeSection, setActiveSection] = useState('Dashboard');
  const [now, setNow] = useState(new Date());
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sectionLoading, setSectionLoading] = useState(true);
  const [sectionError, setSectionError] = useState('');
  const [overview, setOverview] = useState(null);
  const [performanceData, setPerformanceData] = useState(null);
  const [reportPerformanceData, setReportPerformanceData] = useState(null);
  const [classPerformanceData, setClassPerformanceData] = useState(null);
  const [performanceFilters, setPerformanceFilters] = useState({ term: '', className: '', subject: '' });
  const [atRiskData, setAtRiskData] = useState({ total: 0, students: [] });
  const [marksData, setMarksData] = useState({ marks: [], options: { terms: [], classes: [], subjects: [] }, total: 0, page: 1, pages: 1 });
  const [markFilters, setMarkFilters] = useState({ term: '', className: '', subject: '', search: '', page: 1 });
  const [markSearch, setMarkSearch] = useState('');
  const [reportOptions, setReportOptions] = useState({ terms: [], classes: [], subjects: [] });
  const [modules, setModules] = useState([]);
  const [moduleOptions, setModuleOptions] = useState({ teachers: [], classes: [], trades: [] });
  const [moduleForm, setModuleForm] = useState({ name: '', code: '', description: '' });
  const [assignmentForm, setAssignmentForm] = useState({ tradeId: '', level: '', moduleId: '', teacherId: '', className: '', competencySection: '', weight: '10' });
  const [availableCompetencyCategories, setAvailableCompetencyCategories] = useState([]);
  const [curriculumSaving, setCurriculumSaving] = useState(false);
  const [removingAssignmentId, setRemovingAssignmentId] = useState('');
  const [curriculumError, setCurriculumError] = useState('');
  const [curriculumNotice, setCurriculumNotice] = useState('');
  const [curriculumForm, setCurriculumForm] = useState('');
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [classForm, setClassForm] = useState('');
  const [classFormOpen, setClassFormOpen] = useState(false);
  const [classSaving, setClassSaving] = useState(false);
  const [classError, setClassError] = useState('');
  const [classNotice, setClassNotice] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [directoryClassFilter, setDirectoryClassFilter] = useState('');
  const [assigningStudentId, setAssigningStudentId] = useState('');
  const [studentFeedback, setStudentFeedback] = useState(null);
  const [classTeacherSavingName, setClassTeacherSavingName] = useState('');
  const [classTeacherFeedback, setClassTeacherFeedback] = useState(null);
  const [supportRequest, setSupportRequest] = useState({ studentId: '', requestId: 0 });
  const [teachers, setTeachers] = useState([]);
  const [pendingTeachers, setPendingTeachers] = useState([]);
  const [teacherApprovalAction, setTeacherApprovalAction] = useState(null);
  const [teacherApprovalError, setTeacherApprovalError] = useState('');
  const [teacherApprovalNotice, setTeacherApprovalNotice] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [notificationSavingId, setNotificationSavingId] = useState('');
  const [notificationNotice, setNotificationNotice] = useState('');
  const [profile, setProfile] = useState(null);
  const [settingsForm, setSettingsForm] = useState({ name: '', currentPassword: '', newPassword: '' });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [settingsNotice, setSettingsNotice] = useState('');
  const profileMenuRef = useRef(null);
  const profileButtonRef = useRef(null);

  useEffect(() => {
    if (!classFormOpen) return undefined;
    const previousBodyOverflow = document.body.style.overflow;
    const previousPageOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousPageOverflow;
    };
  }, [classFormOpen]);

  const authorized = Boolean(userInfo?.token && userInfo.role === 'dean_of_studies');

  const handleApiError = useCallback((error, fallback) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('userInfo');
      setUserInfo(null);
      navigate('/', { replace: true });
    }
    return getErrorMessage(error, fallback);
  }, [navigate]);

  const closeLogout = useCallback(() => setLogoutOpen(false), []);

  const handleProfileMenuKeyDown = (event) => {
    const items = [...event.currentTarget.querySelectorAll('[role="menuitem"]')];
    const currentIndex = items.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      setProfileOpen(false);
      profileButtonRef.current?.focus();
      return;
    }
    if (!items.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = (currentIndex + direction + items.length) % items.length;
      items[nextIndex].focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      items[event.key === 'Home' ? 0 : items.length - 1].focus();
    }
  };

  const navigateTo = useCallback((section) => {
    setActiveSection(section);
    setProfileOpen(false);
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [reducedMotion]);

  const openSupportPlan = useCallback((studentId = '') => {
    setSupportRequest((current) => ({ studentId, requestId: current.requestId + 1 }));
    navigateTo('Student Support');
  }, [navigateTo]);

  useEffect(() => {
    if (!authorized) navigate('/', { replace: true });
  }, [authorized, navigate]);

  useEffect(() => {
    if (curriculumForm !== 'assignment' || !assignmentForm.className) {
      setAvailableCompetencyCategories([]);
      return undefined;
    }
    let active = true;
    api.get('/dean-studies/competency-categories', { params: { className: assignmentForm.className, tradeId: assignmentForm.tradeId } })
      .then(({ data }) => {
        if (!active) return;
        const categories = data.categories || [];
        setAvailableCompetencyCategories(categories);
        setAssignmentForm((current) => ({
          ...current,
          competencySection: categories.some((item) => item.name === current.competencySection)
            ? current.competencySection
            : categories[0]?.name || ''
        }));
      })
      .catch(() => { if (active) setAvailableCompetencyCategories([]); });
    return () => { active = false; };
  }, [curriculumForm, assignmentForm.className, assignmentForm.tradeId]);

  useEffect(() => {
    const expireSession = () => {
      localStorage.removeItem('userInfo');
      setUserInfo(null);
      navigate('/', { replace: true });
    };
    const syncSession = () => {
      try {
        const storedUser = JSON.parse(localStorage.getItem('userInfo') || 'null');
        if (!storedUser?.token || storedUser.role !== 'dean_of_studies') {
          expireSession();
          return;
        }
        setUserInfo((current) => (
          current?.token === storedUser.token
          && current?.name === storedUser.name
          && current?.profilePic === storedUser.profilePic
            ? current
            : storedUser
        ));
      } catch {
        expireSession();
      }
    };
    window.addEventListener('auth-session-expired', expireSession);
    window.addEventListener('storage', syncSession);
    window.addEventListener('focus', syncSession);
    return () => {
      window.removeEventListener('auth-session-expired', expireSession);
      window.removeEventListener('storage', syncSession);
      window.removeEventListener('focus', syncSession);
    };
  }, [navigate]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    document.title = activeSection === 'Dashboard'
      ? 'Dean of Studies Portal | Mubuga SMS'
      : `${activeSection} | Mubuga SMS`;
  }, [activeSection]);

  useEffect(() => {
    if (!profileOpen) return undefined;
    profileMenuRef.current?.querySelector('[role="menuitem"]')?.focus();
    const closeMenu = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) setProfileOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setProfileOpen(false);
      profileButtonRef.current?.focus();
    };
    document.addEventListener('mousedown', closeMenu);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeMenu);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [profileOpen]);

  useEffect(() => {
    if (!authorized) return undefined;
    if (['Performance Analysis', 'Marks Management', 'Attendance & Deductions', 'Assessment Completion', 'Reports Module', 'Generate Reports', 'Student Support', 'Help & Support'].includes(activeSection)) {
      setSectionLoading(false);
      setSectionError('');
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    const config = { signal: controller.signal };
    setSectionLoading(true);
    setSectionError('');

    const load = async () => {
      switch (activeSection) {
        case 'Dashboard': {
          const { data } = await api.get('/dean-studies/overview', config);
          if (active) setOverview(data);
          break;
        }
        case 'Alerts & Notifications': {
          const [overviewResponse, notificationResponse] = await Promise.all([
            api.get('/dean-studies/overview', config),
            api.get('/dean-studies/notifications', config)
          ]);
          if (active) {
            setOverview(overviewResponse.data);
            setNotifications(Array.isArray(notificationResponse.data) ? notificationResponse.data : []);
          }
          break;
        }
        case 'Academic Reports': {
          const [optionsResponse, performanceResponse] = await Promise.all([
            api.get('/dean-studies/academic-options', config),
            api.get('/dean-studies/performance', config)
          ]);
          if (active) {
            setReportOptions(optionsResponse.data);
            setReportPerformanceData(performanceResponse.data);
          }
          break;
        }
        case 'Curriculum & Subjects': {
          const [moduleResponse, optionsResponse] = await Promise.all([
            api.get('/dean-studies/modules', config),
            api.get('/dean-studies/module-options', config)
          ]);
          if (active) {
            setModules(Array.isArray(moduleResponse.data) ? moduleResponse.data : []);
            setModuleOptions(optionsResponse.data);
          }
          break;
        }
        case 'Classes': {
          const [classResponse, optionsResponse] = await Promise.all([
            api.get('/dean-studies/classes', config),
            api.get('/dean-studies/module-options', config)
          ]);
          if (active) {
            setClasses(Array.isArray(classResponse.data) ? classResponse.data : []);
            setModuleOptions(optionsResponse.data);
          }
          break;
        }
        case 'Student Records': {
          const [classResponse, studentResponse] = await Promise.all([
            api.get('/dean-studies/classes', config),
            api.get('/student-directory/records', config)
          ]);
          if (active) {
            setClasses(Array.isArray(classResponse.data) ? classResponse.data : []);
            setStudents(Array.isArray(studentResponse.data) ? studentResponse.data : []);
          }
          break;
        }
        case 'Teachers Overview': {
          const [teacherResponse, pendingResponse] = await Promise.all([
            api.get('/dean-studies/teachers', config),
            api.get('/dean-studies/teacher-accounts/pending', config)
          ]);
          if (active) {
            setTeachers(Array.isArray(teacherResponse.data) ? teacherResponse.data : []);
            setPendingTeachers(Array.isArray(pendingResponse.data) ? pendingResponse.data : []);
          }
          break;
        }
        case 'Class Performance': {
          const [classResponse, performanceResponse] = await Promise.all([
            api.get('/dean-studies/classes', config),
            api.get('/dean-studies/performance', config)
          ]);
          if (active) {
            setClasses(Array.isArray(classResponse.data) ? classResponse.data : []);
            setClassPerformanceData(performanceResponse.data);
          }
          break;
        }
        case 'Messages':
          break;
        case 'Settings': {
          const { data } = await api.get('/dean-studies/profile', config);
          if (active) {
            setProfile(data);
            setSettingsForm({ name: data.name || '', currentPassword: '', newPassword: '' });
          }
          break;
        }
        default:
          break;
      }
    };

    load()
      .catch((error) => {
        if (active && error.code !== 'ERR_CANCELED') setSectionError(handleApiError(error, 'Unable to load live school data.'));
      })
      .finally(() => {
        if (active) setSectionLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeSection, authorized, handleApiError, refreshKey]);

  useEffect(() => {
    if (!authorized || activeSection !== 'Performance Analysis') return undefined;
    const controller = new AbortController();
    let active = true;
    const config = { params: compactParams(performanceFilters), signal: controller.signal };
    setSectionLoading(true);
    setSectionError('');
    Promise.all([
      api.get('/dean-studies/performance', config),
      api.get('/dean-studies/at-risk-students', config)
    ])
      .then(([performanceResponse, riskResponse]) => {
        if (!active) return;
        setPerformanceData(performanceResponse.data);
        setAtRiskData(riskResponse.data);
      })
      .catch((error) => {
        if (active && error.code !== 'ERR_CANCELED') setSectionError(handleApiError(error, 'Unable to load performance analysis.'));
      })
      .finally(() => {
        if (active) setSectionLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeSection, authorized, handleApiError, performanceFilters, refreshKey]);

  useEffect(() => {
    if (!authorized || activeSection !== 'Marks Management') return undefined;
    const controller = new AbortController();
    let active = true;
    const config = { params: { ...compactParams(markFilters), limit: 20 }, signal: controller.signal };
    setSectionLoading(true);
    setSectionError('');
    api.get('/dean-studies/marks', config)
      .then(({ data }) => {
        if (active) setMarksData(data);
      })
      .catch((error) => {
        if (active && error.code !== 'ERR_CANCELED') setSectionError(handleApiError(error, 'Unable to load recorded marks.'));
      })
      .finally(() => {
        if (active) setSectionLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeSection, authorized, handleApiError, markFilters, refreshKey]);

  const confirmLogout = () => {
    localStorage.removeItem('userInfo');
    setUserInfo(null);
    navigate('/');
  };

  const handleCreateModule = async (event) => {
    event.preventDefault();
    setCurriculumError('');
    setCurriculumNotice('');
    setCurriculumSaving(true);
    try {
      const { data } = await api.post('/dean-studies/modules', moduleForm);
      setModules((current) => [...current, { ...data, assignments: [] }].sort((a, b) => a.name.localeCompare(b.name)));
      setModuleForm({ name: '', code: '', description: '' });
      setCurriculumForm('');
      setCurriculumNotice(`${data.name} was added to the curriculum.`);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setCurriculumError(handleApiError(error, 'Unable to create the module.'));
    } finally {
      setCurriculumSaving(false);
    }
  };

  const handleAssignModule = async (event) => {
    event.preventDefault();
    setCurriculumError('');
    setCurriculumNotice('');
    setCurriculumSaving(true);
    try {
      const { data } = await api.post(`/dean-studies/modules/${assignmentForm.moduleId}/assignments`, {
        tradeId: assignmentForm.tradeId,
        level: assignmentForm.level,
        teacherId: assignmentForm.teacherId,
        className: assignmentForm.className,
        competencySection: assignmentForm.competencySection,
        weight: Number(assignmentForm.weight)
      });
      setModules((current) => current.map((module) => (
        module._id === assignmentForm.moduleId
          ? {
            ...module,
            assignments: (module.assignments || []).some((assignment) => assignment._id === data._id)
              ? module.assignments.map((assignment) => assignment.className === data.className
                ? { ...assignment, competencySection: data.competencySection, weight: data.weight }
                : assignment)
              : [
                ...(module.assignments || []).map((assignment) => assignment.className === data.className
                  ? { ...assignment, competencySection: data.competencySection, weight: data.weight }
                  : assignment),
                data
              ]
          }
          : module
      )));
      setAssignmentForm({ tradeId: '', level: '', moduleId: '', teacherId: '', className: '', competencySection: '', weight: '10' });
      setAvailableCompetencyCategories([]);
      setCurriculumForm('');
      setCurriculumNotice(`Module assigned to the teacher for ${assignmentForm.level}. The class and module are now linked to this trade.`);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setCurriculumError(handleApiError(error, 'Unable to assign this module.'));
    } finally {
      setCurriculumSaving(false);
    }
  };

  const handleRemoveModuleAssignment = async (moduleId, assignmentId) => {
    setCurriculumError('');
    setCurriculumNotice('');
    setRemovingAssignmentId(assignmentId);
    try {
      await api.delete(`/dean-studies/modules/${moduleId}/assignments/${assignmentId}`);
      setModules((current) => current.map((module) => (
        module._id === moduleId
          ? { ...module, assignments: (module.assignments || []).filter((assignment) => assignment._id !== assignmentId) }
          : module
      )));
      setCurriculumNotice('Module assignment removed.');
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setCurriculumError(handleApiError(error, 'Unable to remove this assignment.'));
    } finally {
      setRemovingAssignmentId('');
    }
  };

  const getAssignedModuleWeight = (moduleId, className) => {
    const assignment = modules.find((module) => module._id === moduleId)?.assignments
      ?.find((item) => item.className?.toLowerCase() === className?.toLowerCase());
    return String(Number(assignment?.weight) || 10);
  };

  const handleCreateClass = async (event) => {
    event.preventDefault();
    setClassError('');
    setClassNotice('');
    setClassSaving(true);
    try {
      const { data } = await api.post('/dean-studies/classes', { name: classForm });
      setClasses((current) => [...current, data].sort((left, right) => left.name.localeCompare(right.name)));
      setClassForm('');
      setClassFormOpen(false);
      setClassNotice(`Class ${data.name} was created.`);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setClassError(handleApiError(error, 'Unable to create the class.'));
    } finally {
      setClassSaving(false);
    }
  };

  const handleAssignClassTeacher = async (className, teacherId) => {
    setClassTeacherFeedback(null);
    setClassTeacherSavingName(className);
    try {
      const { data } = await api.patch('/dean-studies/classes/class-teacher', { className, teacherId });
      setClasses((current) => current.map((schoolClass) => (
        schoolClass.name.toLowerCase() === data.name.toLowerCase()
          ? { ...schoolClass, _id: data._id, classTeacher: data.classTeacher }
          : schoolClass
      )));
      setClassTeacherFeedback({ className, type: 'success', message: teacherId ? 'Class teacher saved' : 'Class teacher removed' });
    } catch (error) {
      setClassTeacherFeedback({ className, type: 'error', message: handleApiError(error, 'Unable to save the class teacher.') });
    } finally {
      setClassTeacherSavingName('');
    }
  };

  const handleAssignStudent = async (studentId, className) => {
    const previousStudent = students.find((student) => student._id === studentId);
    setStudentFeedback(null);
    setAssigningStudentId(studentId);
    try {
      const { data } = await api.patch(`/dean-studies/students/${studentId}/class`, { className });
      setStudents((current) => current.map((student) => (
        student._id === studentId ? { ...student, class: data.class } : student
      )));
      setClasses((current) => current.map((schoolClass) => {
        let studentCount = schoolClass.studentCount;
        if (schoolClass.name === previousStudent?.class) studentCount -= 1;
        if (schoolClass.name === data.class) studentCount += 1;
        return { ...schoolClass, studentCount: Math.max(0, studentCount) };
      }));
      setStudentFeedback({ studentId, type: 'success', message: 'Class saved' });
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setStudentFeedback({ studentId, type: 'error', message: handleApiError(error, 'Unable to assign the student.') });
    } finally {
      setAssigningStudentId('');
    }
  };

  const reviewTeacherAccount = async (teacher, approvalStatus) => {
    setTeacherApprovalError('');
    setTeacherApprovalNotice('');
    setTeacherApprovalAction({ id: teacher._id, approvalStatus });
    try {
      const { data } = await api.patch(`/dean-studies/teacher-accounts/${teacher._id}/approval`, { approvalStatus });
      setPendingTeachers((current) => current.filter((item) => item._id !== teacher._id));
      if (approvalStatus === 'Approved') {
        setTeachers((current) => [...current, {
          ...data.teacher,
          assignments: [],
          assessmentCount: 0,
          markCount: 0
        }].sort((left, right) => left.name.localeCompare(right.name)));
      }
      setTeacherApprovalNotice(`${data.teacher.name}'s teacher account was ${approvalStatus.toLowerCase()}.`);
    } catch (error) {
      setTeacherApprovalError(handleApiError(error, 'Unable to update this teacher account.'));
    } finally {
      setTeacherApprovalAction(null);
    }
  };

  const markNotificationRead = async (notificationId, readAll = false) => {
    setNotificationSavingId(readAll ? 'all' : notificationId);
    setNotificationNotice('');
    try {
      if (readAll) {
        await api.patch('/dean-studies/notifications/read-all');
        setNotifications((current) => current.map((notification) => ({ ...notification, isRead: true })));
        setNotificationNotice('All notifications were marked as read.');
      } else {
        const { data } = await api.patch(`/dean-studies/notifications/${notificationId}/read`);
        setNotifications((current) => current.map((notification) => notification._id === notificationId ? data : notification));
      }
      setOverview((current) => current ? { ...current, unreadNotifications: readAll ? 0 : Math.max(0, current.unreadNotifications - 1) } : current);
    } catch (error) {
      setNotificationNotice(handleApiError(error, 'Unable to update this notification.'));
    } finally {
      setNotificationSavingId('');
    }
  };

  const saveProfilePicture = (profilePic) => {
    setProfile((current) => ({ ...current, profilePic }));
    const updatedUser = { ...userInfo, profilePic };
    localStorage.setItem('userInfo', JSON.stringify(updatedUser));
    setUserInfo(updatedUser);
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setSettingsError('');
    setSettingsNotice('');
    setSavingSettings(true);
    try {
      const payload = { name: settingsForm.name };
      if (settingsForm.currentPassword || settingsForm.newPassword) {
        payload.currentPassword = settingsForm.currentPassword;
        payload.newPassword = settingsForm.newPassword;
      }
      const { data } = await api.patch('/dean-studies/profile', payload);
      setProfile(data);
      setSettingsForm({ name: data.name, currentPassword: '', newPassword: '' });
      const updatedUser = { ...userInfo, name: data.name };
      localStorage.setItem('userInfo', JSON.stringify(updatedUser));
      setUserInfo(updatedUser);
      setSettingsNotice('Your account settings were saved.');
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setSettingsError(handleApiError(error, 'Unable to save your settings.'));
    } finally {
      setSavingSettings(false);
    }
  };

  const menuItems = [
    { name: 'Dashboard', icon: <FaChartBar /> },
    { name: 'Academic Reports', icon: <FaFileAlt /> },
    { name: 'Reports Module', icon: <FaClipboardCheck /> },
    { name: 'Generate Reports', icon: <FaDownload /> },
    { name: 'Marks Management', icon: <FaClipboardCheck /> },
    { name: 'Attendance & Deductions', icon: <FaUserClock /> },
    { name: 'Assessment Completion', icon: <FaClipboardCheck /> },
    { name: 'Performance Analysis', icon: <FaChartLine /> },
    { name: 'Student Support', icon: <FaUserClock /> },
    { name: 'Curriculum & Subjects', icon: <FaBookOpen /> },
    { name: 'Student Records', icon: <FaUsers /> },
    { name: 'Classes', icon: <FaSchool /> },
    { name: 'Teachers Overview', icon: <FaUserGraduate /> },
    { name: 'Class Performance', icon: <FaTrophy /> },
    { name: 'Alerts & Notifications', icon: <FaBell />, badge: overview?.unreadNotifications || undefined },
    { name: 'Messages', icon: <FaEnvelope />, badge: overview?.unreadMessages || undefined },
    { name: 'Settings', icon: <FaCog /> },
    { name: 'Help & Support', icon: <FaInfoCircle /> }
  ].map((item) => ({ ...item, active: item.name === activeSection }));

  const filteredStudents = useMemo(() => {
    const search = studentSearch.trim().toLowerCase();
    return students.filter((student) => (
      (!directoryClassFilter || student.class === directoryClassFilter)
      && (!search || `${student.name} ${student.studentId || ''} ${student.parentGuardianName || ''} ${student.parentGuardianPhone || ''}`.toLowerCase().includes(search))
    ));
  }, [directoryClassFilter, studentSearch, students]);

  const renderDashboard = () => {
    const totals = overview?.totals || {};
    const academic = overview?.academic || {};
    const attendance = overview?.attendanceToday || {};
    const performance = overview?.performance || { bySubject: [], byTerm: [], byClass: [] };
    const attendanceChart = attendance.totalStudents
      ? [
        { name: 'Marked', value: attendance.markedStudents || 0 },
        { name: 'Not marked', value: attendance.unmarkedStudents || 0 }
      ]
      : [];
    const unreadNotifications = overview?.unreadNotifications || 0;

    return (
      <div className={styles.dashboard}>
        <div className={styles.welcomeStrip}>
          <div>
            <span className={styles.eyebrow}>Academic command centre</span>
            <h2>Welcome back, {userInfo.name || 'Dean'}.</h2>
            <p>Every figure below comes from the school’s current academic records.</p>
          </div>
          <div className={styles.dataFreshness}>
            <span className={styles.pulseDot} />
            <div><strong>Database connected</strong><small>Updated {overview?.generatedAt ? formatDateTime(overview.generatedAt) : 'just now'}</small></div>
          </div>
        </div>

        <div className={styles.statsGrid}>
          <StatCard label="Total students" value={formatNumber(totals.students)} detail={`${formatNumber(totals.classes)} classes · ${formatNumber(totals.teachers)} teachers`} icon={<FaUsers />} tone="blue" delay={0} reducedMotion={reducedMotion} />
          <StatCard label="Overall average" value={formatPercent(academic.averagePercentage)} detail={`${formatNumber(academic.studentsWithMarks)} students with valid marks`} icon={<FaGraduationCap />} tone="green" delay={60} reducedMotion={reducedMotion} />
          <StatCard label="Mark pass rate" value={formatPercent(academic.passRate)} detail={`${formatNumber(academic.markRecords)} valid mark records`} icon={<FaTrophy />} tone="purple" delay={120} reducedMotion={reducedMotion} />
          <StatCard label="Students at risk" value={formatNumber(academic.atRiskStudents)} detail="Average below 50% across recorded marks" icon={<FaExclamationTriangle />} tone="orange" delay={180} reducedMotion={reducedMotion} />
        </div>

        <div className={styles.dashboardGrid}>
          <Panel title="Average performance by subject" icon={<FaChartBar />} className={styles.spanEight} action={<button type="button" className={styles.textButton} onClick={() => navigateTo('Performance Analysis')}>Full analysis <FaArrowRight /></button>}>
            <p className={styles.panelDescription}>Normalized percentage across all recorded terms and classes.</p>
            {performance.bySubject?.length ? (
              <div className={styles.chartContainer} role="img" aria-label="Bar chart showing average percentage by subject">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={performance.bySubject} margin={{ top: 12, right: 8, left: -18, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="subject" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-12} textAnchor="end" height={54} />
                    <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(value) => `${value}%`} />
                    <Tooltip formatter={(value) => [`${value}%`, 'Average']} contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 12px 30px rgba(15,23,42,.12)' }} />
                    <Bar dataKey="averagePercentage" name="Average percentage" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={42} isAnimationActive={!reducedMotion} animationDuration={650} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className={styles.emptyState}><FaChartBar /><h3>No performance data yet</h3><p>Recorded marks will appear here after teachers submit assessments.</p></div>
            )}
          </Panel>

          <Panel title="Today’s academic pulse" icon={<FaUserClock />} className={styles.spanFour}>
            <div className={styles.attendanceSummary}>
              <div className={styles.donutWrap}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart accessibilityLayer>
                    <Pie data={attendanceChart} dataKey="value" innerRadius={52} outerRadius={68} paddingAngle={3} stroke="none" isAnimationActive={!reducedMotion}>
                      <Cell fill="#2563eb" />
                      <Cell fill="#e2e8f0" />
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className={styles.donutCenter}><strong>{formatPercent(attendance.coveragePercentage)}</strong><span>marked</span></div>
              </div>
              <div className={styles.pulseMetrics}>
                <div><span>Present rate</span><strong>{formatPercent(attendance.presentRate)}</strong></div>
                <div><span>Students marked</span><strong>{formatNumber(attendance.markedStudents)} / {formatNumber(attendance.totalStudents)}</strong></div>
                <div><span>Serious incidents</span><strong>{formatNumber(overview?.discipline?.seriousIncidents)}</strong></div>
              </div>
            </div>
            <div className={styles.quickActions}>
              <button type="button" onClick={() => navigateTo('Generate Reports')}><FaDownload /><span>Generate reports</span><FaArrowRight /></button>
              <button type="button" onClick={() => openSupportPlan()}><FaUserClock /><span>Student support</span><FaArrowRight /></button>
              <button type="button" onClick={() => navigateTo('Marks Management')}><FaClipboardCheck /><span>Review marks</span><FaArrowRight /></button>
              <button type="button" onClick={() => navigateTo('Attendance & Deductions')}><FaUserClock /><span>Take attendance</span><FaArrowRight /></button>
              <button type="button" onClick={() => navigateTo('Messages')}><FaEnvelope /><span>Message leadership</span><FaArrowRight /></button>
            </div>
          </Panel>

          <Panel title="Class performance" icon={<FaSchool />} className={styles.spanSeven} action={<button type="button" className={styles.textButton} onClick={() => navigateTo('Class Performance')}>All classes <FaArrowRight /></button>}>
            <TableWrap label="Current class performance">
              <table className={styles.table}>
                <caption className={styles.srOnly}>Current class performance from valid mark records</caption>
                <thead><tr><th scope="col">Class</th><th scope="col">Students with marks</th><th scope="col">Average</th><th scope="col">Pass rate</th><th scope="col"><span className={styles.srOnly}>Actions</span></th></tr></thead>
                <tbody>
                  {performance.byClass?.map((item) => (
                    <tr key={item.className}>
                      <td><strong>{item.className}</strong></td>
                      <td>{formatNumber(item.studentsWithMarks)}</td>
                      <td><span className={styles.averageValue}>{formatPercent(item.averagePercentage)}</span></td>
                      <td>{formatPercent(item.passRate)}</td>
                      <td><button type="button" className={styles.tableButton} onClick={() => { setDirectoryClassFilter(item.className); navigateTo('Student Records'); }}>Students <FaArrowRight /></button></td>
                    </tr>
                  ))}
                  {!performance.byClass?.length && <tr><td colSpan="5"><div className={styles.inlineEmpty}>No class performance has been recorded yet.</div></td></tr>}
                </tbody>
              </table>
            </TableWrap>
          </Panel>

          <Panel title="Students at risk" icon={<FaExclamationTriangle />} className={styles.spanFive} action={<button type="button" className={styles.textButton} onClick={() => navigateTo('Performance Analysis')}>View criteria <FaArrowRight /></button>}>
            <p className={styles.panelDescription}>Students whose average is below 50% across valid recorded marks.</p>
            <div className={styles.riskList}>
              {overview?.atRiskStudents?.map((student) => (
                <div className={styles.riskItem} key={student._id}>
                  <span className={styles.avatarSmall}>{getInitials(student.name)}</span>
                  <div><strong>{student.name}</strong><small>{student.class} · {student.studentId || 'No ID'}</small></div>
                  <span className={styles.riskValue}>{formatPercent(student.averagePercentage)}</span>
                  <button type="button" className={styles.riskPlanButton} aria-label={`Create support plan for ${student.name}`} title="Create support plan" onClick={() => openSupportPlan(student._id)}><FaPlus /></button>
                </div>
              ))}
              {!overview?.atRiskStudents?.length && (
                <div className={styles.positiveEmpty}><FaCheckCircle /><div><strong>No academic risk flags</strong><p>No student with valid marks is currently below the 50% threshold.</p></div></div>
              )}
            </div>
          </Panel>

          <Panel title="Performance trend by term" icon={<FaChartLine />} className={styles.spanSeven}>
            {performance.byTerm?.length ? (
              <div className={styles.chartContainerCompact} role="img" aria-label="Line chart showing average percentage by term">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={performance.byTerm} margin={{ top: 16, right: 18, left: -18, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="term" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(value) => `${value}%`} />
                    <Tooltip formatter={(value) => [`${value}%`, 'Average']} />
                    <Line type="monotone" dataKey="averagePercentage" name="Average percentage" stroke="#2563eb" strokeWidth={3} dot={{ r: 5, fill: '#fff', strokeWidth: 3 }} activeDot={{ r: 7 }} isAnimationActive={!reducedMotion} animationDuration={700} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <div className={styles.emptyState}><FaChartLine /><h3>No term trend available</h3><p>At least one valid mark record is required.</p></div>}
          </Panel>

          <Panel title="Recent school activity" icon={<FaSyncAlt />} className={styles.spanFive}>
            <div className={styles.activityList}>
              {overview?.recentActivities?.map((activity) => (
                <div className={styles.activityItem} key={activity._id}>
                  <span className={styles.activityIcon}><FaCheckCircle /></span>
                  <div><p>{activity.action}</p><span>{activity.details || activity.actorName}</span><time>{formatDateTime(activity.createdAt)}</time></div>
                </div>
              ))}
              {!overview?.recentActivities?.length && <div className={styles.inlineEmpty}>No school activity has been recorded yet.</div>}
            </div>
          </Panel>

          <Panel title="Recent marks entered by teachers" icon={<FaClipboardCheck />} className={styles.spanFull} action={<button type="button" className={styles.textButton} onClick={() => navigateTo('Marks Management')}>View all marks <FaArrowRight /></button>}>
            <TableWrap label="Recently recorded assessment marks">
              <table className={styles.table}>
                <caption className={styles.srOnly}>Most recently recorded assessment marks</caption>
                <thead><tr><th scope="col">Student</th><th scope="col">Class</th><th scope="col">Assessment</th><th scope="col">Teacher</th><th scope="col">Score</th><th scope="col">Recorded</th></tr></thead>
                <tbody>
                  {overview?.recentMarks?.map((mark) => (
                    <tr key={mark._id}>
                      <td><strong>{mark.student?.name || 'Unknown student'}</strong><small className={styles.cellSubtext}>{mark.student?.studentId || 'No student ID'}</small></td>
                      <td>{mark.class || '—'}</td>
                      <td>{mark.subject}<small className={styles.cellSubtext}>{mark.assessmentName}</small></td>
                      <td>{mark.teacher?.name || '—'}</td>
                      <td><span className={mark.percentage !== null && mark.percentage < 50 ? styles.scoreLow : styles.scoreGood}>{formatPercent(mark.percentage)}</span><small className={styles.cellSubtext}>{mark.marks} / {mark.totalMarks}</small></td>
                      <td>{formatDateTime(mark.recordedAt)}</td>
                    </tr>
                  ))}
                  {!overview?.recentMarks?.length && <tr><td colSpan="6"><div className={styles.inlineEmpty}>No marks have been recorded yet.</div></td></tr>}
                </tbody>
              </table>
            </TableWrap>
          </Panel>
        </div>
        {unreadNotifications > 0 && <button type="button" className={styles.notificationFloat} onClick={() => navigateTo('Alerts & Notifications')}><FaBell /> You have {unreadNotifications} unread notification{unreadNotifications === 1 ? '' : 's'} <FaArrowRight /></button>}
      </div>
    );
  };

  const renderReports = () => (
    activeSection === 'Academic Reports'
      ? <ReportBuilder options={reportOptions} performance={reportPerformanceData} summary />
      : <LearnerAssessmentReport endpoint="/dean-studies/learner-reports" refreshKey={refreshKey} />
  );

  const renderMarks = () => {
    const options = marksData.options || { terms: [], classes: [], subjects: [] };
    const submitMarkSearch = (event) => {
      event.preventDefault();
      setMarkFilters((current) => ({ ...current, search: markSearch.trim(), page: 1 }));
    };
    const clearMarkFilters = () => {
      setMarkSearch('');
      setMarkFilters({ term: '', className: '', subject: '', search: '', page: 1 });
    };
    return (
      <Panel title="Recorded assessment marks" icon={<FaClipboardCheck />} action={<span className={styles.recordCount}>{formatNumber(marksData.total)} records</span>}>
        <form className={styles.filterToolbar} onSubmit={submitMarkSearch} role="search">
          <div className={styles.searchBox}>
            <FaSearch aria-hidden="true" />
            <input aria-label="Search marks by student" value={markSearch} onChange={(event) => {
              const search = event.target.value;
              setMarkSearch(search);
              setMarkFilters((current) => ({ ...current, search: search.trim(), page: 1 }));
            }} placeholder="Search student name or ID" />
            <button type="submit" className={styles.searchButton}>Search</button>
          </div>
          <div className={styles.filterGroup}>
            <FilterSelect label="Term" value={markFilters.term} onChange={(term) => setMarkFilters({ ...markFilters, term, page: 1 })} options={options.terms} />
            <FilterSelect label="Class" value={markFilters.className} onChange={(className) => setMarkFilters({ ...markFilters, className, page: 1 })} options={options.classes} />
            <FilterSelect label="Subject" value={markFilters.subject} onChange={(subject) => setMarkFilters({ ...markFilters, subject, page: 1 })} options={options.subjects} />
            {(markFilters.term || markFilters.className || markFilters.subject || markFilters.search || markSearch) && <button type="button" className={styles.clearButton} onClick={clearMarkFilters}><FaTimes /> Clear</button>}
          </div>
        </form>
        <StateView loading={sectionLoading} error={sectionError} onRetry={() => setRefreshKey((value) => value + 1)}>
          <div aria-busy={sectionLoading}>
            <TableWrap label="Recorded assessment marks">
              <table className={styles.table}>
                <caption className={styles.srOnly}>Recorded assessment marks with normalized percentages</caption>
                <thead><tr><th scope="col">Student</th><th scope="col">Class</th><th scope="col">Term</th><th scope="col">Subject</th><th scope="col">Assessment</th><th scope="col">Teacher</th><th scope="col">Deductions</th><th scope="col">Final score</th><th scope="col">Recorded</th></tr></thead>
                <tbody>
                  {marksData.marks.map((mark) => (
                    <tr key={mark._id}>
                      <td><strong>{mark.student?.name || 'Unknown student'}</strong><small className={styles.cellSubtext}>{mark.student?.studentId || 'No student ID'}</small></td>
                      <td>{mark.class || '—'}</td>
                      <td>{mark.term}</td>
                      <td>{mark.subject}</td>
                      <td>{mark.assessmentName}<small className={styles.cellSubtext}>{mark.assessment?.assessmentType || 'Assessment'}</small></td>
                      <td>{mark.teacher?.name || '—'}</td>
                      <td><span className={mark.deductionTotal > 0 ? styles.scoreLow : styles.mutedText}>−{formatNumber(mark.deductionTotal)}</span><small className={styles.cellSubtext}>Original {formatNumber(mark.originalMarks)}</small></td>
                      <td><span className={mark.percentage !== null && mark.percentage < 50 ? styles.scoreLow : styles.scoreGood}>{formatPercent(mark.percentage)}</span><small className={styles.cellSubtext}>{mark.marks} / {mark.totalMarks}</small></td>
                      <td>{formatDateTime(mark.recordedAt)}</td>
                    </tr>
                  ))}
                  {!marksData.marks.length && <tr><td colSpan="9"><div className={styles.inlineEmpty}>No marks match the current filters.</div></td></tr>}
                </tbody>
              </table>
            </TableWrap>
            <Pagination page={marksData.page} pages={marksData.pages} total={marksData.total} onChange={(page) => setMarkFilters({ ...markFilters, page })} />
          </div>
        </StateView>
      </Panel>
    );
  };

  const renderPerformance = () => {
    const options = performanceData?.options || { terms: [], classes: [], subjects: [] };
    return (
      <div className={styles.analysisLayout}>
        <Panel title="Analysis filters" icon={<FaFilter />}>
          <div className={styles.filterToolbar}>
            <div className={styles.filterGroup}>
              <FilterSelect label="Academic term" value={performanceFilters.term} onChange={(term) => setPerformanceFilters({ ...performanceFilters, term })} options={options.terms} />
              <FilterSelect label="Current class" value={performanceFilters.className} onChange={(className) => setPerformanceFilters({ ...performanceFilters, className })} options={options.classes} />
              <FilterSelect label="Subject" value={performanceFilters.subject} onChange={(subject) => setPerformanceFilters({ ...performanceFilters, subject })} options={options.subjects} />
              {(performanceFilters.term || performanceFilters.className || performanceFilters.subject) && <button type="button" className={styles.clearButton} onClick={() => setPerformanceFilters({ term: '', className: '', subject: '' })}><FaTimes /> Clear filters</button>}
            </div>
          </div>
        </Panel>
        <StateView loading={sectionLoading} error={sectionError} onRetry={() => setRefreshKey((value) => value + 1)}>
          <div aria-busy={sectionLoading}>
        <div className={styles.metricGridWide}>
          <div><span>Average percentage</span><strong>{formatPercent(performanceData?.averagePercentage)}</strong><small>Across {formatNumber(performanceData?.markRecords)} valid marks</small></div>
          <div><span>Mark pass rate</span><strong>{formatPercent(performanceData?.passRate)}</strong><small>Percentage of mark records at 50% or above</small></div>
          <div><span>Students with marks</span><strong>{formatNumber(performanceData?.studentsWithMarks)}</strong><small>Unique students in this selection</small></div>
          <div><span>Students at risk</span><strong>{formatNumber(performanceData?.atRiskStudents)}</strong><small>Student average below 50%</small></div>
        </div>
        <div className={styles.twoColumnGrid}>
          <Panel title="Subject comparison" icon={<FaChartBar />}>
            {performanceData?.bySubject?.length ? (
              <div className={styles.chartContainer} role="img" aria-label="Subject comparison bar chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={performanceData.bySubject} margin={{ top: 12, right: 8, left: -18, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="subject" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-12} textAnchor="end" height={54} />
                    <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(value) => [`${value}%`, 'Average']} />
                    <Legend />
                    <Bar dataKey="averagePercentage" name="Average percentage" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={38} isAnimationActive={!reducedMotion} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <div className={styles.emptyState}><FaChartBar /><h3>No subject data</h3><p>Try a different filter or record assessment marks first.</p></div>}
          </Panel>
          <Panel title="Term comparison" icon={<FaChartLine />}>
            {performanceData?.byTerm?.length ? (
              <div className={styles.chartContainer} role="img" aria-label="Term comparison line chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={performanceData.byTerm} margin={{ top: 16, right: 18, left: -18, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="term" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(value) => [`${value}%`, 'Average']} />
                    <Legend />
                    <Line type="monotone" dataKey="averagePercentage" name="Average percentage" stroke="#0f766e" strokeWidth={3} dot={{ r: 5 }} isAnimationActive={!reducedMotion} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <div className={styles.emptyState}><FaChartLine /><h3>No term data</h3><p>Term comparisons require valid recorded marks.</p></div>}
          </Panel>
        </div>
        <Panel title="Students below the 50% threshold" icon={<FaExclamationTriangle />} action={<span className={styles.recordCount}>{formatNumber(atRiskData.total)} students</span>}>
          <TableWrap label="Students below the 50 percent threshold">
            <table className={styles.table}>
              <caption className={styles.srOnly}>Students whose average percentage is below 50</caption>
              <thead><tr><th scope="col">Student</th><th scope="col">Class</th><th scope="col">Average</th><th scope="col">Mark records</th><th scope="col">Subjects</th><th scope="col">Terms</th><th scope="col"><span className={styles.srOnly}>Actions</span></th></tr></thead>
              <tbody>
                {atRiskData.students.map((student) => (
                  <tr key={student._id}>
                    <td><strong>{student.name}</strong><small className={styles.cellSubtext}>{student.studentId || 'No student ID'}</small></td>
                    <td>{student.class}</td>
                    <td><span className={styles.scoreLow}>{formatPercent(student.averagePercentage)}</span></td>
                    <td>{student.markRecords}</td>
                    <td>{student.subjects.join(', ') || '—'}</td>
                    <td>{student.terms.join(', ') || '—'}</td>
                    <td><button type="button" className={styles.tableButton} onClick={() => openSupportPlan(student._id)}><FaPlus /> Support plan</button></td>
                  </tr>
                ))}
                {!atRiskData.students.length && <tr><td colSpan="7"><div className={styles.positiveEmptyCompact}><FaCheckCircle /> No students with valid marks are below 50% in this selection.</div></td></tr>}
              </tbody>
            </table>
          </TableWrap>
        </Panel>
          </div>
        </StateView>
      </div>
    );
  };

  const renderCurriculum = () => {
    if (curriculumForm) {
      const creatingModule = curriculumForm === 'module';
      const availableTrades = moduleOptions.trades || [];
      const selectedTrade = availableTrades.find((trade) => String(trade._id) === assignmentForm.tradeId);
      const tradeLevelOptions = availableTrades.flatMap((trade) => (trade.levels || []).map((level) => ({
        tradeId: String(trade._id),
        tradeName: trade.name,
        level,
        value: `${trade._id}::${encodeURIComponent(level)}`
      })));
      const selectedTradeLevel = assignmentForm.level;
      const normalizeTradeLevel = (value) => String(value || '').match(/\d+/)?.[0] || String(value || '').replace(/\s+/g, '').toLowerCase();
      const availableAssignmentModules = selectedTrade ? modules : availableTrades.length ? [] : modules;
      const availableAssignmentClasses = selectedTrade
        ? (moduleOptions.classes || []).filter((className) => {
          const classLevel = String(className).match(/^L\s*\d+/i)?.[0];
          return Boolean(classLevel && selectedTradeLevel && normalizeTradeLevel(classLevel) === normalizeTradeLevel(selectedTradeLevel));
        })
        : availableTrades.length ? [] : moduleOptions.classes;
      return (
        <Panel title={creatingModule ? 'Add a curriculum module' : 'Assign a module to a teacher'} icon={creatingModule ? <FaPlus /> : <FaUserGraduate />} className={styles.focusedPanel}>
          {creatingModule ? (
            <form className={styles.stackedForm} onSubmit={handleCreateModule}>
              <label>Module name<input autoFocus className={styles.formControl} value={moduleForm.name} onChange={(event) => setModuleForm({ ...moduleForm, name: event.target.value })} maxLength="80" required /></label>
              <label>Module code<input className={styles.formControl} value={moduleForm.code} onChange={(event) => setModuleForm({ ...moduleForm, code: event.target.value })} maxLength="20" required /></label>
              <label>Description<textarea className={styles.formControl} value={moduleForm.description} onChange={(event) => setModuleForm({ ...moduleForm, description: event.target.value })} maxLength="500" rows="3" /></label>
              <div className={styles.formActions}>
                <button type="submit" className={styles.primaryButton} disabled={curriculumSaving}>{curriculumSaving ? <FaSyncAlt className={styles.spinning} /> : <FaPlus />} {curriculumSaving ? 'Creating…' : 'Create module'}</button>
                <button type="button" className={styles.secondaryButton} disabled={curriculumSaving} onClick={() => { setCurriculumForm(''); setCurriculumError(''); setModuleForm({ name: '', code: '', description: '' }); }}><FaTimes /> Cancel</button>
              </div>
            </form>
          ) : (
            <form className={styles.stackedForm} onSubmit={handleAssignModule}>
              <label>Level<select autoFocus className={styles.formControl} value={assignmentForm.tradeId && assignmentForm.level ? `${assignmentForm.tradeId}::${encodeURIComponent(assignmentForm.level)}` : ''} onChange={(event) => {
                const selectedOption = tradeLevelOptions.find((option) => option.value === event.target.value);
                setAssignmentForm({ ...assignmentForm, tradeId: selectedOption?.tradeId || '', level: selectedOption?.level || '', moduleId: '', className: '', competencySection: '', weight: '10' });
              }} required={availableTrades.length > 0} disabled={!tradeLevelOptions.length}><option value="">{availableTrades.length ? tradeLevelOptions.length ? 'Select a level' : 'No levels configured on active trades' : 'No active trades configured'}</option>{tradeLevelOptions.map((option) => <option key={option.value} value={option.value}>{option.tradeName} · {option.level}</option>)}</select><small>{tradeLevelOptions.length ? 'Choose a level. The trade name is shown to identify each option, and the class list will match that level.' : 'Ask the Super Admin to configure a trade and its levels first.'}</small></label>
              <label>Module<select className={styles.formControl} value={assignmentForm.moduleId} onChange={(event) => setAssignmentForm({ ...assignmentForm, moduleId: event.target.value, weight: getAssignedModuleWeight(event.target.value, assignmentForm.className) })} required disabled={!availableAssignmentModules.length}><option value="">{assignmentForm.tradeId ? availableAssignmentModules.length ? 'Select a curriculum module' : 'No curriculum modules are available' : availableTrades.length ? 'Select a trade first' : 'Select a module'}</option>{availableAssignmentModules.map((module) => <option key={module._id} value={module._id}>{module.name} ({module.code})</option>)}</select></label>
              <label>Teacher<select className={styles.formControl} value={assignmentForm.teacherId} onChange={(event) => setAssignmentForm({ ...assignmentForm, teacherId: event.target.value })} required disabled={!moduleOptions.teachers.length}><option value="">Select a teacher</option>{moduleOptions.teachers.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.name} ({teacher.email})</option>)}</select></label>
              <label>Class<select className={styles.formControl} value={assignmentForm.className} onChange={(event) => setAssignmentForm({ ...assignmentForm, className: event.target.value, competencySection: '', weight: getAssignedModuleWeight(assignmentForm.moduleId, event.target.value) })} required disabled={!availableAssignmentClasses.length}><option value="">{assignmentForm.tradeId ? availableAssignmentClasses.length ? `Select a ${assignmentForm.level} class` : `No classes found at ${assignmentForm.level}` : availableTrades.length ? 'Select a trade and level first' : 'Select a class'}</option>{availableAssignmentClasses.map((className) => <option key={className} value={className}>{className}</option>)}</select></label>
              <label>Competency category<select className={styles.formControl} value={assignmentForm.competencySection} onChange={(event) => setAssignmentForm({ ...assignmentForm, competencySection: event.target.value })} required disabled={!availableCompetencyCategories.length}><option value="">{availableCompetencyCategories.length ? 'Select a category' : 'No active categories available'}</option>{availableCompetencyCategories.map((category) => <option key={category._id} value={category.name}>{category.name}</option>)}</select>{assignmentForm.className && !availableCompetencyCategories.length && <small>Ask the Super Admin to activate a category for this trade’s department.</small>}</label>
              <label>Module max weight<input className={styles.formControl} type="number" min="0.1" max="10000" step="0.1" value={assignmentForm.weight} onChange={(event) => setAssignmentForm({ ...assignmentForm, weight: event.target.value })} required /><small>Used as this module&apos;s maximum weight on each learner&apos;s midterm report. Existing module and class assignments load their saved weight.</small></label>
              <div className={styles.formActions}>
                <button type="submit" className={styles.primaryButton} disabled={curriculumSaving || !availableAssignmentModules.length || !moduleOptions.teachers.length || !availableAssignmentClasses.length || !availableCompetencyCategories.length}>{curriculumSaving ? <FaSyncAlt className={styles.spinning} /> : <FaUserGraduate />} {curriculumSaving ? 'Saving…' : 'Save assignment'}</button>
                <button type="button" className={styles.secondaryButton} disabled={curriculumSaving} onClick={() => { setCurriculumForm(''); setCurriculumError(''); setAssignmentForm({ tradeId: '', level: '', moduleId: '', teacherId: '', className: '', competencySection: '', weight: '10' }); setAvailableCompetencyCategories([]); }}><FaTimes /> Cancel</button>
              </div>
            </form>
          )}
          {curriculumError && <p className={styles.errorNote} role="alert">{curriculumError}</p>}
        </Panel>
      );
    }

    return (
      <>
        <div className={styles.actionToolbar}>
          <div className={styles.actionGroup}>
            <button type="button" className={styles.primaryButton} onClick={() => { setCurriculumForm('module'); setCurriculumError(''); setCurriculumNotice(''); }}><FaPlus /> Add module</button>
            <button type="button" className={styles.secondaryButton} onClick={() => { setCurriculumForm('assignment'); setCurriculumError(''); setCurriculumNotice(''); }}><FaUserGraduate /> Assign module</button>
          </div>
          {curriculumNotice && <span className={styles.inlineFeedback} role="status"><FaCheckCircle /> {curriculumNotice}</span>}
          {curriculumError && <span className={styles.inlineFeedbackError} role="alert"><FaExclamationTriangle /> {curriculumError}</span>}
        </div>
        <Panel title="Curriculum modules" icon={<FaBookOpen />} action={<span className={styles.recordCount}>{formatNumber(modules.length)} modules</span>}>
          <TableWrap label="Curriculum modules and teacher assignments">
            <table className={styles.table}>
              <caption className={styles.srOnly}>Curriculum modules and teacher assignments</caption>
              <thead><tr><th scope="col">Module</th><th scope="col">Code</th><th scope="col">Description</th><th scope="col">Assigned teachers and classes</th></tr></thead>
              <tbody>
                {modules.map((module) => (
                  <tr key={module._id}>
                    <td><strong>{module.name}</strong></td>
                    <td><span className={styles.codePill}>{module.code}</span></td>
                    <td>{module.description || '—'}</td>
                    <td>
                      {(module.assignments || []).length ? (module.assignments || []).map((assignment) => (
                        <div className={styles.moduleAssignmentRow} key={assignment._id}>
                          <span><strong>{assignment.teacher?.name || 'Teacher'}</strong><small>{assignment.className} · {assignment.competencySection || 'Specific Competencies'} · Max weight {formatNumber(assignment.weight ?? 10)}</small></span>
                          <button type="button" className={styles.dangerButton} onClick={() => handleRemoveModuleAssignment(module._id, assignment._id)} disabled={removingAssignmentId === assignment._id}>{removingAssignmentId === assignment._id ? 'Removing…' : 'Unassign'}</button>
                        </div>
                      )) : <span className={styles.mutedText}>Not assigned</span>}
                    </td>
                  </tr>
                ))}
                {!modules.length && <tr><td colSpan="4"><div className={styles.inlineEmpty}>No curriculum modules have been added.</div></td></tr>}
              </tbody>
            </table>
          </TableWrap>
          <div className={styles.infoCallout}><FaInfoCircle /><p>Module assignments are independent of the class teacher. Multiple teachers can be assigned to the same class through its modules, and their marks are used in learner report cards.</p></div>
        </Panel>
      </>
    );
  };

  const renderClasses = () => {
    return (
      <>
        <div className={styles.actionToolbar}>
          <button type="button" className={styles.primaryButton} onClick={() => { setClassFormOpen(true); setClassError(''); setClassNotice(''); }}><FaPlus /> Add class</button>
          {classNotice && <span className={styles.inlineFeedback} role="status"><FaCheckCircle /> {classNotice}</span>}
        </div>
        <Panel title="Registered classes" icon={<FaSchool />} action={<span className={styles.recordCount}>{formatNumber(classes.length)} classes</span>}>
          <TableWrap label="Registered classes">
            <table className={styles.table}>
              <caption className={styles.srOnly}>Registered classes and enrolled student counts</caption>
              <thead><tr><th scope="col">Class</th><th scope="col">Students</th><th scope="col">Class teacher</th><th scope="col"><span className={styles.srOnly}>Actions</span></th></tr></thead>
              <tbody>
                {classes.map((schoolClass) => (
                  <tr key={schoolClass._id || schoolClass.name}>
                    <td><strong>{schoolClass.name}</strong></td>
                    <td>{formatNumber(schoolClass.studentCount)}</td>
                    <td>
                      <label className={styles.srOnly} htmlFor={`class-teacher-${schoolClass.name}`}>Class teacher for {schoolClass.name}</label>
                      <select
                        id={`class-teacher-${schoolClass.name}`}
                        className={styles.assignmentSelect}
                        value={schoolClass.classTeacher?._id || ''}
                        disabled={classTeacherSavingName === schoolClass.name || (!moduleOptions.teachers.length && !schoolClass.classTeacher)}
                        onChange={(event) => handleAssignClassTeacher(schoolClass.name, event.target.value)}
                      >
                        <option value="">{schoolClass.classTeacher ? 'Unassign class teacher' : moduleOptions.teachers.length ? 'Unassigned' : 'No approved teachers'}</option>
                        {schoolClass.classTeacher && !moduleOptions.teachers.some((teacher) => teacher._id === schoolClass.classTeacher._id) && <option value={schoolClass.classTeacher._id}>{schoolClass.classTeacher.name} (currently assigned)</option>}
                        {moduleOptions.teachers.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.name}</option>)}
                      </select>
                      {classTeacherFeedback?.className === schoolClass.name && <small className={classTeacherFeedback.type === 'error' ? styles.errorNote : styles.cellSubtext} role={classTeacherFeedback.type === 'error' ? 'alert' : 'status'}>{classTeacherFeedback.message}</small>}
                    </td>
                    <td><button type="button" className={styles.tableButton} onClick={() => { setDirectoryClassFilter(schoolClass.name); navigateTo('Student Records'); }}>Manage students <FaArrowRight /></button></td>
                  </tr>
                ))}
                {!classes.length && <tr><td colSpan="4"><div className={styles.inlineEmpty}>No classes have been created.</div></td></tr>}
              </tbody>
            </table>
          </TableWrap>
          <div className={styles.infoCallout}><FaInfoCircle /><p>Each class has one class teacher who leads the class. Assign as many other teachers as needed to its modules under Curriculum &amp; Subjects. Assessment marks from those module teachers are included in learner report cards. Student-only classes already present in the database are also shown here.</p></div>
        </Panel>
        {classFormOpen && typeof document !== 'undefined' && createPortal(<div className={`${styles.dialogBackdrop} ${styles.classCreateBackdrop}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !classSaving) { setClassFormOpen(false); setClassForm(''); setClassError(''); } }}>
          <section className={styles.classCreateDialog} role="dialog" aria-modal="true" aria-labelledby="create-class-title" onKeyDown={(event) => { if (event.key === 'Escape' && !classSaving) { setClassFormOpen(false); setClassForm(''); setClassError(''); } }}>
            <header className={styles.classCreateHeader}>
              <div><span className={styles.classCreateEyebrow}>Class management</span><h2 id="create-class-title">Add a class</h2><p>Create a class to assign students to when registering their accounts.</p></div>
            </header>
            <form className={styles.stackedForm} onSubmit={handleCreateClass}>
              <label>Class name<input className={styles.formControl} value={classForm} onChange={(event) => setClassForm(event.target.value)} placeholder="e.g. S1A" maxLength="40" required /></label>
              {classError && <p className={styles.errorNote} role="alert">{classError}</p>}
              <div className={styles.formActions}>
                <button type="button" className={styles.secondaryButton} disabled={classSaving} onClick={() => { setClassFormOpen(false); setClassForm(''); setClassError(''); }}>Cancel</button>
                <button type="submit" className={styles.primaryButton} disabled={classSaving}>{classSaving && <FaSyncAlt className={styles.spinning} />} {classSaving ? 'Adding…' : 'Add class'}</button>
              </div>
            </form>
          </section>
        </div>, document.body)}
      </>
    );
  };

  const renderStudents = () => (
    <Panel title="Student directory" icon={<FaUsers />} action={<span className={styles.recordCount}>{formatNumber(filteredStudents.length)} of {formatNumber(students.length)} students</span>}>
      <div className={styles.filterToolbar}>
        <div className={styles.searchBox}><FaSearch /><input aria-label="Search students" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Search name, ID, or parent" /></div>
        <FilterSelect label="Class" value={directoryClassFilter} onChange={setDirectoryClassFilter} options={classes.map((schoolClass) => schoolClass.name)} allLabel="All classes" />
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className={styles.srOnly}>Student records and current class assignments</caption>
          <thead><tr><th scope="col">Student ID</th><th scope="col">Name</th><th scope="col">Parent / guardian</th><th scope="col">Parent contact</th><th scope="col">Current class</th><th scope="col">Assign class</th></tr></thead>
          <tbody>
            {filteredStudents.map((student) => (
              <tr key={student._id}>
                <td>{student.studentId || '—'}</td>
                <td><strong>{student.name}</strong>{student.stream && <small className={styles.cellSubtext}>{student.stream}</small>}</td>
                <td>{student.parentGuardianName || '—'}</td>
                <td>{student.parentGuardianPhone || '—'}{student.parentGuardianEmail ? <small className={styles.cellSubtext}>{student.parentGuardianEmail}</small> : null}</td>
                <td><span className={student.class ? styles.statusPill : styles.pendingPill}>{student.class || 'Unassigned'}</span></td>
                <td>
                  <label className={styles.srOnly} htmlFor={`class-${student._id}`}>Assign class for {student.name}</label>
                  <div className={styles.assignmentControl}>
                    <select id={`class-${student._id}`} className={styles.assignmentSelect} value={student.class || ''} disabled={assigningStudentId === student._id || !classes.length} onChange={(event) => handleAssignStudent(student._id, event.target.value)}>
                      <option value="">Select a class</option>
                      {classes.map((schoolClass) => <option key={schoolClass.name} value={schoolClass.name}>{schoolClass.name}</option>)}
                    </select>
                    {assigningStudentId === student._id && <span className={styles.inlineStatus} role="status"><FaSyncAlt className={styles.spinning} /> Saving…</span>}
                    {studentFeedback?.studentId === student._id && assigningStudentId !== student._id && (
                      <span className={studentFeedback.type === 'error' ? styles.inlineFeedbackError : styles.inlineFeedback} role={studentFeedback.type === 'error' ? 'alert' : 'status'}>
                        {studentFeedback.type === 'error' ? <FaExclamationTriangle /> : <FaCheckCircle />} {studentFeedback.message}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!filteredStudents.length && <tr><td colSpan="5"><div className={styles.inlineEmpty}>{students.length ? 'No students match the current search or class filter.' : 'No students are registered.'}</div></td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );

  const renderTeachers = () => (
    <>
      {(teacherApprovalNotice || teacherApprovalError) && (
        <p className={teacherApprovalError ? styles.errorNote : styles.successNote} role={teacherApprovalError ? 'alert' : 'status'}>
          {teacherApprovalError || teacherApprovalNotice}
        </p>
      )}
      {pendingTeachers.length > 0 && (
        <Panel title={`Teacher registrations awaiting approval (${pendingTeachers.length})`} icon={<FaUserClock />}>
          <TableWrap label="Teacher accounts awaiting Dean of Studies approval">
            <table className={styles.table}>
              <caption className={styles.srOnly}>Teacher accounts awaiting approval</caption>
              <thead><tr><th scope="col">Teacher</th><th scope="col">Email</th><th scope="col">Requested</th><th scope="col">Review</th></tr></thead>
              <tbody>
                {pendingTeachers.map((teacher) => {
                  const actionPending = teacherApprovalAction?.id === teacher._id;
                  return (
                    <tr key={teacher._id}>
                      <td><strong>{teacher.name}</strong></td>
                      <td>{teacher.email}</td>
                      <td>{formatDate(teacher.createdAt)}</td>
                      <td>
                        <div className={styles.formActions}>
                          <button type="button" className={styles.tableButton} onClick={() => reviewTeacherAccount(teacher, 'Approved')} disabled={Boolean(teacherApprovalAction)}>
                            <FaCheckCircle /> {actionPending && teacherApprovalAction.approvalStatus === 'Approved' ? 'Approving…' : 'Approve'}
                          </button>
                          <button type="button" className={styles.dangerButton} onClick={() => reviewTeacherAccount(teacher, 'Rejected')} disabled={Boolean(teacherApprovalAction)}>
                            <FaTimes /> {actionPending && teacherApprovalAction.approvalStatus === 'Rejected' ? 'Rejecting…' : 'Reject'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        </Panel>
      )}
      <div className={styles.teacherGrid}>
        {teachers.map((teacher) => {
          const assignedClasses = [...new Set(teacher.assignments.map((assignment) => assignment.className))];
          const assignedModules = [...new Set(teacher.assignments.map((assignment) => assignment.module))];
          return (
            <article className={styles.teacherCard} key={teacher._id}>
              <div className={styles.teacherHeader}>
                <span className={styles.teacherAvatar}>{teacher.profilePic ? <img src={teacher.profilePic} alt="" /> : getInitials(teacher.name)}</span>
                <div><h3>{teacher.name}</h3><p>{teacher.email}</p></div>
                <span className={styles.statusPill}>Teacher</span>
              </div>
              <div className={styles.teacherStats}>
                <div><strong>{assignedModules.length}</strong><span>Modules</span></div>
                <div><strong>{assignedClasses.length}</strong><span>Classes</span></div>
                <div><strong>{formatNumber(teacher.markCount)}</strong><span>Marks recorded</span></div>
              </div>
              <div className={styles.assignmentTags}>
                {teacher.assignments.length ? teacher.assignments.map((assignment) => <span key={assignment._id}>{assignment.module}<small>{assignment.className}</small></span>) : <span className={styles.mutedText}>No module assignments yet</span>}
              </div>
              <div className={styles.teacherFooter}><FaClipboardCheck /> {formatNumber(teacher.assessmentCount)} assessments created</div>
            </article>
          );
        })}
        {!teachers.length && <Panel title="No teacher accounts" icon={<FaUserGraduate />}><div className={styles.emptyState}><FaUserGraduate /><h3>No teachers found</h3><p>Teacher accounts created by the headmaster will appear here.</p></div></Panel>}
      </div>
    </>
  );

  const renderClassPerformance = () => {
    const classReports = classes.map((schoolClass) => {
      const result = classPerformanceData?.byClass?.find((item) => item.className === schoolClass.name);
      const ranking = classPerformanceData?.classRankings?.find((item) => item.className === schoolClass.name);
      return {
        className: schoolClass.name,
        averagePercentage: result?.averagePercentage ?? null,
        passRate: result?.passRate ?? null,
        studentsWithMarks: result?.studentsWithMarks || 0,
        students: ranking?.students || [],
        topStudent: ranking?.topStudent,
        lowestStudent: ranking?.lowestStudent
      };
    }).sort((left, right) => {
      const leftAverage = Number.isFinite(left.averagePercentage) ? left.averagePercentage : -Infinity;
      const rightAverage = Number.isFinite(right.averagePercentage) ? right.averagePercentage : -Infinity;
      return rightAverage - leftAverage || left.className.localeCompare(right.className);
    });
    return <>
      <div className={styles.classPerformanceToolbar}>
        <span>Classes ranked by average, highest first</span>
        <button type="button" className={styles.primaryButton} onClick={() => printAllClassPerformance(classReports)} disabled={!classReports.length}>Print all classes</button>
      </div>
      <div className={styles.classPerformanceGrid}>
      {classReports.map((classReport, index) => {
        const schoolClass = classes.find((item) => item.name === classReport.className);
        const ranking = classReport;
        const result = classReport;
        return (
          <article className={styles.classCard} key={schoolClass._id || schoolClass.name}>
            <div className={styles.classCardHeader}><span><FaSchool /></span><div><h3>{schoolClass.name}</h3><p>{formatNumber(schoolClass.studentCount)} enrolled students</p></div>{Number.isFinite(result?.averagePercentage) && <strong className={styles.classRankBadge}>Rank #{index + 1}</strong>}</div>
            <div className={styles.classMetrics}>
              <div><span>Average</span><strong>{formatPercent(result?.averagePercentage)}</strong></div>
              <div><span>Pass rate</span><strong>{formatPercent(result?.passRate)}</strong></div>
              <div><span>Students with marks</span><strong>{formatNumber(result?.studentsWithMarks)}</strong></div>
            </div>
            <div className={styles.classRankingSummary}>
              <div><span>Highest average</span><strong>{ranking?.topStudent?.name || 'No marks yet'}</strong><small>{ranking?.topStudent ? `${formatPercent(ranking.topStudent.averagePercentage)} · ${ranking.topStudent.studentId}` : 'No assessed students'}</small></div>
              <div><span>Lowest average</span><strong>{ranking?.lowestStudent?.name || 'No marks yet'}</strong><small>{ranking?.lowestStudent ? `${formatPercent(ranking.lowestStudent.averagePercentage)} · ${ranking.lowestStudent.studentId}` : 'No assessed students'}</small></div>
            </div>
            <div className={styles.classPerformanceActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => printClassPerformance(schoolClass.name, ranking?.students || [])} disabled={!ranking?.students?.length}>Print class report</button>
              <button type="button" className={styles.tableButton} onClick={() => downloadClassPerformance(schoolClass.name, ranking?.students || [])} disabled={!ranking?.students?.length}>Download CSV</button>
            </div>
            <button type="button" className={styles.secondaryButton} onClick={() => { setDirectoryClassFilter(schoolClass.name); navigateTo('Student Records'); }}><FaUsers /> Manage students <FaArrowRight /></button>
          </article>
        );
      })}
      {!classes.length && <Panel title="No classes found"><div className={styles.emptyState}><FaSchool /><h3>No classes have been created</h3><p>Create a class to begin organizing student records.</p></div></Panel>}
      </div>
    </>;
  };

  const renderAlerts = () => {
    const attention = [
      { label: 'Students below 50%', value: overview?.academic?.atRiskStudents || 0, text: 'Academic performance threshold', section: 'Performance Analysis', tone: 'orange', icon: <FaExclamationTriangle /> },
      { label: 'Students not marked today', value: overview?.attendanceToday?.unmarkedStudents || 0, text: 'Attendance coverage for today', section: 'Dashboard', tone: 'blue', icon: <FaUserClock /> },
      { label: 'Serious incidents', value: overview?.discipline?.seriousIncidents || 0, text: 'Recorded by the discipline office', section: 'Messages', tone: 'red', icon: <FaBell /> }
    ];
    const unread = notifications.filter((notification) => !notification.isRead).length;
    return (
      <div className={styles.alertLayout}>
        <Panel title="Academic attention" icon={<FaExclamationTriangle />}>
          <div className={styles.attentionGrid}>
            {attention.map((item) => (
              <button type="button" key={item.label} className={`${styles.attentionCard} ${styles[`attention${item.tone}`]}`} onClick={() => navigateTo(item.section)}>
                <span>{item.icon}</span><div><strong>{formatNumber(item.value)}</strong><h4>{item.label}</h4><p>{item.text}</p></div><FaArrowRight />
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="Account notifications" icon={<FaBell />} action={unread > 0 ? <button type="button" className={styles.secondaryButton} disabled={notificationSavingId === 'all'} onClick={() => markNotificationRead('', true)}><FaCheckCircle /> Mark all read</button> : <span className={styles.recordCount}>All read</span>}>
          <div className={styles.notificationList}>
            {notifications.map((notification) => (
              <article className={`${styles.notificationRow} ${notification.isRead ? '' : styles.unreadNotification}`} key={notification._id}>
                <span className={styles.notificationIcon}><FaBell /></span>
                <div><h4>{notification.title}</h4><p>{notification.message}</p><time>{formatDateTime(notification.createdAt)}</time></div>
                {!notification.isRead && <button type="button" className={styles.tableButton} disabled={notificationSavingId === notification._id} onClick={() => markNotificationRead(notification._id)}>{notificationSavingId === notification._id ? 'Saving…' : 'Mark read'}</button>}
              </article>
            ))}
            {!notifications.length && <div className={styles.emptyState}><FaBell /><h3>No notifications yet</h3><p>Notifications addressed to your account will appear here.</p></div>}
          </div>
          {notificationNotice && <p className={notificationNotice.includes('Unable') ? styles.errorNote : styles.successNote} role="status">{notificationNotice}</p>}
        </Panel>
      </div>
    );
  };

  const renderMessages = () => <PortalMessages onWorkspaceChange={({ unreadCount }) => {
    setOverview((current) => current ? { ...current, unreadMessages: unreadCount } : current);
  }} />;
  const renderSettings = () => (
    <div className={styles.twoColumnGrid}>
      <Panel title="Profile information" icon={<FaCog />}>
        <ProfilePictureEditor
          value={profile?.profilePic || userInfo.profilePic || ''}
          name={profile?.name || userInfo.name}
          onSaved={saveProfilePicture}
        />
        <form className={styles.stackedForm} onSubmit={saveSettings}>
          <label>Display name<input className={styles.formControl} value={settingsForm.name} onChange={(event) => setSettingsForm({ ...settingsForm, name: event.target.value })} maxLength="80" required /></label>
          <label>Email address<input className={styles.formControl} type="email" value={profile?.email || userInfo.email || ''} readOnly disabled /></label>
          <label>Current password<input className={styles.formControl} type="password" autoComplete="current-password" value={settingsForm.currentPassword} onChange={(event) => setSettingsForm({ ...settingsForm, currentPassword: event.target.value })} placeholder="Required only when changing password" /></label>
          <label>New password<input className={styles.formControl} type="password" autoComplete="new-password" value={settingsForm.newPassword} onChange={(event) => setSettingsForm({ ...settingsForm, newPassword: event.target.value })} placeholder="At least 8 characters" minLength="8" maxLength="72" /></label>
          <button type="submit" className={styles.primaryButton} disabled={savingSettings}>{savingSettings ? <FaSyncAlt className={styles.spinning} /> : <FaLock />} Save changes</button>
        </form>
        {settingsError && <p className={styles.errorNote} role="alert">{settingsError}</p>}
        {settingsNotice && <p className={styles.successNote} role="status">{settingsNotice}</p>}
      </Panel>
      <Panel title="Account and data access" icon={<FaLock />}>
        <div className={styles.settingsFacts}>
          <div><span>Role</span><strong>Dean of Studies</strong></div>
          <div><span>Data scope</span><strong>Academic records</strong></div>
          <div><span>Profile image</span><strong>{profile?.profilePic ? 'Uploaded' : 'Initials fallback'}</strong></div>
        </div>
        <div className={styles.infoCallout}><FaInfoCircle /><p>Your email and role are managed by school administration. Password changes require your current password.</p></div>
      </Panel>
    </div>
  );

  const renderHelp = () => (
    <div className={styles.twoColumnGrid}>
      <Panel title="How to use the dean portal" icon={<FaInfoCircle />}>
        <div className={styles.helpSteps}>
          <div><span>1</span><div><h4>Monitor the live dashboard</h4><p>Counts and charts reflect current students, marks, attendance, incidents, and audit activity.</p></div></div>
          <div><span>2</span><div><h4>Review performance fairly</h4><p>Averages are calculated as marks divided by total marks, multiplied by 100. Records with invalid totals are excluded.</p></div></div>
          <div><span>3</span><div><h4>Generate learner reports</h4><p>Choose a term and generate the midterm assessment report for one learner or the whole class.</p></div></div>
          <div><span>4</span><div><h4>Maintain academic organization</h4><p>Assign modules to teachers, create classes, and update student class placements.</p></div></div>
          <div><span>5</span><div><h4>Coordinate student support</h4><p>Create a focused plan for a learner, assign a teacher, set a review date, and track it to completion.</p></div></div>
        </div>
      </Panel>
      <Panel title="Need assistance?" icon={<FaEnvelope />}>
        <div className={styles.supportCardLarge}>
          <span><FaEnvelope /></span>
          <h3>Contact school leadership</h3>
          <p>Use the staff messaging area to reach the headmaster, discipline dean, or a teacher directly.</p>
          <button type="button" className={styles.primaryButton} onClick={() => navigateTo('Messages')}><FaPaperPlane /> Open messages</button>
        </div>
        <div className={styles.infoCallout}><FaInfoCircle /><p>The school assistant can also explain where to find portal features. It does not invent academic data.</p></div>
      </Panel>
    </div>
  );

  const renderSectionContent = () => {
    switch (activeSection) {
      case 'Academic Reports':
      case 'Student Support':
        return <StudentSupportPlans refreshKey={refreshKey} initialStudentId={supportRequest.studentId} requestId={supportRequest.requestId} />;
      case 'Marks Management':
        return renderMarks();
      case 'Attendance & Deductions':
        return <DeanAttendanceDeductions refreshKey={refreshKey} onSaved={() => setRefreshKey((value) => value + 1)} />;
      case 'Assessment Completion':
        return <AssessmentCompletionMonitor refreshKey={refreshKey} />;
      case 'Generate Reports':
        return renderReports();
      case 'Performance Analysis':
        return renderPerformance();
      case 'Curriculum & Subjects':
        return renderCurriculum();
      case 'Classes':
        return renderClasses();
      case 'Student Records':
        return renderStudents();
      case 'Teachers Overview':
        return renderTeachers();
      case 'Class Performance':
        return renderClassPerformance();
      case 'Alerts & Notifications':
        return renderAlerts();
      case 'Messages':
        return renderMessages();
      case 'Settings':
        return renderSettings();
      case 'Help & Support':
        return renderHelp();
      default:
        return null;
    }
  };

  if (!authorized) return null;

  return (
    <div className={styles.layout}>
      <Sidebar userName={userInfo.name || 'Dean of Studies'} userTitle="Dean of Studies" profilePic={userInfo.profilePic || ''} menuItems={menuItems} onNavigate={navigateTo} onLogout={() => setLogoutOpen(true)} />
      <main className={styles.mainContent}>
        <header className={styles.topHeader}>
          <div className={styles.pageTitle}>
            <span className={styles.eyebrow}>Mubuga Technical Secondary School</span>
            <h1>{activeSection === 'Dashboard' ? 'Dean of Studies Portal' : activeSection}</h1>
            <p>{SECTION_DETAILS[activeSection]}</p>
          </div>
          <div className={styles.headerActions}>
            <div className={styles.dateBox}><FaCalendarAlt /><div><span>{formatDate(now, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span><small>{formatDate(now, { hour: '2-digit', minute: '2-digit' })}</small></div></div>
            <NotificationBell />
            <div className={styles.profileMenu} ref={profileMenuRef}>
              <button ref={profileButtonRef} type="button" className={styles.profileButton} aria-expanded={profileOpen} aria-haspopup="menu" onClick={() => setProfileOpen((open) => !open)}>
                {userInfo.profilePic ? <img src={userInfo.profilePic} alt="" /> : <span className={styles.profileAvatar}>{getInitials(userInfo.name)}</span>}
                <span>{userInfo.name}</span><FaChevronDown />
              </button>
              {profileOpen && <div className={styles.profileDropdown} role="menu" onKeyDown={handleProfileMenuKeyDown}><button type="button" role="menuitem" onClick={() => navigateTo('Settings')}><FaCog /> Account settings</button><button type="button" role="menuitem" onClick={() => { setProfileOpen(false); setLogoutOpen(true); }}><FaSignOutAlt /> Log out</button></div>}
            </div>
          </div>
        </header>

        {activeSection === 'Reports Module' ? (
          <ReportsModule endpoint="/reports" />
        ) : activeSection === 'Dashboard' ? (
          <StateView loading={sectionLoading} error={sectionError} onRetry={() => setRefreshKey((value) => value + 1)} empty={!overview}>
            {renderDashboard()}
          </StateView>
        ) : activeSection !== 'Help & Support' ? (
          <section className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <div><span className={styles.eyebrow}>Academic workspace</span><h2>{activeSection}</h2><p>Live data from the Mubuga school database.</p></div>
              <div className={styles.sectionHeaderActions}>
                <button type="button" className={styles.secondaryButton} onClick={() => setRefreshKey((value) => value + 1)} disabled={sectionLoading}><FaSyncAlt className={sectionLoading ? styles.spinning : ''} /> Refresh</button>
                <button type="button" className={styles.primaryButton} onClick={() => navigateTo('Dashboard')}><FaChartBar /> Dashboard</button>
              </div>
            </div>
            <StateView
              loading={sectionLoading && !['Marks Management', 'Performance Analysis'].includes(activeSection)}
              error={['Marks Management', 'Performance Analysis'].includes(activeSection) ? '' : sectionError}
              onRetry={() => setRefreshKey((value) => value + 1)}
            >
              {renderSectionContent()}
            </StateView>
          </section>
        ) : (
          <section className={styles.sectionCard}><div className={styles.sectionHeader}><div><span className={styles.eyebrow}>Academic workspace</span><h2>Help & Support</h2><p>Practical guidance for accurate academic management.</p></div><button type="button" className={styles.primaryButton} onClick={() => navigateTo('Dashboard')}><FaChartBar /> Dashboard</button></div>{renderHelp()}</section>
        )}
      </main>
      <ConfirmDialog open={logoutOpen} title="Log out of the dean portal?" description="You will need to sign in again to access academic records." confirmLabel="Log out" onConfirm={confirmLogout} onClose={closeLogout} />
    </div>
  );
};

export default DeanStudiesDashboard;
