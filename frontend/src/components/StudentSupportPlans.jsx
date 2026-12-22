import React, { useEffect, useMemo, useState } from 'react';
import {
  FaCheckCircle,
  FaChevronRight,
  FaClipboardList,
  FaExclamationTriangle,
  FaFilter,
  FaPlus,
  FaSearch,
  FaSyncAlt,
  FaTimes,
  FaUserClock,
  FaUserGraduate
} from 'react-icons/fa';
import api from '../services/api';
import styles from './StudentSupportPlans.module.css';

const ENDPOINT = '/dean-studies/support-plans';
const STATUSES = ['Open', 'In progress', 'Completed'];
const PRIORITIES = ['Low', 'Medium', 'High'];
const EMPTY_DATA = {
  plans: [],
  total: 0,
  summary: { total: 0, open: 0, inProgress: 0, completed: 0, overdue: 0 }
};

const getInitials = (name = '') => name
  .split(/\s+/)
  .filter(Boolean)
  .map((part) => part[0])
  .join('')
  .slice(0, 2)
  .toUpperCase();

const getDateKey = (date = new Date()) => (
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
);

const getDefaultDueDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + 14);
  return getDateKey(date);
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
};

const getPlanDateKey = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const isOverdue = (plan) => (
  plan.status !== 'Completed'
  && getPlanDateKey(plan.dueDate) < getDateKey()
);

const getSummaryKey = (status) => (
  status === 'Open' ? 'open' : status === 'In progress' ? 'inProgress' : 'completed'
);

const getErrorMessage = (error, fallback) => error.response?.data?.message || fallback;
const matchesStudentFilters = (student, className, search) => {
  const query = search.trim().toLowerCase();
  return (!className || student.class === className)
    && (!query || [student.name, student.studentId, student.class].some((value) => String(value || '').toLowerCase().includes(query)));
};

