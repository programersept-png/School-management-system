import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import LearnerAssessmentReport from '../components/LearnerAssessmentReport';
import LearnerReportApprovalRequests from '../components/LearnerReportApprovalRequests';
import ReportsModule from '../components/ReportsModule';
import ProfilePictureEditor from '../components/ProfilePictureEditor';
import StudentPublishedReport from '../components/StudentPublishedReport';
import api from '../services/api';
import { downloadClassPerformance, printAllClassPerformance, printClassPerformance } from '../utils/classPerformance';
import PortalMessages from '../components/PortalMessages';
import ParentSmsComposer from '../components/ParentSmsComposer';
import NotificationBell from '../components/NotificationBell';
import { AdmissionRecordForm, createEmptyAdmissionForm } from './AdmissionDashboard';
import styles from './HeadmasterDashboard.module.css';
import {
  FaBell, FaChartBar, FaClipboardList, FaCog, FaEnvelope, FaExclamationTriangle,
  FaFileAlt, FaInfoCircle, FaPlus, FaShieldAlt, FaUsers, FaCalendarCheck,
  FaUserTie, FaTrophy, FaStar, FaPowerOff, FaTrash, FaEdit, FaSpinner, FaMobileAlt, FaUserPlus
} from 'react-icons/fa';

const tabs = [
  { name: 'Dashboard', icon: <FaChartBar /> },
  { name: 'All Reports', icon: <FaFileAlt /> },
  { name: 'Reports Module', icon: <FaFileAlt /> },
  { name: 'Learner Reports', icon: <FaFileAlt /> },
  { name: 'Student Performance', icon: <FaChartBar /> },
  { name: 'Student Marks Report', icon: <FaFileAlt /> },
  { name: 'Student Directory', icon: <FaUsers /> },
  { name: 'Register Student', icon: <FaUserPlus /> },
  { name: 'Staff Management', icon: <FaUsers /> },
  { name: 'Classes', icon: <FaClipboardList /> },
  { name: 'Academic Overview', icon: <FaClipboardList /> },
  { name: 'Marks Insights', icon: <FaChartBar /> },
  { name: 'Behaviour Overview', icon: <FaShieldAlt /> },
  { name: 'Behaviour Marks History', icon: <FaShieldAlt /> },
  { name: 'Discipline Reports', icon: <FaExclamationTriangle /> },
  { name: 'Attendance History', icon: <FaCalendarCheck /> },
  { name: 'Messages', icon: <FaEnvelope /> },
  { name: 'Parent SMS', icon: <FaMobileAlt /> },
  { name: 'Notifications', icon: <FaBell /> },
  { name: 'System Logs', icon: <FaCog /> },
  { name: 'Settings', icon: <FaCog /> },
  { name: 'Help & Support', icon: <FaInfoCircle /> }
];

const endpoints = {
  Dashboard: '/headmaster/overview',
  'All Reports': '/headmaster/reports',
  'Student Performance': '/headmaster/performance',
  'Student Marks Report': '/headmaster/performance',
  'Student Directory': '/student-directory/records',
  'Register Student': '/admission/headmaster-classes',
  'Staff Management': '/headmaster/staff',
  Classes: '/headmaster/classes/roster',
  'Academic Overview': '/headmaster/academic-overview',
  'Marks Insights': '/ml/marks-analysis',
  'Behaviour Overview': '/headmaster/behaviour-overview',
  'Behaviour Marks History': '/headmaster/behaviour-mark-history',
  'Discipline Reports': '/headmaster/incidents',
  'Attendance History': '/headmaster/attendance-history',
  Notifications: '/headmaster/notifications',
  'System Logs': '/headmaster/logs',
  Settings: '/headmaster/settings',
  'Help & Support': '/headmaster/help'
};

const arrayTabs = new Set([
  'Student Performance',
  'Student Marks Report',
  'Student Directory',
  'Register Student',
  'Staff Management',
  'Classes',
  'Academic Overview',
  'Behaviour Marks History',
  'Discipline Reports',
  'Attendance History',
  'Notifications',
  'System Logs'
]);

const tabStyleNames = {
  Dashboard: 'dashboardTab',
  'All Reports': 'reportsTab',
  'Reports Module': 'reportsTab',
  'Learner Reports': 'reportsTab',
  'Student Performance': 'performanceTab',
  'Student Marks Report': 'performanceTab',
  'Student Directory': 'performanceTab',
  'Register Student': 'staffManagementTab',
  'Staff Management': 'staffManagementTab',
  Classes: 'classesTab',
  'Academic Overview': 'academicOverviewTab',
  'Marks Insights': 'performanceTab',
  'Behaviour Overview': 'behaviourOverviewTab',
  'Behaviour Marks History': 'disciplineReportsTab',
  'Discipline Reports': 'disciplineReportsTab',
  'Attendance History': 'reportsTab',
  Messages: 'messagesTab',
  'Parent SMS': 'messagesTab',
  Notifications: 'notificationsTab',
  'System Logs': 'systemLogsTab',
  Settings: 'settingsTab',
  'Help & Support': 'helpSupportTab'
};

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
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

const compareStudentNames = (left, right) => (
  String(left?.name || '').localeCompare(String(right?.name || ''), undefined, { numeric: true, sensitivity: 'base' })
);

const getMarkAssessmentKey = (mark) => mark.assessmentId
  ? String(mark.assessmentId)
  : `legacy:${mark.subject || ''}:${mark.term || ''}:${mark.testName || ''}`;

const getAssessmentLabel = (assessment) => {
  const assessmentName = assessment.title?.trim()
    || [assessment.assessmentType, assessment.assessmentNumber].filter(Boolean).join(' ')
    || assessment.testName
    || 'Assessment';
  return [assessment.module || assessment.subject, assessmentName, assessment.className, assessment.term]
    .filter(Boolean)
    .join(' · ');
};

