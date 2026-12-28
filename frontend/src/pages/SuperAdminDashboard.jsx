import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import NotificationBell from '../components/NotificationBell';
import api from '../services/api';
import ProfilePictureEditor from '../components/ProfilePictureEditor';
import styles from './SuperAdminDashboard.module.css';
import {
  FaBook, FaBuilding, FaCalendarAlt, FaChartBar, FaChevronDown, FaChevronUp, FaClock,
  FaCog, FaDatabase, FaExclamationTriangle, FaFileAlt, FaGraduationCap, FaLayerGroup,
  FaPuzzlePiece, FaRedo, FaSearch, FaShieldAlt, FaTag, FaUserGraduate,
  FaUserTie, FaUsers, FaClipboardCheck, FaServer, FaCheck, FaTimes, FaTrash, FaPowerOff
} from 'react-icons/fa';

const menu = [
  { name: 'Overview', icon: <FaChartBar /> },
  { name: 'User directory', icon: <FaUsers /> },
  { name: 'Staff Management', icon: <FaUserTie /> },
  { name: 'Trade Management', icon: <FaLayerGroup /> },
  { name: 'Competency Management', icon: <FaPuzzlePiece /> },
  { name: 'Profile & Security', icon: <FaCog /> },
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
  const [staff, setStaff] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [staffNotice, setStaffNotice] = useState('');
  const [staffActionId, setStaffActionId] = useState('');
  const [pendingStaffDeletion, setPendingStaffDeletion] = useState(null);
  const [pendingStaffStatusChange, setPendingStaffStatusChange] = useState(null);
  const [staffCreating, setStaffCreating] = useState(false);
  const [staffFormOpen, setStaffFormOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({ name: '', email: '', password: '', role: 'teacher' });
  const [staffRefreshKey, setStaffRefreshKey] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [operations, setOperations] = useState(null);
  const [operationsLoading, setOperationsLoading] = useState(false);
  const [operationsError, setOperationsError] = useState('');
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({ name: '', email: '', currentPassword: '', newPassword: '' });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileNotice, setProfileNotice] = useState('');

  const token = user?.token;
  const role = user?.role;

  useEffect(() => {
    setProfileForm((current) => ({
      ...current,
      name: user?.name || '',
      email: user?.email || '',
      currentPassword: '',
      newPassword: ''
    }));
  }, [user?.name, user?.email]);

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

  useEffect(() => {
    if (section !== 'Staff Management' || !token || role !== 'super_admin') return undefined;
    let active = true;
    setStaffLoading(true);
    setStaffError('');
    api.get('/super-admin/staff')
      .then(({ data }) => { if (active) setStaff(Array.isArray(data.staff) ? data.staff : []); })
      .catch((requestError) => { if (active) setStaffError(requestError.response?.data?.message || 'Unable to load staff accounts.'); })
      .finally(() => { if (active) setStaffLoading(false); });
    return () => { active = false; };
  }, [section, token, role, staffRefreshKey]);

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

  const createStaffAccount = async (event) => {
    event.preventDefault();
    setStaffError('');
    setStaffNotice('');
    setStaffCreating(true);
    try {
      const { data } = await api.post('/super-admin/staff', staffForm);
      setStaff((current) => [data.staff, ...current]);
      setStaffForm({ name: '', email: '', password: '', role: 'teacher' });
      setStaffFormOpen(false);
      setStaffNotice(data.staff.role === 'teacher'
        ? `${data.staff.name}'s teacher account is awaiting Dean of Studies approval.`
        : `${data.staff.name}'s ${roleLabels[data.staff.role]} account is active.`);
    } catch (requestError) {
      setStaffError(requestError.response?.data?.message || 'Unable to create the staff account.');
    } finally {
      setStaffCreating(false);
    }
  };

  const updateStaffAccount = async (member, action) => {
    setStaffError('');
    setStaffNotice('');
    setStaffActionId(member._id);
    try {
      if (action === 'delete') {
        await api.delete(`/super-admin/staff/${member._id}`);
        setStaff((current) => current.filter((item) => item._id !== member._id));
        setStaffNotice(`${member.name}'s staff account was deleted.`);
        setPendingStaffDeletion(null);
        return;
      }
      const endpoint = action === 'approve' || action === 'reject'
        ? `/super-admin/staff/${member._id}/approval`
        : `/super-admin/staff/${member._id}/status`;
      const body = action === 'approve'
        ? { approvalStatus: 'Approved' }
        : action === 'reject'
          ? { approvalStatus: 'Rejected' }
          : { isActive: !member.isActive };
      const { data } = await api.patch(endpoint, body);
      setStaff((current) => current.map((item) => item._id === member._id ? data.staff : item));
      setStaffNotice(`${member.name}'s account ${action === 'approve' ? 'was approved and activated' : action === 'reject' ? 'was rejected' : data.staff.isActive ? 'was activated' : 'was deactivated'}.`);
      if (action === 'toggle') setPendingStaffStatusChange(null);
    } catch (requestError) {
      setStaffError(requestError.response?.data?.message || 'Unable to update this staff account.');
    } finally {
      setStaffActionId('');
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setProfileSaving(true);
    setProfileError('');
    setProfileNotice('');
    try {
      const { data } = await api.patch('/super-admin/profile', profileForm);
      const updatedUser = { ...user, ...data.user, token: data.token || user.token };
      localStorage.setItem('userInfo', JSON.stringify(updatedUser));
      setUser(updatedUser);
      setProfileForm((current) => ({ ...current, currentPassword: '', newPassword: '' }));
      setProfileNotice('Your profile settings were saved.');
    } catch (requestError) {
      setProfileError(requestError.response?.data?.message || 'Unable to save your profile settings.');
    } finally {
      setProfileSaving(false);
    }
  };

  const saveProfilePicture = (profilePic) => {
    const updatedUser = { ...user, profilePic };
    localStorage.setItem('userInfo', JSON.stringify(updatedUser));
    setUser(updatedUser);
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

  const renderStaffManagement = () => {
    const pendingStaffCount = staff.filter((member) => member.approvalStatus === 'Pending').length;
    return (
      <section className={styles.panel}>
        <div className={styles.directoryHeading}>
          <div><span className={styles.sectionEyebrow}>Staff accounts</span><h2>Staff Management</h2><p>Manage staff access and create accounts. The Dean of Studies reviews teacher registrations.</p></div>
          <div className={styles.staffHeaderActions}>
            <button type="button" className={styles.refreshButton} onClick={() => setStaffRefreshKey((current) => current + 1)} disabled={staffLoading}><FaRedo /> Refresh</button>
            <button type="button" className={styles.createStaffButton} onClick={() => setStaffFormOpen(true)}>Create staff</button>
          </div>
        </div>
        <div className={styles.smallBadge}>{pendingStaffCount} pending approval{pendingStaffCount === 1 ? '' : 's'}</div>
        {staffError && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {staffError}</div>}
        {staffNotice && <p className={styles.staffNotice} role="status">{staffNotice}</p>}
        {staffLoading ? <p className={styles.emptyState}>Loading staff accounts…</p> : staff.length ? (
          <div className={styles.tableWrap}><table className={styles.userTable}>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Approval</th><th>Access</th><th>Created</th><th>Actions</th></tr></thead>
            <tbody>{staff.map((member) => <tr key={member._id}>
              <td><strong>{member.name}</strong></td><td>{member.email}</td><td>{roleLabels[member.role] || member.role}</td>
              <td>{member.approvalStatus}</td><td>{member.isActive ? 'Active' : 'Inactive'}</td><td>{formatDate(member.createdAt)}</td>
              <td><div className={styles.staffActions}>
                {member.role === 'teacher' && member.approvalStatus === 'Pending' && <span>Awaiting DOS approval</span>}
                {member.role !== 'teacher' && member.approvalStatus !== 'Approved' && <button type="button" onClick={() => updateStaffAccount(member, 'approve')} disabled={staffActionId === member._id}><FaCheck /> Approve</button>}
                {member.role !== 'teacher' && member.approvalStatus === 'Pending' && <button type="button" onClick={() => updateStaffAccount(member, 'reject')} disabled={staffActionId === member._id}><FaTimes /> Reject</button>}
                {member.approvalStatus === 'Approved' && <button type="button" onClick={() => { setStaffError(''); setPendingStaffStatusChange(member); }} disabled={staffActionId === member._id}><FaPowerOff /> {member.isActive ? 'Deactivate' : 'Activate'}</button>}
                <button type="button" className={styles.staffDeleteButton} onClick={() => { setStaffError(''); setPendingStaffDeletion(member); }} disabled={staffActionId === member._id}><FaTrash /> Delete</button>
              </div></td>
            </tr>)}</tbody>
          </table></div>
        ) : <p className={styles.emptyState}>No staff accounts are registered.</p>}
      </section>
    );
  };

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

  const renderProfileSettings = () => (
    <section className={styles.panel}>
      <div className={styles.directoryHeading}><div><span className={styles.sectionEyebrow}>Account security</span><h2>Profile & Security</h2><p>Update your Super Admin identity, profile photo, email address, and password.</p></div></div>
      <ProfilePictureEditor value={user.profilePic || ''} name={user.name || 'Super Admin'} onSaved={saveProfilePicture} />
      <form className={styles.profileSettingsForm} onSubmit={saveProfile}>
        <label>Display name<input required maxLength="120" value={profileForm.name} onChange={(event) => setProfileForm((current) => ({ ...current, name: event.target.value }))} /></label>
        <label>Email address<input type="email" required maxLength="254" value={profileForm.email} onChange={(event) => setProfileForm((current) => ({ ...current, email: event.target.value }))} /></label>
        <label>Current password<input type="password" autoComplete="current-password" value={profileForm.currentPassword} onChange={(event) => setProfileForm((current) => ({ ...current, currentPassword: event.target.value }))} /><small>Required to change your email or password.</small></label>
        <label>New password<input type="password" autoComplete="new-password" minLength="8" maxLength="72" value={profileForm.newPassword} onChange={(event) => setProfileForm((current) => ({ ...current, newPassword: event.target.value }))} /><small>Leave blank to keep your current password.</small></label>
        {profileError && <p className={styles.competencyEditError} role="alert">{profileError}</p>}
        {profileNotice && <p className={styles.staffNotice} role="status">{profileNotice}</p>}
        <button type="submit" className={styles.tradeSubmitButton} disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save profile'}</button>
      </form>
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
      <div className={styles.healthGrid}><div><FaDatabase /><span>Database</span><strong>Connected</strong></div><div><FaClock /><span>Application uptime</span><strong>{formatDuration(overview?.system?.uptimeSeconds)}</strong></div><div><FaFileAlt /><span>Generated reports</span><strong>{Object.values(operations?.reportCounts || {}).reduce((sum, count) => sum + count, 0)}</strong></div><div><FaClipboardCheck /><span>Audit events</span><strong>{operations?.auditCount ?? 0}</strong></div><div><FaExclamationTriangle /><span>Pending report approvals</span><strong>{operations?.approvalCounts?.Pending || 0}</strong></div></div>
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
          <div className={styles.topbarActions}><div className={styles.feedBadge}><i /> Database connected</div><NotificationBell /><button type="button" className={styles.refreshButton} onClick={() => loadOverview(true)} disabled={refreshing}><FaRedo className={refreshing ? styles.spin : ''} /> Refresh</button><div className={styles.adminChip}><span>{(user.name || 'S').slice(0, 1).toUpperCase()}</span><div><strong>{user.name || 'Super Admin'}</strong><small>Super Admin</small></div></div></div>
        </header>
        {error && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {error} <button type="button" onClick={() => loadOverview(true)}>Retry</button></div>}
        {loading ? <section className={styles.loadingPanel}><span className={styles.spinner} /><strong>Loading platform overview</strong><p>Collecting school, account, and system activity data.</p></section>
          : section === 'Overview' ? renderOverview()
            : section === 'User directory' ? renderUsers()
              : section === 'Staff Management' ? renderStaffManagement()
              : section === 'Trade Management' ? <TradeManagement />
                : section === 'Competency Management' ? <CompetencyManagement />
                : section === 'Profile & Security' ? renderProfileSettings()
              : section === 'School profile' ? renderSchoolProfile()
                : section === 'System activity' ? renderActivity()
                  : renderOperations()}
        <footer className={styles.footer}><span><FaShieldAlt /> Authorized platform administration</span><span>Last dashboard refresh: {formatDate(overview?.system?.generatedAt)}</span></footer>
      </main>
      {pendingStaffStatusChange && <div className={styles.dialogBackdrop} onMouseDown={(event) => event.target === event.currentTarget && staffActionId !== pendingStaffStatusChange._id && setPendingStaffStatusChange(null)}>
        <section className={styles.competencyDeleteDialog} role="dialog" aria-modal="true" aria-labelledby="staff-status-title" aria-describedby="staff-status-description" onKeyDown={(event) => event.key === 'Escape' && staffActionId !== pendingStaffStatusChange._id && setPendingStaffStatusChange(null)}>
          <span className={styles.competencyEditIcon}><FaPowerOff /></span>
          <h2 id="staff-status-title">{pendingStaffStatusChange.isActive ? 'Deactivate' : 'Activate'} staff account?</h2>
          <p id="staff-status-description"><strong>{pendingStaffStatusChange.name}</strong>'s account will {pendingStaffStatusChange.isActive ? 'be deactivated and they will no longer be able to sign in' : 'be activated and they will be able to sign in again'}.</p>
          {staffError && <p className={styles.competencyEditError} role="alert">{staffError}</p>}
          <div className={styles.dialogActions}>
            <button type="button" className={styles.cancelButton} autoFocus onClick={() => { setStaffError(''); setPendingStaffStatusChange(null); }} disabled={staffActionId === pendingStaffStatusChange._id}>Cancel</button>
            <button type="button" className={styles.tradeSubmitButton} onClick={() => updateStaffAccount(pendingStaffStatusChange, 'toggle')} disabled={staffActionId === pendingStaffStatusChange._id}>{staffActionId === pendingStaffStatusChange._id ? 'Saving…' : pendingStaffStatusChange.isActive ? 'Deactivate' : 'Activate'}</button>
          </div>
        </section>
      </div>}
      {pendingStaffDeletion && <div className={styles.dialogBackdrop} onMouseDown={(event) => event.target === event.currentTarget && staffActionId !== pendingStaffDeletion._id && setPendingStaffDeletion(null)}>
        <section className={styles.competencyDeleteDialog} role="dialog" aria-modal="true" aria-labelledby="delete-staff-title" aria-describedby="delete-staff-description" onKeyDown={(event) => event.key === 'Escape' && staffActionId !== pendingStaffDeletion._id && setPendingStaffDeletion(null)}>
          <span className={styles.competencyDeleteIcon}><FaTrash /></span>
          <h2 id="delete-staff-title">Delete staff account?</h2>
          <p id="delete-staff-description"><strong>{pendingStaffDeletion.name}</strong>'s account will be permanently deleted, and they will no longer be able to sign in.</p>
          {staffError && <p className={styles.competencyEditError} role="alert">{staffError}</p>}
          <div className={styles.dialogActions}>
            <button type="button" className={styles.cancelButton} autoFocus onClick={() => { setStaffError(''); setPendingStaffDeletion(null); }} disabled={staffActionId === pendingStaffDeletion._id}>Cancel</button>
            <button type="button" className={styles.competencyConfirmDelete} onClick={() => updateStaffAccount(pendingStaffDeletion, 'delete')} disabled={staffActionId === pendingStaffDeletion._id}>{staffActionId === pendingStaffDeletion._id ? 'Deleting…' : 'Delete staff'}</button>
          </div>
        </section>
      </div>}
      {staffFormOpen && <div className={styles.dialogBackdrop} onMouseDown={(event) => event.target === event.currentTarget && !staffCreating && setStaffFormOpen(false)}>
        <section className={styles.staffDialog} role="dialog" aria-modal="true" aria-labelledby="create-staff-title" onKeyDown={(event) => event.key === 'Escape' && !staffCreating && setStaffFormOpen(false)}>
          <h2 id="create-staff-title">Add Staff</h2>
          <p className={styles.staffDialogIntro}>Teacher accounts require Dean of Studies approval before access is enabled.</p>
          <form className={styles.staffForm} onSubmit={createStaffAccount}>
            <label>Staff role<select value={staffForm.role} onChange={(event) => setStaffForm((current) => ({ ...current, role: event.target.value }))}><option value="teacher">Teacher</option><option value="dean_of_studies">Dean of Studies</option><option value="headmaster">Headmaster</option><option value="dean_of_discipline">Dean of Discipline</option><option value="admission_officer">Admission Officer</option></select></label>
            <label>Full name<input required maxLength="120" value={staffForm.name} onChange={(event) => setStaffForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label>Email address<input type="email" required maxLength="254" value={staffForm.email} onChange={(event) => setStaffForm((current) => ({ ...current, email: event.target.value }))} /></label>
            <label>Initial password<input type="password" required minLength="8" maxLength="72" value={staffForm.password} onChange={(event) => setStaffForm((current) => ({ ...current, password: event.target.value }))} /><small>At least 8 characters.</small></label>
            <div className={styles.dialogActions}><button type="button" className={styles.cancelButton} onClick={() => setStaffFormOpen(false)} disabled={staffCreating}>Cancel</button><button type="submit" className={styles.createStaffSubmit} disabled={staffCreating}>{staffCreating ? 'Adding…' : 'Add Staff'}</button></div>
          </form>
        </section>
      </div>}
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

const emptyTradeForm = () => ({ name: '', department: '', levels: [], academicYears: [], classes: [], modules: [], competencyCategories: [] });

const TradeManagement = () => {
  const [trades, setTrades] = useState([]);
  const [classes, setClasses] = useState([]);
  const [modules, setModules] = useState([]);
  const [competencies, setCompetencies] = useState([]);
  const [form, setForm] = useState({ ...emptyTradeForm(), customDepartment: '' });
  const [levelDraft, setLevelDraft] = useState('');
  const [editingId, setEditingId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [tradeResponse, optionResponse] = await Promise.all([
        api.get('/super-admin/trades'), api.get('/super-admin/trades/options')
      ]);
      setTrades(tradeResponse.data.trades || []);
      setClasses(optionResponse.data.classes || []);
      setModules(optionResponse.data.modules || []);
      setCompetencies(optionResponse.data.competencies || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load trade management.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const setField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setError('');
    setNotice('');
  };
  const toggleAssociation = (key, value) => {
    setForm((current) => ({
      ...current,
      [key]: current[key].includes(value) ? current[key].filter((item) => item !== value) : [...current[key], value]
    }));
    setError('');
    setNotice('');
  };

  const addLevel = () => {
    const level = levelDraft.trim();
    if (!level) return;
    setError('');
    setNotice('');
    if (level.length > 50) {
      setError('A level name can be at most 50 characters.');
      return;
    }
    if (!form.levels.some((item) => item.toLowerCase() === level.toLowerCase())) {
      setField('levels', [...form.levels, level]);
    }
    setLevelDraft('');
  };

  const departmentOptions = [...new Set(trades.map((trade) => trade.department).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const levelOptions = [...new Set([
    ...classes.map((item) => item.name.match(/^L\d+/i)?.[0]).filter(Boolean),
    ...trades.flatMap((trade) => trade.levels || [])
  ])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  if (!levelOptions.length) levelOptions.push('L3', 'L4', 'L5', 'L6');
  const yearOptions = [...new Set([
    ...trades.flatMap((trade) => trade.academicYears || []),
    ...[-1, 0, 1, 2].map((offset) => {
      const firstYear = new Date().getFullYear() + offset;
      return `${firstYear}-${firstYear + 1}`;
    })
  ])].sort((a, b) => a.localeCompare(b));

  const startEdit = (trade) => {
    setEditingId(trade._id);
    setFormOpen(true);
    setHistoryOpen(false);
    setForm({
      name: trade.name,
      department: trade.department,
      customDepartment: '',
      levels: trade.levels || [],
      academicYears: trade.academicYears || [],
      classes: trade.classes || [],
      modules: (trade.modules || []).map((module) => String(module._id || module)),
      competencyCategories: (trade.competencyCategories || []).map((item) => String(item._id || item))
    });
    setLevelDraft('');
    setError('');
    setNotice('');
  };

  const submit = async (event) => {
    event.preventDefault();
    const academicYears = form.academicYears;
    if (!form.name.trim() || (form.department === '__new__' ? !form.customDepartment.trim() : !form.department)
      || !form.levels.length || !academicYears.length || !form.classes.length) {
      setError('Complete the required trade name, department, levels, academic years, and classes.');
      return;
    }
    if (academicYears.some((year) => !/^\d{4}-\d{4}$/.test(year))) {
      setError('Enter academic years in YYYY-YYYY format, separated by commas.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    const payload = {
      ...form,
      department: form.department === '__new__' ? form.customDepartment.trim() : form.department,
      levels: form.levels,
      academicYears
    };
    delete payload.customDepartment;
    try {
      const response = editingId
        ? await api.patch(`/super-admin/trades/${editingId}`, payload)
        : await api.post('/super-admin/trades', payload);
      const trade = response.data.trade;
      setTrades((current) => editingId
        ? current.map((item) => item._id === editingId ? trade : item).sort((a, b) => a.name.localeCompare(b.name))
        : [...current, trade].sort((a, b) => a.name.localeCompare(b.name)));
      setForm({ ...emptyTradeForm(), customDepartment: '' });
      setLevelDraft('');
      setEditingId('');
      setFormOpen(false);
      setHistoryOpen(true);
      setNotice(editingId ? 'Trade updated successfully.' : 'Trade added successfully.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save this trade.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (trade) => {
    setError('');
    setNotice('');
    try {
      const { data } = await api.patch(`/super-admin/trades/${trade._id}/status`, { active: !trade.active });
      setTrades((current) => current.map((item) => item._id === trade._id ? data.trade : item));
      setNotice(`${trade.name} ${data.trade.active ? 'activated' : 'deactivated'}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update trade status.');
    }
  };

  return (
    <section className={styles.panel}>
      <div className={styles.directoryHeading}>
        <div><span className={styles.sectionEyebrow}>Academic structure</span><h2>Trade Management</h2><p>Configure trades, departments, class levels, modules, and academic-year availability.</p></div>
        <button type="button" className={styles.refreshButton} onClick={load} disabled={loading}><FaRedo className={loading ? styles.spin : ''} /> Refresh</button>
      </div>
      {error && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {error}</div>}
      {notice && <p className={styles.tradeNotice} role="status">{notice}</p>}
      {!formOpen ? (
        <div className={styles.tradeFormLaunch}>
          <button type="button" className={styles.tradeLaunchButton} onClick={() => { setForm({ ...emptyTradeForm(), customDepartment: '' }); setLevelDraft(''); setFormOpen(true); setHistoryOpen(false); setError(''); setNotice(''); }}>＋ Add Trade</button>
        </div>
      ) : <form className={styles.tradeForm} onSubmit={submit}>
        <div className={styles.tradeFormHeader}>
          <span className={styles.tradeHeaderIcon}><FaCog /></span>
          <h3>{editingId ? 'Edit Trade Information' : 'New Trade Information'}</h3>
          <button type="button" className={styles.tradeCollapseButton} aria-label="Close trade form" onClick={() => { setLevelDraft(''); setFormOpen(false); setError(''); }}><FaChevronUp /></button>
        </div>
        <div className={styles.tradeFields}>
          <label><span><FaTag /> Trade Name <b>*</b></span><input value={form.name} onChange={(event) => setField('name', event.target.value)} maxLength="120" required placeholder="e.g. Software Development" /></label>
          <label><span><FaBuilding /> Department <b>*</b></span><select value={form.department} onChange={(event) => setField('department', event.target.value)} required><option value="">Select Department</option>{departmentOptions.map((department) => <option key={department} value={department}>{department}</option>)}<option value="__new__">Add new department…</option></select></label>
          {form.department === '__new__' && <label><span><FaBuilding /> New Department <b>*</b></span><input value={form.customDepartment} onChange={(event) => setField('customDepartment', event.target.value)} maxLength="120" required placeholder="Enter department name" /></label>}
          <div className={styles.tradeLevelField}>
            <label htmlFor="trade-level-input"><span><FaLayerGroup /> Levels <b>*</b></span></label>
            <div className={styles.tradeLevelControl}>
              <input
                id="trade-level-input"
                list="trade-level-suggestions"
                value={levelDraft}
                onChange={(event) => setLevelDraft(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addLevel(); } }}
                maxLength="50"
                placeholder="Choose or enter a level"
              />
              <datalist id="trade-level-suggestions">{levelOptions.map((level) => <option key={level} value={level} />)}</datalist>
              <button type="button" onClick={addLevel} disabled={!levelDraft.trim()}>Add level</button>
            </div>
            {form.levels.length > 0 && <div className={styles.tradeLevelSelections} role="list" aria-label="Selected levels">
              {form.levels.map((level) => <span className={styles.tradeLevelChip} role="listitem" key={level}>{level}<button type="button" aria-label={`Remove level ${level}`} onClick={() => setField('levels', form.levels.filter((item) => item !== level))}><FaTimes /></button></span>)}
            </div>}
            <small>Choose a suggestion or enter a new level, then add it.</small>
          </div>
          <label><span><FaCalendarAlt /> Academic Years <b>*</b></span><select value={form.academicYears[0] || ''} onChange={(event) => setField('academicYears', event.target.value ? [event.target.value] : [])} required><option value="">Select Academic Year</option>{yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        </div>
        <div className={styles.tradeAssociations}>
          <fieldset><legend><FaUsers /> Classes <b>*</b></legend>{classes.length ? classes.map((item) => <label key={item._id}><input type="checkbox" checked={form.classes.includes(item.name)} onChange={() => toggleAssociation('classes', item.name)} />{item.name}</label>) : <span>No classes have been created.</span>}</fieldset>
          <fieldset><legend><FaPuzzlePiece /> Modules</legend>{modules.length ? modules.map((item) => <label key={item._id}><input type="checkbox" checked={form.modules.includes(String(item._id))} onChange={() => toggleAssociation('modules', String(item._id))} />{item.name}{item.code ? ` (${item.code})` : ''}</label>) : <span>No modules have been created.</span>}</fieldset>
        <fieldset><legend><FaLayerGroup /> Competency Categories</legend>{competencies.length ? competencies.map((item) => <label key={item._id}><input type="checkbox" checked={form.competencyCategories.includes(String(item._id))} onChange={() => toggleAssociation('competencyCategories', String(item._id))} />{item.name}{item.active ? '' : ' (Inactive)'}</label>) : <span>No competency categories.</span>}</fieldset>
        </div>
        <div className={styles.tradeFormActions}><button type="button" className={styles.tradeCancelButton} onClick={() => { setForm({ ...emptyTradeForm(), customDepartment: '' }); setEditingId(''); setFormOpen(false); setHistoryOpen(true); setError(''); }}>✕ Cancel</button><button type="submit" className={styles.tradeSubmitButton} disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : '＋ Add New Trade'}</button></div>
      </form>}
      {!formOpen && <section className={styles.tradeHistorySection}>
        <button type="button" className={styles.tradeHistoryToggle} aria-expanded={historyOpen} onClick={() => setHistoryOpen((open) => !open)}>
          <span><strong>Trade History</strong><small>{trades.length} configured trade{trades.length === 1 ? '' : 's'}</small></span>{historyOpen ? <FaChevronUp /> : <FaChevronDown />}
        </button>
        {historyOpen && (loading ? <p className={styles.emptyState}>Loading trades…</p> : trades.length ? <div className={styles.tradeList}>{trades.map((trade) => (
        <article className={styles.tradeCard} key={trade._id}>
          <div className={styles.tradeCardHeading}><div><strong>{trade.name}</strong><span>{trade.department} · {(trade.levels || []).join(', ') || 'No levels configured'}</span></div><span className={`${styles.tradeStatus} ${trade.active ? styles.tradeStatusActive : ''}`}>{trade.active ? 'Active' : 'Inactive'}</span></div>
          <p>Classes: {(trade.classes || []).join(', ') || 'None'}<br />Academic years: {(trade.academicYears || []).join(', ') || 'None'}<br />Modules: {(trade.modules || []).map((item) => item.name).join(', ') || 'None'}</p>
          <div className={styles.tradeCardActions}><button type="button" className={styles.textAction} onClick={() => startEdit(trade)}>Edit</button><button type="button" className={styles.textAction} onClick={() => toggleActive(trade)}>{trade.active ? 'Deactivate' : 'Activate'}</button></div>
        </article>
        ))}</div> : <p className={styles.emptyState}>No trades have been added yet.</p>)}
      </section>}
    </section>
  );
};

const CompetencyManagement = () => {
  const [categories, setCategories] = useState([]);
  const [sectors, setSectors] = useState([]);
  const [name, setName] = useState('');
  const [selectedSectors, setSelectedSectors] = useState([]);
  const [editingCategory, setEditingCategory] = useState(null);
  const [editName, setEditName] = useState('');
  const [editSectors, setEditSectors] = useState([]);
  const [editError, setEditError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingDeletion, setPendingDeletion] = useState(null);
  const [pendingStatusChange, setPendingStatusChange] = useState(null);
  const [deletingId, setDeletingId] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/super-admin/competencies');
      setCategories(data.categories || []);
      setSectors(data.sectors || []);
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load competency categories.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setEditError('');
    setNotice('');
    try {
      const response = await api.post('/super-admin/competencies', { name, sectors: selectedSectors });
      const category = {
        ...response.data.category,
        assignedSectorCount: (response.data.category.sectors || []).length
      };
      setCategories((current) => [...current, category].sort((a, b) => a.name.localeCompare(b.name)));
      setName('');
      setSelectedSectors([]);
      setNotice('Competency category added.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save this category.');
    } finally {
      setSaving(false);
    }
  };

  const saveCategoryEdit = async (event) => {
    event.preventDefault();
    if (!editingCategory) return;
    const normalizedName = editName.trim();
    if (!normalizedName) {
      setEditError('Enter a competency category name.');
      return;
    }
    setSaving(true);
    setError('');
    setEditError('');
    try {
      const { data } = await api.patch(`/super-admin/competencies/${editingCategory._id}`, { name: normalizedName, sectors: editSectors });
      setCategories((current) => current.map((item) => item._id === editingCategory._id
        ? { ...item, ...data.category, assignedSectorCount: (data.category.sectors || []).length }
        : item).sort((a, b) => a.name.localeCompare(b.name)));
      setNotice('Competency category updated.');
      setEditingCategory(null);
      setEditName('');
      setEditSectors([]);
    } catch (requestError) {
      setEditError(requestError.response?.data?.message || 'Unable to update this category.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCategory = (category) => setPendingStatusChange(category);

  const confirmStatusChange = async () => {
    const category = pendingStatusChange;
    if (!category) return;
    setDeletingId(`status-${category._id}`);
    setError('');
    try {
      const { data } = await api.patch(`/super-admin/competencies/${category._id}/status`, { active: !category.active });
      setCategories((current) => current.map((item) => item._id === category._id ? { ...item, ...data.category } : item));
      setNotice(`${category.name} ${data.category.active ? 'activated' : 'deactivated'}.`);
      setPendingStatusChange(null);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update category status.');
    } finally {
      setDeletingId('');
    }
  };

  const deleteCategory = (category) => {
    if (category.assignedTradeCount || category.assignedSectorCount || category.assignedModuleCount) {
      const uses = [];
      if (category.assignedTradeCount) uses.push(`${category.assignedTradeCount} trade(s)`);
      if (category.assignedSectorCount) uses.push(`${category.assignedSectorCount} sector(s)`);
      if (category.assignedModuleCount) uses.push(`${category.assignedModuleCount} module assignment(s)`);
      setError(`Cannot delete ${category.name} yet. It is used by ${uses.join(' and ')}. Remove those assignments first.`);
      setNotice('');
      return;
    }
    setError('');
    setPendingDeletion(category);
  };

  const confirmDeleteCategory = async () => {
    const category = pendingDeletion;
    if (!category) return;
    setDeletingId(category._id);
    try {
      await api.delete(`/super-admin/competencies/${category._id}`);
      setCategories((current) => current.filter((item) => item._id !== category._id));
      setNotice(`${category.name} deleted.`);
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to delete this category.');
    } finally {
      setPendingDeletion(null);
      setDeletingId('');
    }
  };

  return (
    <section className={styles.panel}>
      {pendingStatusChange && <div className={styles.dialogBackdrop}>
        <section className={styles.competencyDeleteDialog} role="dialog" aria-modal="true" aria-labelledby="competency-status-title">
          <span className={styles.competencyEditIcon}><FaPuzzlePiece /></span>
          <h2 id="competency-status-title">{pendingStatusChange.active ? 'Deactivate' : 'Activate'} category?</h2>
          <p><strong>{pendingStatusChange.name}</strong> will {pendingStatusChange.active ? 'no longer be available for new module assignments' : 'be available for module assignments in assigned sectors and trades'}.</p>
          <div className={styles.dialogActions}>
            <button type="button" className={styles.cancelButton} onClick={() => setPendingStatusChange(null)} disabled={deletingId === `status-${pendingStatusChange._id}`}>Cancel</button>
            <button type="button" className={styles.tradeSubmitButton} onClick={confirmStatusChange} disabled={deletingId === `status-${pendingStatusChange._id}`}>{deletingId === `status-${pendingStatusChange._id}` ? 'Saving…' : pendingStatusChange.active ? 'Deactivate' : 'Activate'}</button>
          </div>
        </section>
      </div>}
      {editingCategory && <div className={styles.dialogBackdrop}>
        <form className={styles.competencyDeleteDialog} onSubmit={saveCategoryEdit}>
          <span className={styles.competencyEditIcon}><FaPuzzlePiece /></span>
          <h2>Edit competency category</h2>
          <p>Update the category and choose which sectors can use it. Classes in those sectors will see it when a module is assigned.</p>
          <label className={styles.competencyEditField}>Competency category name<input autoFocus value={editName} onChange={(event) => setEditName(event.target.value)} maxLength="100" required /></label>
          <div className={`${styles.tradeAssociations} ${styles.competencySectorList}`}>
            <fieldset><legend>Available sectors</legend>{sectors.length ? sectors.map((sector) => <label key={sector}><input type="checkbox" checked={editSectors.includes(sector)} onChange={() => setEditSectors((current) => current.includes(sector) ? current.filter((item) => item !== sector) : [...current, sector])} />{sector}</label>) : <span>Create a trade with a department first.</span>}</fieldset>
          </div>
          {editError && <p className={styles.competencyEditError} role="alert">{editError}</p>}
          <div className={styles.dialogActions}>
            <button type="button" className={styles.cancelButton} onClick={() => { setEditingCategory(null); setEditName(''); setEditSectors([]); setEditError(''); }} disabled={saving}>Cancel</button>
            <button type="submit" className={styles.tradeSubmitButton} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </form>
      </div>}
      {pendingDeletion && <div className={styles.dialogBackdrop}>
        <section className={styles.competencyDeleteDialog} role="dialog" aria-modal="true" aria-labelledby="competency-delete-title">
          <span className={styles.competencyDeleteIcon}><FaExclamationTriangle /></span>
          <h2 id="competency-delete-title">Delete competency category?</h2>
          <p><strong>{pendingDeletion.name}</strong> will be permanently deleted. You can only delete a category that is not assigned to a sector, trade, or module.</p>
          <div className={styles.dialogActions}>
            <button type="button" className={styles.cancelButton} onClick={() => setPendingDeletion(null)} disabled={deletingId === pendingDeletion._id}>Cancel</button>
            <button type="button" className={styles.competencyConfirmDelete} onClick={confirmDeleteCategory} disabled={deletingId === pendingDeletion._id}>{deletingId === pendingDeletion._id ? 'Deleting…' : 'Delete category'}</button>
          </div>
        </section>
      </div>}
      <div className={styles.directoryHeading}>
        <div><span className={styles.sectionEyebrow}>Academic structure</span><h2>Competency Management</h2><p>Manage competency categories and make them available across selected sectors.</p></div>
        <button type="button" className={styles.refreshButton} onClick={load} disabled={loading}><FaRedo className={loading ? styles.spin : ''} /> Refresh</button>
      </div>
      {error && <div className={styles.errorBanner} role="alert"><FaExclamationTriangle /> {error}</div>}
      {notice && <p className={styles.tradeNotice} role="status">{notice}</p>}
      <form className={styles.tradeForm} onSubmit={submit}>
        <div className={styles.tradeFormHeader}><span className={styles.tradeHeaderIcon}><FaPuzzlePiece /></span><h3>Add Competency Category</h3></div>
        <div className={styles.competencyFormRow}><label>Competency category name *<input value={name} onChange={(event) => setName(event.target.value)} maxLength="100" required placeholder="e.g. Digital Competencies" /></label><button type="submit" className={styles.tradeSubmitButton} disabled={saving}>{saving ? 'Saving...' : 'Add category'}</button></div>
        <div className={`${styles.tradeAssociations} ${styles.competencySectorList}`}>
          <fieldset><legend>Available sectors</legend>{sectors.length ? sectors.map((sector) => <label key={sector}><input type="checkbox" checked={selectedSectors.includes(sector)} onChange={() => setSelectedSectors((current) => current.includes(sector) ? current.filter((item) => item !== sector) : [...current, sector])} />{sector}</label>) : <span>Create a trade with a department first.</span>}</fieldset>
        </div>
        <small className={styles.competencySectorHelp}>Sector options come from the departments configured in Trade Management. Leave all unchecked to keep a category available globally.</small>
      </form>
      <h3 className={styles.subheading}>Competency categories</h3>
      {loading ? <p className={styles.emptyState}>Loading competency categories…</p> : categories.length ? <div className={styles.competencyList}>
        <div className={styles.competencyListHeader}><span>Competency category</span><span>Sector / trade / module use</span><span>Status</span><span>Actions</span></div>
        {categories.map((category) => <article className={styles.competencyRow} key={category._id}>
          <strong>{category.name}</strong><span>{category.sectors?.length ? `Sectors: ${category.sectors.join(', ')}` : category.assignedTradeCount ? 'Assigned to selected trades' : 'Unassigned · global scope'} · {category.assignedModuleCount || 0} module assignment(s)</span><span className={`${styles.tradeStatus} ${category.active ? styles.tradeStatusActive : ''}`}>{category.active ? 'Active' : 'Inactive'}</span>
          <div className={styles.tradeCardActions}><button type="button" className={styles.textAction} onClick={() => { setEditingCategory(category); setEditName(category.name); setEditSectors(category.sectors || []); setEditError(''); setError(''); }}>Edit</button><button type="button" className={styles.textAction} onClick={() => toggleCategory(category)}>{category.active ? 'Deactivate' : 'Activate'}</button><button type="button" className={styles.competencyDelete} onClick={() => deleteCategory(category)} title="Delete this category">Delete</button></div>
        </article>)}
      </div> : <p className={styles.emptyState}>No competency categories are configured.</p>}
    </section>
  );
};

export default SuperAdminDashboard;