const StudentSupportPlans = ({ refreshKey = 0, initialStudentId = '', requestId = 0 }) => {
  const [data, setData] = useState(EMPTY_DATA);
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [studentFilterClass, setStudentFilterClass] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [filters, setFilters] = useState({ status: '', className: '', search: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [planScope, setPlanScope] = useState('student');
  const [form, setForm] = useState({
    studentId: '',
    assignedTo: '',
    title: '',
    plan: '',
    priority: 'Medium',
    dueDate: getDefaultDueDate()
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [updatingId, setUpdatingId] = useState('');
  const [rowFeedback, setRowFeedback] = useState({});
  const [reloadKey, setReloadKey] = useState(0);

  const classOptions = useMemo(() => (
    [...new Set(students.map((student) => student.class).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right))
  ), [students]);
  const filteredStudents = useMemo(() => {
    return students.filter((student) => matchesStudentFilters(student, studentFilterClass, studentSearch));
  }, [students, studentFilterClass, studentSearch]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');

    Promise.all([
      api.get(ENDPOINT, { params: filters, signal: controller.signal }),
      api.get('/dean-studies/students', { signal: controller.signal }),
      api.get('/dean-studies/teachers', { signal: controller.signal })
    ])
      .then(([plansResponse, studentsResponse, teachersResponse]) => {
        if (!active) return;
        setData({
          plans: Array.isArray(plansResponse.data.plans) ? plansResponse.data.plans : [],
          total: plansResponse.data.total || 0,
          summary: { ...EMPTY_DATA.summary, ...plansResponse.data.summary }
        });
        setStudents(Array.isArray(studentsResponse.data) ? studentsResponse.data : []);
        setTeachers(Array.isArray(teachersResponse.data) ? teachersResponse.data : []);
      })
      .catch((requestError) => {
        if (active && requestError.code !== 'ERR_CANCELED') {
          setError(getErrorMessage(requestError, 'Unable to load student support plans.'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [filters, refreshKey, reloadKey]);

  useEffect(() => {
    if (!initialStudentId || !requestId) return;
    setPlanScope('student');
    setForm((current) => ({ ...current, studentId: initialStudentId, dueDate: getDefaultDueDate() }));
    setStudentFilterClass('');
    setStudentSearch('');
    setFormOpen(true);
    setFormError('');
    setNotice('');
  }, [initialStudentId, requestId]);

  const openCreateForm = () => {
    setForm({ studentId: '', assignedTo: '', title: '', plan: '', priority: 'Medium', dueDate: getDefaultDueDate() });
    setPlanScope('student');
    setStudentFilterClass('');
    setStudentSearch('');
    setFormOpen(true);
    setFormError('');
    setNotice('');
  };

  const closeCreateForm = () => {
    setFormOpen(false);
    setFormError('');
  };

  const createPlan = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setNotice('');
    try {
      const requestBody = planScope === 'class'
        ? {
          className: studentFilterClass,
          assignedTo: form.assignedTo,
          title: form.title,
          plan: form.plan,
          priority: form.priority,
          dueDate: form.dueDate
        }
        : form;
      const { data: result } = await api.post(ENDPOINT, requestBody);
      setFormOpen(false);
      setForm({ studentId: '', assignedTo: '', title: '', plan: '', priority: 'Medium', dueDate: getDefaultDueDate() });
      setPlanScope('student');
      setNotice(planScope === 'class'
        ? `Support plans created for ${result?.created || filteredStudents.length} students in ${studentFilterClass}. The students and assigned teacher were sent the plans.`
        : 'Support plan created and sent to the student and assigned teacher.');
      setReloadKey((value) => value + 1);
    } catch (requestError) {
      setFormError(getErrorMessage(requestError, 'Unable to create this support plan.'));
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (plan, status) => {
    if (plan.status === status) return;
    setUpdatingId(plan._id);
    setRowFeedback((current) => ({ ...current, [plan._id]: { type: 'saving', message: 'Saving…' } }));
    try {
      const { data: updatedPlan } = await api.patch(`${ENDPOINT}/${plan._id}`, { status });
      setData((current) => {
        const summary = { ...current.summary };
        if (plan.status !== status) {
          const previousKey = getSummaryKey(plan.status);
          const nextKey = getSummaryKey(status);
          summary[previousKey] = Math.max(0, summary[previousKey] - 1);
          summary[nextKey] += 1;
          if (isOverdue(plan) && status === 'Completed') summary.overdue = Math.max(0, summary.overdue - 1);
          if (status !== 'Completed' && isOverdue(updatedPlan)) summary.overdue += 1;
        }
        return {
          ...current,
          plans: current.plans.map((item) => item._id === plan._id ? updatedPlan : item),
          summary
        };
      });
      setRowFeedback((current) => ({ ...current, [plan._id]: { type: 'success', message: 'Saved' } }));
    } catch (requestError) {
      setRowFeedback((current) => ({
        ...current,
        [plan._id]: { type: 'error', message: getErrorMessage(requestError, 'Unable to update this plan.') }
      }));
    } finally {
      setUpdatingId('');
    }
  };

  if (formOpen) {
    return (
      <section className={styles.focusedPanel} aria-labelledby="support-plan-form-title">
        <button type="button" className={styles.backButton} onClick={closeCreateForm} disabled={saving}>
          <FaChevronRight /> Back to support plans
        </button>
        <div className={styles.formHeading}>
          <span><FaClipboardList /></span>
          <div>
            <p>Academic intervention</p>
            <h3 id="support-plan-form-title">Create a student support plan</h3>
            <span>Set a clear action, responsible teacher, priority, and review date.</span>
          </div>
        </div>
        <form className={styles.form} onSubmit={createPlan}>
          <div className={styles.formGrid}>
            <label>Plan for
              <select value={planScope} onChange={(event) => {
                setPlanScope(event.target.value);
                setStudentFilterClass('');
                setStudentSearch('');
                setForm((current) => ({ ...current, studentId: '' }));
              }} disabled={saving}>
                <option value="student">One student</option>
                <option value="class">Entire class</option>
              </select>
            </label>
            <label>{planScope === 'class' ? 'Class' : 'Filter by class'}
              <select value={studentFilterClass} onChange={(event) => {
                const nextClass = event.target.value;
                setStudentFilterClass(nextClass);
                setForm((current) => {
                  const selectedStudent = students.find((student) => student._id === current.studentId);
                  return selectedStudent && !matchesStudentFilters(selectedStudent, nextClass, studentSearch)
                    ? { ...current, studentId: '' }
                    : current;
                });
              }} required={planScope === 'class'} disabled={saving || !classOptions.length}>
                <option value="">{planScope === 'class' ? 'Select a class' : 'All classes'}</option>
                {classOptions.map((className) => <option key={className} value={className}>{className}</option>)}
              </select>
            </label>
            {planScope === 'student' && <>
              <label>Search student
                <input type="search" value={studentSearch} onChange={(event) => {
                  const nextSearch = event.target.value;
                  setStudentSearch(nextSearch);
                  setForm((current) => {
                    const selectedStudent = students.find((student) => student._id === current.studentId);
                    return selectedStudent && !matchesStudentFilters(selectedStudent, studentFilterClass, nextSearch)
                      ? { ...current, studentId: '' }
                      : current;
                  });
                }} placeholder="Search name or student ID" disabled={saving || !students.length} />
              </label>
              <label>Student
                <select autoFocus value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value })} required disabled={saving || !filteredStudents.length}>
                  <option value="">{filteredStudents.length ? 'Select a student' : 'No students match these filters'}</option>
                  {filteredStudents.map((student) => <option key={student._id} value={student._id}>{student.name} · {student.studentId || student.class || 'No ID'}</option>)}
                </select>
              </label>
            </>}
            <label>Assigned teacher
              <select value={form.assignedTo} onChange={(event) => setForm({ ...form, assignedTo: event.target.value })} required disabled={saving || !teachers.length}>
                <option value="">Select a teacher</option>
                {teachers.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.name}</option>)}
              </select>
            </label>
            <label>Priority
              <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} disabled={saving}>
                {PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
              </select>
            </label>
            <label>Review due date
              <input type="date" min={getDateKey()} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} required disabled={saving} />
            </label>
          </div>
          {planScope === 'class' && <p className={styles.planAudienceNote}>{studentFilterClass
            ? `A separate support plan will be created for every student in ${studentFilterClass}. Each student and the assigned teacher will receive it.`
            : 'Choose a class to create an individual support plan for every student in that class.'}</p>}
          <label>Plan title
            <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Mathematics assessment recovery" maxLength="120" required disabled={saving} />
          </label>
          <label>Action plan
            <textarea value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value })} placeholder="Describe the support, expected actions, and how progress will be reviewed." maxLength="4000" rows="5" required disabled={saving} />
          </label>
          {formError && <p className={styles.formError} role="alert"><FaExclamationTriangle /> {formError}</p>}
          <div className={styles.formActions}>
            <button type="submit" className={styles.primaryButton} disabled={saving || !students.length || !teachers.length || (planScope === 'class' && !studentFilterClass)}>
              {saving ? <FaSyncAlt className={styles.spinning} /> : <FaPlus />}
              {saving ? 'Creating plan…' : 'Create support plan'}
            </button>
            <button type="button" className={styles.secondaryButton} onClick={closeCreateForm} disabled={saving}><FaTimes /> Cancel</button>
          </div>
        </form>
      </section>
    );
  }

  const summaryCards = [
    { label: 'Active plans', value: data.summary.open + data.summary.inProgress, detail: 'Open or in progress', icon: <FaClipboardList />, tone: 'blue' },
    { label: 'Overdue', value: data.summary.overdue, detail: 'Past the review date', icon: <FaExclamationTriangle />, tone: 'orange' },
    { label: 'Completed', value: data.summary.completed, detail: 'Successfully closed', icon: <FaCheckCircle />, tone: 'green' },
    { label: 'Total plans', value: data.summary.total, detail: 'All recorded support plans', icon: <FaUserGraduate />, tone: 'purple' }
  ];

  return (
    <div className={styles.workspace}>
      <div className={styles.hero}>
        <div>
          <p>Academic intervention workspace</p>
          <h3>Every learner gets a clear next step.</h3>
          <span>Coordinate targeted support with teachers and track it through completion.</span>
        </div>
        <button type="button" className={styles.primaryButton} onClick={openCreateForm} disabled={!students.length || !teachers.length}><FaPlus /> New support plan</button>
      </div>

      {notice && <p className={styles.notice} role="status"><FaCheckCircle /> {notice}</p>}
      {error && <p className={styles.error} role="alert"><FaExclamationTriangle /> {error}<button type="button" onClick={() => setReloadKey((value) => value + 1)}>Try again</button></p>}

      <div className={styles.summaryGrid}>
        {summaryCards.map((card) => (
          <article className={`${styles.summaryCard} ${styles[`tone${card.tone}`]}`} key={card.label}>
            <span>{card.icon}</span>
            <div><p>{card.label}</p><strong>{card.value}</strong><small>{card.detail}</small></div>
          </article>
        ))}
      </div>

      <section className={styles.panel} aria-labelledby="support-plan-list-title">
        <div className={styles.panelHeader}>
          <div><p>Plan register</p><h4 id="support-plan-list-title">Student support plans</h4></div>
          <span>{data.total} {data.total === 1 ? 'plan' : 'plans'}</span>
        </div>
        <div className={styles.filters}>
          <label className={styles.search}><FaSearch /><input aria-label="Search support plans" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Search student, title, or action" /></label>
          <label><FaFilter /><select aria-label="Filter by status" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All statuses</option>{STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
          <label><FaUserGraduate /><select aria-label="Filter by class" value={filters.className} onChange={(event) => setFilters({ ...filters, className: event.target.value })}><option value="">All classes</option>{classOptions.map((className) => <option key={className} value={className}>{className}</option>)}</select></label>
          {(filters.status || filters.className || filters.search) && <button type="button" className={styles.clearButton} onClick={() => setFilters({ status: '', className: '', search: '' })}><FaTimes /> Clear</button>}
        </div>

        {loading ? (
          <div className={styles.loading} role="status" aria-label="Loading support plans"><FaSyncAlt className={styles.spinning} /> Loading live support plans…</div>
        ) : data.plans.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className={styles.srOnly}>Academic support plans and their current status</caption>
              <thead><tr><th scope="col">Student</th><th scope="col">Support plan</th><th scope="col">Assigned teacher</th><th scope="col">Priority</th><th scope="col">Review due</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {data.plans.map((plan) => {
                  const overdue = isOverdue(plan);
                  const feedback = rowFeedback[plan._id];
                  return (
                    <tr key={plan._id} className={overdue ? styles.overdueRow : ''}>
                      <td><div className={styles.studentCell}><span>{getInitials(plan.student?.name)}</span><div><strong>{plan.student?.name || 'Unknown student'}</strong><small>{plan.student?.studentId || 'No ID'} · {plan.student?.class || 'No class'}</small></div></div></td>
                      <td><strong className={styles.planTitle}>{plan.title}</strong><p className={styles.planText}>{plan.plan}</p></td>
                      <td><strong>{plan.assignedTo?.name || 'Unassigned'}</strong><small>{plan.assignedTo?.email || 'No email'}</small></td>
                      <td><span className={`${styles.priority} ${styles[`priority${plan.priority}`]}`}>{plan.priority}</span></td>
                      <td><strong>{formatDate(plan.dueDate)}</strong>{overdue && <small className={styles.overdueLabel}>Overdue</small>}{plan.status === 'Completed' && <small>Closed {formatDate(plan.resolvedAt)}</small>}</td>
                      <td>
                        <select aria-label={`Status for ${plan.student?.name || 'student'}`} className={`${styles.statusSelect} ${styles[`status${plan.status.replace(' ', '')}`]}`} value={plan.status} disabled={updatingId === plan._id} onChange={(event) => updateStatus(plan, event.target.value)}>
                          {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                        </select>
                        {feedback && <span className={`${styles.rowFeedback} ${styles[`feedback${feedback.type}`]}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.type === 'success' && <FaCheckCircle />}{feedback.type === 'error' && <FaExclamationTriangle />}{feedback.type === 'saving' && <FaSyncAlt className={styles.spinning} />}{feedback.message}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.empty}><FaClipboardList /><h4>No support plans found</h4><p>{filters.status || filters.className || filters.search ? 'Try clearing the filters to see more plans.' : 'Create a plan to coordinate academic support with a teacher.'}</p>{!(filters.status || filters.className || filters.search) && <button type="button" className={styles.secondaryButton} onClick={openCreateForm}><FaPlus /> Create the first plan</button>}</div>
        )}
      </section>
      <p className={styles.footnote}><FaUserClock /> Due dates use your local school date. Completed plans remain in the register for follow-up.</p>
    </div>
  );
};

export default StudentSupportPlans;