const getAssessmentTimestamp = (assessment) => {
  const value = assessment.createdAt || assessment.assessmentCreatedAt || assessment.date;
  const timestamp = Date.parse(value || '');
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const getResultsAverage = (results) => results.length
  ? Math.round((results.reduce((total, result) => total + result.percentage, 0) / results.length) * 10) / 10
  : null;

const displayRole = (role) => ({
  dean_of_studies: 'Dean of Studies',
  admission_officer: 'Admission Officer',
  dean_of_discipline: 'Dean of Discipline',
  headmaster: 'Headmaster',
  teacher: 'Teacher',
  student: 'Student'
}[role] || role || '—');

const SectionHeading = ({ title, description, actions }) => (
  <div className={styles.sectionHeading}>
    <div>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
    {actions}
  </div>
);

const EmptyState = ({ children = 'No records found.' }) => (
  <div className={styles.emptyState}>{children}</div>
);

// School summary, daily attendance, and recent activity for the headmaster overview.
const DashboardStat = ({ label, value, detail, icon, tone }) => (
  <article className={`${styles.dashboardStatCard} ${styles[`dashboardTone${tone}`]}`}>
    <div className={styles.dashboardStatTop}>
      <span className={styles.dashboardStatIcon} aria-hidden="true">{icon}</span>
      <span className={styles.dashboardLive}><span /> Live</span>
    </div>
    <p>{label}</p>
    <strong>{value}</strong>
    <small>{detail}</small>
  </article>
);

const DashboardContent = ({ data, onNavigate, userName }) => {
  const attendance = data.attendanceToday || {};
  const attendancePercentage = Number(attendance.percentage) || 0;
  const attendanceTotal = Number(attendance.total) || 0;
  const attendancePresent = Number(attendance.present) || 0;
  const registrationPercentage = data.totalStudents
    ? Math.round(((data.registeredStudents || 0) / data.totalStudents) * 100)
    : 0;

  return (
    <div className={styles.dashboardContent}>
      <section className={styles.dashboardWelcome} aria-label="Welcome">
        <div>
          <span className={styles.dashboardEyebrow}>Headmaster command centre</span>
          <h2>Welcome back, {userName}.</h2>
          <p>A live view of school performance, attendance, and activity.</p>
        </div>
        <div className={styles.dashboardFreshness}>
          <span className={styles.dashboardPulseDot} />
          <div><strong>School records connected</strong><small>Current overview data loaded</small></div>
        </div>
      </section>

      <section className={styles.dashboardStatsGrid} aria-label="School summary">
        <DashboardStat label="Total students" value={data.totalStudents ?? '-'} detail={`${data.registeredStudents ?? 0} registered via teacher code`} icon={<FaUsers />} tone="Blue" />
        <DashboardStat label="Overall average" value={data.overallAverage === undefined ? '-' : `${data.overallAverage}%`} detail="Across recorded assessment marks" icon={<FaChartBar />} tone="Green" />
        <DashboardStat label="Pass rate" value={data.passRate === undefined ? '-' : `${data.passRate}%`} detail="Assessments at or above 50%" icon={<FaTrophy />} tone="Purple" />
        <DashboardStat label="Students at risk" value={data.atRiskStudents ?? 0} detail="Average below 50% across recorded marks" icon={<FaExclamationTriangle />} tone="Orange" />
      </section>

      <div className={styles.dashboardPanels}>
        <section className={`${styles.dashboardPanel} ${styles.activityPanel}`}>
          <div className={styles.dashboardPanelHeader}>
            <div className={styles.dashboardPanelTitle}>
              <span className={styles.dashboardPanelIcon}><FaChartBar /></span>
              <h2>Recent school activity</h2>
            </div>
            <button type="button" className={styles.dashboardTextButton} onClick={() => onNavigate('System Logs')}>View all <span aria-hidden="true">-&gt;</span></button>
          </div>
          <p className={styles.dashboardPanelDescription}>Latest actions recorded across the school.</p>
          {data.recentActivity?.length ? (
            <div className={styles.dashboardActivityList}>
              {data.recentActivity.map((item) => (
                <article className={styles.dashboardActivityItem} key={item._id}>
                  <span className={styles.dashboardActivityMark} aria-hidden="true" />
                  <div className={styles.dashboardActivityBody}>
                    <strong>{item.action}</strong>
                    <p>{item.details || `${item.actorName || 'A staff member'} recorded an update.`}</p>
                    <small>{item.actorName || 'School staff'} | {displayRole(item.actorRole)}</small>
                  </div>
                  <time>{formatDate(item.createdAt)}</time>
                </article>
              ))}
            </div>
          ) : <EmptyState>No school activity has been recorded yet.</EmptyState>}
        </section>

        <section className={`${styles.dashboardPanel} ${styles.pulsePanel}`}>
          <div className={styles.dashboardPanelHeader}>
            <div className={styles.dashboardPanelTitle}>
              <span className={`${styles.dashboardPanelIcon} ${styles.pulseIcon}`}><FaCalendarCheck /></span>
              <h2>Today's school pulse</h2>
            </div>
          </div>
          <div className={styles.dashboardAttendance}>
            <div className={styles.dashboardAttendanceValue}>
              <strong>{attendancePercentage}%</strong>
              <span>attendance recorded</span>
            </div>
            <div className={styles.dashboardProgress} role="progressbar" aria-label="Attendance recorded today" aria-valuenow={attendancePercentage} aria-valuemin="0" aria-valuemax="100">
              <span style={{ width: `${Math.min(100, Math.max(0, attendancePercentage))}%` }} />
            </div>
            <div className={styles.dashboardPulseMetrics}>
              <div><span>Present today</span><strong>{attendancePresent} / {attendanceTotal}</strong></div>
              <div><span>Staff members</span><strong>{data.totalStaff ?? 0}</strong></div>
              <div><span>Recorded incidents</span><strong>{data.incidents ?? 0}</strong></div>
            </div>
          </div>
          <div className={styles.dashboardRegistration}>
            <div>
              <strong>Student registration</strong>
              <span>{data.registeredStudents ?? 0} of {data.totalStudents ?? 0} registered by teacher code</span>
            </div>
            <strong>{registrationPercentage}%</strong>
          </div>
          {data.recentRegistrations?.length > 0 && (
            <div className={styles.dashboardRecentRegistrations}>
              <span>Latest registrations</span>
              {data.recentRegistrations.slice(0, 2).map((student) => (
                <div key={student._id || student.studentId}>
                  <strong>{student.name}</strong>
                  <small>{student.class || 'Class not assigned'}</small>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className={styles.dashboardQuickActions}>
        <div className={styles.dashboardPanelHeader}>
          <div className={styles.dashboardPanelTitle}>
            <span className={`${styles.dashboardPanelIcon} ${styles.actionIcon}`}><FaStar /></span>
            <h2>Quick actions</h2>
          </div>
        </div>
        <div className={styles.dashboardActionGrid}>
          <button type="button" onClick={() => onNavigate('All Reports')}><FaFileAlt /><span>View reports</span><b aria-hidden="true">-&gt;</b></button>
          <button type="button" onClick={() => onNavigate('Staff Management')}><FaUsers /><span>Manage staff</span><b aria-hidden="true">-&gt;</b></button>
          <button type="button" onClick={() => onNavigate('Settings')}><FaCog /><span>School settings</span><b aria-hidden="true">-&gt;</b></button>
          <button type="button" onClick={() => onNavigate('Messages')}><FaEnvelope /><span>Send a message</span><b aria-hidden="true">-&gt;</b></button>
          <button type="button" onClick={() => onNavigate('Student Performance')}><FaUserTie /><span>View students</span><b aria-hidden="true">-&gt;</b></button>
          <button type="button" onClick={() => onNavigate('Help & Support')}><FaInfoCircle /><span>Help center</span><b aria-hidden="true">-&gt;</b></button>
        </div>
      </section>
    </div>
  );
};

// --- REMAINING SECTIONS (UNCHANGED LOGIC) ---

const ReportsContent = ({ data, onGenerate }) => (
  <>
    <SectionHeading
      title="All Reports"
      description={`School-wide report generated ${formatDate(data.generatedAt)}.`}
      actions={(
        <div className={styles.reportActions}>
          <button type="button" className={styles.primaryButton} onClick={onGenerate}>Generate report</button>
          <button type="button" className={styles.secondaryButton} onClick={() => window.print()}>Print report</button>
        </div>
      )}
    />
    <div className={styles.statsGrid}>
      <article className={styles.statCard}><span>Students</span><strong>{data.totalStudents}</strong></article>
      <article className={styles.statCard}><span>Staff</span><strong>{data.totalStaff}</strong></article>
      <article className={styles.statCard}><span>Assessment average</span><strong>{data.overallAverage ?? 0}%</strong></article>
      <article className={styles.statCard}><span>Pass rate</span><strong>{data.passRate ?? 0}%</strong></article>
      <article className={styles.statCard}><span>Incidents</span><strong>{data.totalIncidents}</strong></article>
      <article className={styles.statCard}><span>Attendance today</span><strong>{data.attendanceToday?.percentage ?? 0}%</strong><small>{data.attendanceToday?.present ?? 0} present of {data.attendanceToday?.total ?? 0}</small></article>
      <article className={styles.statCard}><span>Assessments recorded</span><strong>{data.totalAssessments}</strong></article>
    </div>
    <div className={styles.card}>
      <SectionHeading title="Staff by role" />
      {data.staffByRole?.length ? (
        <div className={styles.tableWrap}>
          <table><thead><tr><th>Role</th><th>Count</th></tr></thead><tbody>
            {data.staffByRole.map((item) => <tr key={item._id}><td>{displayRole(item._id)}</td><td>{item.count}</td></tr>)}
          </tbody></table>
        </div>
      ) : <EmptyState>No staff accounts have been registered.</EmptyState>}
    </div>
    <div className={styles.reportGrid}>
      <div className={styles.card}>
        <SectionHeading title="Students by class" />
        {data.studentsByClass?.length ? (
          <div className={styles.tableWrap}>
            <table><thead><tr><th>Class</th><th>Students</th></tr></thead><tbody>
              {data.studentsByClass.map((item) => (
                <tr key={item._id || 'unassigned'}><td>{item._id || 'Unassigned'}</td><td>{item.count}</td></tr>
              ))}
            </tbody></table>
          </div>
        ) : <EmptyState>No students have been registered.</EmptyState>}
      </div>
      <div className={styles.card}>
        <SectionHeading title="Today's attendance by status" />
        {data.attendanceByStatus?.length ? (
          <div className={styles.tableWrap}>
            <table><thead><tr><th>Status</th><th>Students</th></tr></thead><tbody>
              {data.attendanceByStatus.map((item) => (
                <tr key={item._id}><td>{item._id}</td><td>{item.count}</td></tr>
              ))}
            </tbody></table>
          </div>
        ) : <EmptyState>No attendance has been recorded today.</EmptyState>}
      </div>
    </div>
    <div className={styles.card}>
      <SectionHeading title="Academic results by subject" description="Average scores and pass rates based on marks recorded in the system." />
      {data.academicBySubject?.length ? (
        <div className={styles.tableWrap}>
          <table><thead><tr><th>Subject</th><th>Assessments</th><th>Average</th><th>Pass rate</th></tr></thead><tbody>
            {data.academicBySubject.map((item) => (
              <tr key={item.subject}><td>{item.subject}</td><td>{item.assessments}</td><td>{item.average}%</td><td>{item.passRate}%</td></tr>
            ))}
          </tbody></table>
        </div>
      ) : <EmptyState>No assessment marks have been recorded.</EmptyState>}
    </div>
    <div className={styles.card}>
      <SectionHeading title="Students needing academic support" description="Students with a current average below 50%, up to 20 shown." />
      {data.atRiskStudents?.length ? (
        <div className={styles.tableWrap}>
          <table><thead><tr><th>Student</th><th>Class</th><th>Assessments</th><th>Average</th></tr></thead><tbody>
            {data.atRiskStudents.map((student) => (
              <tr key={student.studentId}><td>{student.name}</td><td>{student.class || '—'}</td><td>{student.assessments}</td><td>{student.average}%</td></tr>
            ))}
          </tbody></table>
        </div>
      ) : <EmptyState>No students are currently below the 50% average threshold.</EmptyState>}
    </div>
    <IncidentsTable incidents={data.recentIncidents || []} title="Recent discipline incidents" />
    <footer className={styles.printReportFooter}>Generated by SMS</footer>
  </>
);

const StudentDirectoryContent = ({ students, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [actionId, setActionId] = useState('');
  const [pendingStudentAction, setPendingStudentAction] = useState(null);
  const [editingStudent, setEditingStudent] = useState(null);
  const [studentForm, setStudentForm] = useState(createEmptyAdmissionForm);
  const [classOptions, setClassOptions] = useState([]);
  const [savingStudent, setSavingStudent] = useState(false);
  const directory = Array.isArray(students) ? students : [];
  const filtered = directory.filter((student) => (
    `${student.name || ''} ${student.studentId || ''} ${student.studentPhone || ''} ${student.province || ''} ${student.district || ''} ${student.sector || ''} ${student.cell || ''} ${student.village || ''} ${student.parentGuardianName || ''} ${student.parentGuardianPhone || ''} ${student.class || ''}`
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  ));

  const performStudentAction = async (student, action) => {
    setActionId(student._id);
    setActionError('');
    setActionNotice('');
    try {
      const { data } = action === 'delete'
        ? await api.delete(`/student-directory/records/${student._id}`)
        : await api.patch(`/student-directory/records/${student._id}/status`, { isActive: action === 'activate' });
      setActionNotice(data.message);
      setPendingStudentAction(null);
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || (action === 'delete' ? 'Unable to delete this student account.' : 'Unable to update this student account.'));
    } finally {
      setActionId('');
    }
  };

  const toggleStudentStatus = (student) => {
    if (student.isActive === false) performStudentAction(student, 'activate');
    else setPendingStudentAction({ student, action: 'deactivate' });
  };

  const deleteStudent = (student) => setPendingStudentAction({ student, action: 'delete' });

  const openStudentEditor = async (student) => {
    setActionError('');
    try {
      const { data } = await api.get('/admission/headmaster-classes');
      const availableClasses = Array.isArray(data) ? data : [];
      setClassOptions(student.class && !availableClasses.includes(student.class)
        ? [...availableClasses, student.class].sort((left, right) => left.localeCompare(right))
        : availableClasses);
      setStudentForm({
        ...createEmptyAdmissionForm(),
        ...student,
        dateOfBirth: student.dateOfBirth && !Number.isNaN(new Date(student.dateOfBirth).getTime())
          ? new Date(student.dateOfBirth).toISOString().slice(0, 10)
          : '',
        class: student.class === 'Unassigned' ? '' : student.class || '',
        documents: createEmptyAdmissionForm().documents
      });
      setEditingStudent(student);
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || 'Unable to load classes for student editing.');
    }
  };

  const saveStudentDetails = async (event) => {
    event.preventDefault();
    if (!editingStudent) return;
    setSavingStudent(true);
    setActionError('');
    setActionNotice('');
    try {
      const { data } = await api.patch(`/student-directory/records/${editingStudent._id}`, studentForm);
      setActionNotice(data.message);
      setEditingStudent(null);
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || 'Unable to update this student.');
    } finally {
      setSavingStudent(false);
    }
  };

  return (
    <div className={styles.card}>
      <SectionHeading title="Student directory" description={`${filtered.length} of ${directory.length} students shown. Parent and guardian details come from admission records.`} />
      <div className={styles.filterRow}>
        <input
          aria-label="Search student directory"
          className={styles.searchInput}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name, student ID, class, or parent"
        />
      </div>
      {actionError && !pendingStudentAction && <p className={styles.studentActionError} role="alert">{actionError}</p>}
      {actionNotice && <p className={styles.studentActionNotice} role="status">{actionNotice}</p>}
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead><tr><th>Student ID</th><th>Student</th><th>Date of birth</th><th>Student phone</th><th>Class</th><th>Place details</th><th>Parent / guardian</th><th>Guardian phone</th><th>Email</th><th>Admission</th><th>Actions</th></tr></thead>
          <tbody>
            {filtered.map((student) => (
              <tr key={student._id}>
                <td>{student.studentId || '—'}</td>
                <td><strong>{student.name}</strong>{student.source === 'Student account' && <small>{student.isActive === false ? 'Inactive' : 'Active'}</small>}</td>
                <td>{student.dateOfBirth && !Number.isNaN(new Date(student.dateOfBirth).getTime()) ? new Date(student.dateOfBirth).toLocaleDateString() : '—'}</td>
                <td>{student.studentPhone || '—'}</td>
                <td>{student.class || 'Unassigned'}</td>
                <td>{[student.province, student.district, student.sector, student.cell, student.village].filter(Boolean).join(', ') || student.address || '—'}</td>
                <td>{student.parentGuardianName || '—'}</td>
                <td>{student.parentGuardianPhone || '—'}</td>
                <td>{student.parentGuardianEmail || '—'}</td>
                <td>{student.admissionNumber || '—'}{student.admissionStatus ? <small>{student.admissionStatus}</small> : null}</td>
                <td>{student.source === 'Student account' && <div className={styles.studentDirectoryActions}><button type="button" onClick={() => openStudentEditor(student)} disabled={Boolean(actionId) || savingStudent}><FaEdit /> Edit</button><button type="button" onClick={() => toggleStudentStatus(student)} disabled={actionId === student._id}><FaPowerOff /> {student.isActive === false ? 'Activate' : 'Deactivate'}</button><button type="button" className={styles.studentDeleteAction} onClick={() => deleteStudent(student)} disabled={actionId === student._id}><FaTrash /> Delete</button></div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && <EmptyState>{directory.length ? 'No students match this search.' : 'No registered students are available.'}</EmptyState>}
      </div>
      {pendingStudentAction && <div className={styles.studentConfirmBackdrop} onMouseDown={(event) => event.target === event.currentTarget && !actionId && setPendingStudentAction(null)}>
        <section className={styles.studentConfirmDialog} role="dialog" aria-modal="true" aria-labelledby="student-action-title" aria-describedby="student-action-description" onKeyDown={(event) => event.key === 'Escape' && !actionId && setPendingStudentAction(null)}>
          <span className={`${styles.studentConfirmIcon} ${pendingStudentAction.action === 'delete' ? styles.studentConfirmDeleteIcon : styles.studentConfirmDeactivateIcon}`}>{pendingStudentAction.action === 'delete' ? <FaTrash /> : <FaPowerOff />}</span>
          <h2 id="student-action-title">{pendingStudentAction.action === 'delete' ? 'Delete student account?' : 'Deactivate student account?'}</h2>
          <p id="student-action-description"><strong>{pendingStudentAction.student.name}</strong>{pendingStudentAction.action === 'delete' ? "'s account and linked school records will be permanently deleted, and they will no longer be able to sign in." : "'s account will be deactivated, and they will no longer be able to sign in."}</p>
          {actionError && <p className={styles.studentActionError} role="alert">{actionError}</p>}
          <div className={styles.studentConfirmActions}>
            <button type="button" className={styles.studentConfirmCancel} autoFocus onClick={() => { setPendingStudentAction(null); setActionError(''); }} disabled={Boolean(actionId)}>Cancel</button>
            <button type="button" className={pendingStudentAction.action === 'delete' ? styles.studentConfirmDelete : styles.studentConfirmDeactivate} onClick={() => performStudentAction(pendingStudentAction.student, pendingStudentAction.action)} disabled={Boolean(actionId)}>{actionId ? 'Working…' : pendingStudentAction.action === 'delete' ? 'Delete student' : 'Deactivate'}</button>
          </div>
        </section>
      </div>}
      {editingStudent && <div className={styles.studentEditBackdrop} onMouseDown={(event) => event.target === event.currentTarget && !savingStudent && setEditingStudent(null)}>
        <section className={styles.studentEditDialog} role="dialog" aria-modal="true" aria-labelledby="student-edit-title">
          <div className={styles.studentEditHeading}>
            <div><h2 id="student-edit-title">Edit student details</h2><p>{editingStudent.studentId} · Changes update the student and linked admission record.</p></div>
            <button type="button" aria-label="Close edit student form" onClick={() => setEditingStudent(null)} disabled={savingStudent}>×</button>
          </div>
          {actionError && <p className={styles.studentActionError} role="alert">{actionError}</p>}
          <AdmissionRecordForm
            value={studentForm}
            onChange={setStudentForm}
            classes={classOptions}
            onSubmit={saveStudentDetails}
            submitLabel="Save student details"
            submitting={savingStudent}
            onCancel={() => setEditingStudent(null)}
            editMode
            directoryMode
          />
        </section>
      </div>}
    </div>
  );
};

const getPerformanceAssessmentType = (result) => {
  const configuredType = String(result.assessmentType || '').trim();
  const label = configuredType || String(result.testName || '').trim();
  if (/^cat(?:\b|\s)/i.test(label)) return 'CAT';
  if (/^coca(?:\b|\s)/i.test(label)) return 'COCA';
  return label || 'Other / legacy';
};

const buildStudentPerformancePreview = (student, position, classSize) => {
  const subjects = new Map();
  (student.results || []).forEach((result) => {
    const subjectName = String(result.subject || 'Other').trim();
    if (!subjects.has(subjectName)) {
      subjects.set(subjectName, { name: subjectName, code: '', maximum: 0, obtained: 0, assessmentTypes: new Map() });
    }
    const subject = subjects.get(subjectName);
    const maximum = Number(result.totalMarks);
    const obtained = Number(result.marks);
    if (!Number.isFinite(maximum) || maximum <= 0 || !Number.isFinite(obtained)) return;
    subject.maximum += maximum;
    subject.obtained += obtained;
    const type = getPerformanceAssessmentType(result);
    const typeTotals = subject.assessmentTypes.get(type) || { maximum: 0, obtained: 0 };
    typeTotals.maximum += maximum;
    typeTotals.obtained += obtained;
    subject.assessmentTypes.set(type, typeTotals);
  });

  const rounded = (value) => Math.round(value * 10) / 10;
  const subjectRows = [...subjects.values()].map((subject) => {
    const typeTotals = [...subject.assessmentTypes.entries()].map(([type, totals]) => ({
      type,
      maximumMarks: rounded(totals.maximum),
      obtainedMarks: rounded(totals.obtained)
    }));
    const totalsFor = (type, key) => typeTotals.find((assessment) => assessment.type === type)?.[key] ?? null;
    return {
      name: subject.name,
      code: subject.code,
      maximumMarks: rounded(subject.maximum),
      obtainedMarks: rounded(subject.obtained),
      percentage: subject.maximum ? rounded((subject.obtained / subject.maximum) * 100) : null,
      assessmentTypes: typeTotals,
      catMaximumMarks: totalsFor('CAT', 'maximumMarks'),
      catObtainedMarks: totalsFor('CAT', 'obtainedMarks'),
      cocaMaximumMarks: totalsFor('COCA', 'maximumMarks'),
      cocaObtainedMarks: totalsFor('COCA', 'obtainedMarks'),
      otherMaximumMarks: totalsFor('Other / legacy', 'maximumMarks'),
      otherObtainedMarks: totalsFor('Other / legacy', 'obtainedMarks'),
      formativeMaximumMarks: null,
      formativeObtainedMarks: null,
      integratedMaximumMarks: null,
      integratedObtainedMarks: null,
      comprehensiveMaximumMarks: null,
      comprehensiveObtainedMarks: null,
      reassessmentMaximumMarks: null,
      reassessmentObtainedMarks: null,
      grade: '',
      remark: ''
    };
  }).sort((left, right) => left.name.localeCompare(right.name));
  const totalObtainedMarks = rounded(subjectRows.reduce((total, subject) => total + subject.obtainedMarks, 0));
  const totalMaximumMarks = rounded(subjectRows.reduce((total, subject) => total + subject.maximumMarks, 0));
  const learner = {
    name: student.name,
    registrationNumber: student.schoolStudentId || '',
    class: student.class || '',
    stream: '',
    subjects: subjectRows,
    totalMaximumMarks: subjectRows.length ? totalMaximumMarks : null,
    totalObtainedMarks: subjectRows.length ? totalObtainedMarks : null,
    percentage: student.average,
    position,
    classSize,
    attendance: { percentage: null, total: null },
    conduct: null,
    behaviorStatus: '',
    grade: '',
    remark: Number.isFinite(student.average) ? (student.average >= 50 ? 'Pass' : 'At risk') : 'No results'
  };

  return {
    reportTypeLabel: 'Student Performance Details',
    className: student.class || '',
    generatedBy: 'Current assessment records',
    isPerformancePreview: true,
    payload: {
      kind: 'student-periodic',
      performancePreview: true,
      title: `Student Performance - ${student.name}`,
      className: student.class || '',
      assessmentCount: (student.results || []).length,
      school: { name: 'Mubuga Technical Secondary School' },
      student: {
        name: student.name,
        studentId: student.schoolStudentId || '',
        class: student.class || ''
      },
      learner
    }
  };
};

const PerformanceContent = ({ students }) => {
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [standingFilter, setStandingFilter] = useState('all');
  const [sortBy, setSortBy] = useState('average-desc');
  const [performanceView, setPerformanceView] = useState('class');
  const [viewingReport, setViewingReport] = useState(null);
  const studentList = Array.isArray(students) ? students : [];
  const classes = [...new Set(studentList.map((student) => student.class).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
  const assessedStudents = studentList.filter((student) => Number.isFinite(student.average));
  const overallAverage = assessedStudents.length
    ? assessedStudents.reduce((total, student) => total + student.average, 0) / assessedStudents.length
    : null;
  const atRiskCount = assessedStudents.filter((student) => student.average < 50).length;
  const selfRegisteredCount = studentList.filter((student) => student.registrationSource === 'teacher_code').length;
  const rankedStudentsByClass = new Map();
  assessedStudents.forEach((student) => {
    const className = student.class || 'Unassigned';
    const ranked = rankedStudentsByClass.get(className) || [];
    ranked.push(student);
    rankedStudentsByClass.set(className, ranked);
  });
  const classRankings = classes.map((className) => {
    const ranked = [...(rankedStudentsByClass.get(className) || [])]
      .sort((left, right) => right.average - left.average || left.name.localeCompare(right.name));
    const marks = ranked.flatMap((student) => student.results || []).filter((result) => Number.isFinite(result.percentage));
    const passedMarks = marks.filter((result) => result.percentage >= 50).length;
    return {
      className,
      students: ranked,
      topStudent: ranked[0],
      lowestStudent: ranked[ranked.length - 1],
      averagePercentage: marks.length ? Math.round((marks.reduce((sum, result) => sum + result.percentage, 0) / marks.length) * 10) / 10 : null,
      passRate: marks.length ? Math.round((passedMarks / marks.length) * 1000) / 10 : null,
      studentsWithMarks: ranked.length
    };
  }).sort((left, right) => {
    const leftAverage = Number.isFinite(left.averagePercentage) ? left.averagePercentage : -Infinity;
    const rightAverage = Number.isFinite(right.averagePercentage) ? right.averagePercentage : -Infinity;
    return rightAverage - leftAverage || left.className.localeCompare(right.className);
  });
  const topStudent = [...assessedStudents].sort((left, right) => right.average - left.average || left.name.localeCompare(right.name))[0];
  const studentRankById = new Map([...assessedStudents]
    .sort((left, right) => right.average - left.average || left.name.localeCompare(right.name))
    .map((student, index) => [student.studentId, index + 1]));
  const search = query.trim().toLowerCase();
  const filtered = studentList
    .filter((student) => (
      `${student.name} ${student.schoolStudentId || ''} ${student.class || ''}`.toLowerCase().includes(search)
    ))
    .filter((student) => !classFilter || student.class === classFilter)
    .filter((student) => {
      if (standingFilter === 'assessed') return Number.isFinite(student.average);
      if (standingFilter === 'no-results') return !Number.isFinite(student.average);
      if (standingFilter === 'at-risk') return Number.isFinite(student.average) && student.average < 50;
      return true;
    })
    .sort((left, right) => {
      if (sortBy === 'average-asc') {
        return (left.average ?? Infinity) - (right.average ?? Infinity) || left.name.localeCompare(right.name);
      }
      if (sortBy === 'name-asc') return left.name.localeCompare(right.name);
      if (sortBy === 'name-desc') return right.name.localeCompare(left.name);
      return (right.average ?? -Infinity) - (left.average ?? -Infinity) || left.name.localeCompare(right.name);
    });
  const viewStudentReport = (student) => {
    const classStudents = assessedStudents
      .filter((candidate) => candidate.class === student.class)
      .sort((left, right) => right.average - left.average || left.name.localeCompare(right.name));
    const studentPosition = classStudents.findIndex((candidate) => candidate.studentId === student.studentId);
    setViewingReport(buildStudentPerformancePreview(
      student,
      studentPosition >= 0 ? studentPosition + 1 : null,
      classStudents.length
    ));
  };

  const downloadStudentReport = (report) => {
    const payload = report.payload || {};
    const card = payload.kind === 'class-report-cards'
      ? payload.cards?.[0]
      : payload.learner ? { learner: payload.learner } : null;
    const learner = card?.learner;
    const columns = card?.columns || payload.columns || [];
    const reportRows = card?.rows || payload.rows || [];
    const csvValue = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Report', report.reportTypeLabel || payload.title || 'Student report card'],
      ['Student', card?.student?.name || payload.student?.name || learner?.name || ''],
      ['Student ID', card?.student?.studentId || payload.student?.studentId || learner?.registrationNumber || ''],
      ['Class', report.className || payload.className || learner?.class || ''],
      ['Academic year', report.academicYear || payload.academicYear || ''],
      ['Term', report.term || payload.term || ''],
      ['Published', report.publishedAt ? formatDate(report.publishedAt) : ''],
      []
    ];

    if (learner) {
      rows.push(
        ['Total marks', learner.totalObtainedMarks, 'of', learner.totalMaximumMarks],
        ['Average', learner.percentage, '%'],
        ['Grade', learner.grade],
        ['Position', learner.position, 'of', learner.classSize],
        ['Overall remark', learner.remark],
        ['Behaviour', learner.behaviorStatus],
        [],
        ['Subject / module', 'CAT', 'COCA', 'Other / legacy', 'Formative', 'Integrated', 'Comprehensive', 'Re-assessment', 'Marks', 'Average', 'Grade', 'Remark'],
        ...(learner.subjects || []).map((subject) => [
          subject.name,
          `${subject.catObtainedMarks ?? 0}/${subject.catMaximumMarks ?? 0}`,
          `${subject.cocaObtainedMarks ?? 0}/${subject.cocaMaximumMarks ?? 0}`,
          `${subject.otherObtainedMarks ?? 0}/${subject.otherMaximumMarks ?? 0}`,
          `${subject.formativeObtainedMarks ?? 0}/${subject.formativeMaximumMarks ?? 0}`,
          `${subject.integratedObtainedMarks ?? 0}/${subject.integratedMaximumMarks ?? 0}`,
          `${subject.comprehensiveObtainedMarks ?? 0}/${subject.comprehensiveMaximumMarks ?? 0}`,
          `${subject.reassessmentObtainedMarks ?? 0}/${subject.reassessmentMaximumMarks ?? 0}`,
          `${subject.obtainedMarks ?? 0}/${subject.maximumMarks ?? 0}`,
          subject.percentage,
          subject.grade,
          subject.remark
        ])
      );
    } else if (columns.length && reportRows.length) {
      rows.push(columns.map((column) => column.label));
      reportRows.forEach((row) => rows.push(columns.map((column) => row[column.key || column.field] ?? '')));
    }

    const csv = `\ufeff${rows.map((row) => row.map(csvValue).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    const studentId = card?.student?.studentId || payload.student?.studentId || 'student';
    const term = (report.term || 'report').toLowerCase().replace(/\s+/g, '-');
    link.href = url;
    link.download = `${studentId}-${term}-report-card.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const downloadCsv = () => {
    const rows = [
      ['Student ID', 'Student', 'Class', 'Registration', 'Registered at', 'Assessments', 'Average (%)', 'Standing'],
      ...filtered.map((student) => [
        student.schoolStudentId || '',
        student.name,
        student.class || '',
        student.registrationSource === 'teacher_code' ? 'Teacher code' : 'School account',
        student.registeredAt ? formatDate(student.registeredAt) : '',
        student.assessments,
        Number.isFinite(student.average) ? student.average : '',
        !Number.isFinite(student.average) ? 'No results' : student.average >= 50 ? 'Pass' : 'At risk'
      ])
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'student-performance.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <SectionHeading
        title="Student Performance"
        description="Review each student's assessment averages and results. Scores are normalized to percentages."
        actions={<div className={styles.performanceHeaderActions}><button type="button" className={styles.secondaryButton} onClick={downloadCsv} disabled={!filtered.length}>Export CSV</button><button type="button" className={styles.secondaryButton} onClick={() => printAllClassPerformance(classRankings)} disabled={!classRankings.length}>Print all classes</button></div>}
      />
      <div className={styles.statsGrid}>
        <article className={styles.statCard}><span>Students</span><strong>{studentList.length}</strong><small>All student records</small></article>
        <article className={styles.statCard}><span>Registered via teacher code</span><strong>{selfRegisteredCount}</strong><small>Self-registered portal accounts</small></article>
        <article className={styles.statCard}><span>With assessment results</span><strong>{assessedStudents.length}</strong><small>{studentList.length - assessedStudents.length} without marks</small></article>
        <article className={styles.statCard}><span>Average score</span><strong>{overallAverage === null ? '—' : `${overallAverage.toFixed(1)}%`}</strong><small>Across assessed students</small></article>
        <article className={styles.statCard}><span>Highest average</span><strong>{topStudent ? `${topStudent.average}%` : '—'}</strong><small>{topStudent ? `${topStudent.name}${topStudent.class ? ` · ${topStudent.class}` : ''}` : 'No assessed students'}</small></article>
        <article className={styles.statCard}><span>At risk</span><strong>{atRiskCount}</strong><small>Average below 50%</small></article>
      </div>
      <div className={`${styles.card} ${styles.performanceTableCard}`}>
        <SectionHeading title={performanceView === 'class' ? 'Class rankings' : 'Student rankings'} description={performanceView === 'class' ? 'Classes ranked by average from highest to lowest.' : `${filtered.length} of ${studentList.length} students shown.`} />
        <div className={styles.performanceViewSwitch} role="group" aria-label="Performance ranking type">
          <button type="button" aria-pressed={performanceView === 'class'} className={performanceView === 'class' ? styles.performanceViewActive : ''} onClick={() => setPerformanceView('class')}>Class ranking</button>
          <button type="button" aria-pressed={performanceView === 'student'} className={performanceView === 'student' ? styles.performanceViewActive : ''} onClick={() => setPerformanceView('student')}>Student ranking</button>
        </div>
        {performanceView === 'student' && <>
        <div className={styles.performanceFilters}>
          <label className={styles.performanceFilter}>
            Search
            <input
              className={styles.searchInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name, student ID, or class"
            />
          </label>
          <label className={styles.performanceFilter}>
            Class
            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)}>
              <option value="">All classes</option>
              {classes.map((className) => <option key={className} value={className}>{className}</option>)}
            </select>
          </label>
          <label className={styles.performanceFilter}>
            Standing
            <select value={standingFilter} onChange={(event) => setStandingFilter(event.target.value)}>
              <option value="all">All students</option>
              <option value="assessed">With results</option>
              <option value="no-results">No results</option>
              <option value="at-risk">At risk</option>
            </select>
          </label>
          <label className={styles.performanceFilter}>
            Sort by
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="average-desc">Highest average</option>
              <option value="average-asc">Lowest average</option>
              <option value="name-asc">Name A–Z</option>
              <option value="name-desc">Name Z–A</option>
            </select>
          </label>
        </div>
        </>}
        {performanceView === 'class' && <div className={styles.classRankingGrid} aria-label="Classes ranked by average">
          {classRankings.map((ranking, index) => (
            <article className={styles.classRankingCard} key={ranking.className}>
              <h3><span className={styles.classRankNumber}>{Number.isFinite(ranking.averagePercentage) ? `#${index + 1}` : '—'}</span>{ranking.className}</h3>
              <div><span>Class average</span><strong>{Number.isFinite(ranking.averagePercentage) ? `${ranking.averagePercentage}%` : 'No marks yet'}</strong><small>{ranking.studentsWithMarks} students with marks</small></div>
              <div><span>Pass rate</span><strong>{Number.isFinite(ranking.passRate) ? `${ranking.passRate}%` : '—'}</strong><small>Marks at 50% or above</small></div>
              <div><span>Highest average</span><strong>{ranking.topStudent?.name || 'No marks yet'}</strong><small>{ranking.topStudent ? `${ranking.topStudent.average}% · ${ranking.topStudent.assessments} assessments` : 'No assessed students'}</small></div>
              <div><span>Lowest average</span><strong>{ranking.lowestStudent?.name || 'No marks yet'}</strong><small>{ranking.lowestStudent ? `${ranking.lowestStudent.average}% · ${ranking.lowestStudent.assessments} assessments` : 'No assessed students'}</small></div>
              <div className={styles.classRankingActions}>
                <button type="button" onClick={() => printClassPerformance(ranking.className, ranking.students)} disabled={!ranking.students.length}>Print</button>
                <button type="button" onClick={() => downloadClassPerformance(ranking.className, ranking.students)} disabled={!ranking.students.length}>Download CSV</button>
              </div>
            </article>
          ))}
        </div>}
        {performanceView === 'student' && <>
        {filtered.length ? (
          <div className={styles.tableWrap}>
            <table>
              <thead><tr><th>Rank</th><th>Student ID</th><th>Student</th><th>Class</th><th>Registration</th><th>Assessments</th><th>Average score</th><th>Standing</th><th>Details</th></tr></thead>
              <tbody>{filtered.map((student) => (
                <tr key={student.studentId}>
                  <td>{studentRankById.get(student.studentId) || '—'}</td>
                  <td>{student.schoolStudentId || '—'}</td>
                  <td>{student.name}</td>
                  <td>{student.class || '—'}</td>
                  <td>
                    <span className={student.registrationSource === 'teacher_code' ? styles.goodBadge : styles.neutralBadge}>
                      {student.registrationSource === 'teacher_code' ? 'Teacher code' : 'School account'}
                    </span>
                  </td>
                  <td>{student.assessments}</td>
                  <td>{Number.isFinite(student.average) ? `${student.average}%` : '—'}</td>
                  <td>
                    {!Number.isFinite(student.average)
                      ? <span className={styles.neutralBadge}>No results</span>
                      : <span className={student.average >= 50 ? styles.goodBadge : styles.warningBadge}>{student.average >= 50 ? 'Pass' : 'At risk'}</span>}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={styles.performanceDetailsButton}
                      onClick={() => viewStudentReport(student)}
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState>{studentList.length ? 'No students match these filters.' : 'No students have been registered yet.'}</EmptyState>}
        </>}
      </div>
      {viewingReport && (
        <StudentPublishedReport
          report={viewingReport}
          onClose={() => setViewingReport(null)}
          onDownload={viewingReport.isPerformancePreview ? undefined : () => downloadStudentReport(viewingReport)}
          sourceLabel={viewingReport.isPerformancePreview ? 'Current assessment records' : undefined}
          downloadLabel="Download report"
        />
      )}
    </>
  );
};

const StudentMarksReportContent = ({ students, onMarkUpdated, onMarkDeleted }) => {
  const [classFilter, setClassFilter] = useState('');
  const [termFilter, setTermFilter] = useState('');
  const [assessmentFilter, setAssessmentFilter] = useState('');
  const [query, setQuery] = useState('');
  const [availableAssessments, setAvailableAssessments] = useState([]);
  const [assessmentOptionsError, setAssessmentOptionsError] = useState('');
  const [editingMarkId, setEditingMarkId] = useState('');
  const [editMarks, setEditMarks] = useState('');
  const [editTotalMarks, setEditTotalMarks] = useState('');
  const [editReason, setEditReason] = useState('');
  const [savingMarkId, setSavingMarkId] = useState('');
  const [markError, setMarkError] = useState('');
  const [markSuccess, setMarkSuccess] = useState('');
  const [pendingMarkDeletion, setPendingMarkDeletion] = useState(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const studentList = Array.isArray(students) ? students : [];
  useEffect(() => {
    let isCurrent = true;
    api.get('/headmaster/performance/assessments')
      .then(({ data }) => {
        if (isCurrent) setAvailableAssessments(Array.isArray(data?.assessments) ? data.assessments : []);
      })
      .catch(() => {
        if (isCurrent) setAssessmentOptionsError('The assessment list could not be loaded. Existing mark records are still available.');
      });
    return () => { isCurrent = false; };
  }, []);
  const classes = [...new Set(studentList.map((student) => student.class).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
  const terms = [...new Set(studentList.flatMap((student) => (
    (student.results || []).map((result) => result.term).filter(Boolean)
  )))].sort((left, right) => left.localeCompare(right));
  const search = query.trim().toLowerCase();
  const allMarks = studentList.flatMap((student) => (
    (student.results || [])
      .map((result) => ({ ...result, studentName: student.name, studentId: student.schoolStudentId, className: student.class }))
  ));
  const assessmentOptionsById = new Map(availableAssessments.map((assessment) => [String(assessment._id), assessment]));
  allMarks.forEach((mark) => {
    const assessmentId = getMarkAssessmentKey(mark);
    if (!assessmentOptionsById.has(assessmentId)) {
      assessmentOptionsById.set(assessmentId, {
        _id: assessmentId,
        module: mark.subject,
        className: mark.className,
        term: mark.term,
        title: mark.assessmentTitle || '',
        assessmentType: mark.assessmentType || '',
        assessmentNumber: mark.assessmentNumber || '',
        testName: mark.testName || '',
        createdAt: mark.assessmentCreatedAt || mark.date
      });
    }
  });
  const assessmentOptions = [...assessmentOptionsById.values()]
    .filter((assessment) => (!classFilter || assessment.className === classFilter)
      && (!termFilter || assessment.term === termFilter))
    .sort((left, right) => getAssessmentTimestamp(right) - getAssessmentTimestamp(left)
      || getAssessmentLabel(left).localeCompare(getAssessmentLabel(right)));
  const markedAssessmentIds = new Set(allMarks.map(getMarkAssessmentKey));
  const filteredMarks = allMarks
    .filter((mark) => (
      (!classFilter || mark.className === classFilter)
      && (!termFilter || mark.term === termFilter)
      && (!assessmentFilter || getMarkAssessmentKey(mark) === assessmentFilter)
      && (!search || `${mark.studentName} ${mark.studentId || ''}`.toLowerCase().includes(search))
    ))
    .sort((left, right) => compareStudentNames(
      { name: left.studentName },
      { name: right.studentName }
    )
      || getAssessmentTimestamp(right) - getAssessmentTimestamp(left)
      || (Date.parse(right.date || '') || 0) - (Date.parse(left.date || '') || 0));
  const editingMark = filteredMarks.find((mark) => mark._id === editingMarkId);

  const startEditing = (mark) => {
    const adjustmentTotal = (mark.markAdjustments || []).reduce((total, adjustment) => total + Number(adjustment.delta || 0), 0);
    const deductionTotal = (mark.disciplineDeductions || []).reduce((total, deduction) => total + Number(deduction.points || 0), 0);
    const hasOriginalMarks = mark.originalMarks !== undefined && mark.originalMarks !== null && mark.originalMarks !== ''
      && Number.isFinite(Number(mark.originalMarks));
    const originalMarks = hasOriginalMarks
      ? Number(mark.originalMarks)
      : Number(mark.marks) + deductionTotal - adjustmentTotal;
    setEditingMarkId(mark._id);
    setEditMarks(String(Math.round((originalMarks + adjustmentTotal) * 100) / 100));
    setEditTotalMarks(String(mark.totalMarks));
    setEditReason('');
    setMarkError('');
    setMarkSuccess('');
  };

  const cancelEditing = () => {
    setEditingMarkId('');
    setEditMarks('');
    setEditTotalMarks('');
    setEditReason('');
    setMarkError('');
  };

  const saveMark = async (mark) => {
    setSavingMarkId(mark._id);
    setMarkError('');
    setMarkSuccess('');
    try {
      const { data } = await api.patch(`/headmaster/marks/${mark._id}`, {
        marks: editMarks,
        totalMarks: editTotalMarks,
        reason: editReason
      });
      onMarkUpdated(mark._id, data);
      setEditingMarkId('');
      setEditMarks('');
      setEditTotalMarks('');
      setEditReason('');
      setMarkSuccess(`Mark for ${mark.studentName} updated.`);
    } catch (requestError) {
      setMarkError(requestError.response?.data?.message || 'Unable to update the mark.');
    } finally {
      setSavingMarkId('');
    }
  };

  const deleteMark = (mark) => setPendingMarkDeletion(mark);

  const confirmDeleteMark = async () => {
    const mark = pendingMarkDeletion;
    if (!mark) return;
    setSavingMarkId(mark._id);
    setMarkError('');
    setMarkSuccess('');
    try {
      await api.delete(`/headmaster/marks/${mark._id}`);
      onMarkDeleted(mark._id);
      if (editingMarkId === mark._id) cancelEditing();
      setMarkSuccess(`Mark for ${mark.studentName} deleted.`);
      setPendingMarkDeletion(null);
    } catch (requestError) {
      setMarkError(requestError.response?.data?.message || 'Unable to delete the mark.');
    } finally {
      setSavingMarkId('');
    }
  };

  const closeMarkDeletion = () => {
    if (savingMarkId) return;
    setPendingMarkDeletion(null);
    setMarkError('');
  };

  const generateReport = async () => {
    if (generatingReport || !filteredMarks.length) return;
    setGeneratingReport(true);
    await new Promise((resolve) => window.setTimeout(resolve, 5000));
    try {
      const rows = [
        ['Student ID', 'Student', 'Class', 'Subject', 'Term', 'Assessment', 'Marks', 'Total marks', 'Percentage', 'Date recorded'],
        ...filteredMarks.map((mark) => [
          mark.studentId || '',
          mark.studentName,
          mark.className || '',
          mark.subject,
          mark.term,
          mark.assessmentTitle?.trim() || mark.testName || 'Assessment',
          mark.marks,
          mark.totalMarks,
          mark.percentage,
          formatDate(mark.date)
        ])
      ];
      const csv = rows.map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'student-marks-report.csv';
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setGeneratingReport(false);
    }
  };

  return (
    <>
      <SectionHeading
        title="Student Marks Report"
        description={`Detailed assessment marks for ${filteredMarks.length} record(s).`}
        actions={(
          <div className={styles.reportActions}>
            <button type="button" className={styles.primaryButton} onClick={generateReport} disabled={!filteredMarks.length || generatingReport} aria-busy={generatingReport}>
              {generatingReport ? <><FaSpinner className={styles.reportSpinner} /> Preparing report…</> : 'Generate marks report'}
            </button>
            <button type="button" className={styles.secondaryButton} onClick={() => window.print()}>Print report</button>
          </div>
        )}
      />
      <div className={styles.card}>
        <SectionHeading title="Assessment marks" description="Filter, edit, or delete student marks before generating the CSV report." />
        <div className={styles.performanceFilters}>
          <label className={styles.performanceFilter}>
            Search student
            <input
              className={styles.searchInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Student name or ID"
            />
          </label>
          <label className={styles.performanceFilter}>
            Class
            <select value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setAssessmentFilter(''); }}>
              <option value="">All classes</option>
              {classes.map((className) => <option key={className} value={className}>{className}</option>)}
            </select>
          </label>
          <label className={styles.performanceFilter}>
            Term
            <select value={termFilter} onChange={(event) => { setTermFilter(event.target.value); setAssessmentFilter(''); }}>
              <option value="">All terms</option>
              {terms.map((term) => <option key={term} value={term}>{term}</option>)}
            </select>
          </label>
          <label className={styles.performanceFilter}>
            Assessment
            <select value={assessmentFilter} onChange={(event) => setAssessmentFilter(event.target.value)}>
              <option value="">All assessments</option>
              {assessmentOptions.map((assessment) => {
                const assessmentId = String(assessment._id);
                return <option key={assessmentId} value={assessmentId}>
                  {getAssessmentLabel(assessment)}{markedAssessmentIds.has(assessmentId) ? '' : ' · no marks recorded'}
                </option>;
              })}
            </select>
          </label>
        </div>
        {assessmentOptionsError && <p className={`${styles.error} ${styles.markFeedback}`} role="status">{assessmentOptionsError}</p>}
        {markError && !pendingMarkDeletion && <p className={`${styles.error} ${styles.markFeedback}`} role="alert">{markError}</p>}
        {markSuccess && <p className={`${styles.success} ${styles.markFeedback}`} role="status">{markSuccess}</p>}
        {filteredMarks.length ? (
          <div className={styles.tableWrap}>
            <table>
              <thead><tr><th>Student ID</th><th>Student</th><th>Class</th><th>Subject</th><th>Term</th><th>Assessment</th><th>Marks</th><th>Percentage</th><th>Date recorded</th><th>Actions</th></tr></thead>
              <tbody>{filteredMarks.map((mark, index) => (
                <tr key={mark._id || `${mark.studentId}-${mark.subject}-${mark.term}-${index}`}>
                  <td>{mark.studentId || '—'}</td>
                  <td>{mark.studentName}</td>
                  <td>{mark.className || '—'}</td>
                  <td>{mark.subject}</td>
                  <td>{mark.term}</td>
                  <td>{mark.assessmentTitle?.trim() || mark.testName || 'Assessment'}</td>
                  <td>
                    {editingMarkId === mark._id ? (
                      <div className={styles.markEditInputs}>
                        <input
                          type="number"
                          aria-label={`Obtained score for ${mark.studentName}`}
                          min="0"
                          max={editTotalMarks || undefined}
                          step="0.01"
                          value={editMarks}
                          onChange={(event) => setEditMarks(event.target.value)}
                          required
                        />
                        <span>/</span>
                        <input
                          type="number"
                          aria-label={`Maximum marks for ${mark.studentName}`}
                          min="0.01"
                          step="0.01"
                          value={editTotalMarks}
                          onChange={(event) => setEditTotalMarks(event.target.value)}
                          required
                        />
                      </div>
                    ) : `${mark.marks} / ${mark.totalMarks}`}
                    {editingMarkId === mark._id && (
                      <input
                        className={styles.markReasonInput}
                        type="text"
                        aria-label={`Adjustment reason for ${mark.studentName}`}
                        maxLength="500"
                        value={editReason}
                        onChange={(event) => setEditReason(event.target.value)}
                        placeholder="Reason required when the obtained mark changes"
                      />
                    )}
                  </td>
                  <td>{mark.percentage}%</td>
                  <td>{formatDate(mark.date)}</td>
                  <td>
                    {mark._id && (
                      <div className={styles.markActions}>
                        {editingMarkId === mark._id ? (
                          <>
                            <button type="button" className={styles.markSaveButton} onClick={() => saveMark(mark)} disabled={Boolean(savingMarkId)}>
                              {savingMarkId === mark._id ? 'Saving…' : 'Save'}
                            </button>
                            <button type="button" className={styles.markActionButton} onClick={cancelEditing} disabled={Boolean(savingMarkId)}>Cancel</button>
                          </>
                        ) : (
                          <>
                            <button type="button" className={styles.markActionButton} onClick={() => startEditing(mark)} disabled={Boolean(savingMarkId)}>Edit</button>
                            <button type="button" className={styles.markDeleteButton} onClick={() => deleteMark(mark)} disabled={Boolean(savingMarkId)}>Delete</button>
                          </>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState>{assessmentFilter && !markedAssessmentIds.has(assessmentFilter)
          ? 'This assessment is available, but no student marks have been recorded yet.'
          : studentList.length ? 'No marks match these filters.' : 'No student marks are available yet.'}</EmptyState>}
      </div>
      {editingMark && <div className={styles.studentConfirmBackdrop} onMouseDown={(event) => event.target === event.currentTarget && cancelEditing()}>
        <section className={`${styles.studentConfirmDialog} ${styles.markEditDialog}`} role="dialog" aria-modal="true" aria-labelledby="mark-edit-title" onKeyDown={(event) => event.key === 'Escape' && cancelEditing()}>
          <span className={`${styles.studentConfirmIcon} ${styles.studentConfirmDeactivateIcon}`}><FaEdit /></span>
          <h2 id="mark-edit-title">Edit assessment mark</h2>
          <p className={styles.markEditSummary}><strong>{editingMark.studentName}</strong> · {editingMark.subject} · {editingMark.term}</p>
          {markError && <p className={styles.studentActionError} role="alert">{markError}</p>}
          <form className={styles.markEditForm} onSubmit={(event) => { event.preventDefault(); saveMark(editingMark); }}>
            <div className={styles.markEditInputs}>
              <label>Obtained marks<input type="number" aria-label={`Obtained score for ${editingMark.studentName}`} min="0" max={editTotalMarks || undefined} step="0.01" value={editMarks} onChange={(event) => setEditMarks(event.target.value)} required /></label>
              <span>/</span>
              <label>Maximum marks<input type="number" aria-label={`Maximum marks for ${editingMark.studentName}`} min="0.01" step="0.01" value={editTotalMarks} onChange={(event) => setEditTotalMarks(event.target.value)} required /></label>
            </div>
            <label className={styles.markEditReasonLabel}>Reason for adjustment<input className={styles.markReasonInput} type="text" aria-label={`Adjustment reason for ${editingMark.studentName}`} maxLength="500" value={editReason} onChange={(event) => setEditReason(event.target.value)} placeholder="Reason required when the obtained mark changes" /></label>
            <div className={styles.studentConfirmActions}>
              <button type="button" className={styles.studentConfirmCancel} autoFocus onClick={cancelEditing} disabled={Boolean(savingMarkId)}>Cancel</button>
              <button type="submit" className={styles.studentConfirmDeactivate} disabled={Boolean(savingMarkId)}>{savingMarkId === editingMark._id ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        </section>
      </div>}
      {pendingMarkDeletion && <div className={styles.studentConfirmBackdrop} onMouseDown={(event) => event.target === event.currentTarget && closeMarkDeletion()}>
        <section className={styles.studentConfirmDialog} role="dialog" aria-modal="true" aria-labelledby="mark-delete-title" aria-describedby="mark-delete-description" onKeyDown={(event) => event.key === 'Escape' && closeMarkDeletion()}>
          <span className={`${styles.studentConfirmIcon} ${styles.studentConfirmDeleteIcon}`}><FaTrash /></span>
          <h2 id="mark-delete-title">Delete assessment mark?</h2>
          <p id="mark-delete-description">The <strong>{pendingMarkDeletion.subject}</strong> mark for <strong>{pendingMarkDeletion.studentName}</strong> will be permanently deleted.</p>
          {markError && <p className={styles.studentActionError} role="alert">{markError}</p>}
          <div className={styles.studentConfirmActions}>
            <button type="button" className={styles.studentConfirmCancel} autoFocus onClick={closeMarkDeletion} disabled={Boolean(savingMarkId)}>Cancel</button>
            <button type="button" className={styles.studentConfirmDelete} onClick={confirmDeleteMark} disabled={Boolean(savingMarkId)}>{savingMarkId ? 'Deleting…' : 'Delete mark'}</button>
          </div>
        </section>
      </div>}
    </>
  );
};

const AccountForm = ({ onCreated, onClose, initialRole = 'teacher' }) => {
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: initialRole,
    class: '',
    dateOfBirth: '',
    studentPhone: '',
    phoneNumber: '',
    province: '',
    district: '',
    sector: '',
    cell: '',
    village: ''
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [classOptions, setClassOptions] = useState([]);
  const [classOptionsError, setClassOptionsError] = useState('');
  const [classOptionsLoading, setClassOptionsLoading] = useState(false);

  const setField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  useEffect(() => {
    if (form.role !== 'student') return undefined;

    let active = true;
    setClassOptionsError('');
    setClassOptionsLoading(true);
    api.get('/headmaster/classes').then(({ data }) => {
      if (!Array.isArray(data)) {
        throw new Error('The class list from the server has an unexpected format.');
      }
      if (active) {
        setClassOptions(data);
      }
    }).catch((requestError) => {
      if (active) {
        setClassOptionsError(requestError.response?.data?.message || requestError.message || 'Unable to load existing classes.');
      }
    }).finally(() => {
      if (active) setClassOptionsLoading(false);
    });

    return () => { active = false; };
  }, [form.role]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const { data } = await api.post('/headmaster/accounts', form);
      const roleLabel = {
        teacher: 'Teacher',
        dean_of_discipline: 'Dean of Discipline',
        dean_of_studies: 'Dean of Studies',
        admission_officer: 'Admission Officer',
        student: 'Student'
      }[data.role];
      const generatedIdMessage = data.role === 'student' ? ` Student ID: ${data.studentId}.` : '';
      const approvalMessage = data.role === 'teacher'
        ? ' It is pending Dean of Studies approval.'
        : data.role === 'student' ? '' : ' It is pending Super Admin approval.';
      setSuccess(`${roleLabel} account created for ${data.name}.${generatedIdMessage}${approvalMessage} Share the initial password securely.`);
      setForm({
        name: '', email: '', password: '', role: initialRole, class: '', dateOfBirth: '', studentPhone: '', phoneNumber: '',
        province: '', district: '', sector: '', cell: '', village: ''
      });
      if (data.role !== 'student') onCreated(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to create the account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.dialogBackdrop}>
      <section
        className={styles.accountDialog}
        id="account-form"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-dialog-title"
        aria-describedby="account-dialog-description"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !submitting) onClose();
        }}
      >
        <div className={styles.accountDialogHeader}>
          <h2 id="account-dialog-title">{form.role === 'student' ? 'Register Student' : 'Add Staff'}</h2>
          <p id="account-dialog-description">{form.role === 'student'
            ? 'Create a student account and assign the student to a class. The student can sign in after registration.'
            : 'Teacher accounts require Dean of Studies approval. Other staff accounts require Super Admin approval.'}</p>
        </div>
        <form className={styles.formGrid} onSubmit={submit}>
          {initialRole !== 'student' && <label>Account type
            <select autoFocus value={form.role} onChange={(event) => setField('role', event.target.value)}>
              <option value="teacher">Teacher</option>
              <option value="dean_of_discipline">Dean of Discipline</option>
              <option value="dean_of_studies">Dean of Studies</option>
              <option value="admission_officer">Admission Officer</option>
            </select>
          </label>}
          <label>Full name<input value={form.name} onChange={(event) => setField('name', event.target.value)} autoComplete="name" required /></label>
          <label>Email address<input type="email" value={form.email} onChange={(event) => setField('email', event.target.value)} autoComplete="email" required /></label>
          <label>Initial password<input type="password" minLength="8" value={form.password} onChange={(event) => setField('password', event.target.value)} autoComplete="new-password" required /><small>At least 8 characters.</small></label>
          {form.role === 'student' && <label>Assign to class
            <select
              value={form.class}
              onChange={(event) => setField('class', event.target.value)}
              required
              disabled={classOptionsLoading || !classOptions.length}
            >
              <option value="">{classOptionsLoading ? 'Loading classes…' : 'Select a class'}</option>
              {classOptions.map((className) => <option key={className} value={className}>{className}</option>)}
            </select>
            <small>{classOptions.length ? 'Choose a class created in the Classes tab.' : 'Add a class in the Classes tab before creating a student.'}</small>
          </label>}
          <label>Date of birth
            <input
              type="date"
              max={new Date().toISOString().slice(0, 10)}
              value={form.dateOfBirth}
              onChange={(event) => setField('dateOfBirth', event.target.value)}
              required
            />
          </label>
          <label>{form.role === 'student' ? 'Student phone number' : 'Phone number'}
            <input
              type="tel"
              inputMode="numeric"
              pattern="[0-9]{10}"
              minLength="10"
              maxLength="10"
              placeholder="10-digit phone number"
              value={form.role === 'student' ? form.studentPhone : form.phoneNumber}
              onChange={(event) => setField(form.role === 'student' ? 'studentPhone' : 'phoneNumber', event.target.value.replace(/\D/g, '').slice(0, 10))}
              required
            />
          </label>
          <fieldset className={styles.studentPlaceDetails}>
            <legend>Place details</legend>
            {['province', 'district', 'sector', 'cell', 'village'].map((field) => (
              <label key={field}>{field[0].toUpperCase() + field.slice(1)}
                <input
                  value={form[field]}
                  maxLength="120"
                  onChange={(event) => setField(field, event.target.value)}
                  required
                />
              </label>
            ))}
          </fieldset>
          {form.role === 'student' && classOptionsError && <p className={styles.error} role="alert">{classOptionsError}</p>}
          {error && <p className={styles.error} role="alert">{error}</p>}
          {success && <p className={styles.success} role="status">{success}</p>}
          <div className={styles.dialogActions}>
            <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={submitting}>Cancel</button>
            <button type="submit" className={styles.primaryButton} disabled={submitting}>{submitting ? (form.role === 'student' ? 'Registering…' : 'Adding…') : form.role === 'student' ? 'Register student' : 'Add staff'}</button>
          </div>
        </form>
      </section>
    </div>
  );
};

const insightRiskLabels = {
  high: 'Needs attention',
  moderate: 'Monitor',
  low: 'On track',
  insufficient_data: 'More data needed'
};

const insightTrendLabels = {
  improving: 'Improving',
  declining: 'Declining',
  stable: 'Stable',
  insufficient_data: 'Not enough history'
};

const insightRiskStyles = {
  high: 'riskHigh',
  moderate: 'riskModerate',
  low: 'riskLow',
  insufficient_data: 'riskInsufficient'
};

const MarksInsightsContent = ({ data }) => {
  const students = data?.students || [];
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const search = query.trim().toLowerCase();
  const classes = Array.isArray(data?.classes)
    ? data.classes
    : [...new Set(students.map((student) => student.class_name).filter(Boolean))].sort();
  const filteredStudents = students.filter((student) => {
    const matchesSearch = `${student.student_name} ${student.student_id} ${student.class_name}`
      .toLowerCase()
      .includes(search);
    return matchesSearch
      && (!classFilter || student.class_name === classFilter)
      && (!riskFilter || student.risk === riskFilter);
  });
  const rows = filteredStudents.flatMap((student) => student.subjects.map((subject) => ({ student, subject })));
  const highRiskCount = students.filter((student) => student.risk === 'high').length;
  const improvingCount = students.reduce((total, student) => (
    total + student.subjects.filter((subject) => subject.trend === 'improving').length
  ), 0);

  return (
    <>
      <SectionHeading
        title="Marks insights"
        description={`${data?.records_analyzed || 0} assessment result(s) analyzed. Predictions are advisory and should be reviewed by a teacher.`}
        actions={<span className={styles.modelBadge}>{data?.model_version || 'ML analysis'}</span>}
      />
      <div className={styles.insightSummaryGrid}>
        <div className={styles.insightSummaryCard}>
          <span>Students analyzed</span>
          <strong>{students.length}</strong>
        </div>
        <div className={styles.insightSummaryCard}>
          <span>Need attention</span>
          <strong>{highRiskCount}</strong>
        </div>
        <div className={styles.insightSummaryCard}>
          <span>Improving subjects</span>
          <strong>{improvingCount}</strong>
        </div>
      </div>
      {data?.truncated && (
        <div className={styles.markFeedback} role="status">
          Analysis is limited to the 5,000 most recent assessment results.
        </div>
      )}
      <div className={styles.card}>
        <div className={styles.insightFilters}>
          <label className={styles.searchLabel}>Search students
            <input
              className={styles.searchInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, ID, or class"
            />
          </label>
          <label className={styles.filterLabel}>Class
            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)}>
              <option value="">All classes</option>
              {classes.map((className) => <option key={className} value={className}>{className}</option>)}
            </select>
          </label>
          <label className={styles.filterLabel}>Risk
            <select value={riskFilter} onChange={(event) => setRiskFilter(event.target.value)}>
              <option value="">All risk levels</option>
              {Object.entries(insightRiskLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        </div>
        {rows.length ? (
          <div className={styles.tableWrap}>
            <table>
              <thead>
                <tr>
                  <th>Student</th><th>Class</th><th>Subject</th><th>Average</th>
                  <th>Trend</th><th>Next estimate</th><th>Risk</th><th>Recommendation</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ student, subject }) => (
                  <tr key={`${student.student_id}-${subject.subject}`}>
                    <td>{student.student_name}<small>{student.student_id}</small></td>
                    <td>{student.class_name || '—'}</td>
                    <td>{subject.subject}</td>
                    <td>{subject.average}%</td>
                    <td>{insightTrendLabels[subject.trend]}</td>
                    <td>{subject.predicted_next === null ? '—' : `${subject.predicted_next}%`}</td>
                    <td>
                      <span className={`${styles.riskBadge} ${styles[insightRiskStyles[subject.risk]]}`}>
                        {insightRiskLabels[subject.risk]}
                      </span>
                    </td>
                    <td>{subject.recommendation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState>No marks insights match the selected filters.</EmptyState>}
      </div>
      <p className={styles.insightDisclaimer}>
        Estimates use assessment history and linear trend analysis. They do not change official marks.
      </p>
    </>
  );
};

const RegisterStudentContent = ({ classes }) => {
  const [form, setForm] = useState(createEmptyAdmissionForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const registerStudent = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.post('/admission/headmaster-records', form);
      setForm(createEmptyAdmissionForm());
      setSuccess(`${data.name} was registered with admission number ${data.admissionNumber}. The admission is pending review.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to register this student.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SectionHeading title="Register Student" description="Enter the student and guardian details using the school admission form." />
      <div className={styles.card}>
        <SectionHeading title="Student admission details" description="A unique admission number is generated when the record is saved. New registrations are marked pending review." />
        <AdmissionRecordForm
          value={form}
          onChange={setForm}
          classes={classes}
          onSubmit={registerStudent}
          submitLabel="Register student"
          submitting={submitting}
        />
        {error && <p className={styles.error} role="alert">{error}</p>}
        {success && <p className={styles.success} role="status">{success}</p>}
      </div>
    </>
  );
};

const StaffContent = ({ staff, onAccountCreated }) => {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formInitialRole, setFormInitialRole] = useState('teacher');
  const [staffQuery, setStaffQuery] = useState('');
  const search = staffQuery.trim().toLowerCase();
  const filteredStaff = staff.filter((member) => (
    `${member.name} ${member.email} ${member.phoneNumber || ''} ${member.province || ''} ${member.district || ''} ${member.sector || ''} ${member.cell || ''} ${member.village || ''} ${displayRole(member.role)}`.toLowerCase().includes(search)
  ));
  const openAccountForm = (role) => {
    setFormInitialRole(role);
    setIsFormOpen(true);
  };

  return (
    <>
      <SectionHeading
        title="Staff Management"
        description="Create staff accounts. Teacher and other staff accounts follow their normal approval process."
        actions={(
          <div className={styles.reportActions}>
            <button
              type="button"
              className={styles.primaryButton}
              aria-expanded={isFormOpen && formInitialRole !== 'student'}
              aria-controls="account-form"
              onClick={() => openAccountForm('teacher')}
            >Add Staff</button>
          </div>
        )}
      />
      {isFormOpen && <AccountForm initialRole={formInitialRole} onCreated={onAccountCreated} onClose={() => setIsFormOpen(false)} />}
      <div className={styles.card}>
        <SectionHeading
          title="Staff accounts"
          description={search ? `${filteredStaff.length} of ${staff.length} registered staff member(s) found.` : `${staff.length} registered staff member(s).`}
        />
        <label className={styles.searchLabel}>Search staff
          <input
            className={styles.searchInput}
            value={staffQuery}
            onChange={(event) => setStaffQuery(event.target.value)}
            placeholder="Search by name, email, or role"
          />
        </label>
        {filteredStaff.length ? (
          <div className={styles.tableWrap}>
            <table><thead><tr><th>Name</th><th>Email</th><th>Date of birth</th><th>Phone number</th><th>Place details</th><th>Role</th><th>Approval</th><th>Account status</th><th>Registered</th></tr></thead><tbody>
              {filteredStaff.map((member) => (
                <tr key={member._id}>
                  <td><div className={styles.staffIdentity}><span className={styles.staffAvatar}>{member.profilePic ? <img src={member.profilePic} alt="" /> : member.name.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><strong>{member.name}</strong></div></td>
                  <td>{member.email}</td>
                  <td>{member.dateOfBirth && !Number.isNaN(new Date(member.dateOfBirth).getTime()) ? new Date(member.dateOfBirth).toLocaleDateString() : '—'}</td>
                  <td>{member.phoneNumber || '—'}</td>
                  <td>{[member.province, member.district, member.sector, member.cell, member.village].filter(Boolean).join(', ') || '—'}</td>
                  <td>{displayRole(member.role)}</td>
                  <td>{member.approvalStatus || 'Approved'}</td>
                  <td>{member.isActive === false ? 'Inactive' : 'Active'}</td>
                  <td>{formatDate(member.createdAt)}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        ) : <EmptyState>{staff.length ? 'No staff accounts match your search.' : 'No staff accounts have been registered.'}</EmptyState>}
      </div>
    </>
  );
};

export const ClassesContent = ({ classes, onClassCreated }) => {
  const [className, setClassName] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const totalStudents = classes.reduce((total, classGroup) => total + classGroup.students.length, 0);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const { data } = await api.post('/headmaster/classes', { name: className });
      onClassCreated(data);
      setClassName('');
      setSuccess(`Class ${data.name} added.`);
      setIsFormOpen(false);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to add the class.');
    } finally {
      setSubmitting(false);
    }
  };

  const closeForm = () => {
    if (submitting) return;
    setClassName('');
    setError('');
    setIsFormOpen(false);
  };

  return (
    <>
      <div className={`${styles.card} ${styles.classFormCard}`}>
        <button
          type="button"
          className={`${styles.addClassButton} ${styles.classFormToggle}`}
          aria-expanded={isFormOpen}
          aria-controls="add-class-form"
          onClick={() => {
            setError('');
            setSuccess('');
            setIsFormOpen(true);
          }}
        >
          <FaPlus aria-hidden="true" /> Add Class
        </button>
        {success && <p className={styles.success} role="status">{success}</p>}
      </div>
      {isFormOpen && typeof document !== 'undefined' && createPortal(
        <div className={styles.dialogBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}>
          <section className={`${styles.accountDialog} ${styles.classDialog}`} role="dialog" aria-modal="true" aria-labelledby="add-class-title" onKeyDown={(event) => { if (event.key === 'Escape') closeForm(); }}>
            <div className={styles.classDialogHeader}>
              <span>Class management</span>
              <h2 id="add-class-title">Add a class</h2>
              <p>Create a class to assign students to when registering their accounts.</p>
            </div>
            <form id="add-class-form" className={`${styles.formGrid} ${styles.classForm} ${styles.classDialogForm}`} onSubmit={submit}>
              <label>Class name
                <input
                  autoFocus
                  value={className}
                  onChange={(event) => setClassName(event.target.value)}
                  placeholder="e.g. S1A"
                  maxLength="40"
                  required
                />
              </label>
              {error && <p className={styles.error} role="alert">{error}</p>}
              <div className={styles.classFormActions}>
                <button type="button" className={styles.secondaryButton} onClick={closeForm} disabled={submitting}>Cancel</button>
                <button type="submit" className={styles.primaryButton} disabled={submitting}>
                  {submitting ? 'Adding class…' : 'Add class'}
                </button>
              </div>
            </form>
          </section>
        </div>,
        document.body
      )}
      <div className={styles.card}>
          <SectionHeading
            title="Students by class"
            description={`${totalStudents} student${totalStudents === 1 ? '' : 's'} across ${classes.length} class group${classes.length === 1 ? '' : 's'}.`}
          />
          {classes.length ? (
            <div className={styles.classRosterList}>
              {classes.map((classGroup, index) => (
                <section key={classGroup.name} className={styles.classRosterCard} aria-labelledby={`class-roster-${index}`}>
                  <div className={styles.classRosterHeading}>
                    <span className={styles.classRosterIcon}><FaUsers aria-hidden="true" /></span>
                    <h3 id={`class-roster-${index}`}>{classGroup.name}</h3>
                    <span className={styles.classRosterCount}>
                      {classGroup.students.length} student{classGroup.students.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {classGroup.students.length ? (
                    <div className={styles.tableWrap}>
                      <table>
                        <thead><tr><th>Student ID</th><th>Student name</th><th>Stream</th></tr></thead>
                        <tbody>
                          {[...classGroup.students].sort(compareStudentNames).map((student) => (
                            <tr key={student._id}>
                              <td>{student.studentId || '—'}</td>
                              <td>{student.name}</td>
                              <td>{student.stream || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : <p className={styles.classRosterEmpty}>No students are assigned to this class.</p>}
                </section>
              ))}
            </div>
          ) : <EmptyState>No classes or students have been added yet.</EmptyState>}
      </div>
    </>
  );
};

const AcademicContent = ({ subjects }) => (
  <div className={styles.card}>
    <SectionHeading title="Academic Overview" description="Performance by subject and term, calculated from marks entered by teachers." />
    {subjects.length ? (
      <div className={styles.tableWrap}>
        <table><thead><tr><th>Term</th><th>Subject</th><th>Assessments</th><th>Average score</th><th>Pass rate</th></tr></thead><tbody>
          {subjects.map((item, index) => <tr key={`${item.term}-${item.subject}-${index}`}><td>{item.term}</td><td>{item.subject}</td><td>{item.assessments}</td><td>{item.average}%</td><td>{item.passRate}%</td></tr>)}
        </tbody></table>
      </div>
    ) : <EmptyState>No academic marks are available yet.</EmptyState>}
  </div>
);

const IncidentsTable = ({ incidents, title = 'Discipline reports' }) => {
  const [severity, setSeverity] = useState('All');
  const filtered = incidents.filter((incident) => severity === 'All' || incident.severity === severity);
  return (
    <div className={styles.card}>
      <SectionHeading
        title={title}
        actions={<label className={styles.filterLabel}>Severity
          <select value={severity} onChange={(event) => setSeverity(event.target.value)}>
            <option>All</option><option>Minor</option><option>Serious</option>
          </select>
        </label>}
      />
      {filtered.length ? (
        <div className={styles.tableWrap}>
          <table><thead><tr><th>Date</th><th>Student</th><th>Class</th><th>Severity</th><th>Incident</th><th>Action taken</th></tr></thead><tbody>
            {filtered.map((incident) => (
              <tr key={incident._id}>
                <td>{formatDate(incident.date)}</td><td>{incident.student?.name || 'Unknown student'}</td>
                <td>{incident.student?.class || '—'}</td><td>{incident.severity}</td><td>{incident.issue}</td><td>{incident.actionTaken || '—'}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
      ) : <EmptyState>No discipline incidents match this filter.</EmptyState>}
    </div>
  );
};

const BehaviourMarkHistoryContent = ({ records, onRefresh }) => {
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editingRecord, setEditingRecord] = useState(null);
  const [editPoints, setEditPoints] = useState('');
  const [editReason, setEditReason] = useState('');
  const [pendingDeletion, setPendingDeletion] = useState(null);
  const [savingId, setSavingId] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const classes = [...new Set(records.map((record) => record.className).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
  const search = query.trim().toLowerCase();
  const filtered = records.filter((record) => {
    const student = record.student || {};
    const status = record.restored ? 'Restored' : 'Active';
    const matchesSearch = `${student.name || ''} ${student.studentId || ''} ${record.className || ''} ${record.term || ''} ${record.academicYear || ''} ${record.reason || ''} ${record.deductedByName || ''}`
      .toLowerCase().includes(search);
    return matchesSearch
      && (!classFilter || record.className === classFilter)
      && (!statusFilter || status === statusFilter);
  });
  const activeDeductions = filtered.filter((record) => !record.restored);
  const restoredCount = filtered.length - activeDeductions.length;
  const activePoints = activeDeductions.reduce((total, record) => total + Number(record.points || 0), 0);
  const startEditing = (record) => {
    setActionError('');
    setNotice('');
    setEditingRecord(record);
    setEditPoints(String(record.points));
    setEditReason(record.reason || '');
  };
  const saveDeduction = async (event) => {
    event.preventDefault();
    if (!editingRecord) return;
    setActionError('');
    setSavingId(editingRecord._id);
    try {
      const { data: response } = await api.patch(`/headmaster/behaviour-mark-history/${editingRecord._id}`, {
        points: Number(editPoints),
        reason: editReason
      });
      setEditingRecord(null);
      setNotice(response.message || 'Behaviour deduction updated.');
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || 'Unable to update this behaviour deduction.');
    } finally {
      setSavingId('');
    }
  };
  const deleteDeduction = async () => {
    if (!pendingDeletion) return;
    setActionError('');
    setSavingId(pendingDeletion._id);
    try {
      const { data: response } = await api.delete(`/headmaster/behaviour-mark-history/${pendingDeletion._id}`);
      setPendingDeletion(null);
      setNotice(response.message || 'Behaviour deduction history deleted.');
      onRefresh();
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || 'Unable to delete this behaviour deduction.');
    } finally {
      setSavingId('');
    }
  };
  const closeEdit = () => {
    if (!savingId) {
      setEditingRecord(null);
      setActionError('');
    }
  };
  const closeDelete = () => {
    if (!savingId) {
      setPendingDeletion(null);
      setActionError('');
    }
  };

  return (
    <>
      <SectionHeading
        title="Behaviour Marks History"
        description={`Showing ${filtered.length} of ${records.length} recorded behaviour mark deduction(s).`}
      />
      <div className={styles.insightSummaryGrid}>
        <div className={styles.insightSummaryCard}><span>Active deductions</span><strong>{activeDeductions.length}</strong></div>
        <div className={styles.insightSummaryCard}><span>Marks currently deducted</span><strong>{Number(activePoints.toFixed(2))}</strong></div>
        <div className={styles.insightSummaryCard}><span>Restored deductions</span><strong>{restoredCount}</strong></div>
      </div>
      <div className={styles.card}>
        {notice && <p className={styles.success} role="status">{notice}</p>}
        <div className={styles.insightFilters}>
          <label className={styles.searchLabel}>Search records
            <input className={styles.searchInput} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Student, ID, reason, or staff name" />
          </label>
          <label className={styles.filterLabel}>Class
            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)}><option value="">All classes</option>{classes.map((className) => <option key={className} value={className}>{className}</option>)}</select>
          </label>
          <label className={styles.filterLabel}>Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="Active">Active</option><option value="Restored">Restored</option></select>
          </label>
        </div>
        {filtered.length ? <div className={styles.tableWrap}><table>
          <thead><tr><th>Date</th><th>Student</th><th>Class</th><th>Term / year</th><th>Deducted</th><th>Current conduct score</th><th>Reason</th><th>Recorded by</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{filtered.map((record) => <tr key={record._id}>
            <td>{formatDate(record.deductedAt)}</td>
            <td>{record.student?.name || 'Student record unavailable'}{record.student?.studentId && <small>{record.student.studentId}</small>}</td>
            <td>{record.className || '—'}</td>
            <td>{record.term || '—'}{record.academicYear ? <small>{record.academicYear}</small> : null}</td>
            <td>−{record.points}</td>
            <td>{record.currentMarks} / {record.maximumMarks}</td>
            <td>{record.reason || '—'}</td>
            <td>{record.deductedByName || 'Former staff member'}{record.editedAt && <small>Edited by {record.editedByName || 'Headmaster'} · {formatDate(record.editedAt)}</small>}</td>
            <td><span className={styles.riskBadge}>{record.restored ? 'Restored' : 'Active'}</span></td>
            <td><div className={styles.markActions}>
              <button type="button" className={styles.markActionButton} aria-label={`Edit ${record.student?.name || 'student'} behaviour deduction`} onClick={() => startEditing(record)} disabled={Boolean(savingId)}>Edit</button>
              <button type="button" className={styles.markDeleteButton} aria-label={`Delete ${record.student?.name || 'student'} behaviour deduction history`} onClick={() => { setActionError(''); setNotice(''); setPendingDeletion(record); }} disabled={Boolean(savingId)}>Delete</button>
            </div></td>
          </tr>)}</tbody>
        </table></div> : <EmptyState>No behaviour mark deductions match these filters.</EmptyState>}
      </div>
      {editingRecord && <div className={styles.studentConfirmBackdrop} onMouseDown={(event) => event.target === event.currentTarget && closeEdit()}>
        <section className={`${styles.studentConfirmDialog} ${styles.markEditDialog}`} role="dialog" aria-modal="true" aria-labelledby="behaviour-edit-title" onKeyDown={(event) => event.key === 'Escape' && closeEdit()}>
          <span className={`${styles.studentConfirmIcon} ${styles.studentConfirmDeactivateIcon}`}><FaEdit /></span>
          <h2 id="behaviour-edit-title">Edit behaviour deduction</h2>
          <p className={styles.markEditSummary}><strong>{editingRecord.student?.name || 'Student'}</strong> · {editingRecord.className} · {editingRecord.term} · {editingRecord.academicYear}</p>
          <p>Active deduction changes update the current conduct score and any linked assessment mark.</p>
          {actionError && <p className={styles.studentActionError} role="alert">{actionError}</p>}
          <form className={styles.markEditForm} onSubmit={saveDeduction}>
            <label className={styles.markEditReasonLabel}>Deduction points
              <input className={styles.markReasonInput} type="number" min="0.01" max={editingRecord.maximumMarks || 40} step="0.01" value={editPoints} onChange={(event) => setEditPoints(event.target.value)} required />
            </label>
            <label className={styles.markEditReasonLabel}>Reason
              <input className={styles.markReasonInput} type="text" maxLength="500" value={editReason} onChange={(event) => setEditReason(event.target.value)} required />
            </label>
            <div className={styles.studentConfirmActions}>
              <button type="button" className={styles.studentConfirmCancel} onClick={closeEdit} disabled={Boolean(savingId)}>Cancel</button>
              <button type="submit" className={styles.studentConfirmDeactivate} disabled={Boolean(savingId)}>{savingId === editingRecord._id ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        </section>
      </div>}
      {pendingDeletion && <div className={styles.studentConfirmBackdrop} onMouseDown={(event) => event.target === event.currentTarget && closeDelete()}>
        <section className={styles.studentConfirmDialog} role="dialog" aria-modal="true" aria-labelledby="behaviour-delete-title" aria-describedby="behaviour-delete-description" onKeyDown={(event) => event.key === 'Escape' && closeDelete()}>
          <span className={`${styles.studentConfirmIcon} ${styles.studentConfirmDeleteIcon}`}><FaTrash /></span>
          <h2 id="behaviour-delete-title">Delete deduction history?</h2>
          <p id="behaviour-delete-description">Remove the <strong>{pendingDeletion.points}-mark deduction</strong> for <strong>{pendingDeletion.student?.name || 'this student'}</strong>? {pendingDeletion.restored ? 'Only this restored history entry will be removed.' : 'The deducted conduct marks will be restored.'} Any linked assessment deduction will also be removed.</p>
          {actionError && <p className={styles.studentActionError} role="alert">{actionError}</p>}
          <div className={styles.studentConfirmActions}>
            <button type="button" className={styles.studentConfirmCancel} onClick={closeDelete} disabled={Boolean(savingId)}>Cancel</button>
            <button type="button" className={styles.studentConfirmDelete} onClick={deleteDeduction} disabled={Boolean(savingId)}>{savingId === pendingDeletion._id ? 'Deleting…' : 'Delete history'}</button>
          </div>
        </section>
      </div>}
    </>
  );
};

const BehaviourContent = ({ data }) => {
  const counts = Object.fromEntries((data.breakdown || []).map((item) => [item._id, item.count]));
  return (
    <>
      <SectionHeading title="Behaviour Overview" description="Summary of incidents reported by the discipline team." />
      <div className={styles.statsGrid}>
        <article className={styles.statCard}><span>Total incidents</span><strong>{data.totalIncidents}</strong></article>
        <article className={styles.statCard}><span>Minor incidents</span><strong>{counts.Minor || 0}</strong></article>
        <article className={styles.statCard}><span>Serious incidents</span><strong>{counts.Serious || 0}</strong></article>
      </div>
      <IncidentsTable incidents={data.recentIncidents || []} title="Recent behaviour records" />
    </>
  );
};

const NotificationsContent = ({ notifications, onRefresh }) => {
  const [error, setError] = useState('');
  const markRead = async (id) => {
    setError('');
    try {
      await api.patch(`/headmaster/notifications/${id}/read`);
      onRefresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update the notification.');
    }
  };
  return (
    <div className={styles.card}>
      <SectionHeading title="Notifications" description="New activity from teachers and the discipline team appears here." />
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notifications.length ? <div className={styles.messageList}>
        {notifications.map((item) => (
          <article key={item._id} className={`${styles.message} ${!item.isRead ? styles.unreadMessage : ''}`}>
            <div className={styles.messageTopline}><strong>{item.title}</strong><time>{formatDate(item.createdAt)}</time></div>
            <p>{item.message}</p>
            {!item.isRead && <button type="button" className={styles.textButton} onClick={() => markRead(item._id)}>Mark as read</button>}
          </article>
        ))}
      </div> : <EmptyState>You have no notifications.</EmptyState>}
    </div>
  );
};

const AttendanceHistoryContent = ({ records }) => {
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const classes = [...new Set(records.map((record) => record.student?.class).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
  const search = query.trim().toLowerCase();
  const filtered = records.filter((record) => {
    const student = record.student || {};
    const teacher = record.markedBy || {};
    const matchesSearch = `${student.name || ''} ${student.studentId || ''} ${student.class || ''} ${teacher.name || ''} ${record.remarks || ''}`
      .toLowerCase().includes(search);
    return matchesSearch
      && (!classFilter || student.class === classFilter)
      && (!statusFilter || record.status === statusFilter);
  });
  const counts = Object.fromEntries(['Present', 'Absent', 'Late'].map((status) => [
    status, filtered.filter((record) => record.status === status).length
  ]));

  return (
    <>
      <SectionHeading
        title="Attendance history"
        description={`Showing ${filtered.length} of ${records.length} recent attendance record(s).`}
      />
      <div className={styles.insightSummaryGrid}>
        {['Present', 'Absent', 'Late'].map((status) => <div key={status} className={styles.insightSummaryCard}><span>{status}</span><strong>{counts[status]}</strong></div>)}
      </div>
      <div className={styles.card}>
        <div className={styles.insightFilters}>
          <label className={styles.searchLabel}>Search records
            <input className={styles.searchInput} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Student, ID, class, or staff name" />
          </label>
          <label className={styles.filterLabel}>Class
            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)}><option value="">All classes</option>{classes.map((className) => <option key={className} value={className}>{className}</option>)}</select>
          </label>
          <label className={styles.filterLabel}>Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{['Present', 'Absent', 'Late'].map((status) => <option key={status}>{status}</option>)}</select>
          </label>
        </div>
        {filtered.length ? <div className={styles.tableWrap}><table>
          <thead><tr><th>Date</th><th>Student</th><th>Class</th><th>Status</th><th>Marked by</th><th>Remark</th></tr></thead>
          <tbody>{filtered.map((record) => <tr key={record._id}>
            <td>{formatDate(record.date)}</td>
            <td>{record.student?.name || 'Student record unavailable'}{record.student?.studentId && <small>{record.student.studentId}</small>}</td>
            <td>{record.student?.class || '—'}</td>
            <td>{record.status}</td>
            <td>{record.markedBy?.name || 'Unknown staff'}</td>
            <td>{record.remarks || '—'}</td>
          </tr>)}</tbody>
        </table></div> : <EmptyState>No attendance records match these filters.</EmptyState>}
      </div>
    </>
  );
};

const LogsContent = ({ logs }) => (
  <div className={styles.card}>
    <SectionHeading title="System Logs" description="Latest 100 recorded school actions." />
    {logs.length ? (
      <div className={styles.tableWrap}>
        <table><thead><tr><th>Date</th><th>Action</th><th>Details</th><th>User</th><th>Role</th></tr></thead><tbody>
          {logs.map((log) => <tr key={log._id}><td>{formatDate(log.createdAt)}</td><td>{log.action}</td><td>{log.details || '—'}</td><td>{log.actorName}</td><td>{displayRole(log.actorRole)}</td></tr>)}
        </tbody></table>
      </div>
    ) : <EmptyState>No system activity has been recorded yet.</EmptyState>}
  </div>
);

const SettingsContent = ({ profile, onSaved, onPictureSaved, onOpenReports }) => {
  const [name, setName] = useState(profile.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => setName(profile.name || ''), [profile.name]);

  const save = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    const updates = { name };
    if (newPassword) {
      updates.currentPassword = currentPassword;
      updates.newPassword = newPassword;
    }
    setSaving(true);
    try {
      const { data } = await api.patch('/headmaster/settings', updates);
      setSuccess('Account settings saved.');
      setCurrentPassword('');
      setNewPassword('');
      onSaved(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.card}>
      <SectionHeading title="Settings" description="Update your profile picture, account name, or password." />
      <ProfilePictureEditor
        value={profile.profilePic || ''}
        name={profile.name || 'Headmaster'}
        onSaved={onPictureSaved}
      />
      <form className={styles.formGrid} onSubmit={save}>
        <label>Email address<input value={profile.email || ''} readOnly /></label>
        <label>Display name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
        <label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
        <label>New password<input type="password" autoComplete="new-password" minLength="8" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><small>Leave password fields blank if you only want to change your name.</small></label>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {success && <p className={styles.success} role="status">{success}</p>}
        <button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
      </form>
      <div className={styles.brandingLink}>
        <div><strong>School logo</strong><span>Upload, replace, or remove the logo used across the portal and reports.</span></div>
        <button type="button" className={styles.secondaryButton} onClick={onOpenReports}>Manage school logo</button>
      </div>
    </div>
  );
};

const HelpContent = ({ data }) => (
  <div className={styles.card}>
    <SectionHeading title={data.title || 'Help & Support'} description="Guidance for using the headmaster portal." />
    <div className={styles.helpSections}>
      {(data.sections || []).map((section) => (
        <section key={section.title}>
          <h3>{section.title}</h3>
          <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      ))}
    </div>
  </div>
);

const HeadmasterDashboard = () => {
  const navigate = useNavigate();
  const [userInfo, setUserInfo] = useState(readStoredUser);
  const [activeTab, setActiveTab] = useState('Dashboard');
  const [parentSmsReportDraft, setParentSmsReportDraft] = useState(null);
  const [data, setData] = useState(null);
  const [dataTab, setDataTab] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const token = userInfo?.token;
  const role = userInfo?.role;

  const prepareParentSms = (reportDraft) => {
    setParentSmsReportDraft({ ...reportDraft, requestKey: `${Date.now()}-${Math.random()}` });
    setActiveTab('Parent SMS');
  };

  useEffect(() => {
    const syncSession = () => {
      const storedUser = readStoredUser();
      setUserInfo(storedUser);
      if (!storedUser?.token || storedUser.role !== 'headmaster') {
        navigate('/', { replace: true });
      }
    };
    window.addEventListener('storage', syncSession);
    window.addEventListener('auth-session-expired', syncSession);
    return () => {
      window.removeEventListener('storage', syncSession);
      window.removeEventListener('auth-session-expired', syncSession);
    };
  }, [navigate]);

  useEffect(() => {
    if (!token || role !== 'headmaster') {
      navigate('/');
    }
  }, [navigate, role, token]);

  useEffect(() => {
    if (!token || role !== 'headmaster') return undefined;
    let active = true;
    setLoading(true);
    setError('');
    setData(null);

    const request = ['Messages', 'Parent SMS', 'Learner Reports', 'Reports Module'].includes(activeTab)
      ? Promise.resolve({})
      : api.get(endpoints[activeTab]).then((response) => response.data);

    request.then((result) => {
      if (active) {
        if (arrayTabs.has(activeTab) && !Array.isArray(result)) {
          setData(null);
          setDataTab(null);
          setError(`The ${activeTab.toLowerCase()} data from the server has an unexpected format. Please restart the backend and try again.`);
          return;
        }

        setData(result);
        setDataTab(activeTab);
        if (result && !Array.isArray(result) && typeof result.unreadNotifications === 'number') {
          setUnreadNotifications(result.unreadNotifications);
        } else if (activeTab === 'Notifications') {
          setUnreadNotifications(result.filter((notification) => !notification.isRead).length);
        }
      }
    }).catch((requestError) => {
      if (active) {
        setData(null);
        setDataTab(null);
        setError(requestError.response?.data?.message || 'Unable to load this section. Please try again.');
      }
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [activeTab, refreshKey, role, token]);

  useEffect(() => {
    if (!token || role !== 'headmaster') return undefined;
    let active = true;
    const refreshNotifications = async () => {
      try {
        const { data: notifications } = await api.get('/headmaster/notifications');
        if (!active || !Array.isArray(notifications)) return;
        setUnreadNotifications(notifications.filter((notification) => !notification.isRead).length);
        if (activeTab === 'Notifications') {
          setData(notifications);
          setDataTab('Notifications');
        }
      } catch {
        // Keep the current page usable if the notification check cannot reach the server.
      }
    };
    const intervalId = window.setInterval(refreshNotifications, 20000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [activeTab, role, token]);

  const menuItems = useMemo(() => tabs.map((tab) => ({
    ...tab,
    active: activeTab === tab.name,
    badge: tab.name === 'Notifications' && unreadNotifications ? unreadNotifications : undefined
  })), [activeTab, unreadNotifications]);

  const logout = () => {
    setLogoutDialogOpen(true);
  };

  const confirmLogout = () => {
    localStorage.removeItem('userInfo');
    setUserInfo(null);
    navigate('/');
  };

  const refresh = () => setRefreshKey((current) => current + 1);
  const addStaffMember = (staffMember) => setData((current) => [staffMember, ...(current || [])]);

  const updateStudentMark = (markId, updatedMark) => setData((current) => current.map((student) => {
    if (!student.results?.some((result) => result._id === markId)) return student;
    const results = student.results.map((result) => result._id === markId
      ? { ...result, ...updatedMark }
      : result);
    return { ...student, results, average: getResultsAverage(results) };
  }));

  const deleteStudentMark = (markId) => setData((current) => current.map((student) => {
    if (!student.results?.some((result) => result._id === markId)) return student;
    const results = student.results.filter((result) => result._id !== markId);
    return { ...student, results, assessments: results.length, average: getResultsAverage(results) };
  }));

  const updateProfile = (profile) => {
    const updatedUser = {
      ...userInfo,
      name: profile.name,
      profilePic: profile.profilePic ?? userInfo.profilePic ?? ''
    };
    localStorage.setItem('userInfo', JSON.stringify(updatedUser));
    setUserInfo(updatedUser);
    setData((current) => ({ ...current, ...profile }));
  };

  const renderSection = () => {
    if (!data || dataTab !== activeTab) return null;
    switch (activeTab) {
      case 'Dashboard': return <DashboardContent data={data} onNavigate={setActiveTab} userName={userInfo.name || 'Headmaster'} />;
      case 'All Reports': return <ReportsContent data={data} onGenerate={refresh} />;
      case 'Reports Module': return <ReportsModule endpoint="/reports" minimumLoadingMs={5000} />;
      case 'Learner Reports': return <><LearnerReportApprovalRequests /><LearnerAssessmentReport endpoint="/headmaster/learner-reports" refreshKey={refreshKey} onPrepareParentSms={prepareParentSms} /></>;
      case 'Student Performance': return <PerformanceContent students={data} />;
      case 'Student Marks Report': return <StudentMarksReportContent students={data} onMarkUpdated={updateStudentMark} onMarkDeleted={deleteStudentMark} />;
      case 'Student Directory': return <StudentDirectoryContent students={data} onRefresh={refresh} />;
      case 'Register Student': return <RegisterStudentContent classes={data} />;
      case 'Staff Management': return <StaffContent staff={data} onAccountCreated={addStaffMember} />;
      case 'Classes': return <ClassesContent classes={data} onClassCreated={(schoolClass) => setData((current) => [...current, { ...schoolClass, students: [] }].sort((left, right) => left.name.localeCompare(right.name)))} />;
      case 'Academic Overview': return <AcademicContent subjects={data} />;
      case 'Marks Insights': return <MarksInsightsContent data={data} />;
      case 'Behaviour Overview': return <BehaviourContent data={data} />;
      case 'Behaviour Marks History': return <BehaviourMarkHistoryContent records={data} onRefresh={refresh} />;
      case 'Discipline Reports': return <IncidentsTable incidents={data} />;
      case 'Attendance History': return <AttendanceHistoryContent records={data} />;
      case 'Messages': return <PortalMessages allowBroadcast />;
      case 'Parent SMS': return <ParentSmsComposer
        mode="headmaster"
        reportShareDraft={parentSmsReportDraft}
        onReportDraftHandled={() => setParentSmsReportDraft(null)}
      />;
      case 'Notifications': return <NotificationsContent notifications={data} onRefresh={refresh} />;
      case 'System Logs': return <LogsContent logs={data} />;
      case 'Settings': return (
        <SettingsContent
          profile={data}
          onSaved={updateProfile}
          onPictureSaved={(profilePic) => updateProfile({ name: data.name, profilePic })}
          onOpenReports={() => setActiveTab('Learner Reports')}
        />
      );
      case 'Help & Support': return <HelpContent data={data} />;
      default: return null;
    }
  };

  if (!token || role !== 'headmaster') return null;

  return (
    <div className={styles.layout}>
      <Sidebar
        userName={userInfo.name || 'Headmaster'}
        userTitle="Headmaster"
        profilePic={userInfo.profilePic || ''}
        menuItems={menuItems}
        onNavigate={setActiveTab}
        onLogout={logout}
      />
      <main className={`${styles.mainContent} ${styles[tabStyleNames[activeTab]]} ${activeTab === 'All Reports' ? styles.reportSummary : ''}`}>
        <header className={`${styles.topHeader} ${activeTab === 'Dashboard' ? styles.dashboardHeader : ''}`}>
          <div>
            {activeTab === 'Dashboard' && <span className={styles.dashboardHeaderEyebrow}>Mubuga Technical Secondary School</span>}
            <h1>{activeTab === 'Dashboard' ? 'Headmaster Portal' : activeTab}</h1>
            <p>{activeTab === 'Dashboard' ? 'A live view of school performance, attendance, and activity.' : 'Mubuga Technical Secondary School · Headmaster Portal'}</p>
          </div>
          <div className={styles.headerActions}>
            {activeTab === 'Dashboard' && (
              <div className={styles.dashboardDate}>
                <FaCalendarCheck aria-hidden="true" />
                <div><strong>{new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())}</strong><small>School overview</small></div>
              </div>
            )}
            <NotificationBell />
            <span className={styles.profileChip}>
              {userInfo.profilePic && <img src={userInfo.profilePic} alt="" />}
              {userInfo.name || 'Headmaster'}
            </span>
          </div>
        </header>
        {error && <div className={styles.errorBanner} role="alert">{error}</div>}
        {loading
          ? <div className={styles.card}><p className={styles.loading}>Loading {activeTab.toLowerCase()}…</p></div>
          : dataTab === activeTab ? renderSection() : null}
      </main>
      {logoutDialogOpen && (
        <div
          className={styles.dialogBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLogoutDialogOpen(false);
          }}
        >
          <section
            className={styles.logoutDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-dialog-title"
            aria-describedby="logout-dialog-description"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setLogoutDialogOpen(false);
            }}
          >
            <h2 id="logout-dialog-title">Log out of your account?</h2>
            <p id="logout-dialog-description">Are you sure you want to log out?</p>
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                autoFocus
                onClick={() => setLogoutDialogOpen(false)}
              >
                Cancel
              </button>
              <button type="button" className={styles.logoutConfirmButton} onClick={confirmLogout}>
                Log out
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default HeadmasterDashboard;
