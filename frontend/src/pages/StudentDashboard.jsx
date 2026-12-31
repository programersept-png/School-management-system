import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import AttendanceQrScanner from '../components/AttendanceQrScanner';
import api from '../services/api';
import PortalMessages from '../components/PortalMessages';
import NotificationBell from '../components/NotificationBell';
import ProfilePictureEditor from '../components/ProfilePictureEditor';
import StudentPublishedReport from '../components/StudentPublishedReport';
import StudentAssessmentReportModal from '../components/StudentAssessmentReportModal';
import styles from './StudentDashboard.module.css';
import {
  FaHome, FaUser, FaChartBar, FaCalendarCheck, FaUsers, FaBook,
  FaEnvelope, FaFileAlt, FaShieldAlt, FaCog, FaHeadphones, FaBell,
  FaCalendarAlt, FaGraduationCap, FaPhone, FaEnvelopeOpen,
  FaTrophy, FaStar, FaBolt, FaDownload, FaQrcode
} from 'react-icons/fa';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell
} from 'recharts';

const dashboardPathByRole = {
  teacher: '/teacher',
  dean_of_studies: '/dean-studies',
  headmaster: '/headmaster',
  dean_of_discipline: '/dean-discipline',
  student: '/student'
};

const menu = [
  { name: 'Dashboard', icon: <FaHome /> },
  { name: 'My Profile', icon: <FaUser /> },
  { name: 'My Marks', icon: <FaChartBar /> },
  { name: 'Conduct', icon: <FaShieldAlt /> },
  { name: 'Attendance', icon: <FaCalendarCheck /> },
  { name: 'QR Check-in', icon: <FaQrcode /> },
  { name: 'My Classes', icon: <FaUsers /> },
  { name: 'Messages', icon: <FaEnvelope /> },
  { name: 'Reports', icon: <FaFileAlt /> },
  { name: 'Behaviour', icon: <FaShieldAlt /> },
  { name: 'Settings', icon: <FaCog /> },
  { name: 'Help & Support', icon: <FaHeadphones /> }
];

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

const formatMarkDate = (mark) => formatDate(mark.recordedAt || mark.createdAt || mark.updatedAt);

const escapeHtml = (value) => String(value ?? '').replace(/[<>&"']/g, (character) => ({
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
  '"': '&quot;',
  "'": '&#39;'
})[character]);

const downloadBlob = (content, mimeType, filename) => {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
};

const getPublishedReportCard = (payload) => (
  payload?.kind === 'class-report-cards'
    ? payload.cards?.[0] || null
    : payload?.learner
      ? { learner: payload.learner, approvedComment: payload.approvedComment }
      : null
);

const buildPublishedExcel = (report) => {
  const payload = report.payload || {};
  const card = getPublishedReportCard(payload);
  const rows = [
    [payload.school?.name || 'School Report'],
    [report.reportTypeLabel || payload.title || 'Learner Report Card'],
    ['Academic year', report.academicYear],
    ['Term', report.term],
    ['Class', report.className],
    ['Student', card?.learner ? (payload.student?.name || card.student?.name || '') : '']
  ];
  if (card?.learner) {
    rows.push(
      [],
      ['Subject / Module', 'CAT', 'COCA', 'Maximum marks', 'Obtained marks', 'Percentage', 'Grade', 'Remark'],
      ...(card.learner.subjects || []).map((subject) => [
        subject.name,
        `${subject.catObtainedMarks ?? ''}/${subject.catMaximumMarks ?? ''}`,
        `${subject.cocaObtainedMarks ?? ''}/${subject.cocaMaximumMarks ?? ''}`,
        subject.maximumMarks,
        subject.obtainedMarks,
        subject.percentage,
        subject.grade,
        subject.remark
      ]),
      [],
      ['Total maximum marks', card.learner.totalMaximumMarks],
      ['Total obtained marks', card.learner.totalObtainedMarks],
      ['Overall percentage', card.learner.percentage],
      ['Overall grade', card.learner.grade],
      ['Overall remark', card.learner.remark]
    );
  } else if (Array.isArray(payload.columns) && Array.isArray(payload.rows)) {
    rows.push([], payload.columns.map((column) => column.label));
    payload.rows.forEach((row) => rows.push(payload.columns.map((column) => row[column.key] ?? '')));
  }
  const sheetRows = rows.map((row) => `<Row>${row.map((value) => (
    `<Cell><Data ss:Type="String">${escapeHtml(value)}</Data></Cell>`
  )).join('')}</Row>`).join('');
  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Report"><Table>${sheetRows}</Table></Worksheet></Workbook>`;
};

const buildPublishedSms = (report) => {
  const payload = report.payload || {};
  const card = getPublishedReportCard(payload);
  const learner = card?.learner;
  const lines = [
    payload.school?.name || 'School Report',
    report.reportTypeLabel || payload.title || 'Learner Report Card',
    `Year: ${report.academicYear} | Term: ${report.term}`,
    `Class: ${report.className || 'N/A'}`
  ];
  if (learner) {
    lines.push(
      `Student: ${payload.student?.name || card?.student?.name || 'Student'}`,
      `Total: ${learner.totalObtainedMarks ?? 'N/A'} / ${learner.totalMaximumMarks ?? 'N/A'}`,
      `Percentage: ${learner.percentage ?? 'N/A'}%`,
      `Grade: ${learner.grade || 'N/A'}`
    );
  }
  return lines.join('\n');
};

