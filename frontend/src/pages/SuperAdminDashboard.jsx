import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import api from '../services/api';
import styles from './SuperAdminDashboard.module.css';
import {
  FaBook, FaBuilding, FaChartBar, FaClock, FaDatabase, FaExclamationTriangle, FaFileAlt,
  FaGraduationCap, FaLayerGroup, FaRedo, FaSearch, FaShieldAlt, FaUserGraduate,
  FaUserTie, FaUsers, FaClipboardCheck, FaServer
} from 'react-icons/fa';

const menu = [
  { name: 'Overview', icon: <FaChartBar /> },
  { name: 'User directory', icon: <FaUsers /> },
  { name: 'Academics', icon: <FaGraduationCap /> },
  { name: 'Reports & approvals', icon: <FaClipboardCheck /> },
  { name: 'School profile', icon: <FaBuilding /> },
  { name: 'System activity', icon: <FaClock /> },
  { name: 'System health', icon: <FaServer /> }
];

const roleLabels = {
  teacher: 'Teacher',
  dean_of_studies: 'Dean of Studies',
  dean_of_discipline: 'Dean of Discipline',
  admission_officer: 'Admission Officer',
  headmaster: 'Headmaster',
  super_admin: 'Super Admin',
  student: 'Student'
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

const formatDuration = (seconds = 0) => {
  const totalMinutes = Math.floor(Number(seconds) / 60);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return [days ? `${days}d` : '', hours ? `${hours}h` : '', `${minutes}m`].filter(Boolean).join(' ');
};

const SuperAdminDashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('userInfo') || 'null'); } catch { return null; }
  });
  const [section, setSection] = useState('Overview');
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [operations, setOperations] = useState(null);
  const [operationsLoading, setOperationsLoading] = useState(false);
  const [operationsError, setOperationsError] = useState('');
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  const token = user?.token;
  const role = user?.role;

  useEffect(() => {
    const syncSession = () => {
      let current;
      try { current = JSON.parse(localStorage.getItem('userInfo') || 'null'); } catch { current = null; }
      setUser(current);
      if (!current?.token || current.role !== 'super_admin') navigate('/', { replace: true });
    };
    window.addEventListener('storage', syncSession);
    window.addEventListener('auth-session-expired', syncSession);
    return () => {
      window.removeEventListener('storage', syncSession);
      window.removeEventListener('auth-session-expired', syncSession);
    };
  }, [navigate]);

  const loadOverview = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/super-admin/overview');
      setOverview(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load the system overview.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!token || role !== 'super_admin') return;
    loadOverview();
  }, [token, role, loadOverview]);

  useEffect(() => {
    if (section !== 'User directory' || !token || role !== 'super_admin') return undefined;
    let active = true;
    const timeoutId = window.setTimeout(async () => {
      setAccountsLoading(true);
      setAccountsError('');
      try {
        const params = {};
        if (search.trim()) params.search = search.trim();
        if (roleFilter !== 'all') params.role = roleFilter;
        const { data } = await api.get('/super-admin/users', { params });
        if (active) setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
      } catch (requestError) {
        if (active) setAccountsError(requestError.response?.data?.message || 'Unable to load accounts.');
      } finally {
        if (active) setAccountsLoading(false);
      }
    }, 200);
    return () => { active = false; window.clearTimeout(timeoutId); };
  }, [section, search, roleFilter, token, role]);

  useEffect(() => {
    if (!['Academics', 'Reports & approvals', 'System health'].includes(section) || !token || role !== 'super_admin') return undefined;
    let active = true;
    setOperationsLoading(true);
    setOperationsError('');
    api.get('/super-admin/operations')
      .then(({ data }) => { if (active) setOperations(data); })
      .catch((requestError) => { if (active) setOperationsError(requestError.response?.data?.message || 'Unable to load administration data.'); })
      .finally(() => { if (active) setOperationsLoading(false); });
    return () => { active = false; };
  }, [section, token, role]);

  const menuItems = useMemo(() => menu.map((item) => ({ ...item, active: section === item.name })), [section]);
  const counts = overview?.counts || {};
  const maxClassSize = Math.max(1, ...(overview?.studentsByClass || []).map((item) => item.students));
  const totalStaff = (overview?.staffByRole || []).reduce((sum, item) => sum + item.count, 0);

  const logout = () => setLogoutDialogOpen(true);

  const confirmLogout = () => {
    setLogoutDialogOpen(false);
    localStorage.removeItem('userInfo');
    setUser(null);
    navigate('/', { replace: true });
  };

  const renderOverview = () => (
    <>
      <section className={styles.metricGrid} aria-label="School statistics">
        <article className={`${styles.metricCard} ${styles.metricBlue}`}><span className={styles.metricIcon}><FaUserGraduate /></span><div><small>Students</small><strong>{counts.students ?? '—'}</strong><span>Registered learners</span></div></article>
        <article className={`${styles.metricCard} ${styles.metricGreen}`}><span className={styles.metricIcon}><FaUserTie /></span><div><small>Staff accounts</small><strong>{counts.staff ?? '—'}</strong><span>School team members</span></div></article>
        <article className={`${styles.metricCard} ${styles.metricOrange}`}><span className={styles.metricIcon}><FaLayerGroup /></span><div><small>Classes</small><strong>{counts.classes ?? '—'}</strong><span>Across the school</span></div></article>
        <article className={`${styles.metricCard} ${styles.metricPurple}`}><span className={styles.metricIcon}><FaBook /></span><div><small>Modules</small><strong>{counts.modules ?? '—'}</strong><span>Academic subjects</span></div></article>
      </section>

      <section className={styles.quickActions} aria-label="Quick actions">
        <div><span className={styles.sectionEyebrow}>Workspace</span><h2>Quick access</h2></div>
        <button type="button" onClick={() => setSection('User directory')}><FaUsers /> User directory <span>{counts.accounts ?? 0}</span></button>
        <button type="button" onClick={() => setSection('School profile')}><FaBuilding /> School profile</button>
        <button type="button" onClick={() => setSection('System activity')}><FaClock /> System activity</button>
        <button type="button" onClick={() => loadOverview(true)} disabled={refreshing}><FaRedo className={refreshing ? styles.spin : ''} /> Refresh</button>
      </section>

      <section className={styles.contentGrid}>
        <article className={styles.panel}>
          <div className={styles.panelHeader}><div><span className={styles.panelIconBlue}><FaGraduationCap /></span><div><h2>Enrollment by class</h2><p>Student count in each registered class</p></div></div><span className={styles.smallBadge}>{counts.students ?? 0} learners</span></div>
          {(overview?.studentsByClass || []).length ? (
            <div className={styles.enrollmentList}>
              {overview.studentsByClass.map((item) => (
                <div className={styles.enrollmentRow} key={item._id}>
                  <div><strong>{item._id || 'Unassigned'}</strong><span>{item.students} students</span></div>
                  <div className={styles.barTrack}><span style={{ width: `${Math.max(6, (item.students / maxClassSize) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <p className={styles.emptyState}>No class enrollment data is available yet.</p>}
        </article>

        <article className={styles.panel}>
          <div className={styles.panelHeader}><div><span className={styles.panelIconPurple}><FaUsers /></span><div><h2>Staff distribution</h2><p>{totalStaff} staff accounts by role</p></div></div></div>
          <div className={styles.roleList}>
            {(overview?.staffByRole || []).map((item) => (
              <div className={styles.roleRow} key={item._id}><span><i className={styles.roleDot} />{roleLabels[item._id] || item._id}</span><strong>{item.count}</strong></div>
            ))}
            {!overview?.staffByRole?.length && <p className={styles.emptyState}>No staff accounts are available.</p>}
          </div>
          <div className={styles.activitySummary}>
            <div><span><FaFileAlt /> Online assessments</span><strong>{counts.onlineAssessments ?? 0}</strong><small>{counts.openOnlineAssessments ?? 0} currently open</small></div>
            <div><span><FaExclamationTriangle /> Reports awaiting approval</span><strong>{counts.pendingReportApprovals ?? 0}</strong><small>Headmaster review needed</small></div>
          </div>
        </article>

        <article className={`${styles.panel} ${styles.activityPanel}`}>
          <div className={styles.panelHeader}><div><span className={styles.panelIconOrange}><FaClock /></span><div><h2>Recent system activity</h2><p>Latest actions recorded by the school portal</p></div></div><button type="button" className={styles.textAction} onClick={() => setSection('System activity')}>View all</button></div>
          <ActivityList items={(overview?.recentActivity || []).slice(0, 5)} />
        </article>
      </section>

      <section className={styles.bottomGrid}>
        <article className={styles.panel}>
          <div className={styles.panelHeader}><div><span className={styles.panelIconGreen}><FaUserGraduate /></span><div><h2>Recent student registrations</h2><p>Most recently created student accounts</p></div></div><button type="button" className={styles.textAction} onClick={() => { setRoleFilter('student'); setSection('User directory'); }}>Open directory</button></div>
          {(overview?.recentRegistrations || []).length ? (
            <div className={styles.registrationList}>{overview.recentRegistrations.map((student) => (
              <div className={styles.registrationRow} key={student._id}><span className={styles.studentAvatar}>{(student.name || 'S').slice(0, 1).toUpperCase()}</span><div><strong>{student.name}</strong><span>{student.studentId} · {student.class || 'Unassigned'}</span></div><time>{formatDate(student.registeredAt || student.createdAt)}</time></div>
            ))}</div>
          ) : <p className={styles.emptyState}>No recent student registrations.</p>}
        </article>
        <article className={styles.systemPanel}>
          <div className={styles.systemPanelTop}><span className={styles.databaseIcon}><FaDatabase /></span><span className={styles.connected}><i /> Operational</span></div>
          <span className={styles.sectionEyebrow}>System status</span>
          <h2>School portal is running</h2>
          <p>Database connection is active. System uptime: {formatDuration(overview?.system?.uptimeSeconds)}.</p>
          <div className={styles.statusMeta}><span>School accounts</span><strong>{counts.accounts ?? 0}</strong></div>
          <div className={styles.statusMeta}><span>Last updated</span><strong>{formatDate(overview?.system?.generatedAt)}</strong></div>
        </article>
      </section>
    </>
  );

  const renderUsers = () => (
    <section className={styles.panel}>
      <div className={styles.directoryHeading}><div><span className={styles.sectionEyebrow}>Account oversight</span><h2>User directory</h2><p>Staff and student accounts registered in Mubuga SMS.</p></div><span className={styles.smallBadge}>{accounts.length} shown</span></div>
      <div className={styles.filters}>
        <label className={styles.searchBox}><FaSearch /><input aria-label="Search accounts" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, ID, or class" /></label>
        <select aria-label="Filter by role" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
          <option value="all">All account types</option>
          <option value="student">Students</option>
          <option value="teacher">Teachers</option>
          <option value="dean_of_studies">Dean of Studies</option>
          <option value="dean_of_discipline">Dean of Discipline</option>
          <option value="admission_officer">Admission Officer</option>
          <option value="headmaster">Headmaster</option>
          <option value="super_admin">Super Admin</option>
        </select>
      </div>
      {accountsError && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {accountsError}</div>}
      {accountsLoading ? <p className={styles.emptyState}>Loading accounts…</p> : accounts.length ? (
        <div className={styles.tableWrap}><table className={styles.userTable}>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Class / Student ID</th><th>Created</th></tr></thead>
          <tbody>{accounts.map((account) => <tr key={`${account.accountType}-${account._id}`}>
            <td><strong>{account.name}</strong></td><td>{account.email}</td>
            <td><span className={`${styles.roleBadge} ${styles[`role_${account.role}`] || ''}`}>{roleLabels[account.role] || account.role}</span></td>
            <td>{account.role === 'student' ? `${account.className || 'Unassigned'}${account.studentId ? ` · ${account.studentId}` : ''}` : '—'}</td>
            <td>{formatDate(account.createdAt)}</td>
          </tr>)}</tbody>
        </table></div>
      ) : <p className={styles.emptyState}>No accounts match this search.</p>}
    </section>
  );

  const renderSchoolProfile = () => (
    <section className={styles.panel}>
      <div className={styles.directoryHeading}><div><span className={styles.sectionEyebrow}>School identity</span><h2>{overview?.school?.name || 'Mubuga Technical Secondary School'}</h2><p>School details currently configured for this portal.</p></div><span className={styles.smallBadge}>Single-school workspace</span></div>
      <div className={styles.schoolFacts}>
        <div><span>School name</span><strong>{overview?.school?.name || '—'}</strong></div>
        <div><span>Headmaster</span><strong>{overview?.school?.headteacherName || 'Not configured'}</strong></div>
        <div><span>Email</span><strong>{overview?.school?.email || 'Not configured'}</strong></div>
        <div><span>Phone</span><strong>{overview?.school?.phone || 'Not configured'}</strong></div>
        <div className={styles.factWide}><span>Address</span><strong>{overview?.school?.address || 'Not configured'}</strong></div>
        <div className={styles.factWide}><span>Motto</span><strong>{overview?.school?.motto || 'Not configured'}</strong></div>
      </div>
      <div className={styles.schoolNote}><FaShieldAlt /><span>School identity and academic settings are managed in the Headmaster report settings. This page provides platform-wide visibility.</span></div>
    </section>
  );

  const renderActivity = () => (
    <section className={styles.panel}>
      <div className={styles.directoryHeading}><div><span className={styles.sectionEyebrow}>Audit trail</span><h2>System activity</h2><p>Recent actions captured in the school audit log.</p></div><button type="button" className={styles.refreshButton} onClick={() => loadOverview(true)} disabled={refreshing}><FaRedo className={refreshing ? styles.spin : ''} /> Refresh</button></div>
      <ActivityList items={overview?.recentActivity || []} expanded />
    </section>
  );

  const renderOperations = () => {
    if (operationsLoading && !operations) return <section className={styles.loadingPanel}><span className={styles.spinner} /><strong>Loading {section.toLowerCase()}</strong><p>Reading current school records.</p></section>;
    if (operationsError && !operations) return <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {operationsError} <button type="button" onClick={() => setSection('Overview')}>Back to overview</button></div>;
    if (section === 'Academics') return <section className={styles.operationsGrid}>
      <article className={styles.panel}><div className={styles.directoryHeading}><div><span className={styles.sectionEyebrow}>Academic structure</span><h2>Classes</h2><p>Classes configured in the school portal.</p></div><span className={styles.smallBadge}>{operations?.classes?.length || 0} classes</span></div>
        {operations?.classes?.length ? <div className={styles.dataList}>{operations.classes.map((item) => <div className={styles.dataRow} key={item._id}><strong>{item.name}</strong><span>Added {formatDate(item.createdAt)}</span></div>)}</div> : <p className={styles.emptyState}>No classes have been set up yet.</p>}
      </article>
      <article className={styles.panel}><div className={styles.directoryHeading}><div><span className={styles.sectionEyebrow}>Course catalogue</span><h2>Modules</h2><p>Subjects available for teaching and assessment.</p></div><span className={styles.smallBadge}>{operations?.modules?.length || 0} modules</span></div>
        {operations?.modules?.length ? <div className={styles.dataList}>{operations.modules.map((item) => <div className={styles.dataRow} key={item._id}><div><strong>{item.name}</strong><span>{item.description || 'No description'}</span></div><span>{item.code}</span></div>)}</div> : <p className={styles.emptyState}>No modules have been added yet.</p>}
      </article>
      <div className={styles.schoolNote}><FaShieldAlt /><span>Academic setup is managed through the Headmaster and Dean of Studies workspaces. This tab provides a central read-only view.</span></div>
    </section>;
    if (section === 'Reports & approvals') return <section className={styles.panel}>
      <div className={styles.directoryHeading}><div><span className={styles.sectionEyebrow}>Publishing oversight</span><h2>Reports & approvals</h2><p>Review report publishing state and Headmaster approval requests.</p></div><span className={styles.smallBadge}>{operations?.approvalCounts?.Pending || 0} pending approvals</span></div>
      <h3 className={styles.subheading}>Learner report approval requests</h3>
      {operations?.approvals?.length ? <div className={styles.tableWrap}><table className={styles.userTable}><thead><tr><th>Learner / class</th><th>Term</th><th>Status</th><th>Requested by</th><th>Requested</th></tr></thead><tbody>{operations.approvals.map((item) => <tr key={item._id}><td><strong>{item.studentName}</strong><br />{item.className}{item.studentId ? ` · ${item.studentId}` : ''}</td><td>{item.term}</td><td><span className={`${styles.roleBadge} ${item.status === 'Pending' ? styles.role_dean_of_studies : item.status === 'Approved' ? styles.role_teacher : styles.role_dean_of_discipline}`}>{item.status}</span></td><td>{item.requestedBy}</td><td>{formatDate(item.requestedAt)}</td></tr>)}</tbody></table></div> : <p className={styles.emptyState}>No learner report approval requests.</p>}
      <h3 className={styles.subheading}>Recently generated reports</h3>
      {operations?.reports?.length ? <div className={styles.tableWrap}><table className={styles.userTable}><thead><tr><th>Report</th><th>Audience</th><th>Academic period</th><th>Status</th><th>Published</th></tr></thead><tbody>{operations.reports.map((item) => <tr key={item._id}><td><strong>{item.reportType}</strong><br />{item.format} · {item.generatedBy}</td><td>{item.targetType}{item.className ? ` · ${item.className}` : ''}</td><td>{item.term || '—'} · {item.academicYear}</td><td>{item.status}</td><td>{item.publishedAt ? formatDate(item.publishedAt) : item.publishable === 'Yes' ? 'Not published' : 'Internal'}</td></tr>)}</tbody></table></div> : <p className={styles.emptyState}>No generated reports are recorded.</p>}
      {operationsError && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {operationsError}</div>}
    </section>;
    return <section className={styles.panel}><div className={styles.directoryHeading}><div><span className={styles.sectionEyebrow}>Service monitoring</span><h2>System health</h2><p>Live application and data activity indicators.</p></div><span className={styles.connected}><i /> Operational</span></div>
      <div className={styles.healthGrid}><div><FaDatabase /><span>Database</span><strong>Connected</strong></div><div><FaClock /><span>Application uptime</span><strong>{formatDuration(overview?.system?.uptimeSeconds)}</strong></div><div><FaFileAlt /><span>Generated reports</span><strong>{Object.values(operations?.reportCounts || {}).reduce((sum, count) => sum + count, 0)}</strong></div><div><FaClipboardCheck /><span>Audit events</span><strong>{operations?.auditCount ?? 0}</strong></div><div><FaGraduationCap /><span>Online assessments</span><strong>{Object.values(operations?.assessmentCounts || {}).reduce((sum, count) => sum + count, 0)}</strong></div><div><FaExclamationTriangle /><span>Pending report approvals</span><strong>{operations?.approvalCounts?.Pending || 0}</strong></div></div>
      <div className={styles.schoolNote}><FaShieldAlt /><span>These indicators report application records and process uptime. Infrastructure metrics such as CPU, memory, and backups are not exposed by this deployment.</span></div>
      {operationsError && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {operationsError}</div>}
    </section>;
  };

  if (!token || role !== 'super_admin') return null;

  return (
    <div className={styles.layout}>
      <Sidebar userName={user.name || 'Super Admin'} userTitle="Super Admin" profilePic={user.profilePic || ''} menuItems={menuItems} onNavigate={setSection} onLogout={logout} />
      <main className={styles.main}>
        <header className={styles.topbar}>
          <div><span className={styles.sectionEyebrow}>Platform administration</span><h1>{section}</h1><p>{overview?.school?.name || 'Mubuga Technical Secondary School'} · Super Admin workspace</p></div>
          <div className={styles.topbarActions}><div className={styles.feedBadge}><i /> Database connected</div><button type="button" className={styles.refreshButton} onClick={() => loadOverview(true)} disabled={refreshing}><FaRedo className={refreshing ? styles.spin : ''} /> Refresh</button><div className={styles.adminChip}><span>{(user.name || 'S').slice(0, 1).toUpperCase()}</span><div><strong>{user.name || 'Super Admin'}</strong><small>Super Admin</small></div></div></div>
        </header>
        {error && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {error} <button type="button" onClick={() => loadOverview(true)}>Retry</button></div>}
        {loading ? <section className={styles.loadingPanel}><span className={styles.spinner} /><strong>Loading platform overview</strong><p>Collecting school, account, and system activity data.</p></section>
          : section === 'Overview' ? renderOverview()
            : section === 'User directory' ? renderUsers()
              : section === 'School profile' ? renderSchoolProfile()
                : section === 'System activity' ? renderActivity()
                  : renderOperations()}
        <footer className={styles.footer}><span><FaShieldAlt /> Authorized platform administration</span><span>Last dashboard refresh: {formatDate(overview?.system?.generatedAt)}</span></footer>
      </main>
      {logoutDialogOpen && (
        <div
          className={styles.dialogBackdrop}
          onMouseDown={(event) => event.target === event.currentTarget && setLogoutDialogOpen(false)}
        >
          <section
            className={styles.logoutDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="super-admin-logout-title"
            aria-describedby="super-admin-logout-description"
            onKeyDown={(event) => event.key === 'Escape' && setLogoutDialogOpen(false)}
          >
            <h2 id="super-admin-logout-title">Log out of your account?</h2>
            <p id="super-admin-logout-description">Are you sure you want to log out?</p>
            <div className={styles.dialogActions}>
              <button type="button" className={styles.cancelButton} autoFocus onClick={() => setLogoutDialogOpen(false)}>Cancel</button>
              <button type="button" className={styles.logoutButton} onClick={confirmLogout}>Log out</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

const ActivityList = ({ items, expanded = false }) => (
  items.length ? <div className={`${styles.activityList} ${expanded ? styles.activityListExpanded : ''}`}>
    {items.map((item, index) => <article className={styles.activityItem} key={item._id || `${item.action}-${index}`}>
      <span className={styles.activityDot} />
      <div><strong>{item.action || 'System activity'}</strong><p>{item.details || item.actorName}</p><span>{item.actorName || 'System'} · {roleLabels[item.actorRole] || item.actorRole || 'Portal'} · {formatDate(item.createdAt)}</span></div>
    </article>)}
  </div> : <p className={styles.emptyState}>No recent activity has been recorded.</p>
);

export default SuperAdminDashboard;