const buildPublishedPdfHtml = (report) => {
  const payload = report.payload || {};
  const card = getPublishedReportCard(payload);
  const learner = card?.learner;
  const studentName = payload.student?.name || card?.student?.name || 'Student';
  const subjectRows = learner?.subjects?.length
    ? learner.subjects.map((subject) => `
      <tr>
        <td>${escapeHtml(subject.name)}</td>
        <td>${escapeHtml(subject.catObtainedMarks)} / ${escapeHtml(subject.catMaximumMarks)}</td>
        <td>${escapeHtml(subject.cocaObtainedMarks)} / ${escapeHtml(subject.cocaMaximumMarks)}</td>
        <td>${escapeHtml(subject.obtainedMarks)} / ${escapeHtml(subject.maximumMarks)}</td>
        <td>${escapeHtml(subject.percentage)}%</td>
        <td>${escapeHtml(subject.grade)}</td>
      </tr>`).join('')
    : '<tr><td colspan="6">No subject results are available.</td></tr>';
  return `<!doctype html><html><head><title>${escapeHtml(report.reportTypeLabel)}</title><style>
    body{font-family:Arial,sans-serif;color:#111;margin:32px}h1,h2{text-align:center}
    table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #777;padding:8px;text-align:left}
    .meta{margin:12px 0}.summary{margin-top:20px}.summary strong{display:inline-block;width:170px}
    @media print{body{margin:12mm}}
  </style></head><body>
    <h1>${escapeHtml(payload.school?.name || 'School')}</h1>
    <h2>${escapeHtml(report.reportTypeLabel || 'Learner Report Card')}</h2>
    <div class="meta"><strong>Student:</strong> ${escapeHtml(studentName)} &nbsp;
    <strong>Academic Year:</strong> ${escapeHtml(report.academicYear)} &nbsp;
    <strong>Term:</strong> ${escapeHtml(report.term)} &nbsp;
    <strong>Class:</strong> ${escapeHtml(report.className)}</div>
    <table><thead><tr><th>Subject</th><th>CAT</th><th>COCA</th><th>Marks</th><th>Percentage</th><th>Grade</th></tr></thead>
    <tbody>${subjectRows}</tbody></table>
    ${learner ? `<div class="summary"><p><strong>Total maximum marks:</strong>${escapeHtml(learner.totalMaximumMarks)}</p>
      <p><strong>Total obtained marks:</strong>${escapeHtml(learner.totalObtainedMarks)}</p>
      <p><strong>Overall percentage:</strong>${escapeHtml(learner.percentage)}%</p>
      <p><strong>Overall grade:</strong>${escapeHtml(learner.grade)}</p>
      <p><strong>Overall remark:</strong>${escapeHtml(learner.remark)}</p></div>` : ''}
  </body></html>`;
};

const ordinal = (value) => {
  if (!Number.isInteger(value) || value < 1) return '—';
  const suffix = value % 100 >= 11 && value % 100 <= 13
    ? 'th'
    : ({ 1: 'st', 2: 'nd', 3: 'rd' }[value % 10] || 'th');
  return `${value}${suffix}`;
};

const StudentDashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('Dashboard');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [profileImageFailed, setProfileImageFailed] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({ name: '', phone: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [publishedReports, setPublishedReports] = useState([]);
  const [publishedReportsLoading, setPublishedReportsLoading] = useState(false);
  const [publishedReportsError, setPublishedReportsError] = useState('');
  const [viewingPublishedReport, setViewingPublishedReport] = useState(null);
  const [assessmentReportTerm, setAssessmentReportTerm] = useState('Term 1');
  const [studentAssessmentReport, setStudentAssessmentReport] = useState(null);
  const [assessmentReportLoading, setAssessmentReportLoading] = useState(false);
  const [assessmentReportError, setAssessmentReportError] = useState('');
  const initialScrollReset = useRef(false);

  useEffect(() => {
    if (loading || initialScrollReset.current) return;
    initialScrollReset.current = true;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.querySelector('main')?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [loading]);

  useEffect(() => {
    const syncSession = () => {
      let storedUser;
      try {
        storedUser = JSON.parse(localStorage.getItem('userInfo') || 'null');
      } catch {
        localStorage.removeItem('userInfo');
        setUser(null);
        navigate('/', { replace: true });
        return;
      }

      if (!storedUser?.token) {
        setUser(null);
        navigate('/', { replace: true });
        return;
      }

      if (storedUser.role !== 'student') {
        setUser(null);
        navigate(dashboardPathByRole[storedUser.role] || '/', { replace: true });
        return;
      }

      setUser((current) => (
        current?.token === storedUser.token
        && current?.role === storedUser.role
        && current?.name === storedUser.name
        && current?.profilePic === storedUser.profilePic
          ? current
          : storedUser
      ));
    };

    syncSession();
    window.addEventListener('storage', syncSession);
    window.addEventListener('focus', syncSession);
    return () => {
      window.removeEventListener('storage', syncSession);
      window.removeEventListener('focus', syncSession);
    };
  }, [navigate]);

  useEffect(() => {
    if (!user?.token) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    api.get('/student/dashboard')
      .then(({ data: dashboard }) => {
        if (!active) return;
        if (!dashboard.profile || !Array.isArray(dashboard.marks)
          || !Array.isArray(dashboard.attendance?.records)
          || !Array.isArray(dashboard.messages)
          || !Array.isArray(dashboard.recipients)) {
          setError('Student information came back in an unexpected format. Please reload and try again.');
          return;
        }
        setData(dashboard);
        setProfileForm({ name: dashboard.profile.name || '', phone: dashboard.profile.phone || '' });
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load your student information.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [user, refreshKey]);

  useEffect(() => {
    if (!user?.token || activeTab !== 'Reports') return undefined;
    let active = true;
    setPublishedReportsLoading(true);
    setPublishedReportsError('');
    api.get('/student/published-reports')
      .then(({ data: response }) => {
        if (active) setPublishedReports(Array.isArray(response.reports) ? response.reports : []);
      })
      .catch((requestError) => {
        if (active) setPublishedReportsError(requestError.response?.data?.message || 'Unable to load published reports.');
      })
      .finally(() => { if (active) setPublishedReportsLoading(false); });
    return () => { active = false; };
  }, [user, activeTab, refreshKey]);

  const profile = data?.profile;
  const reportCardLearner = data?.reportCard?.learner;
  useEffect(() => {
    setProfileImageFailed(false);
  }, [profile?.profilePic]);
  const marks = useMemo(() => data?.marks || [], [data]);
  const reportTermMarks = useMemo(() => (
    assessmentReportTerm === 'Annual' ? marks : marks.filter((mark) => mark.term === assessmentReportTerm)
  ), [marks, assessmentReportTerm]);
  const reportTermAverage = reportTermMarks.length
    ? Math.round((reportTermMarks.reduce((total, mark) => total + mark.percentage, 0) / reportTermMarks.length) * 10) / 10
    : null;
  const termPublishedReports = useMemo(
    () => publishedReports.filter((report) => report.term === assessmentReportTerm),
    [publishedReports, assessmentReportTerm]
  );
  const conductRecords = useMemo(() => data?.conductRecords || [], [data]);
  const conductDeductionHistory = useMemo(() => conductRecords.flatMap((record) => {
    const adjustments = record.adjustments || [];
    const reversalsByAdjustment = new Map(adjustments
      .filter((adjustment) => adjustment.reversesAdjustmentId)
      .map((adjustment) => [String(adjustment.reversesAdjustmentId), adjustment]));
    return adjustments
      .filter((adjustment) => adjustment.sourceMarkDeductionId && Number(adjustment.delta) < 0)
      .map((adjustment) => ({
        ...adjustment,
        _id: String(adjustment.sourceMarkDeductionId),
        academicYear: record.academicYear,
        term: record.term,
        restored: Boolean(adjustment.reversedAt || reversalsByAdjustment.has(String(adjustment._id)))
      }));
  }).sort((left, right) => new Date(right.adjustedAt || 0) - new Date(left.adjustedAt || 0)), [conductRecords]);
  const attendance = data?.attendance || { records: [], counts: {}, total: 0, percentage: null };
  const messages = data?.messages || [];
  const incidents = data?.incidents || [];
  const unreadCount = messages.filter((message) => message.direction === 'inbox' && !message.isRead).length;
  const menuItems = useMemo(() => menu.map((item) => ({
    ...item,
    active: activeTab === item.name,
    badge: item.name === 'Messages' && unreadCount ? unreadCount : undefined
  })), [activeTab, unreadCount]);

  const subjects = useMemo(() => {
    const groups = new Map();
    marks.forEach((mark) => {
      const current = groups.get(mark.subject) || { subject: mark.subject, assessments: 0, total: 0, teachers: new Set(), terms: new Set() };
      current.assessments += 1;
      current.total += mark.percentage;
      if (mark.enteredBy?.name) current.teachers.add(mark.enteredBy.name);
      if (mark.term) current.terms.add(mark.term);
      groups.set(mark.subject, current);
    });
    return [...groups.values()].map((item) => ({
      ...item,
      average: Math.round((item.total / item.assessments) * 10) / 10,
      teachers: [...item.teachers].join(', '),
      terms: [...item.terms].join(', ')
    })).sort((left, right) => left.subject.localeCompare(right.subject));
  }, [marks]);

  const termPerformance = useMemo(() => {
    const groups = new Map();
    marks.forEach((mark) => {
      const current = groups.get(mark.term) || { name: mark.term, sum: 0, count: 0 };
      current.sum += mark.percentage;
      current.count += 1;
      groups.set(mark.term, current);
    });
    return [...groups.values()].map((item) => ({
      name: item.name,
      Average: Math.round((item.sum / item.count) * 10) / 10
    }));
  }, [marks]);

  const attendanceChart = [
    { name: 'Present', value: attendance.counts?.Present || 0, color: '#10b981' },
    { name: 'Absent', value: attendance.counts?.Absent || 0, color: '#007bff' },
    { name: 'Late', value: attendance.counts?.Late || 0, color: '#f59e0b' }
  ].filter((entry) => entry.value > 0);

  const logout = () => setLogoutOpen(true);
  const confirmLogout = () => {
    localStorage.removeItem('userInfo');
    navigate('/', { replace: true });
  };

  const updateProfile = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setSavingProfile(true);
    try {
      const { data: updatedProfile } = await api.patch('/student/profile', profileForm);
      setData((current) => ({ ...current, profile: { ...current.profile, ...updatedProfile } }));
      setUser((current) => {
        const nextUser = current ? { ...current, name: updatedProfile.name, profilePic: updatedProfile.profilePic } : current;
        localStorage.setItem('userInfo', JSON.stringify(nextUser));
        return nextUser;
      });
      setNotice('Your profile was updated.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update your profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const updatePassword = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setSavingProfile(true);
    try {
      await api.patch('/student/profile', passwordForm);
      setPasswordForm({ currentPassword: '', newPassword: '' });
      setNotice('Your password was changed.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to change your password.');
    } finally {
      setSavingProfile(false);
    }
  };

  const saveProfilePicture = (profilePic) => {
    setUser((current) => {
      const nextUser = current ? { ...current, profilePic } : current;
      localStorage.setItem('userInfo', JSON.stringify(nextUser));
      return nextUser;
    });
    setData((current) => current ? { ...current, profile: { ...current.profile, profilePic } } : current);
  };

  const downloadReport = (reportMarks = marks, reportTerm = 'All terms') => {
    const rows = [
      ['Subject', 'Assessment', 'Term', 'Score', 'Percentage', 'Date'],
      ...reportMarks.map((mark) => [
        mark.subject,
        mark.testName || 'Assessment',
        mark.term,
        `${mark.marks}/${mark.totalMarks}`,
        `${mark.percentage}%`,
        formatMarkDate(mark)
      ])
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    const safeTerm = reportTerm.toLowerCase().replace(/\s+/g, '-');
    link.download = `${profile?.studentId || 'student'}-${safeTerm}-academic-report.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadPublishedReport = (report) => {
    const safeName = `${profile?.studentId || 'student'}-${report.reportTypeLabel || 'published-report'}`
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const baseName = `${safeName || 'published-report'}-${(report.term || 'report').toLowerCase().replace(/\s+/g, '-')}`;
    const format = report.format || 'CSV';

    if (format === 'PDF') {
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        setNotice('Allow pop-ups to print or save this report card as PDF.');
        return;
      }
      printWindow.document.open();
      printWindow.onload = () => printWindow.print();
      printWindow.document.write(buildPublishedPdfHtml(report));
      printWindow.document.close();
      printWindow.focus();
      return;
    }
    if (format === 'Excel') {
      downloadBlob(buildPublishedExcel(report), 'application/vnd.ms-excel', `${baseName}.xls`);
      return;
    }
    if (format === 'SMS') {
      downloadBlob(buildPublishedSms(report), 'text/plain;charset=utf-8', `${baseName}.txt`);
      return;
    }
    if (format === 'JSON') {
      downloadBlob(JSON.stringify({ report, payload: report.payload }, null, 2), 'application/json;charset=utf-8', `${baseName}.json`);
      return;
    }

    const csvValue = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const payload = report.payload || {};
    const card = getPublishedReportCard(payload);
    const rows = [
      ['Report', report.reportTypeLabel],
      ['Academic year', report.academicYear],
      ['Term', report.term],
      ['Class', report.className],
      ['Generated by', report.generatedBy],
      ['Published', formatDate(report.publishedAt)],
      []
    ];
    if (card?.learner) {
      rows.push(['Subject / module', 'CAT', 'COCA', 'Maximum marks', 'Obtained marks', 'Percentage', 'Grade', 'Remark']);
      (card.learner.subjects || []).forEach((subject) => rows.push([
        subject.name,
        `${subject.catObtainedMarks ?? 0}/${subject.catMaximumMarks ?? 0}`,
        `${subject.cocaObtainedMarks ?? 0}/${subject.cocaMaximumMarks ?? 0}`,
        subject.maximumMarks,
        subject.obtainedMarks,
        subject.percentage,
        subject.grade,
        subject.remark
      ]));
      rows.push([], ['Total', card.learner.totalObtainedMarks, 'of', card.learner.totalMaximumMarks], ['Overall percentage', card.learner.percentage], ['Grade', card.learner.grade], ['Remark', card.learner.remark]);
    } else if (Array.isArray(payload.columns) && Array.isArray(payload.rows)) {
      rows.push(payload.columns.map((column) => column.label));
      payload.rows.forEach((row) => rows.push(payload.columns.map((column) => row[column.key] ?? '')));
      (payload.summary || []).forEach((item) => rows.push([item.label, item.value]));
    }
    downloadBlob(['\ufeff', rows.map((row) => row.map(csvValue).join(',')).join('\r\n')].join(''), 'text/csv;charset=utf-8;', `${baseName}.csv`);
  };

  const loadStudentAssessmentReport = async () => {
    setAssessmentReportLoading(true);
    setAssessmentReportError('');
    try {
      const { data } = await api.get('/student/learner-reports', {
        params: { term: assessmentReportTerm }
      });
      setStudentAssessmentReport(data.report);
    } catch (requestError) {
      setAssessmentReportError(requestError.response?.data?.message || 'Unable to load your assessment report.');
    } finally {
      setAssessmentReportLoading(false);
    }
  };

  const dashboardContent = () => (
    <>
      <section className={styles.topRow}>
        <article className={styles.profileCard}>
          <div className={styles.profileInitials}>
            {profile?.profilePic && !profileImageFailed
              ? <img src={profile.profilePic} alt={`${profile.name || 'Student'} profile`} onError={() => setProfileImageFailed(true)} />
              : (profile?.name || 'S').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
          </div>
          <div className={styles.profileDetails}>
            <h2>{profile?.name}</h2>
            <p>Student ID: {profile?.studentId || '—'}</p>
            <div className={styles.profileInfoList}>
              <div className={styles.infoItem}><FaGraduationCap /> Class: {profile?.class || '—'}</div>
              <div className={styles.infoItem}><FaBook /> Stream: {profile?.stream || '—'}</div>
              <div className={styles.infoItem}><FaPhone /> Phone: {profile?.phone || '—'}</div>
              <div className={styles.infoItem}><FaEnvelopeOpen /> Email: {profile?.email || '—'}</div>
            </div>
          </div>
        </article>
        <article className={`${styles.statCard} ${styles.bgBlue}`}><FaBook className={styles.statIcon} /><p>My Average</p><h2>{reportCardLearner?.percentage ?? (data?.average === null ? '—' : data?.average)}{reportCardLearner?.percentage != null || data?.average !== null ? '%' : ''}</h2></article>
        <article className={`${styles.statCard} ${styles.bgGreen}`}><FaCalendarCheck className={styles.statIcon} /><p>Attendance</p><h2>{reportCardLearner?.attendance?.percentage ?? (attendance.percentage === null ? '—' : attendance.percentage)}{reportCardLearner?.attendance?.percentage != null || attendance.percentage !== null ? '%' : ''}</h2></article>
        <article className={`${styles.statCard} ${styles.bgPurple}`}><FaTrophy className={styles.statIcon} /><p>Position</p><h2>{ordinal(reportCardLearner?.position ?? profile?.position)}</h2></article>
        <article className={`${styles.statCard} ${styles.bgOrange}`}><FaStar className={styles.statIcon} /><p>Behaviour</p><h2>{reportCardLearner?.behaviorStatus || profile?.behaviorStatus || '—'}</h2></article>
      </section>

      <section className={styles.middleRow}>
        <article className={styles.whiteCard}>
          <div className={styles.cardHeader}><h2 className={styles.cardTitle}><FaChartBar /> Academic Performance</h2></div>
          {termPerformance.length ? (
            <div className={styles.chartContainer}>
              <ResponsiveContainer>
                <LineChart data={termPerformance} margin={{ top: 20, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} />
                  <YAxis axisLine={false} tickLine={false} domain={[0, 100]} />
                  <Tooltip />
                  <Line type="monotone" dataKey="Average" stroke="#007bff" strokeWidth={2} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState>No marks have been recorded yet.</EmptyState>}
        </article>

        <article className={styles.whiteCard}>
          <div className={styles.cardHeader}><h2 className={styles.cardTitle}><FaCalendarCheck /> Attendance Summary</h2></div>
          {attendance.total ? (
            <div className={styles.attendanceContent}>
              <div className={styles.donutWrapper}>
                <ResponsiveContainer>
                  <PieChart><Pie data={attendanceChart} innerRadius={48} outerRadius={68} dataKey="value" stroke="none">
                    {attendanceChart.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                  </Pie></PieChart>
                </ResponsiveContainer>
                <div className={styles.donutCenterText}><h2>{attendance.percentage}%</h2><p>Present</p></div>
              </div>
              <div className={styles.attendanceLegend}>
                {attendanceChart.map((item) => <div key={item.name} className={styles.legendItem}><span><i className={styles.legendDot} style={{ background: item.color }} />{item.name}</span><strong>{item.value}</strong></div>)}
              </div>
            </div>
          ) : <EmptyState>No attendance has been recorded yet.</EmptyState>}
        </article>

        <article className={styles.whiteCard}>
          <div className={styles.cardHeader}><h2 className={styles.cardTitle}><FaBell /> Latest Updates</h2></div>
          {messages.length ? (
            <div className={styles.announcementList}>
              {messages.slice(0, 4).map((message) => (
                <button type="button" className={styles.updateItem} key={message._id} onClick={() => setActiveTab('Messages')}>
                  <span className={styles.updateDot} />
                  <span><strong>{message.subject}</strong><small>{message.direction === 'inbox' ? `From ${message.senderName}` : `To ${message.receiverName}`} · {formatDate(message.createdAt)}</small></span>
                </button>
              ))}
            </div>
          ) : <EmptyState>No messages yet.</EmptyState>}
        </article>
      </section>

      <section className={styles.bottomRow}>
        <article className={styles.whiteCard}>
          <div className={styles.cardHeader}><h2 className={styles.cardTitle}><FaUsers /> My Subjects</h2><button type="button" className={styles.viewAllLink} onClick={() => setActiveTab('My Classes')}>View all →</button></div>
          {subjects.length ? (
            <div className={styles.tableWrap}><table className={styles.table}>
              <thead><tr><th>Subject</th><th>Teacher</th><th>Average</th></tr></thead>
              <tbody>{subjects.slice(0, 5).map((subject) => <tr key={subject.subject}><td data-label="Subject">{subject.subject}</td><td data-label="Teacher">{subject.teachers || '—'}</td><td data-label="Average">{subject.average}%</td></tr>)}</tbody>
            </table></div>
          ) : <EmptyState>No subjects are available from your marks yet.</EmptyState>}
        </article>
        <article className={styles.whiteCard}>
          <div className={styles.cardHeader}><h2 className={styles.cardTitle}><FaStar /> Recent Marks</h2><button type="button" className={styles.viewAllLink} onClick={() => setActiveTab('My Marks')}>View all →</button></div>
          <div className={styles.tableWrap}><table className={styles.table}>
            <thead><tr><th>Subject</th><th>Assessment</th><th>Score</th></tr></thead>
            <tbody>{marks.length ? marks.slice(0, 5).map((mark) => <tr key={mark._id}><td data-label="Subject">{mark.subject}</td><td data-label="Assessment">{mark.testName || 'Assessment'}</td><td data-label="Score">{mark.marks}/{mark.totalMarks} ({mark.percentage}%)</td></tr>) : <tr><td colSpan="3" className={styles.emptyState}>No marks recorded.</td></tr>}</tbody>
          </table></div>
        </article>
        <article className={`${styles.whiteCard} ${styles.quickActionsCard}`}>
          <div className={styles.cardHeader}><h2 className={styles.cardTitle}><FaBolt /> Quick Actions</h2></div>
          <div className={styles.quickActionsGrid}>
            <button type="button" className={`${styles.qaBtn} ${styles.qaBlue}`} onClick={() => setActiveTab('My Marks')}><FaChartBar /> View My Marks</button>
            <button type="button" className={`${styles.qaBtn} ${styles.qaGreen}`} onClick={() => downloadReport()}><FaFileAlt /> Download Report</button>
            <button type="button" className={`${styles.qaBtn} ${styles.qaPurple}`} onClick={() => setActiveTab('Messages')}><FaEnvelope /> Send Message</button>
            <button type="button" className={`${styles.qaBtn} ${styles.qaBlue}`} onClick={() => setActiveTab('QR Check-in')}><FaQrcode /> QR Check-in</button>
            <button type="button" className={`${styles.qaBtn} ${styles.qaOrange}`} onClick={() => setActiveTab('Settings')}><FaCog /> Settings</button>
          </div>
        </article>
      </section>
    </>
  );

  const renderTab = () => {
    if (!data) return null;
    switch (activeTab) {
      case 'Dashboard':
        return dashboardContent();
      case 'My Profile':
        return (
          <article className={styles.whiteCard}>
            <SectionHeading title="My Profile" description="Your student details currently registered with the school." />
            <div className={styles.profilePagePhoto}>
              <div className={styles.profileInitials}>
                {profile?.profilePic && !profileImageFailed
                  ? <img src={profile.profilePic} alt={`${profile.name || 'Student'} profile`} onError={() => setProfileImageFailed(true)} />
                  : (profile?.name || 'S').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
              </div>
            </div>
            <dl className={styles.profileGrid}>
              <div><dt>Full name</dt><dd>{profile.name}</dd></div>
              <div><dt>Student ID</dt><dd>{profile.studentId}</dd></div>
              <div><dt>Email</dt><dd>{profile.email}</dd></div>
              <div><dt>Class</dt><dd>{profile.class || '—'}</dd></div>
              <div><dt>Stream</dt><dd>{profile.stream || '—'}</dd></div>
              <div><dt>Phone</dt><dd>{profile.phone || '—'}</dd></div>
              <div><dt>Behaviour status</dt><dd>{profile.behaviorStatus || '—'}</dd></div>
            </dl>
            <button type="button" className={styles.primaryButton} onClick={() => setActiveTab('Settings')}>Edit profile</button>
          </article>
        );
      case 'My Marks':
        return (
          <>
            <div className={styles.summaryRow}>
              <SummaryCard title="Overall average" value={data.average === null ? '—' : `${data.average}%`} />
              <SummaryCard title="Assessments" value={marks.length} />
              <SummaryCard title="Subjects" value={subjects.length} />
            </div>
            <article className={styles.whiteCard}>
              <SectionHeading title="All marks" description="Assessment scores entered by your teachers." actions={<button type="button" className={styles.secondaryButton} onClick={() => downloadReport()} disabled={!marks.length}><FaDownload /> Export report</button>} />
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Subject</th><th>Assessment</th><th>Term</th><th>Teacher</th><th>Score</th><th>Date</th></tr></thead>
                <tbody>{marks.length ? marks.map((mark) => <tr key={mark._id}><td data-label="Subject">{mark.subject}</td><td data-label="Assessment">{mark.testName || 'Assessment'}</td><td data-label="Term">{mark.term}</td><td data-label="Teacher">{mark.enteredBy?.name || '—'}</td><td data-label="Score">{mark.marks}/{mark.totalMarks} ({mark.percentage}%)</td><td data-label="Date">{formatMarkDate(mark)}</td></tr>) : <tr><td colSpan="6" className={styles.emptyState}>No marks recorded yet.</td></tr>}</tbody>
              </table></div>
            </article>
            <article className={styles.whiteCard}>
              <SectionHeading title="Performance by term" />
              {termPerformance.length ? <div className={styles.chartContainer}><ResponsiveContainer><LineChart data={termPerformance}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Line type="monotone" dataKey="Average" stroke="#007bff" strokeWidth={2} /></LineChart></ResponsiveContainer></div> : <EmptyState>No assessment results to chart.</EmptyState>}
            </article>
          </>
        );
      case 'Conduct':
        return (
          <article className={styles.whiteCard}>
            <SectionHeading title="Conduct marks" description="Your final conduct scores include any discipline deductions recorded by the Dean of Discipline." />
            <div className={styles.tableWrap}><table className={styles.table}>
              <thead><tr><th>Academic year</th><th>Term</th><th>Original score</th><th>Discipline deductions</th><th>Final score</th></tr></thead>
              <tbody>{conductRecords.length ? conductRecords.map((record) => {
                const disciplineDeductions = (record.adjustments || []).filter((adjustment) => adjustment.sourceMarkDeductionId);
                return <tr key={record._id}>
                  <td data-label="Academic year">{record.academicYear}</td>
                  <td data-label="Term">{record.term}</td>
                  <td data-label="Original score">{record.originalMarks} / {record.maximumMarks}</td>
                  <td data-label="Discipline deductions">{disciplineDeductions.length ? disciplineDeductions.map((adjustment, index) => (
                    <span key={`${adjustment.sourceMarkDeductionId}-${index}`} className={styles.conductDeduction}>
                      −{Math.abs(Number(adjustment.delta))}{adjustment.sourceAssessmentName ? ` from ${adjustment.sourceAssessmentName}` : ''} · {adjustment.reason}{adjustment.adjustedAt ? ` · ${formatDate(adjustment.adjustedAt)}` : ''}
                    </span>
                  )) : 'None'}</td>
                  <td data-label="Final score"><strong>{record.marks} / {record.maximumMarks}</strong></td>
                </tr>;
              }) : <tr><td colSpan="5" className={styles.emptyState}>No conduct marks have been recorded yet.</td></tr>}</tbody>
            </table></div>
          </article>
        );
      case 'QR Check-in':
        return (
          <AttendanceQrScanner onRecorded={() => {
            setNotice('Attendance updated. Your attendance history has been refreshed.');
            setRefreshKey((current) => current + 1);
          }} />
        );
      case 'Attendance':
        return (
          <>
            <div className={styles.summaryRow}>
              <SummaryCard title="Attendance rate" value={attendance.percentage === null ? '—' : `${attendance.percentage}%`} />
              <SummaryCard title="Days recorded" value={attendance.total} />
              <SummaryCard title="Present" value={attendance.counts?.Present || 0} />
              <SummaryCard title="Absent / late" value={`${attendance.counts?.Absent || 0} / ${attendance.counts?.Late || 0}`} />
            </div>
            <article className={styles.whiteCard}>
              <SectionHeading title="Attendance history" description="Attendance entries recorded by school staff." />
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Date</th><th>Status</th><th>Remarks</th></tr></thead>
                <tbody>{attendance.records.length ? attendance.records.map((record) => <tr key={record._id}><td data-label="Date">{formatDate(record.date)}</td><td data-label="Status"><span className={record.status === 'Present' ? styles.presentBadge : record.status === 'Absent' ? styles.absentBadge : styles.lateBadge}>{record.status}</span></td><td data-label="Remarks">{record.remarks || '—'}</td></tr>) : <tr><td colSpan="3" className={styles.emptyState}>No attendance entries have been recorded.</td></tr>}</tbody>
              </table></div>
            </article>
          </>
        );
      case 'My Classes':
        return (
          <article className={styles.whiteCard}>
            <SectionHeading title="My Classes & Subjects" description={`Class ${profile.class || 'not set'}${profile.stream ? ` · ${profile.stream} stream` : ''}. Subject information is based on your recorded assessments.`} />
            {subjects.length ? <div className={styles.tableWrap}><table className={styles.table}>
              <thead><tr><th>Subject</th><th>Teacher(s)</th><th>Assessment count</th><th>Term(s)</th><th>Average</th></tr></thead>
              <tbody>{subjects.map((subject) => <tr key={subject.subject}><td data-label="Subject">{subject.subject}</td><td data-label="Teacher(s)">{subject.teachers || 'Not listed'}</td><td data-label="Assessment count">{subject.assessments}</td><td data-label="Term(s)">{subject.terms || '—'}</td><td data-label="Average">{subject.average}%</td></tr>)}</tbody>
            </table></div> : <EmptyState>No class subjects are available yet. Subjects will appear here after assessments are recorded.</EmptyState>}
          </article>
        );
      case 'Messages':
        return <PortalMessages onWorkspaceChange={({ messages: nextMessages }) => {
          setData((current) => current ? { ...current, messages: nextMessages } : current);
        }} />;
      case 'Reports':
        return (
          <>
            <div className={styles.summaryRow}><SummaryCard title={`${assessmentReportTerm} midterm average`} value={reportTermAverage === null ? '—' : `${reportTermAverage}%`} /><SummaryCard title="Assessments" value={reportTermMarks.length} /><SummaryCard title="Attendance" value={attendance.percentage === null ? '—' : `${attendance.percentage}%`} /><SummaryCard title="Behaviour" value={profile.behaviorStatus || '—'} /></div>
            <article className={`${styles.whiteCard} ${styles.reportCard}`}>
              <SectionHeading title="Academic report" description="Choose a term to review your results and open your generated midterm report card." />
              <div className={styles.reportToolbar}>
                <div className={styles.assessmentReportControls}>
                  <label htmlFor="student-assessment-report-term">Midterm reporting term</label>
                  <select
                    id="student-assessment-report-term"
                    value={assessmentReportTerm}
                    onChange={(event) => {
                      setAssessmentReportTerm(event.target.value);
                      setStudentAssessmentReport(null);
                      setAssessmentReportError('');
                    }}
                  >
                    <option>Term 1</option>
                    <option>Term 2</option>
                    <option>Term 3</option>
                  </select>
                  <button type="button" className={styles.secondaryButton} onClick={() => downloadReport(reportTermMarks, assessmentReportTerm)} disabled={!reportTermMarks.length}>
                    <FaDownload /> Download CSV
                  </button>
                  <button type="button" className={styles.primaryButton} onClick={loadStudentAssessmentReport} disabled={assessmentReportLoading}>
                    <FaFileAlt /> {assessmentReportLoading ? 'Loading report…' : 'View report card'}
                  </button>
                </div>
                <p className={styles.reportDescription} aria-live="polite">{reportTermMarks.length
                  ? `${reportTermMarks.length} assessment(s) for ${assessmentReportTerm}${reportTermAverage === null ? '.' : ` · Average score ${reportTermAverage}%.`}`
                  : `No assessment results are available for ${assessmentReportTerm}.`}</p>
              </div>
              {assessmentReportError && <p className={styles.errorBanner} role="alert">{assessmentReportError}</p>}
              <div className={`${styles.tableWrap} ${styles.reportTableWrap}`}><table className={`${styles.table} ${styles.reportTable}`}>
                <thead><tr><th>Subject</th><th>Assessment</th><th>Score</th><th>Percentage</th><th>Date</th></tr></thead>
                <tbody>{reportTermMarks.length ? reportTermMarks.map((mark) => <tr key={mark._id}>
                  <td data-label="Subject">{mark.subject}</td><td data-label="Assessment">{mark.testName || 'Assessment'}</td><td data-label="Score">{mark.marks}/{mark.totalMarks}</td><td data-label="Percentage">{mark.percentage}%</td><td data-label="Date">{formatMarkDate(mark)}</td>
                </tr>) : <tr><td colSpan="5" className={styles.emptyState}>No results for this term.</td></tr>}</tbody>
              </table></div>
            </article>
            <article className={`${styles.whiteCard} ${styles.reportCard}`}>
              <SectionHeading title={`${assessmentReportTerm} midterm reports`} description={`View midterm reports published by the Headmaster or Dean of Studies for ${assessmentReportTerm}, or download a copy.`} />
              {publishedReportsLoading ? <EmptyState>Loading published reports…</EmptyState>
                  : publishedReportsError ? <p role="alert" className={styles.errorBanner}>{publishedReportsError}</p>
                  : termPublishedReports.length ? <div className={`${styles.tableWrap} ${styles.reportTableWrap}`}><table className={`${styles.table} ${styles.reportTable}`}>
                    <thead><tr><th>Report</th><th>Format</th><th>Year</th><th>Term</th><th>Generated by</th><th>Published</th><th>Actions</th></tr></thead>
                    <tbody>{termPublishedReports.map((report) => <tr key={report._id}>
                      <td data-label="Report">{report.reportTypeLabel}</td><td data-label="Format">{report.format || 'CSV'}</td><td data-label="Year">{report.academicYear}</td><td data-label="Term">{report.term}</td>
                      <td data-label="Generated by">{report.generatedBy || 'School staff'}</td><td data-label="Published">{formatDate(report.publishedAt)}</td>
                      <td data-label="Actions">
                        <div className={styles.reportActions}>
                          <button type="button" className={styles.secondaryButton} onClick={() => setViewingPublishedReport(report)}><FaFileAlt /> View</button>
                          <button type="button" className={styles.secondaryButton} onClick={() => downloadPublishedReport(report)}><FaDownload /> Download</button>
                        </div>
                      </td>
                    </tr>)}</tbody>
                  </table></div>
                    : <EmptyState>No published reports are available for {assessmentReportTerm}.</EmptyState>}
            </article>
            {viewingPublishedReport && (
              <StudentPublishedReport
                report={viewingPublishedReport}
                onClose={() => setViewingPublishedReport(null)}
                onDownload={() => downloadPublishedReport(viewingPublishedReport)}
              />
            )}
            {studentAssessmentReport && (
              <StudentAssessmentReportModal
                report={studentAssessmentReport}
                onClose={() => setStudentAssessmentReport(null)}
              />
            )}
          </>
        );
      case 'Behaviour':
        return (
          <>
            <div className={styles.summaryRow}><SummaryCard title="Current behaviour status" value={profile.behaviorStatus || 'Not recorded'} /><SummaryCard title="Recorded incidents" value={incidents.length} /></div>
            <article className={styles.whiteCard}>
              <SectionHeading title="Behaviour history" description="Discipline incidents recorded for your student account." />
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Date</th><th>Issue</th><th>Severity</th><th>Action taken</th></tr></thead>
                <tbody>{incidents.length ? incidents.map((incident) => <tr key={incident._id}><td data-label="Date">{formatDate(incident.date)}</td><td data-label="Issue">{incident.issue}</td><td data-label="Severity"><span className={incident.severity === 'Serious' ? styles.absentBadge : styles.lateBadge}>{incident.severity}</span></td><td data-label="Action taken">{incident.actionTaken || 'Pending'}</td></tr>) : <tr><td colSpan="4" className={styles.emptyState}>No behaviour incidents have been recorded.</td></tr>}</tbody>
              </table></div>
            </article>
            <article className={styles.whiteCard}>
              <SectionHeading title="Behaviour mark deductions" description="Attendance and discipline deductions recorded by school staff." />
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Date</th><th>Academic year</th><th>Term</th><th>Marks deducted</th><th>Reason</th><th>Status</th></tr></thead>
                <tbody>{conductDeductionHistory.length ? conductDeductionHistory.map((deduction) => (
                  <tr key={deduction._id}>
                    <td data-label="Date">{formatDate(deduction.adjustedAt)}</td>
                    <td data-label="Academic year">{deduction.academicYear}</td>
                    <td data-label="Term">{deduction.term}</td>
                    <td data-label="Marks deducted">−{Math.abs(Number(deduction.delta))}</td>
                    <td data-label="Reason">{deduction.reason}</td>
                    <td data-label="Status">{deduction.restored ? 'Restored' : 'Active'}</td>
                  </tr>
                )) : <tr><td colSpan="6" className={styles.emptyState}>No behaviour mark deductions have been recorded.</td></tr>}</tbody>
              </table></div>
            </article>
          </>
        );
      case 'Settings':
        return (
          <>
            <article className={styles.whiteCard}>
              <SectionHeading title="Profile picture" description="Upload or remove your profile photo." />
              <ProfilePictureEditor
                value={user?.profilePic || ''}
                name={profile?.name || 'Student'}
                onSaved={saveProfilePicture}
              />
            </article>
            <article className={styles.whiteCard}>
              <SectionHeading title="Profile settings" description="Update your contact details." />
              <form className={styles.settingsForm} onSubmit={updateProfile}>
                <label>Full name<input required value={profileForm.name} onChange={(event) => setProfileForm({ ...profileForm, name: event.target.value })} /></label>
                <label>Phone<input value={profileForm.phone} onChange={(event) => setProfileForm({ ...profileForm, phone: event.target.value })} /></label>
                <label>Email<input value={profile.email || ''} readOnly /></label>
                <button type="submit" className={styles.primaryButton} disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save profile'}</button>
              </form>
            </article>
            <article className={styles.whiteCard}>
              <SectionHeading title="Change password" description="Choose a new password with at least 8 characters." />
              <form className={styles.settingsForm} onSubmit={updatePassword}>
                <label>Current password<input type="password" autoComplete="current-password" required value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} /></label>
                <label>New password<input type="password" autoComplete="new-password" minLength="8" required value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} /></label>
                <button type="submit" className={styles.primaryButton} disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Change password'}</button>
              </form>
            </article>
          </>
        );
      case 'Help & Support':
        return (
          <article className={styles.whiteCard}>
            <SectionHeading title="Help & Support" description="Quick guidance for using your student portal." />
            <div className={styles.helpList}>
              <section><h3>My Marks</h3><p>Review assessment results, averages, teachers, and terms. Use Reports to download your marks.</p></section>
              <section><h3>Attendance</h3><p>See attendance entries recorded by school staff. Contact your class teacher if an entry needs correction.</p></section>
              <section><h3>QR Check-in</h3><p>Open QR Check-in, allow camera access, and scan the code shown by your teacher. You can also paste the check-in code manually.</p></section>
              <section><h3>Messages</h3><p>Send a message to a teacher or administrator and check replies in your inbox.</p></section>
              <section><h3>Account help</h3><p>Update your phone or name in Settings. If you cannot access your account, contact school administration.</p></section>
            </div>
          </article>
        );
      default:
        return null;
    }
  };

  const renderUnavailableState = () => (
    <article className={styles.whiteCard}>
      <SectionHeading title="Student information unavailable" description={error || 'The page could not display your student records. Retry to load the latest information.'} />
      <button type="button" className={styles.secondaryButton} onClick={() => setRefreshKey((current) => current + 1)}>Retry</button>
    </article>
  );

  if (!user?.token || user.role !== 'student') return null;

  return (
    <div className={styles.layout}>
      <Sidebar
        userName={profile?.name || user.name || 'Student'}
        userTitle={profile?.class || 'Student'}
        profilePic={profile?.profilePic || user.profilePic || ''}
        menuItems={menuItems}
        onNavigate={(name) => {
          setActiveTab(name);
          setError('');
          setNotice('');
        }}
        onLogout={logout}
      />
      <main className={styles.mainContent}>
        <header className={styles.topHeader}>
          <div className={styles.pageTitle}><span className={styles.eyebrow}>Mubuga Technical Secondary School</span><h1>{activeTab === 'Dashboard' ? 'Student Portal' : activeTab}</h1><p>Learn · Achieve · Excel</p></div>
          <div className={styles.headerRight}>
            <div className={styles.dateBox}><FaCalendarAlt /><span>{new Date().toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}</span></div>
            <NotificationBell />
          </div>
        </header>
        {error && <div className={styles.errorBanner} role="alert">{error}</div>}
        {notice && <div className={styles.successBanner} role="status">{notice}</div>}
        {loading ? (
          <article className={styles.dashboardLoading} role="status" aria-live="polite">
            <span className={styles.dashboardLoadingMark}><FaGraduationCap /></span>
            <div><strong>Loading your student portal</strong><p>Getting your marks, attendance, and school updates…</p></div>
            <span className={styles.dashboardLoadingTrack} aria-hidden="true"><i /></span>
          </article>
        ) : data ? (renderTab() || renderUnavailableState()) : renderUnavailableState()}
        {activeTab === 'Dashboard' && !loading && <footer className={styles.bottomBanner}><span><strong>Keep learning.</strong> Your progress is updated from school records.</span><strong>Mubuga Technical Secondary School</strong></footer>}
      </main>
      {logoutOpen && (
        <div className={styles.dialogBackdrop} onMouseDown={(event) => event.target === event.currentTarget && setLogoutOpen(false)}>
          <section className={styles.logoutDialog} role="dialog" aria-modal="true" aria-labelledby="student-logout-title" onKeyDown={(event) => event.key === 'Escape' && setLogoutOpen(false)}>
            <h2 id="student-logout-title">Log out of your account?</h2>
            <p>Are you sure you want to log out?</p>
            <div className={styles.dialogActions}><button type="button" className={styles.cancelButton} autoFocus onClick={() => setLogoutOpen(false)}>Cancel</button><button type="button" className={styles.logoutButton} onClick={confirmLogout}>Log out</button></div>
          </section>
        </div>
      )}
    </div>
  );
};

const EmptyState = ({ children }) => <div className={styles.emptyState}>{children}</div>;

const SectionHeading = ({ title, description, actions }) => (
  <div className={styles.sectionHeading}><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{actions}</div>
);

const SummaryCard = ({ title, value }) => (
  <article className={styles.summaryCard}><span>{title}</span><strong>{value}</strong></article>
);

export default StudentDashboard;
