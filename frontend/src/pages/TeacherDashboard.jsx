import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import Sidebar from '../components/Sidebar';
import ProfilePictureEditor from '../components/ProfilePictureEditor';
import TeacherAssignments from '../components/TeacherAssignments';
import TeacherOnlineAssessments from '../components/online-assessments/TeacherOnlineAssessments';
import TeacherRegistrationCodes from '../components/TeacherRegistrationCodes';
import ReportCommentGenerator from '../components/ReportCommentGenerator';
import PortalMessages from '../components/PortalMessages';
import api from '../services/api';
import { useSchoolBranding } from '../services/schoolBranding';
import styles from './TeacherDashboard.module.css';
import {
  FaArrowRight, FaBell, FaBookOpen, FaBolt, FaCalendarAlt, FaCalendarCheck,
  FaChartLine, FaCheck, FaCheckCircle, FaChevronRight, FaChalkboardTeacher, FaClipboardList,
  FaClock, FaCog, FaCopy, FaDownload, FaEnvelope, FaFilter, FaKey, FaMagic, FaPlus, FaPrint, FaQrcode, FaRedo, FaSave, FaTimesCircle,
  FaUser, FaUserGraduate, FaUserCheck, FaUsers
} from 'react-icons/fa';
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis
} from 'recharts';
const today = () => {
  const date = new Date();
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};

const getErrorMessage = (error, fallback) => (
  error.response?.data?.message || fallback
);

const ASSESSMENT_CATEGORIES = [
  { value: 'Formative Assessment', purpose: "Measures students' learning progress through regular classroom activities, exercises and tests." },
  { value: 'Integrated Assessment', purpose: 'Evaluates students’ ability to combine and apply different skills and knowledge.' },
  { value: 'Comprehensive Assessment', purpose: 'Evaluates overall understanding of the module at the end of a learning period.' },
  { value: 'Re-assessment', purpose: 'Gives eligible students another assessment opportunity when required.' }
];
const ASSESSMENT_TERMS = ['Term 1', 'Term 2', 'Term 3'];
const ASSESSMENT_NUMBERS = Array.from({ length: 10 }, (_, index) => `Assessment ${index + 1}`);
const ATTENDANCE_STATUSES = ['Present', 'Absent', 'Late'];
const PERFORMANCE_TERMS = ['Term 1', 'Term 2', 'Term 3'];
const REPORT_COMMENT_LABELS = {
  strengths: 'Strengths',
  improvements: 'Areas for improvement',
  practicalWork: 'Practical work',
  conduct: 'Conduct',
  classTeacherRemarks: 'Class-teacher remarks'
};
const PERFORMANCE_COLORS = ['#2563eb', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4'];
const PERFORMANCE_SORTS = [
  { value: 'recent', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'highest', label: 'Highest score' },
  { value: 'lowest', label: 'Lowest score' }
];
const getStudentId = (value) => String(value?._id || value || '');
const getMarkPercentage = (mark) => Number(mark.totalMarks) > 0 ? (Number(mark.marks) / Number(mark.totalMarks)) * 100 : 0;
const ASSESSMENT_FIELD_IDS = {
  module: 'new-assessment-module',
  className: 'new-assessment-class',
  assessmentCategory: 'new-assessment-category',
  maximumMarks: 'new-assessment-marks',
  assessmentNumber: 'new-assessment-number',
  term: 'new-assessment-term',
  description: 'new-assessment-description'
};
const isNumericInput = (value) => (
  (typeof value === 'number' || typeof value === 'string')
  && (typeof value === 'number' || value.trim() !== '')
  && Number.isFinite(Number(value))
);

const hasAtMostTwoDecimalPlaces = (value) => {
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    && Math.abs(numericValue * 100 - Math.round(numericValue * 100)) < 0.000001;
};

const isValidDateOnly = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const getCurrentAcademicYear = () => {
  const now = new Date();
  const startYear = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${startYear}-${startYear + 1}`;
};

const getCurrentReportTerm = () => {
  const month = new Date().getUTCMonth() + 1;
  return month >= 8 || month === 12 ? 'Term 1' : month <= 4 ? 'Term 2' : 'Term 3';
};

const isValidAcademicYear = (value) => (
  typeof value === 'string'
  && /^\d{4}-\d{4}$/.test(value)
  && Number(value.slice(5)) === Number(value.slice(0, 4)) + 1
);

const getAssessmentScoreError = (score, maximumMarks) => {
  if (score === undefined || score === null || (typeof score === 'string' && score.trim() === '')) {
    return 'Enter a score.';
  }
  if (!isNumericInput(score)) return 'Enter a valid numeric score.';
  if (!hasAtMostTwoDecimalPlaces(score)) return 'Use no more than two decimal places.';
  if (!isNumericInput(maximumMarks) || Number(maximumMarks) <= 0) return 'Maximum marks must be greater than zero.';
  if (Number(score) < 0) return 'Score cannot be negative.';
  if (Number(score) > Number(maximumMarks)) return `Score cannot exceed ${maximumMarks}.`;
  return '';
};

const isValidAssessmentScore = (score, maximumMarks) => (
  getAssessmentScoreError(score, maximumMarks) === ''
);

const scoresMatch = (left, right) => (
  right !== undefined && Number(left) === Number(right)
);

const validateAssessmentForm = (form, moduleAssignments) => {
  const errors = {};
  const module = typeof form.module === 'string' ? form.module.trim() : '';
  const className = typeof form.className === 'string' ? form.className.trim() : '';
  const assessmentNumber = typeof form.assessmentNumber === 'string' ? form.assessmentNumber.trim() : '';
  const description = typeof form.description === 'string' ? form.description.trim() : '';

  if (!module) errors.module = 'Select a module.';
  else if (module.length > 80) errors.module = 'Module must be 80 characters or fewer.';
  else if (!moduleAssignments.some((assignment) => assignment.name === module)) errors.module = 'Select a module assigned to you.';

  if (!className) errors.className = 'Select a class.';
  else if (className.length > 50) errors.className = 'Class must be 50 characters or fewer.';
  else if (!moduleAssignments.some((assignment) => assignment.name === module && assignment.className === className)) {
    errors.className = 'Select a class assigned to this module.';
  }

  if (!ASSESSMENT_CATEGORIES.some(({ value }) => value === form.assessmentCategory)) errors.assessmentCategory = 'Select an assessment category.';
  if (!ASSESSMENT_TERMS.includes(form.term)) errors.term = 'Select Term 1, Term 2, or Term 3.';

  if (!isNumericInput(form.maximumMarks)) errors.maximumMarks = 'Enter a valid maximum mark.';
  else if (Number(form.maximumMarks) <= 0) errors.maximumMarks = 'Maximum marks must be greater than zero.';
  else if (!hasAtMostTwoDecimalPlaces(form.maximumMarks)) errors.maximumMarks = 'Use no more than two decimal places.';

  if (!assessmentNumber) errors.assessmentNumber = 'Select an assessment number.';
  else if (!ASSESSMENT_NUMBERS.includes(assessmentNumber)) errors.assessmentNumber = 'Select an assessment number from 1 to 10.';

  if (!description) errors.description = 'Enter an assessment description.';
  else if (description.length > 5000) errors.description = 'Description must be 5,000 characters or fewer.';

  return errors;
};

const downloadCsv = (filename, rows) => {
  const escapeCsvValue = (value) => {
    let text = String(value ?? '');
    if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = rows.map((row) => row.map(escapeCsvValue).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

const FieldError = ({ id, message }) => (
  message ? <span id={id} className={styles.fieldError} role="alert">{message}</span> : null
);

const TeacherDashboard = () => {
  const navigate = useNavigate();
  const branding = useSchoolBranding();
  const [user, setUser] = useState(null);
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [moduleAssignments, setModuleAssignments] = useState([]);
  const [marks, setMarks] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [selectedClass, setSelectedClass] = useState('all');
  const [attendanceDate, setAttendanceDate] = useState(today);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceDateError, setAttendanceDateError] = useState('');
  const [attendanceRecordsError, setAttendanceRecordsError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingAttendance, setIsSavingAttendance] = useState(false);
  const [isSavingMark, setIsSavingMark] = useState(false);
  const [activeSection, setActiveSection] = useState('Dashboard');
  const [performanceView, setPerformanceView] = useState('term');
  const [performanceTerm, setPerformanceTerm] = useState('All terms');
  const [performanceSubject, setPerformanceSubject] = useState('All subjects');
  const [performanceChartType, setPerformanceChartType] = useState('line');
  const [performanceSearch, setPerformanceSearch] = useState('');
  const [performanceSort, setPerformanceSort] = useState('recent');
  const [performanceChartSelection, setPerformanceChartSelection] = useState('');
  const [performanceResultCount, setPerformanceResultCount] = useState(5);
  const [isPerformanceReportOpen, setIsPerformanceReportOpen] = useState(false);
  const [isCommentGeneratorOpen, setIsCommentGeneratorOpen] = useState(false);
  const [performanceComments, setPerformanceComments] = useState(null);
  const [isPerformanceReportUpdating, setIsPerformanceReportUpdating] = useState(false);
  const performanceReportRef = useRef(null);
  const performanceReportTriggerRef = useRef(null);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [isCreatingAssessment, setIsCreatingAssessment] = useState(false);
  const [activeAssessment, setActiveAssessment] = useState(null);
  const [isEditingAssessment, setIsEditingAssessment] = useState(false);
  const [assessments, setAssessments] = useState([]);
  const [assessmentHistoryError, setAssessmentHistoryError] = useState('');
  const [assessmentSaveState, setAssessmentSaveState] = useState('idle');
  const [isAssessmentModalOpen, setIsAssessmentModalOpen] = useState(false);
  const [assessmentPendingDeletion, setAssessmentPendingDeletion] = useState(null);
  const assessmentMarksRef = useRef(null);
  const latestAssessmentScoresRef = useRef({});
  const savedAssessmentScoresRef = useRef({});
  const assessmentModalRef = useRef(null);
  const assessmentModalTriggerRef = useRef(null);
  const [attendanceQr, setAttendanceQr] = useState(null);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrSecondsRemaining, setQrSecondsRemaining] = useState(0);
  const [qrCopyState, setQrCopyState] = useState('idle');
  const attendanceQrModalRef = useRef(null);
  const attendanceQrTriggerRef = useRef(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [profileForm, setProfileForm] = useState({ name: '', email: '', currentPassword: '', newPassword: '' });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileNotice, setProfileNotice] = useState('');
  const [assessmentForm, setAssessmentForm] = useState({
    className: '',
    subject: '',
    term: 'Term 1',
    testName: '',
    totalMarks: '100'
  });
  const [newAssessmentForm, setNewAssessmentForm] = useState({
    module: '',
    className: '',
    assessmentType: 'CAT',
    assessmentCategory: '',
    maximumMarks: '100',
    assessmentNumber: '',
    term: 'Term 1',
    description: ''
  });
  const [assessmentFieldErrors, setAssessmentFieldErrors] = useState({});
  const [assessmentScores, setAssessmentScores] = useState({});
  const [savedAssessmentScores, setSavedAssessmentScores] = useState({});
  const [touchedAssessmentScores, setTouchedAssessmentScores] = useState({});
  const [scoreSaveStates, setScoreSaveStates] = useState({});
  const [activeAssessmentId, setActiveAssessmentId] = useState('');
  const [activeAssessmentStudents, setActiveAssessmentStudents] = useState([]);
  const [markAdjustmentDrafts, setMarkAdjustmentDrafts] = useState({});
  const [markAdjustmentErrors, setMarkAdjustmentErrors] = useState({});
  const [markAdjustmentSavingId, setMarkAdjustmentSavingId] = useState('');
  const [editingMarkStudentId, setEditingMarkStudentId] = useState('');
  const [conductClassName, setConductClassName] = useState('');
  const [conductTerm, setConductTerm] = useState('Term 1');
  const [conductAcademicYear, setConductAcademicYear] = useState(getCurrentAcademicYear);
  const [conductMaximumMarks, setConductMaximumMarks] = useState('100');
  const [conductStudents, setConductStudents] = useState([]);
  const [conductDrafts, setConductDrafts] = useState({});
  const [conductAdjustmentDrafts, setConductAdjustmentDrafts] = useState({});
  const [conductErrors, setConductErrors] = useState({});
  const [conductLoaded, setConductLoaded] = useState(false);
  const [conductLoading, setConductLoading] = useState(false);
  const [conductBusyKey, setConductBusyKey] = useState('');
  const [dashboardStats, setDashboardStats] = useState({
    totalStudents: 0,
    attendanceToday: { present: 0, total: 0, percentage: 0 },
    classAverage: 0
  });

  useEffect(() => {
    if (user) setProfileForm((current) => ({
      ...current,
      name: user.name || '',
      email: user.email || ''
    }));
  }, [user]);

  const assessmentStudents = useMemo(
    () => activeAssessmentId ? activeAssessmentStudents : [],
    [activeAssessmentId, activeAssessmentStudents]
  );
  const assessmentMarkByStudent = useMemo(
    () => new Map((activeAssessment?.marks || []).map((mark) => [String(mark.student?._id || mark.student), mark])),
    [activeAssessment]
  );
  const assignedConductClasses = useMemo(
    () => [...new Set(moduleAssignments.map((assignment) => assignment.className).filter(Boolean))].sort(),
    [moduleAssignments]
  );
  const currentConductYear = Number(conductAcademicYear.slice(0, 4));
  const conductYearOptions = Number.isFinite(currentConductYear)
    ? [currentConductYear - 1, currentConductYear, currentConductYear + 1].map((year) => `${year}-${year + 1}`)
    : [conductAcademicYear];
  const newAssessmentModules = useMemo(
    () => [...new Set(moduleAssignments.map((assignment) => assignment.name))].sort(),
    [moduleAssignments]
  );
  const newAssessmentClasses = useMemo(
    () => [...new Set(moduleAssignments
      .filter((assignment) => assignment.name === newAssessmentForm.module)
      .map((assignment) => assignment.className))].sort(),
    [moduleAssignments, newAssessmentForm.module]
  );

  const updateAssessmentField = (field, value) => {
    setNewAssessmentForm((current) => ({ ...current, [field]: value }));
    setAssessmentFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const validateAssessmentField = (field) => {
    const errors = validateAssessmentForm(newAssessmentForm, moduleAssignments);
    setAssessmentFieldErrors((current) => ({ ...current, [field]: errors[field] }));
  };

  const enteredAssessmentScores = useMemo(
    () => assessmentStudents.filter((student) => (
      assessmentScores[student._id] !== undefined && assessmentScores[student._id] !== ''
    )).length,
    [assessmentScores, assessmentStudents]
  );
  const allAssessmentScoresEntered = useMemo(
    () => assessmentStudents.length > 0 && assessmentStudents.every((student) => (
      isValidAssessmentScore(assessmentScores[student._id], assessmentForm.totalMarks)
    )),
    [assessmentForm.totalMarks, assessmentScores, assessmentStudents]
  );
  const dirtyValidAssessmentScores = useMemo(
    () => assessmentStudents.filter((student) => {
      const score = assessmentScores[student._id];
      return isValidAssessmentScore(score, assessmentForm.totalMarks)
        && !scoresMatch(score, savedAssessmentScores[student._id]);
    }),
    [assessmentForm.totalMarks, assessmentScores, assessmentStudents, savedAssessmentScores]
  );
  const savedAssessmentScoreCount = useMemo(
    () => assessmentStudents.filter((student) => (
      isValidAssessmentScore(assessmentScores[student._id], assessmentForm.totalMarks)
      && scoresMatch(assessmentScores[student._id], savedAssessmentScores[student._id])
    )).length,
    [assessmentForm.totalMarks, assessmentScores, assessmentStudents, savedAssessmentScores]
  );
  const assessmentDetailItems = activeAssessment ? [
    { label: 'Module', value: activeAssessment.module },
    { label: 'Class', value: activeAssessment.className },
    { label: 'Assessment category', value: activeAssessment.assessmentCategory || 'Formative Assessment' },
    { label: 'Mark grouping', value: activeAssessment.assessmentType },
    { label: 'Assessment number', value: activeAssessment.assessmentNumber },
    { label: 'Maximum marks', value: activeAssessment.maximumMarks },
    { label: 'Term', value: activeAssessment.term },
    { label: 'Students', value: activeAssessment.assignedStudents?.length || assessmentStudents.length },
    { label: 'Created', value: activeAssessment.createdAt ? new Date(activeAssessment.createdAt).toLocaleDateString() : 'Just now' }
  ] : [];

  const selectedStudent = students.find((student) => student._id === selectedStudentId) || null;
  const filteredStudents = useMemo(() => {
    const query = performanceSearch.trim().toLocaleLowerCase();
    if (!query) return students;
    return students.filter((student) => (
      student.name?.toLocaleLowerCase().includes(query)
      || student.studentId?.toLocaleLowerCase().includes(query)
      || student.class?.toLocaleLowerCase().includes(query)
    ));
  }, [performanceSearch, students]);
  const validPerformanceMarks = useMemo(
    () => marks.filter((mark) => Number(mark.totalMarks) > 0 && Number.isFinite(Number(mark.marks))),
    [marks]
  );
  const availablePerformanceSubjects = useMemo(() => (
    [...new Set(['All subjects', ...validPerformanceMarks.map((mark) => mark.subject).filter(Boolean)])]
      .sort((left, right) => left === 'All subjects' ? -1 : right === 'All subjects' ? 1 : left.localeCompare(right))
  ), [validPerformanceMarks]);
  const studentMarks = useMemo(
    () => validPerformanceMarks.filter((mark) => (
      getStudentId(mark.student) === selectedStudentId
      && (performanceTerm === 'All terms' || mark.term === performanceTerm)
      && (performanceSubject === 'All subjects' || mark.subject === performanceSubject)
    )),
    [validPerformanceMarks, performanceSubject, performanceTerm, selectedStudentId]
  );
  const performanceSummary = useMemo(() => {
    if (!studentMarks.length) {
      return { average: null, highest: null, lowest: null, assessments: 0, subjects: 0, latestAverage: null, previousAverage: null, trend: 0 };
    }
    const sortedMarks = [...studentMarks].sort((left, right) => (
      new Date(left.createdAt || 0) - new Date(right.createdAt || 0)
    ));
    const percentages = sortedMarks.map(getMarkPercentage);
    const midpoint = Math.ceil(percentages.length / 2);
    const previousAverage = percentages.slice(0, midpoint).reduce((sum, value) => sum + value, 0) / midpoint;
    const latestAverage = percentages.slice(midpoint).reduce((sum, value) => sum + value, 0) / (percentages.length - midpoint);
    return {
      average: percentages.reduce((sum, value) => sum + value, 0) / percentages.length,
      highest: Math.max(...percentages),
      lowest: Math.min(...percentages),
      assessments: studentMarks.length,
      subjects: new Set(studentMarks.map((mark) => mark.subject)).size,
      latestAverage: percentages.length > 1 ? latestAverage : null,
      previousAverage: percentages.length > 1 ? previousAverage : null,
      trend: percentages.length > 1 ? latestAverage - previousAverage : 0
    };
  }, [studentMarks]);
  const studentAverage = performanceSummary.average;
  const chartData = useMemo(() => {
    const groups = new Map();
    studentMarks.forEach((mark) => {
      const label = performanceView === 'term' ? mark.term : mark.subject;
      const current = groups.get(label) || { total: 0, count: 0, highest: 0 };
      const percentage = getMarkPercentage(mark);
      current.total += percentage;
      current.count += 1;
      current.highest = Math.max(current.highest, percentage);
      groups.set(label, current);
    });
    const data = [...groups.entries()].map(([name, value]) => ({
      name,
      Average: Math.round((value.total / value.count) * 10) / 10,
      Highest: Math.round(value.highest * 10) / 10,
      Target: 60
    }));
    return performanceView === 'term'
      ? data.sort((left, right) => PERFORMANCE_TERMS.indexOf(left.name) - PERFORMANCE_TERMS.indexOf(right.name))
      : data.sort((left, right) => right.Average - left.Average);
  }, [performanceView, studentMarks]);
  const sortedStudentMarks = useMemo(() => {
    const marksByDate = [...studentMarks].sort((left, right) => (
      new Date(right.createdAt || 0) - new Date(left.createdAt || 0)
    ));
    if (performanceSort === 'highest') return [...marksByDate].sort((left, right) => getMarkPercentage(right) - getMarkPercentage(left));
    if (performanceSort === 'lowest') return [...marksByDate].sort((left, right) => getMarkPercentage(left) - getMarkPercentage(right));
    return performanceSort === 'oldest' ? [...marksByDate].reverse() : marksByDate;
  }, [performanceSort, studentMarks]);
  const visibleStudentMarks = sortedStudentMarks.slice(0, performanceResultCount);
  const selectedChartGroup = chartData.find((group) => group.name === performanceChartSelection) || null;
  const selectedChartMarks = useMemo(() => {
    if (!performanceChartSelection) return [];
    return sortedStudentMarks.filter((mark) => (
      (performanceView === 'term' ? mark.term : mark.subject) === performanceChartSelection
    ));
  }, [performanceChartSelection, performanceView, sortedStudentMarks]);

  useEffect(() => {
    setPerformanceChartSelection('');
    setPerformanceResultCount(5);
  }, [selectedStudentId, performanceTerm, performanceSubject, performanceView]);

  useEffect(() => {
    if (activeSection !== 'Manage Marks' || !isPerformanceReportOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = performanceReportTriggerRef.current;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => performanceReportRef.current?.focus());
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isPerformanceReportUpdating) {
        setIsPerformanceReportOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusableElements = performanceReportRef.current?.querySelectorAll(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusableElements?.length) return;
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && (document.activeElement === firstElement || document.activeElement === performanceReportRef.current)) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [activeSection, isPerformanceReportOpen, isPerformanceReportUpdating]);

  const selectPerformanceStudent = (studentId) => {
    setSelectedStudentId(studentId);
    setPerformanceComments(null);
    if (performanceSearch.trim()) setPerformanceSearch('');
  };

  const clearPerformanceFilters = () => {
    setPerformanceTerm('All terms');
    setPerformanceSubject('All subjects');
    setPerformanceChartSelection('');
  };

  const exportPerformanceResults = () => {
    if (!selectedStudent || !sortedStudentMarks.length) return;
    const studentLabel = selectedStudent.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'student';
    downloadCsv(`${studentLabel}-performance-results.csv`, [
      ['Student ID', 'Student', 'Class', 'Assessment', 'Subject', 'Term', 'Score', 'Maximum marks', 'Percentage', 'Recorded date'],
      ...sortedStudentMarks.map((mark) => [
        selectedStudent.studentId || '',
        selectedStudent.name,
        selectedStudent.class || '',
        mark.testName || 'Assessment',
        mark.subject || '',
        mark.term || '',
        Number(mark.marks),
        Number(mark.totalMarks),
        getMarkPercentage(mark).toFixed(1),
        mark.createdAt ? new Date(mark.createdAt).toLocaleDateString() : ''
      ])
    ]);
    setNotice(`${sortedStudentMarks.length} performance result(s) exported for ${selectedStudent.name}.`);
  };

  const openPerformanceReport = () => {
    if (!selectedStudent) return;
    setError('');
    setNotice('');
    setIsPerformanceReportOpen(true);
  };

  const openCommentGenerator = () => {
    if (!selectedStudent) return;
    setError('');
    setNotice('');
    setIsPerformanceReportOpen(false);
    setIsCommentGeneratorOpen(true);
  };

  const printPerformanceReport = () => {
    setIsPerformanceReportUpdating(true);
    requestAnimationFrame(() => {
      window.print();
      setIsPerformanceReportUpdating(false);
    });
  };

  const menuItems = [
    { name: 'Dashboard', icon: <FaChalkboardTeacher />, section: 'dashboard' },
    { name: 'Take Attendance', icon: <FaCalendarCheck />, section: 'attendance' },
    { name: 'Manage Marks', icon: <FaChartLine />, section: 'performance' },
    { name: 'Assessments', icon: <FaClipboardList />, section: 'marks' },
    { name: 'Online Assessments', icon: <FaMagic />, section: 'online-assessments' },
    { name: 'Conduct', icon: <FaUserCheck />, section: 'conduct' },
    { name: 'Assignments', icon: <FaBookOpen />, section: 'assignments' },
    { name: 'My Classes', icon: <FaUsers />, section: 'classes' },
    { name: 'Registration Codes', icon: <FaKey />, section: 'registration-codes' },
    { name: 'Messages', icon: <FaEnvelope />, section: 'messages' },
    { name: 'Student Records', icon: <FaUser />, section: 'records' },
    { name: 'Settings', icon: <FaCog />, section: 'settings' }
  ].map((item) => ({ ...item, active: item.name === activeSection }));

  useEffect(() => {
    let active = true;
    let storedUser;
    try {
      storedUser = JSON.parse(localStorage.getItem('userInfo') || 'null');
    } catch {
      localStorage.removeItem('userInfo');
    }

    if (!storedUser?.token || storedUser.role !== 'teacher') {
      navigate('/', { replace: true });
      return () => { active = false; };
    }
    setUser(storedUser);

    Promise.all([
      api.get('/teacher/dashboard', { params: { date: today() } }),
      api.get('/teacher/modules')
    ])
      .then(([dashboardResponse, modulesResponse]) => {
        if (!active) return;
        const dashboard = dashboardResponse.data || {};
        const studentRows = Array.isArray(dashboard.students) ? dashboard.students : [];
        const assignments = Array.isArray(modulesResponse.data) ? modulesResponse.data : [];
        const initialAssignment = assignments[0];
        setStudents(studentRows);
        setClasses(Array.isArray(dashboard.classes) ? dashboard.classes : []);
        setModuleAssignments(assignments);
        setMarks(Array.isArray(dashboard.marks) ? dashboard.marks : []);
        setSelectedStudentId(studentRows[0]?._id || '');
        setAssessmentForm((current) => ({
          ...current,
          className: current.className || initialAssignment?.className || '',
          subject: current.subject || initialAssignment?.name || ''
        }));
        setNewAssessmentForm((current) => ({
          ...current,
          module: current.module || initialAssignment?.name || '',
          className: current.className || initialAssignment?.className || ''
        }));
        setDashboardStats({
          totalStudents: dashboard.totalStudents || 0,
          attendanceToday: dashboard.attendanceToday || { present: 0, total: 0, percentage: 0 },
          classAverage: dashboard.classAverage || 0
        });
      })
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError, 'Unable to load teacher dashboard.'));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    api.get('/teacher/assessments')
      .then(({ data }) => {
        if (!active) return;
        setAssessments(Array.isArray(data) ? data : []);
        setAssessmentHistoryError('');
      })
      .catch((historyError) => {
        if (active) {
          setAssessmentHistoryError(getErrorMessage(historyError, 'Unable to load previous assessments.'));
        }
      });

    return () => { active = false; };
  }, [navigate]);

  useEffect(() => {
    if (!activeAssessment) return undefined;
    const frame = requestAnimationFrame(() => {
      assessmentMarksRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeAssessment]);

  useEffect(() => {
    if (!isAssessmentModalOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const trigger = assessmentModalTriggerRef.current;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => assessmentModalRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      trigger?.focus();
    };
  }, [isAssessmentModalOpen]);

  useEffect(() => {
    if (!isAssessmentModalOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isCreatingAssessment) setIsAssessmentModalOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isAssessmentModalOpen, isCreatingAssessment]);

  useEffect(() => {
    if (!isQrModalOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const trigger = attendanceQrTriggerRef.current;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => attendanceQrModalRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      trigger?.focus();
    };
  }, [isQrModalOpen]);

  useEffect(() => {
    if (!isQrModalOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isGeneratingQr) {
        setIsQrModalOpen(false);
        setAttendanceQr(null);
        setQrSecondsRemaining(0);
        setQrCopyState('idle');
      }
      if (event.key !== 'Tab') return;
      const focusableElements = attendanceQrModalRef.current?.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), [tabindex="0"]'
      );
      if (!focusableElements?.length) return;
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isQrModalOpen, isGeneratingQr]);

  useEffect(() => {
    if (!attendanceQr || !isQrModalOpen) return undefined;
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil(
        (new Date(attendanceQr.expiresAt).getTime() - Date.now()) / 1000
      ));
      setQrSecondsRemaining(remaining);
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [attendanceQr, isQrModalOpen]);

  useEffect(() => {
    if (!user) return undefined;
    if (!isValidDateOnly(attendanceDate)) {
      setAttendanceLoading(false);
      return undefined;
    }
    let active = true;
    setAttendanceLoading(true);
    setError('');
    api.get('/teacher/attendance', {
      params: {
        date: attendanceDate,
        ...(selectedClass !== 'all' ? { class: selectedClass } : {})
      }
    })
      .then(({ data }) => {
        if (active) setAttendance(data.map((student) => ({
          ...student,
          status: student.attendance.status,
          remarks: student.attendance.remarks
        })));
      })
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError, 'Unable to load attendance.'));
      })
      .finally(() => {
        if (active) setAttendanceLoading(false);
      });
    return () => { active = false; };
  }, [user, attendanceDate, selectedClass]);

  const selectSection = (sectionName) => {
    setActiveSection(sectionName);
    setError('');
    setNotice('');
  };

  const openAssessmentModal = () => {
    setError('');
    setNotice('');
    setAssessmentFieldErrors({});
    setIsAssessmentModalOpen(true);
  };

  const closeAssessmentModal = () => {
    if (isCreatingAssessment) return;
    setIsAssessmentModalOpen(false);
    setError('');
    setAssessmentFieldErrors({});
  };

  const handleLogout = () => {
    setLogoutDialogOpen(true);
  };

  const confirmLogout = () => {
    localStorage.removeItem('userInfo');
    navigate('/');
  };

  const saveProfilePicture = (profilePic) => {
    const updatedUser = { ...user, profilePic };
    localStorage.setItem('userInfo', JSON.stringify(updatedUser));
    setUser(updatedUser);
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setProfileError('');
    setProfileNotice('');
    if (profileForm.currentPassword || profileForm.newPassword) {
      if (!profileForm.currentPassword || !profileForm.newPassword) {
        setProfileError('Enter both your current and new password to change your password.');
        return;
      }
    }
    setProfileSaving(true);
    try {
      const body = { name: profileForm.name, email: profileForm.email };
      if (profileForm.currentPassword || profileForm.newPassword) {
        body.currentPassword = profileForm.currentPassword;
        body.newPassword = profileForm.newPassword;
      }
      const { data: updatedProfile } = await api.patch('/teacher/profile', body);
      const updatedUser = { ...user, ...updatedProfile };
      localStorage.setItem('userInfo', JSON.stringify(updatedUser));
      setUser(updatedUser);
      setProfileForm((current) => ({ ...current, currentPassword: '', newPassword: '' }));
      setProfileNotice('Account details saved.');
    } catch (requestError) {
      setProfileError(requestError.response?.data?.message || 'Unable to save account details.');
    } finally {
      setProfileSaving(false);
    }
  };

  const updateAttendance = (studentId, field, value) => {
    setAttendance((current) => current.map((record) => (
      record._id === studentId ? { ...record, [field]: value } : record
    )));
    setAttendanceRecordsError('');
  };

  const openAttendanceQrModal = async () => {
    if (isGeneratingQr) return;
    setError('');
    setNotice('');
    setQrCopyState('idle');
    if (!isQrModalOpen) {
      setAttendanceQr(null);
      setQrSecondsRemaining(0);
    }

    if (!isValidDateOnly(attendanceDate)) {
      setAttendanceDateError('Enter a valid attendance date.');
      document.getElementById('attendance-date')?.focus();
      return;
    }
    if (attendanceDate !== today()) {
      setAttendanceDateError('QR check-in is only available for today.');
      document.getElementById('attendance-date')?.focus();
      return;
    }
    if (selectedClass === 'all') {
      setAttendanceRecordsError('Select one class before creating a QR check-in code.');
      document.getElementById('attendance-class')?.focus();
      return;
    }

    setAttendanceDateError('');
    setAttendanceRecordsError('');
    setIsGeneratingQr(true);
    try {
      const { data } = await api.post('/teacher/attendance/qr', {
        className: selectedClass,
        date: attendanceDate
      });
      setAttendanceQr(data);
      setIsQrModalOpen(true);
    } catch (qrError) {
      const serverFields = qrError.response?.data?.fields;
      if (serverFields?.date) setAttendanceDateError(serverFields.date);
      setError(getErrorMessage(qrError, 'Unable to create the attendance QR code.'));
    } finally {
      setIsGeneratingQr(false);
    }
  };

  const closeAttendanceQrModal = () => {
    if (isGeneratingQr) return;
    setIsQrModalOpen(false);
    setAttendanceQr(null);
    setQrSecondsRemaining(0);
    setQrCopyState('idle');
  };

  const handleCopyAttendanceQr = async () => {
    if (!attendanceQr?.token || qrCopyState === 'copying') return;
    setQrCopyState('copying');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(attendanceQr.token);
      setQrCopyState('copied');
      window.setTimeout(() => setQrCopyState('idle'), 2000);
    } catch {
      setQrCopyState('error');
      document.getElementById('attendance-qr-token')?.focus();
      document.getElementById('attendance-qr-token')?.select();
    }
  };

  const handleSaveAttendance = async () => {
    if (isQrModalOpen || isSavingAttendance) return;
    setError('');
    setNotice('');
    setAttendanceDateError(isValidDateOnly(attendanceDate) ? '' : 'Enter a valid attendance date.');
    const invalidRecord = attendance.find((record) => (
      !ATTENDANCE_STATUSES.includes(record.status)
      || typeof record.remarks !== 'string'
      || record.remarks.length > 250
    ));
    setAttendanceRecordsError(invalidRecord ? `Check the status and remarks for ${invalidRecord.name}.` : '');
    if (!isValidDateOnly(attendanceDate) || invalidRecord) {
      document.getElementById(invalidRecord ? `status-${invalidRecord._id}` : 'attendance-date')?.focus();
      return;
    }
    if (!attendance.length) {
      setAttendanceRecordsError('There are no student records to save.');
      return;
    }

    setIsSavingAttendance(true);
    try {
      const { data } = await api.post('/teacher/attendance', {
        date: attendanceDate,
        records: attendance.map(({ _id, status, remarks }) => ({
          studentId: _id,
          status,
          remarks
        }))
      });
      if (attendanceDate === today()) {
        setDashboardStats((current) => ({ ...current, attendanceToday: data.attendanceToday }));
      }
      setAttendanceDateError('');
      setAttendanceRecordsError('');
      setNotice(data.message || 'Attendance saved successfully.');
    } catch (saveError) {
      const serverFields = saveError.response?.data?.fields;
      if (serverFields?.date) setAttendanceDateError(serverFields.date);
      if (serverFields?.records) setAttendanceRecordsError(serverFields.records);
      setError(getErrorMessage(saveError, 'Unable to save attendance.'));
    } finally {
      setIsSavingAttendance(false);
    }
  };

  const handleResetAttendance = async () => {
    setError('');
    if (!isValidDateOnly(attendanceDate)) {
      setAttendanceDateError('Enter a valid attendance date.');
      document.getElementById('attendance-date')?.focus();
      return;
    }
    setAttendanceDateError('');
    setAttendanceRecordsError('');
    try {
      const { data } = await api.get('/teacher/attendance', {
        params: {
          date: attendanceDate,
          ...(selectedClass !== 'all' ? { class: selectedClass } : {})
        }
      });
      setAttendance(data.map((student) => ({
        ...student,
        status: student.attendance.status,
        remarks: student.attendance.remarks
      })));
      setNotice('Attendance changes were reset.');
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Unable to reset attendance.'));
    }
  };

  const handleCreateAssessment = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    const fieldErrors = validateAssessmentForm(newAssessmentForm, moduleAssignments);
    setAssessmentFieldErrors(fieldErrors);
    const firstInvalidField = Object.keys(fieldErrors).find((field) => fieldErrors[field]);
    if (firstInvalidField) {
      setError('Please correct the highlighted assessment fields.');
      document.getElementById(ASSESSMENT_FIELD_IDS[firstInvalidField])?.focus();
      return;
    }

    setIsCreatingAssessment(true);
    try {
      const payload = {
        ...newAssessmentForm,
        module: newAssessmentForm.module.trim(),
        className: newAssessmentForm.className.trim(),
        assessmentNumber: newAssessmentForm.assessmentNumber.trim(),
        description: newAssessmentForm.description.trim(),
        maximumMarks: Number(newAssessmentForm.maximumMarks)
      };
      const { data } = await api.post('/teacher/assessments', payload);
      const createdAssessment = {
        ...data.assessment,
        students: data.students,
        marks: [],
        savedCount: 0
      };
      setActiveAssessment(createdAssessment);
      setIsEditingAssessment(false);
      setActiveAssessmentId(createdAssessment._id);
      setActiveAssessmentStudents(data.students);
      setAssessments((current) => [createdAssessment, ...current.filter((assessment) => assessment._id !== createdAssessment._id)]);
      setAssessmentForm({
        className: payload.className,
        subject: payload.module,
        term: payload.term,
        testName: `${payload.assessmentType} ${payload.assessmentNumber}`,
        totalMarks: payload.maximumMarks
      });
      setAssessmentScores({});
      setSavedAssessmentScores({});
      setTouchedAssessmentScores({});
      setAssessmentFieldErrors({});
      setScoreSaveStates({});
      setMarkAdjustmentDrafts({});
      setMarkAdjustmentErrors({});
      setEditingMarkStudentId('');
      latestAssessmentScoresRef.current = {};
      savedAssessmentScoresRef.current = {};
      setAssessmentSaveState('idle');
      setNewAssessmentForm({
        module: payload.module,
        className: payload.className,
        assessmentType: 'CAT',
        assessmentCategory: '',
        maximumMarks: '100',
        assessmentNumber: '',
        term: 'Term 1',
        description: ''
      });
      setIsAssessmentModalOpen(false);
      setNotice(`${data.message || 'Assessment created successfully.'} ${data.students.length} student(s) are ready for marks.`);
    } catch (createError) {
      const serverFields = createError.response?.data?.fields;
      if (serverFields && typeof serverFields === 'object') setAssessmentFieldErrors(serverFields);
      setError(getErrorMessage(createError, 'Unable to create this assessment.'));
    } finally {
      setIsCreatingAssessment(false);
    }
  };

  const handleOpenAssessment = useCallback((assessment) => {
    if (isSavingMark || markAdjustmentSavingId || dirtyValidAssessmentScores.length) return;

    const studentsForAssessment = assessment.students || [];
    const markByStudent = new Map((assessment.marks || []).map((mark) => [
      String(mark.student?._id || mark.student),
      mark
    ]));
    const nextScores = {};
    const nextSaveStates = {};
    studentsForAssessment.forEach((student) => {
      const mark = markByStudent.get(String(student._id));
      const score = mark ? Number(mark.originalMarks ?? mark.marks) : undefined;
      if (score !== undefined && score !== null) {
        nextScores[student._id] = score;
        nextSaveStates[student._id] = 'saved';
      }
    });

    setError('');
    setNotice(`Editing ${assessment.assessmentType} ${assessment.assessmentNumber}. Changes save automatically.`);
    setActiveAssessment(assessment);
    setIsEditingAssessment(true);
    setActiveAssessmentId(assessment._id);
    setActiveAssessmentStudents(studentsForAssessment);
    setAssessmentForm({
      className: assessment.className,
      subject: assessment.module,
      term: assessment.term,
      testName: `${assessment.assessmentType} ${assessment.assessmentNumber}`,
      totalMarks: assessment.maximumMarks
    });
    setAssessmentScores(nextScores);
    setSavedAssessmentScores({ ...nextScores });
    setScoreSaveStates(nextSaveStates);
    setTouchedAssessmentScores({});
    setMarkAdjustmentDrafts({});
    setMarkAdjustmentErrors({});
    setEditingMarkStudentId('');
    latestAssessmentScoresRef.current = { ...nextScores };
    savedAssessmentScoresRef.current = { ...nextScores };
    setAssessmentSaveState(Object.keys(nextScores).length ? 'saved' : 'idle');
  }, [dirtyValidAssessmentScores.length, isSavingMark, markAdjustmentSavingId]);

  const handleDeleteAssessment = async (assessment) => {
    setAssessmentPendingDeletion(assessment);
  };

  const confirmDeleteAssessment = async () => {
    const assessment = assessmentPendingDeletion;
    if (!assessment) return;
    setMarkAdjustmentSavingId(`assessment-${assessment._id}`);
    setError('');
    try {
      const { data } = await api.delete(`/teacher/assessments/${assessment._id}`);
      setAssessments((current) => current.filter((item) => String(item._id) !== String(assessment._id)));
      if (String(activeAssessmentId) === String(assessment._id)) {
        setActiveAssessment(null);
        setActiveAssessmentId('');
        setActiveAssessmentStudents([]);
        setAssessmentScores({});
        setSavedAssessmentScores({});
        latestAssessmentScoresRef.current = {};
        savedAssessmentScoresRef.current = {};
      }
      setNotice(data.message || 'Assessment deleted successfully.');
      setAssessmentPendingDeletion(null);
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Unable to delete this assessment.'));
    } finally {
      setMarkAdjustmentSavingId('');
    }
  };

  const updateAssessmentMark = useCallback((updatedMark) => {
    const studentId = String(updatedMark.student?._id || updatedMark.student);
    const student = students.find((item) => String(item._id) === studentId)
      || assessmentStudents.find((item) => String(item._id) === studentId);
    const nextMark = { ...updatedMark, student };
    const currentObtained = Math.round((Number(nextMark.originalMarks ?? nextMark.marks) + Number(nextMark.adjustmentTotal || 0)) * 100) / 100;
    setAssessmentScores((current) => ({ ...current, [studentId]: currentObtained }));
    setSavedAssessmentScores((current) => ({ ...current, [studentId]: currentObtained }));
    latestAssessmentScoresRef.current = { ...latestAssessmentScoresRef.current, [studentId]: currentObtained };
    savedAssessmentScoresRef.current = { ...savedAssessmentScoresRef.current, [studentId]: currentObtained };
    setMarks((current) => [
      nextMark,
      ...current.filter((mark) => !(
        String(mark.assessment) === String(activeAssessmentId)
        && String(mark.student?._id || mark.student) === studentId
      ))
    ]);
    const applyUpdatedMark = (assessment) => {
      if (String(assessment._id) !== String(activeAssessmentId)) return assessment;
      const marksByStudent = new Map((assessment.marks || []).map((mark) => [
        String(mark.student?._id || mark.student),
        mark
      ]));
      marksByStudent.set(studentId, nextMark);
      const nextMarks = [...marksByStudent.values()];
      return { ...assessment, marks: nextMarks, savedCount: nextMarks.length };
    };
    setAssessments((current) => current.map(applyUpdatedMark));
    setActiveAssessment((current) => current && String(current._id) === String(activeAssessmentId)
      ? applyUpdatedMark(current)
      : current);
  }, [activeAssessmentId, assessmentStudents, students]);

  const handleApplyMarkAdjustment = async (student) => {
    const studentId = String(student._id);
    const mark = assessmentMarkByStudent.get(studentId);
    const draft = markAdjustmentDrafts[studentId] || { newMarks: '', reason: '' };
    const newMarks = Number(draft.newMarks);
    const reason = typeof draft.reason === 'string' ? draft.reason.trim() : '';
    const previousObtained = mark
      ? Math.round((Number(mark.originalMarks ?? mark.marks) + Number(mark.adjustmentTotal || 0)) * 100) / 100
      : null;
    const delta = mark && Number.isFinite(newMarks) ? Math.round((newMarks - previousObtained) * 100) / 100 : 0;
    const errors = {};
    if (!mark) errors.delta = 'Save the original mark before editing it.';
    else if (!isNumericInput(draft.newMarks) || !hasAtMostTwoDecimalPlaces(draft.newMarks)) {
      errors.delta = 'Enter a valid corrected mark.';
    } else if (newMarks === previousObtained) {
      errors.delta = 'Enter a mark that is different from the current mark.';
    } else if (newMarks < 0 || newMarks > Number(activeAssessment.maximumMarks)) {
      errors.delta = `Mark must be between 0 and ${activeAssessment.maximumMarks}.`;
    }
    if (!reason) errors.reason = 'Enter a reason for this correction.';
    else if (reason.length > 500) errors.reason = 'Use at most 500 characters.';
    setMarkAdjustmentErrors((current) => ({ ...current, [studentId]: errors }));
    if (Object.keys(errors).length) {
      document.getElementById(errors.delta ? `assessment-score-${studentId}` : `mark-reason-${studentId}`)?.focus();
      return;
    }

    setMarkAdjustmentSavingId(studentId);
    setError('');
    try {
      const { data } = await api.post('/teacher/marks/adjustments', {
        assessmentId: activeAssessmentId,
        studentId,
        delta,
        reason
      });
      updateAssessmentMark(data.mark);
      setMarkAdjustmentDrafts((current) => ({
        ...current,
        [studentId]: { newMarks: '', reason: '' }
      }));
      setMarkAdjustmentErrors((current) => ({ ...current, [studentId]: {} }));
      setEditingMarkStudentId('');
      setNotice(`${student.name}'s mark was updated to ${data.mark.finalMarks} / ${activeAssessment.maximumMarks}.`);
    } catch (adjustmentError) {
      const serverFields = adjustmentError.response?.data?.fields;
      setMarkAdjustmentErrors((current) => ({
        ...current,
        [studentId]: serverFields && typeof serverFields === 'object' ? serverFields : { delta: getErrorMessage(adjustmentError, 'Unable to save this adjustment.') }
      }));
    } finally {
      setMarkAdjustmentSavingId('');
    }
  };

  const handleDeleteAssessmentMark = async (student) => {
    const mark = assessmentMarkByStudent.get(String(student._id));
    if (!mark?._id || !window.confirm(`Delete ${student.name}'s saved mark for this assessment?`)) return;
    setMarkAdjustmentSavingId(String(student._id));
    setError('');
    try {
      await api.delete(`/teacher/marks/${mark._id}`);
      const removeMark = (assessment) => String(assessment?._id) === String(activeAssessmentId)
        ? { ...assessment, marks: (assessment.marks || []).filter((item) => String(item._id) !== String(mark._id)), savedCount: Math.max(0, Number(assessment.savedCount || 0) - 1) }
        : assessment;
      setAssessments((current) => current.map(removeMark));
      setActiveAssessment((current) => removeMark(current));
      setAssessmentScores((current) => ({ ...current, [student._id]: '' }));
      latestAssessmentScoresRef.current = { ...latestAssessmentScoresRef.current, [student._id]: '' };
      delete savedAssessmentScoresRef.current[student._id];
      setScoreSaveStates((current) => ({ ...current, [student._id]: 'idle' }));
      setNotice(`${student.name}'s mark was deleted.`);
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Unable to delete this mark.'));
    } finally {
      setMarkAdjustmentSavingId('');
    }
  };

  const saveAssessmentRecords = useCallback(async (records, { notify = false } = {}) => {
    if (!activeAssessmentId || !records.length) return;
    const editsSaved = records.some((record) => assessmentMarkByStudent.has(String(record.studentId)));

    setError('');
    setIsSavingMark(true);
    setAssessmentSaveState('saving');
    setScoreSaveStates((current) => {
      const next = { ...current };
      records.forEach((record) => { next[record.studentId] = 'saving'; });
      return next;
    });

    try {
      let data;
      let lastSaveError;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const response = await api.post('/teacher/marks/bulk', {
            assessmentId: activeAssessmentId,
            term: activeAssessment.term,
            records
          });
          data = response.data;
          break;
        } catch (saveAttemptError) {
          lastSaveError = saveAttemptError;
          const status = saveAttemptError.response?.status;
          const canRetry = !status || status === 408 || status === 429 || status >= 500;
          if (!canRetry || attempt === 2) throw saveAttemptError;
          await new Promise((resolve) => window.setTimeout(resolve, (attempt + 1) * 500));
        }
      }
      if (!data) throw lastSaveError;
      const responseMarks = Array.isArray(data.marks) ? data.marks : [];
      const savedMarks = responseMarks.map((mark) => ({
        ...mark,
        student: students.find((student) => String(student._id) === String(mark.student))
          || assessmentStudents.find((student) => String(student._id) === String(mark.student))
      }));
      const savedStudentIds = new Set(savedMarks.map((mark) => String(mark.student?._id || mark.student)));
      setMarks((current) => [
        ...savedMarks,
        ...current.filter((mark) => !(
          String(mark.assessment) === String(activeAssessmentId)
          && savedStudentIds.has(String(mark.student?._id || mark.student))
        ))
      ]);
      setDashboardStats((current) => ({ ...current, classAverage: data.classAverage }));
      const applySavedMarks = (assessment) => {
        if (String(assessment._id) !== String(activeAssessmentId)) return assessment;
        const markByStudent = new Map((assessment.marks || []).map((mark) => [
          String(mark.student?._id || mark.student),
          mark
        ]));
        responseMarks.forEach((mark) => {
          markByStudent.set(String(mark.student?._id || mark.student), savedMarks.find((savedMark) => (
            String(savedMark.student?._id || savedMark.student) === String(mark.student?._id || mark.student)
          )) || mark);
        });
        const nextMarks = [...markByStudent.values()];
        return { ...assessment, marks: nextMarks, savedCount: nextMarks.length };
      };
      setAssessments((current) => current.map(applySavedMarks));
      setActiveAssessment((current) => current && String(current._id) === String(activeAssessmentId)
        ? applySavedMarks(current)
        : current);

      records.forEach((record) => {
        savedAssessmentScoresRef.current[record.studentId] = record.marks;
      });
      setEditingMarkStudentId('');
      setSavedAssessmentScores({ ...savedAssessmentScoresRef.current });

      const latestScores = latestAssessmentScoresRef.current;
      setScoreSaveStates((current) => {
        const next = { ...current };
        records.forEach((record) => {
          const latestScore = latestScores[record.studentId];
          if (latestScore === undefined || latestScore === '') {
            next[record.studentId] = 'idle';
          } else if (!isValidAssessmentScore(latestScore, activeAssessment.maximumMarks)) {
            next[record.studentId] = 'invalid';
          } else {
            next[record.studentId] = scoresMatch(latestScore, record.marks) ? 'saved' : 'idle';
          }
        });
        return next;
      });

      const hasUnsavedScores = assessmentStudents.some((student) => {
        const score = latestScores[student._id];
        return isValidAssessmentScore(score, activeAssessment.maximumMarks)
          && !scoresMatch(score, savedAssessmentScoresRef.current[student._id]);
      });
      setAssessmentSaveState(hasUnsavedScores ? 'idle' : 'saved');
      if (editsSaved) setNotice('Marks edited successfully.');
      else if (notify) setNotice(data.message || 'Assessment marks saved successfully.');
    } catch (saveError) {
      setScoreSaveStates((current) => {
        const next = { ...current };
        records.forEach((record) => { next[record.studentId] = 'error'; });
        return next;
      });
      setAssessmentSaveState('error');
      setError(getErrorMessage(saveError, 'Unable to save these assessment marks.'));
    } finally {
      setIsSavingMark(false);
    }
  }, [activeAssessment, activeAssessmentId, assessmentMarkByStudent, assessmentStudents, students]);

  const handleSaveAssessment = useCallback(async (event) => {
    event?.preventDefault();
    setError('');

    if (!activeAssessmentId || !activeAssessment) {
      setError('Create a new assessment before entering student marks.');
      return;
    }
    if (!allAssessmentScoresEntered) {
      const firstInvalidStudent = assessmentStudents.find((student) => (
        !isValidAssessmentScore(assessmentScores[student._id], assessmentForm.totalMarks)
      ));
      if (firstInvalidStudent) {
        setTouchedAssessmentScores((current) => ({ ...current, [firstInvalidStudent._id]: true }));
        document.getElementById(`assessment-score-${firstInvalidStudent._id}`)?.focus();
      }
      setError('Enter a valid score for every student in the selected class.');
      return;
    }

    const unsavedStudents = assessmentStudents.filter((student) => (
      !scoresMatch(assessmentScores[student._id], savedAssessmentScores[student._id])
    ));
    if (!unsavedStudents.length) {
      setNotice('All marks are already saved.');
      return;
    }
    await saveAssessmentRecords(unsavedStudents.map((student) => ({
      studentId: student._id,
      marks: Number(assessmentScores[student._id])
    })), { notify: Boolean(event) });
  }, [activeAssessment, activeAssessmentId, allAssessmentScoresEntered, assessmentForm.totalMarks, assessmentScores, assessmentStudents, saveAssessmentRecords, savedAssessmentScores]);

  useEffect(() => {
    if (!activeAssessmentId || isSavingMark || assessmentSaveState === 'error' || !dirtyValidAssessmentScores.length) return undefined;

    const records = dirtyValidAssessmentScores.map((student) => ({
      studentId: student._id,
      marks: Number(assessmentScores[student._id])
    }));
    const timer = setTimeout(() => {
      saveAssessmentRecords(records);
    }, 5000);

    return () => clearTimeout(timer);
  }, [activeAssessmentId, assessmentSaveState, assessmentScores, dirtyValidAssessmentScores, isSavingMark, saveAssessmentRecords]);

  useEffect(() => {
    if (activeSection === 'Conduct' && !conductClassName && assignedConductClasses.length) {
      setConductClassName(assignedConductClasses[0]);
    }
  }, [activeSection, assignedConductClasses, conductClassName]);

  const resetConductRoster = () => {
    setConductStudents([]);
    setConductDrafts({});
    setConductAdjustmentDrafts({});
    setConductErrors({});
    setConductLoaded(false);
    setError('');
    setNotice('');
  };

  const loadConductStudents = async () => {
    const className = conductClassName || assignedConductClasses[0] || '';
    const maximumMarks = Number(conductMaximumMarks);
    if (!className) {
      setError('Choose a class assigned to you.');
      document.getElementById('conduct-class')?.focus();
      return;
    }
    if (!isValidAcademicYear(conductAcademicYear)) {
      setError('Enter consecutive academic years in YYYY-YYYY format.');
      document.getElementById('conduct-year')?.focus();
      return;
    }
    if (!isNumericInput(conductMaximumMarks) || !hasAtMostTwoDecimalPlaces(conductMaximumMarks) || maximumMarks <= 0) {
      setError('Enter maximum conduct marks greater than zero.');
      document.getElementById('conduct-maximum')?.focus();
      return;
    }
    setConductLoading(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.get('/teacher/conduct', {
        params: { className, term: conductTerm, academicYear: conductAcademicYear }
      });
      const roster = Array.isArray(data.students) ? data.students : [];
      const drafts = {};
      roster.forEach((student) => {
        drafts[student._id] = {
          marks: student.conduct?.originalMarks ?? '',
          reason: '',
          conductRemark: student.conduct?.conductRemark || '',
          teacherRemarks: student.conduct?.teacherRemarks || ''
        };
      });
      const existingMaximum = roster.find((student) => student.conduct)?.conduct?.maximumMarks;
      if (existingMaximum !== undefined) setConductMaximumMarks(String(existingMaximum));
      setConductClassName(className);
      setConductStudents(roster);
      setConductDrafts(drafts);
      setConductAdjustmentDrafts({});
      setConductErrors({});
      setConductLoaded(true);
      setNotice(`${roster.length} student(s) loaded. Original conduct records are locked after saving.`);
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Unable to load conduct records.'));
    } finally {
      setConductLoading(false);
    }
  };

  const updateConductDraft = (studentId, field, value) => {
    setConductDrafts((current) => ({
      ...current,
      [studentId]: { ...(current[studentId] || {}), [field]: value }
    }));
    const record = conductStudents.find((student) => String(student._id) === String(studentId))?.conduct;
    const recordId = record ? String(record._id) : '';
    setConductErrors((current) => {
      if (!current[studentId]?.[field] && !current[recordId]?.[field]) return current;
      const next = { ...current };
      if (next[studentId]?.[field]) {
        next[studentId] = { ...next[studentId] };
        delete next[studentId][field];
      }
      if (next[recordId]?.[field]) {
        next[recordId] = { ...next[recordId] };
        delete next[recordId][field];
      }
      return next;
    });
  };

  const updateConductRecord = (record) => {
    const studentId = String(record.student?._id || record.student);
    setConductStudents((current) => current.map((student) => (
      String(student._id) === studentId ? { ...student, conduct: record } : student
    )));
  };

  const handleSaveOriginalConduct = async (student) => {
    if (student.conduct) return;
    const draft = conductDrafts[student._id] || {};
    const errors = {};
    const scoreError = getAssessmentScoreError(draft.marks, conductMaximumMarks);
    if (scoreError) errors.marks = scoreError.replace('Score', 'Conduct marks');
    if (!String(draft.reason || '').trim()) errors.reason = 'Enter a reason for the original conduct marks.';
    else if (String(draft.reason).trim().length > 500) errors.reason = 'Use at most 500 characters.';
    if (String(draft.conductRemark || '').length > 1000) errors.conductRemark = 'Use at most 1,000 characters.';
    if (String(draft.teacherRemarks || '').length > 2000) errors.teacherRemarks = 'Use at most 2,000 characters.';
    setConductErrors((current) => ({ ...current, [student._id]: errors }));
    if (Object.keys(errors).length) {
      const firstInvalidField = ['marks', 'reason', 'conductRemark', 'teacherRemarks'].find((field) => errors[field]);
      const fieldIds = {
        marks: `conduct-original-${student._id}`,
        reason: `conduct-reason-${student._id}`,
        conductRemark: `conduct-remark-${student._id}`,
        teacherRemarks: `conduct-teacher-remarks-${student._id}`
      };
      document.getElementById(fieldIds[firstInvalidField])?.focus();
      return;
    }

    setConductBusyKey(`original:${student._id}`);
    setError('');
    try {
      const { data } = await api.post('/teacher/conduct', {
        className: conductClassName,
        term: conductTerm,
        academicYear: conductAcademicYear,
        maximumMarks: Number(conductMaximumMarks),
        records: [{
          studentId: student._id,
          marks: Number(draft.marks),
          reason: String(draft.reason).trim(),
          conductRemark: draft.conductRemark,
          teacherRemarks: draft.teacherRemarks
        }]
      });
      updateConductRecord(data.records[0]);
      setConductDrafts((current) => ({
        ...current,
        [student._id]: {
          ...current[student._id],
          marks: data.records[0].originalMarks,
          reason: ''
        }
      }));
      setConductErrors((current) => ({ ...current, [student._id]: {} }));
      setNotice(`${student.name}'s original conduct marks were saved.`);
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Unable to save these conduct marks.'));
    } finally {
      setConductBusyKey('');
    }
  };

  const handleAdjustConduct = async (student) => {
    const record = student.conduct;
    if (!record) return;
    const recordId = String(record._id);
    const draft = conductAdjustmentDrafts[recordId] || { delta: '', reason: '' };
    const delta = Number(draft.delta);
    const reason = String(draft.reason || '').trim();
    const errors = {};
    if (!isNumericInput(draft.delta) || !hasAtMostTwoDecimalPlaces(draft.delta) || delta === 0) {
      errors.delta = 'Enter a positive or negative adjustment that is not zero.';
    } else if (Number(record.marks) + delta < 0 || Number(record.marks) + delta > Number(record.maximumMarks)) {
      errors.delta = `Final conduct marks must remain between 0 and ${record.maximumMarks}.`;
    }
    if (!reason) errors.reason = 'Enter a reason for this adjustment.';
    else if (reason.length > 500) errors.reason = 'Use at most 500 characters.';
    setConductErrors((current) => ({ ...current, [recordId]: errors }));
    if (Object.keys(errors).length) {
      document.getElementById(errors.delta ? `conduct-adjustment-${recordId}` : `conduct-adjustment-reason-${recordId}`)?.focus();
      return;
    }

    setConductBusyKey(`adjustment:${recordId}`);
    setError('');
    try {
      const { data } = await api.post('/teacher/conduct/adjustments', {
        conductMarkId: recordId,
        delta,
        reason
      });
      updateConductRecord(data.record);
      setConductAdjustmentDrafts((current) => ({ ...current, [recordId]: { delta: '', reason: '' } }));
      setConductErrors((current) => ({ ...current, [recordId]: {} }));
      setNotice(`${student.name}'s conduct adjustment was saved. Final conduct marks: ${data.record.marks} / ${data.record.maximumMarks}.`);
    } catch (adjustmentError) {
      setError(getErrorMessage(adjustmentError, 'Unable to save this conduct adjustment.'));
    } finally {
      setConductBusyKey('');
    }
  };

  const handleSaveConductRemarks = async (student) => {
    const record = student.conduct;
    if (!record) return;
    const draft = conductDrafts[student._id] || {};
    const recordId = String(record._id);
    const errors = {};
    if (String(draft.conductRemark || '').length > 1000) errors.conductRemark = 'Use at most 1,000 characters.';
    if (String(draft.teacherRemarks || '').length > 2000) errors.teacherRemarks = 'Use at most 2,000 characters.';
    setConductErrors((current) => ({ ...current, [recordId]: errors }));
    if (Object.keys(errors).length) {
      document.getElementById(errors.conductRemark ? `conduct-saved-remark-${student._id}` : `conduct-saved-teacher-remarks-${student._id}`)?.focus();
      return;
    }

    setConductBusyKey(`remarks:${recordId}`);
    setError('');
    try {
      const { data } = await api.patch(`/teacher/conduct/${recordId}/remarks`, {
        conductRemark: draft.conductRemark || '',
        teacherRemarks: draft.teacherRemarks || ''
      });
      updateConductRecord(data.record);
      setNotice(`${student.name}'s report-card remarks were saved.`);
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Unable to save these remarks.'));
    } finally {
      setConductBusyKey('');
    }
  };

  const attendanceStat = dashboardStats.attendanceToday;
  const averageLabel = studentAverage === null ? '—' : `${studentAverage.toFixed(1)}%`;
  const performanceLabel = studentAverage === null
    ? 'No marks recorded'
    : studentAverage >= 80 ? 'Excellent' : studentAverage >= 60 ? 'On track' : 'Needs support';
  const performanceTone = studentAverage === null
    ? styles.performanceMetricNeutral
    : studentAverage >= 80
      ? styles.performanceMetricExcellent
      : studentAverage >= 60
        ? styles.performanceMetricTrack
        : styles.performanceMetricSupport;
  const displayName = user?.name?.trim() || 'Teacher';
  const firstName = displayName.split(/\s+/).find((part) => !/^(mr|mrs|ms|dr|prof)\.?$/i.test(part)) || displayName;
  const currentHour = new Date().getHours();
  const greeting = currentHour < 12 ? 'Good morning' : currentHour < 18 ? 'Good afternoon' : 'Good evening';
  const attendanceAngle = `${Math.max(0, Math.min(100, attendanceStat.percentage)) * 3.6}deg`;
  const sectionDescriptions = {
    Dashboard: 'A clear view of your classes, attendance, and academic progress.',
    'Take Attendance': 'Record daily attendance and keep your class register up to date.',
    'Manage Marks': 'Track student progress and compare results across terms and subjects.',
    Assessments: 'Create CAT and COCA assessments, enter marks, and correct saved scores with a short reason.',
    'Online Assessments': 'Author digital assessments, review student submissions, and publish results.',
    Conduct: 'Record conduct separately with original marks, reasoned adjustments, and report-card remarks.',
    Assignments: 'Assign homework to a whole class or an individual student, with instructions or attachments.',
    'My Classes': 'Review your assigned modules and open a class register.',
    'Registration Codes': 'Create and share the code students use to register for your class.',
    Messages: 'Communicate with staff and students across your school.',
    'Student Records': 'Review the most recent marks you have entered.',
    Settings: 'Personalize your profile picture and review your account details.'
  };

  return (
    <div className={styles.layout}>
      <Sidebar
        userName={user?.name || 'Teacher'}
        userTitle="Teacher"
        profilePic={user?.profilePic || ''}
        menuItems={menuItems}
        onNavigate={selectSection}
        onLogout={handleLogout}
      />

      <main className={styles.mainContent} id="dashboard">
        <header className={styles.topHeader}>
          <div className={styles.pageTitle}>
            <span className={styles.eyebrow}>Teacher workspace</span>
            <h1>{activeSection === 'Dashboard' ? `Welcome back, ${displayName}` : activeSection}</h1>
            <p>{sectionDescriptions[activeSection]}</p>
          </div>
          <div className={styles.dateBox}>
            <span className={styles.dateIcon}><FaCalendarAlt /></span>
            <span>
              <small>Today</small>
              <strong>{new Date().toLocaleDateString(undefined, {
                weekday: 'short', year: 'numeric', month: 'short', day: 'numeric'
              })}</strong>
            </span>
          </div>
        </header>

        {error && <div className={styles.alertError} role="alert">{error}</div>}
        {notice && <div className={styles.alertSuccess} role="status">{notice}</div>}

        {activeSection === 'Dashboard' && <>
          <section className={styles.heroCard} aria-label="Daily teaching overview">
            <div className={styles.heroContent}>
              <span className={styles.heroKicker}><FaChalkboardTeacher /> Your teaching workspace</span>
              <h2>{greeting}, {firstName}.</h2>
              <p>
                {classes.length
                  ? `You have ${classes.length} assigned ${classes.length === 1 ? 'class' : 'classes'} to look after today.`
                  : 'Your assigned classes and academic tools, all in one place.'}
                {' '}Keep attendance current and help every student stay on track.
              </p>
              <div className={styles.heroActions}>
                <button type="button" className={styles.heroPrimary} onClick={() => selectSection('Take Attendance')}>
                  <FaCalendarCheck /> Take attendance <FaArrowRight />
                </button>
                <button type="button" className={styles.heroSecondary} onClick={() => selectSection('Assessments')}>
                  <FaPlus /> Create assessment
                </button>
              </div>
            </div>
            <div className={styles.heroPulse}>
              <div
                className={styles.pulseRing}
                style={{ '--attendance-angle': attendanceAngle }}
                aria-label={`${attendanceStat.percentage}% attendance recorded today`}
              >
                <div className={styles.pulseCenter}>
                  <strong>{attendanceStat.percentage}%</strong>
                  <span>Present today</span>
                </div>
              </div>
              <div className={styles.pulseMeta}>
                <span className={styles.liveDot} />
                {attendanceStat.total ? 'Live attendance overview' : 'Ready for today’s register'}
              </div>
            </div>
          </section>

          <section className={styles.statsGrid} aria-label="Teacher summary">
            <article className={`${styles.statCard} ${styles.bgBlue}`}>
              <div className={styles.statTop}>
                <span>Assigned classes</span>
                <span className={styles.statIcon}><FaUsers /></span>
              </div>
              <strong className={styles.statValue}>{isLoading ? '…' : classes.length}</strong>
              <div className={styles.statFooter}>
                <span className={styles.statDot} />
                {moduleAssignments.length} {moduleAssignments.length === 1 ? 'module' : 'modules'} assigned
              </div>
            </article>
            <article className={`${styles.statCard} ${styles.bgGreen}`}>
              <div className={styles.statTop}>
                <span>Total students</span>
                <span className={styles.statIcon}><FaUserGraduate /></span>
              </div>
              <strong className={styles.statValue}>{isLoading ? '…' : dashboardStats.totalStudents}</strong>
              <div className={styles.statFooter}>
                <span className={styles.statDot} />
                Across the school roster
              </div>
            </article>
            <article className={`${styles.statCard} ${styles.bgPurple}`}>
              <div className={styles.statTop}>
                <span>Attendance today</span>
                <span className={styles.statIcon}><FaCalendarCheck /></span>
              </div>
              <strong className={styles.statValue}>{attendanceStat.percentage}%</strong>
              <div className={styles.statFooter}>
                <span className={styles.statDot} />
                {attendanceStat.present} of {attendanceStat.total} students present
              </div>
            </article>
            <article className={`${styles.statCard} ${styles.bgOrange}`}>
              <div className={styles.statTop}>
                <span>Mark average</span>
                <span className={styles.statIcon}><FaChartLine /></span>
              </div>
              <strong className={styles.statValue}>{dashboardStats.classAverage}%</strong>
              <div className={styles.statFooter}>
                <span className={styles.statDot} />
                Based on marks you entered
              </div>
            </article>
          </section>
        </>}

        {activeSection === 'Take Attendance' && <section className={styles.singleSection}>
          <article className={styles.whiteCard} id="attendance">
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}><FaCalendarCheck /> Take Student Attendance</h2>
              <div className={styles.tableFilters}>
                <label className={styles.visuallyHidden} htmlFor="attendance-date">Attendance date</label>
                <input
                  id="attendance-date"
                  className={styles.formControl}
                  type="date"
                  value={attendanceDate}
                  onChange={(event) => {
                    setAttendanceDate(event.target.value);
                    setAttendanceDateError('');
                  }}
                  aria-invalid={Boolean(attendanceDateError)}
                  aria-describedby={attendanceDateError ? 'attendance-date-error' : undefined}
                  required
                />
                <label className={styles.visuallyHidden} htmlFor="attendance-class">Filter by class</label>
                <select
                  id="attendance-class"
                  className={styles.formControl}
                  value={selectedClass}
                  onChange={(event) => {
                    setSelectedClass(event.target.value);
                    setAttendanceRecordsError('');
                  }}
                >
                  <option value="all">All classes</option>
                  {classes.map((className) => <option key={className} value={className}>{className}</option>)}
                </select>
                <button
                  type="button"
                  className={styles.qrCheckInButton}
                  ref={attendanceQrTriggerRef}
                  onClick={openAttendanceQrModal}
                  disabled={!classes.length || attendanceDate !== today() || isSavingAttendance}
                  aria-busy={isGeneratingQr}
                >
                  {isGeneratingQr ? <FaClock /> : <FaQrcode />}
                  {isGeneratingQr ? 'Creating…' : 'QR Check-in'}
                </button>
              </div>
            </div>
            {(attendanceDateError || attendanceRecordsError) && (
              <div className={styles.formError} role="alert">
                {attendanceDateError && <span id="attendance-date-error">{attendanceDateError}</span>}
                {attendanceRecordsError && <span>{attendanceRecordsError}</span>}
              </div>
            )}
            <div className={styles.tableContainer}>
              <table className={styles.table}>
                <thead>
                  <tr><th>#</th><th>Student</th><th>Class</th><th>Status</th><th>Remarks</th></tr>
                </thead>
                <tbody>
                  {attendanceLoading ? (
                    <tr><td colSpan="5" className={styles.emptyState}>Loading attendance…</td></tr>
                  ) : attendance.length ? attendance.map((student, index) => (
                    <tr key={student._id}>
                      <td>{index + 1}</td>
                      <td>
                        <strong>{student.name}</strong>
                        <small className={styles.secondaryText}>{student.studentId}</small>
                      </td>
                      <td>{student.class || '—'}</td>
                      <td>
                        <span className={`${styles.statusBadge} ${student.status === 'Present' ? styles.statusPresent : student.status === 'Absent' ? styles.statusAbsent : styles.statusLate}`}>
                          {student.status === 'Present' ? <FaCheckCircle /> : <FaTimesCircle />}
                          {student.status}
                        </span>
                        <label className={styles.visuallyHidden} htmlFor={`status-${student._id}`}>Attendance status for {student.name}</label>
                        <select
                          id={`status-${student._id}`}
                          className={styles.inlineSelect}
                          value={student.status}
                          onChange={(event) => updateAttendance(student._id, 'status', event.target.value)}
                        >
                          <option>Present</option><option>Absent</option><option>Late</option>
                        </select>
                      </td>
                      <td>
                        <label className={styles.visuallyHidden} htmlFor={`remarks-${student._id}`}>Attendance remarks for {student.name}</label>
                        <input
                          id={`remarks-${student._id}`}
                          className={styles.remarksInput}
                          maxLength="250"
                          value={student.remarks}
                          onChange={(event) => updateAttendance(student._id, 'remarks', event.target.value)}
                          placeholder="Optional"
                        />
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan="5" className={styles.emptyState}>No students found for this class.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className={styles.actionButtons}>
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={handleSaveAttendance}
                disabled={!attendance.length || attendanceLoading || isSavingAttendance || isQrModalOpen}
              >
                <FaSave /> {isSavingAttendance ? 'Saving…' : 'Save Attendance'}
              </button>
              <button type="button" className={styles.btnSecondary} onClick={handleResetAttendance} disabled={attendanceLoading}>
                <FaRedo /> Reset
              </button>
            </div>
          </article>

        </section>}

        {activeSection === 'Manage Marks' && <section className={styles.singleSection}>
          <article className={`${styles.whiteCard} ${styles.performanceCard}`} id="performance">
            <div className={styles.performanceHeading}>
              <span className={styles.performanceIcon}><FaChartLine /></span>
              <div>
                <h2>Student Performance</h2>
                <p>Explore individual progress, compare results, and spot students who need support.</p>
              </div>
              <div className={styles.performancePageActions}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={exportPerformanceResults}
                  disabled={!selectedStudent || !sortedStudentMarks.length}
                >
                  <FaDownload /> Export CSV
                </button>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={openCommentGenerator}
                  disabled={!selectedStudent}
                >
                  <FaMagic /> Report comments
                </button>
                <button
                  ref={performanceReportTriggerRef}
                  type="button"
                  className={styles.btnPrimary}
                  onClick={openPerformanceReport}
                  disabled={!selectedStudent}
                >
                  <FaPrint /> Student report
                </button>
              </div>
            </div>
            <div className={styles.performanceWorkspace}>
              <aside className={styles.performanceRoster} aria-label="Student roster">
                <div className={styles.performanceRosterHeader}>
                  <div>
                    <span>Student roster</span>
                    <strong>{filteredStudents.length} of {students.length}</strong>
                  </div>
                  <FaUsers />
                </div>
                <label className={styles.visuallyHidden} htmlFor="performance-student-search">Search students</label>
                <div className={styles.performanceSearch}>
                  <FaUser />
                  <input
                    id="performance-student-search"
                    type="search"
                    value={performanceSearch}
                    onChange={(event) => setPerformanceSearch(event.target.value)}
                    placeholder="Search name, ID, or class"
                  />
                </div>
                <div className={styles.performanceStudentList}>
                  {filteredStudents.length ? filteredStudents.map((student) => {
                    const studentResults = validPerformanceMarks.filter((mark) => getStudentId(mark.student) === student._id);
                    const rosterAverage = studentResults.length
                      ? studentResults.reduce((sum, mark) => sum + getMarkPercentage(mark), 0) / studentResults.length
                      : null;
                    return (
                      <button
                        type="button"
                        key={student._id}
                        className={`${styles.performanceStudentItem} ${selectedStudentId === student._id ? styles.performanceStudentItemActive : ''}`}
                        onClick={() => selectPerformanceStudent(student._id)}
                        aria-pressed={selectedStudentId === student._id}
                      >
                        <span className={styles.performanceAvatar}>{student.name?.charAt(0).toUpperCase() || 'S'}</span>
                        <span className={styles.performanceStudentInfo}>
                          <strong>{student.name}</strong>
                          <span>{student.class || 'No class'} · {student.studentId || 'No ID'}</span>
                        </span>
                        <span className={`${styles.performanceRosterScore} ${rosterAverage !== null && rosterAverage >= 60 ? styles.performanceRosterScoreGood : ''}`}>
                          {rosterAverage === null ? '—' : `${Math.round(rosterAverage)}%`}
                        </span>
                      </button>
                    );
                  }) : (
                    <div className={styles.performanceRosterEmpty}>
                      <FaUserGraduate />
                      <strong>{students.length ? 'No students match' : 'No students available'}</strong>
                      <span>{students.length ? 'Try a different name, ID, or class.' : 'Assigned students will appear here.'}</span>
                    </div>
                  )}
                </div>
              </aside>

              <div className={styles.performanceDetail}>
                <div className={styles.performanceIdentity}>
                  <span className={styles.performanceIdentityAvatar}>{selectedStudent?.name?.charAt(0).toUpperCase() || <FaUserGraduate />}</span>
                  <div>
                    <span>Student report</span>
                    <h3>{selectedStudent?.name || 'Select a student'}</h3>
                    <p>{selectedStudent ? `${selectedStudent.class || 'Class not set'} · ${selectedStudent.studentId || 'Student ID not set'}` : 'Choose a student from the roster to explore their results.'}</p>
                  </div>
                  {selectedStudent && <span className={`${styles.performanceBadge} ${studentAverage === null ? styles.performanceBadgeEmpty : ''}`}>{performanceLabel}</span>}
                </div>

                <div className={styles.performanceFilters}>
                  <label htmlFor="performance-term">
                    <span>Term</span>
                    <select id="performance-term" className={styles.formControl} value={performanceTerm} onChange={(event) => setPerformanceTerm(event.target.value)}>
                      <option>All terms</option>
                      {PERFORMANCE_TERMS.map((term) => <option key={term}>{term}</option>)}
                    </select>
                  </label>
                  <label htmlFor="performance-subject">
                    <span>Subject</span>
                    <select id="performance-subject" className={styles.formControl} value={performanceSubject} onChange={(event) => setPerformanceSubject(event.target.value)}>
                      {availablePerformanceSubjects.map((subject) => <option key={subject}>{subject}</option>)}
                    </select>
                  </label>
                  <label htmlFor="performance-student-select">
                    <span>Student</span>
                    <select
                      id="performance-student-select"
                      className={styles.formControl}
                      value={selectedStudentId}
                      onChange={(event) => selectPerformanceStudent(event.target.value)}
                      disabled={!students.length}
                    >
                      <option value="" disabled>Select student</option>
                      {students.map((student) => <option key={student._id} value={student._id}>{student.name} · {student.class}</option>)}
                    </select>
                  </label>
                  {(performanceTerm !== 'All terms' || performanceSubject !== 'All subjects') && (
                    <button type="button" className={styles.performanceClearFilters} onClick={clearPerformanceFilters}>
                      <FaRedo /> Clear filters
                    </button>
                  )}
                </div>

                <div className={styles.performanceMetrics} aria-label="Student performance summary" aria-live="polite">
                  <article className={`${styles.performanceMetric} ${performanceTone}`}>
                    <span><FaChartLine /> Average score</span>
                    <strong>{averageLabel}</strong>
                    <small>{studentMarks.length ? `Across ${studentMarks.length} result${studentMarks.length === 1 ? '' : 's'}` : 'No results in this view'}</small>
                  </article>
                  <article className={styles.performanceMetric}>
                    <span><FaArrowRight /> Highest score</span>
                    <strong>{performanceSummary.highest === null ? '—' : `${performanceSummary.highest.toFixed(1)}%`}</strong>
                    <small>Best recorded result</small>
                  </article>
                  <article className={styles.performanceMetric}>
                    <span><FaArrowRight /> Recent trend</span>
                    <strong>{performanceSummary.latestAverage === null ? '—' : `${performanceSummary.trend >= 0 ? '+' : ''}${performanceSummary.trend.toFixed(1)}%`}</strong>
                    <small>{performanceSummary.latestAverage === null ? 'Needs more results' : performanceSummary.trend >= 0 ? 'Improving overall' : 'Review recent results'}</small>
                  </article>
                  <article className={styles.performanceMetric}>
                    <span><FaClipboardList /> Assessments</span>
                    <strong>{performanceSummary.assessments}</strong>
                    <small>{performanceSummary.subjects} subject{performanceSummary.subjects === 1 ? '' : 's'} recorded</small>
                  </article>
                </div>

                <div className={styles.performanceCharts}>
                  <div className={styles.donutWrapper}>
                    {studentAverage !== null ? (
                      <div className={styles.donutChart} role="img" aria-label={`Average score ${averageLabel}`}>
                        <ResponsiveContainer>
                          <PieChart>
                            <Pie
                              data={[{ name: 'Average', value: studentAverage }, { name: 'Remaining', value: Math.max(0, 100 - studentAverage) }]}
                              innerRadius={48}
                              outerRadius={65}
                              dataKey="value"
                              stroke="none"
                              startAngle={90}
                              endAngle={-270}
                              isAnimationActive={false}
                            >
                              <Cell fill={studentAverage >= 60 ? '#10b981' : '#f59e0b'} />
                              <Cell fill="#e2e8f0" />
                            </Pie>
                          </PieChart>
                        </ResponsiveContainer>
                        <strong className={styles.donutText}>{averageLabel}</strong>
                      </div>
                    ) : (
                      <div className={styles.donutEmpty}><FaChartLine /><strong>—</strong></div>
                    )}
                    <span className={styles.donutLabel}>Overall average</span>
                    <span className={styles.performancePassRate}>{studentMarks.length ? `${Math.round((studentMarks.filter((mark) => getMarkPercentage(mark) >= 60).length / studentMarks.length) * 100)}% pass rate` : 'No pass-rate data'}</span>
                  </div>
                  <div className={styles.chartPanel}>
                    <div className={styles.chartHeader}>
                      <div>
                        <h3>{performanceView === 'term' ? 'Performance by term' : 'Performance by subject'}</h3>
                        <p>{selectedStudent ? `${selectedStudent.name} · ${performanceTerm} · ${performanceSubject}` : 'Student performance overview'}</p>
                      </div>
                      <div className={styles.performanceChartActions}>
                        <span className={styles.chartScale}>Score / 100</span>
                        <div className={styles.tabs} role="group" aria-label="Performance chart view">
                          <button type="button" className={performanceView === 'term' ? styles.activeTab : ''} onClick={() => setPerformanceView('term')} aria-pressed={performanceView === 'term'}>By term</button>
                          <button type="button" className={performanceView === 'subject' ? styles.activeTab : ''} onClick={() => setPerformanceView('subject')} aria-pressed={performanceView === 'subject'}>By subject</button>
                        </div>
                      </div>                    </div>
                    <div className={styles.performanceChartControls}>
                      <span><i className={styles.performanceLegendAverage} /> Average</span>
                      <span><i className={styles.performanceLegendHighest} /> Highest</span>
                      <span><i className={styles.performanceLegendTarget} /> Target 60%</span>
                      <div className={styles.performanceChartTypes} role="group" aria-label="Chart type">
                        <button type="button" className={performanceChartType === 'line' ? styles.activeTab : ''} onClick={() => setPerformanceChartType('line')} aria-pressed={performanceChartType === 'line'}>Trend</button>
                        <button type="button" className={performanceChartType === 'bar' ? styles.activeTab : ''} onClick={() => setPerformanceChartType('bar')} aria-pressed={performanceChartType === 'bar'}>Compare</button>
                      </div>
                    </div>
                    <div className={styles.performanceChartSelector} role="group" aria-label="Inspect a chart group">
                      <span><FaFilter /> Inspect {performanceView === 'term' ? 'term' : 'subject'}</span>
                      <div>
                        {chartData.map((group) => (
                          <button
                            key={group.name}
                            type="button"
                            className={performanceChartSelection === group.name ? styles.performanceChartChipActive : ''}
                            onClick={() => setPerformanceChartSelection((current) => current === group.name ? '' : group.name)}
                            aria-pressed={performanceChartSelection === group.name}
                          >
                            {group.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    {selectedChartGroup && (
                      <div className={styles.performanceChartSelection} aria-live="polite">
                        <div>
                          <strong>{selectedChartGroup.name}</strong>
                          <span>{selectedChartMarks.length} result{selectedChartMarks.length === 1 ? '' : 's'} in this group</span>
                        </div>
                        <span><small>Average</small><strong>{selectedChartGroup.Average.toFixed(1)}%</strong></span>
                        <span><small>Highest</small><strong>{selectedChartGroup.Highest.toFixed(1)}%</strong></span>
                        <button type="button" onClick={() => setPerformanceChartSelection('')} aria-label={`Clear ${selectedChartGroup.name} chart selection`}>
                          <FaTimesCircle />
                        </button>
                      </div>
                    )}
                    {chartData.length ? (
                      <div className={styles.chartWrapper} role="img" aria-label={`${performanceView === 'term' ? 'Term' : 'Subject'} performance chart with ${chartData.length} groups`}>
                        <ResponsiveContainer>
                          {performanceChartType === 'line' ? (
                            <LineChart data={chartData} margin={{ top: 14, right: 16, left: -16, bottom: 4 }} onClick={(state) => {
                              if (state?.activePayload?.[0]?.payload?.name) setPerformanceChartSelection(state.activePayload[0].payload.name);
                            }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748b' }} interval={0} />
                              <YAxis axisLine={false} tickLine={false} domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} />
                              <Tooltip formatter={(value, name) => [`${Number(value).toFixed(1)}%`, name]} contentStyle={{ borderRadius: 10, border: '1px solid #dbe5ef', fontSize: 11 }} />
                              <Line type="monotone" dataKey="Average" stroke="#2563eb" strokeWidth={3} dot={{ r: 4, fill: '#2563eb' }} activeDot={{ r: 6 }} />
                              <Line type="monotone" dataKey="Highest" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 3, fill: '#8b5cf6' }} />
                              <Line type="monotone" dataKey="Target" stroke="#10b981" strokeDasharray="5 5" dot={false} />
                            </LineChart>
                          ) : (
                            <BarChart data={chartData} margin={{ top: 14, right: 16, left: -16, bottom: 4 }} onClick={(state) => {
                              if (state?.activePayload?.[0]?.payload?.name) setPerformanceChartSelection(state.activePayload[0].payload.name);
                            }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748b' }} interval={0} />
                              <YAxis axisLine={false} tickLine={false} domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} />
                              <Tooltip formatter={(value, name) => [`${Number(value).toFixed(1)}%`, name]} contentStyle={{ borderRadius: 10, border: '1px solid #dbe5ef', fontSize: 11 }} />
                              <Bar dataKey="Average" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={34} />
                              <Bar dataKey="Highest" fill="#c4b5fd" radius={[5, 5, 0, 0]} maxBarSize={34} />
                            </BarChart>
                          )}
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className={styles.chartEmpty}>
                        <span><FaChartLine /></span>
                        <strong>{selectedStudent ? 'No results match these filters' : 'Select a student to begin'}</strong>
                        <p>{selectedStudent ? 'Try another term or subject, or record a new assessment mark.' : 'Their average, chart, and recent results will update here.'}</p>
                        {selectedStudent && <button type="button" className={styles.performanceClearFilters} onClick={() => { setPerformanceTerm('All terms'); setPerformanceSubject('All subjects'); }}>Clear filters</button>}
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.performanceRecent}>
                  <div className={styles.performanceRecentHeader}>
                    <div>
                      <h3>{selectedChartGroup ? `${selectedChartGroup.name} results` : 'Assessment results'}</h3>
                      <p>{selectedChartGroup ? `Showing the records behind ${selectedChartGroup.name}.` : 'Explore every mark, not only the most recent five.'}</p>
                    </div>
                    <label htmlFor="performance-result-sort">
                      <span className={styles.visuallyHidden}>Sort assessment results</span>
                      <select id="performance-result-sort" value={performanceSort} onChange={(event) => setPerformanceSort(event.target.value)}>
                        {PERFORMANCE_SORTS.map((sort) => <option key={sort.value} value={sort.value}>{sort.label}</option>)}
                      </select>
                    </label>
                  </div>
                  {visibleStudentMarks.length ? (
                    <>
                      <div className={styles.performanceResultList}>
                        {visibleStudentMarks.map((mark, index) => {
                          const percentage = getMarkPercentage(mark);
                          const resultKey = mark._id || `${mark.testName}-${mark.subject}-${mark.createdAt}-${index}`;
                          return (
                            <div className={styles.performanceResultRow} key={resultKey}>
                              <span className={`${styles.performanceResultIcon} ${percentage >= 60 ? styles.performanceResultIconGood : styles.performanceResultIconSupport}`}>{percentage >= 60 ? <FaCheck /> : <FaArrowRight />}</span>
                              <div>
                                <strong>{mark.testName || mark.subject || 'Assessment'}</strong>
                                <span>{mark.term || 'Term not set'} · {mark.subject || 'Subject not set'}{mark.createdAt ? ` · ${new Date(mark.createdAt).toLocaleDateString()}` : ''}</span>
                              </div>
                              <div className={styles.performanceScoreTrack} aria-hidden="true"><span style={{ width: `${Math.min(100, percentage)}%`, background: PERFORMANCE_COLORS[index % PERFORMANCE_COLORS.length] }} /></div>
                              <strong className={percentage >= 60 ? styles.performanceScoreGood : styles.performanceScoreSupport}>{Number(mark.marks)} / {Number(mark.totalMarks)}</strong>
                              <span className={styles.performanceResultPercent}>{percentage.toFixed(1)}%</span>
                            </div>
                          );
                        })}
                      </div>
                      <div className={styles.performanceResultFooter}>
                        <span>Showing {visibleStudentMarks.length} of {sortedStudentMarks.length} result{sortedStudentMarks.length === 1 ? '' : 's'}</span>
                        {visibleStudentMarks.length < sortedStudentMarks.length && (
                          <button type="button" onClick={() => setPerformanceResultCount((current) => current + 10)}>
                            Show 10 more <FaChevronRight />
                          </button>
                        )}
                        {performanceResultCount > 5 && (
                          <button type="button" onClick={() => setPerformanceResultCount(5)}>Show fewer</button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className={styles.performanceRecentEmpty}><FaClipboardList /><span>{selectedChartGroup ? `No results are available for ${selectedChartGroup.name}.` : 'No results match this student and filter selection.'}</span></div>
                  )}
                </div>
              </div>
            </div>
          </article>
        </section>}

        {activeSection === 'Manage Marks' && isCommentGeneratorOpen && selectedStudent && (
          <ReportCommentGenerator
            key={`${selectedStudent._id}-${isCommentGeneratorOpen}`}
            student={selectedStudent}
            initialTerm={PERFORMANCE_TERMS.includes(performanceTerm) ? performanceTerm : getCurrentReportTerm()}
            initialAcademicYear={getCurrentAcademicYear()}
            onClose={() => setIsCommentGeneratorOpen(false)}
            onRecordLoaded={setPerformanceComments}
            onApproved={(record) => {
              setPerformanceComments(record);
              setNotice(`Report comments approved for ${record.term}, ${record.academicYear}.`);
            }}
          />
        )}

        {activeSection === 'Manage Marks' && isPerformanceReportOpen && selectedStudent && (
          <div className={styles.performanceReportBackdrop} onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isPerformanceReportUpdating) setIsPerformanceReportOpen(false);
          }}>
            <section
              ref={performanceReportRef}
              className={styles.performanceReportDialog}
              role="dialog"
              aria-modal="true"
              aria-labelledby="performance-report-title"
              tabIndex={-1}
            >
              <header className={styles.performanceReportToolbar}>
                <div>
                  <span>Printable student report</span>
                  <h2 id="performance-report-title">{selectedStudent.name}</h2>
                </div>
                <div>
                  <button type="button" className={styles.btnSecondary} onClick={openCommentGenerator} disabled={isPerformanceReportUpdating}><FaMagic /> Review comments</button>
                  <button type="button" className={styles.btnSecondary} onClick={() => setIsPerformanceReportOpen(false)} disabled={isPerformanceReportUpdating}>Close</button>
                  <button type="button" className={styles.btnPrimary} onClick={printPerformanceReport} disabled={isPerformanceReportUpdating || !sortedStudentMarks.length}>
                    <FaPrint /> {isPerformanceReportUpdating ? 'Preparing…' : 'Print report'}
                  </button>
                </div>
              </header>
              <div className={styles.performanceReportPage}>
                <div className={styles.performanceReportSchool}>
                  <span className={styles.performanceReportCrest}>{branding.logoUrl ? <img src={branding.logoUrl} alt={`${branding.schoolName} logo`} /> : <FaUserGraduate />}</span>
                  <div>
                    <span>{branding.schoolName}</span>
                    <h3>Student performance report</h3>
                    <p>{branding.motto || 'Knowledge · Discipline · Success'}</p>
                  </div>
                  <span className={styles.performanceReportDate}>{new Date().toLocaleDateString()}</span>
                </div>
                <dl className={styles.performanceReportStudent}>
                  <div><dt>Student</dt><dd>{selectedStudent.name}</dd></div>
                  <div><dt>Student ID</dt><dd>{selectedStudent.studentId || 'Not provided'}</dd></div>
                  <div><dt>Class</dt><dd>{selectedStudent.class || 'Not assigned'}</dd></div>
                  <div><dt>Scope</dt><dd>{performanceTerm} · {performanceSubject}</dd></div>
                </dl>
                <div className={styles.performanceReportSummary}>
                  <div><span>Average score</span><strong>{averageLabel}</strong></div>
                  <div><span>Highest score</span><strong>{performanceSummary.highest === null ? '—' : `${performanceSummary.highest.toFixed(1)}%`}</strong></div>
                  <div><span>Results</span><strong>{studentMarks.length}</strong></div>
                  <div><span>Standing</span><strong>{performanceLabel}</strong></div>
                </div>
                {performanceComments?.term === performanceTerm && (
                  <section className={styles.performanceApprovedComments} aria-label="Teacher-approved report comments">
                    <header><h3>Teacher-approved report comments</h3><span>{performanceComments.academicYear} · Revision {performanceComments.revision}</span></header>
                    <dl>
                      {Object.entries(REPORT_COMMENT_LABELS).map(([field, label]) => (
                        performanceComments.comments?.[field]?.trim() ? (
                          <div key={field}><dt>{label}</dt><dd>{performanceComments.comments[field]}</dd></div>
                        ) : null
                      ))}
                    </dl>
                  </section>
                )}
                {sortedStudentMarks.length ? (
                  <div className={styles.performanceReportTableWrap}>
                    <table className={styles.performanceReportTable}>
                      <thead><tr><th>Assessment</th><th>Subject</th><th>Term</th><th>Score</th><th>Percentage</th><th>Date</th></tr></thead>
                      <tbody>
                        {sortedStudentMarks.map((mark, index) => (
                          <tr key={mark._id || `${mark.testName}-${mark.subject}-${mark.createdAt}-${index}`}>
                            <td>{mark.testName || 'Assessment'}</td>
                            <td>{mark.subject || '—'}</td>
                            <td>{mark.term || '—'}</td>
                            <td>{Number(mark.marks)} / {Number(mark.totalMarks)}</td>
                            <td>{getMarkPercentage(mark).toFixed(1)}%</td>
                            <td>{mark.createdAt ? new Date(mark.createdAt).toLocaleDateString() : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className={styles.performanceReportEmpty}>No results match the selected term and subject.</p>
                )}
                <div className={styles.performanceReportSignatures}>
                  <span>Teacher signature</span>
                  <span>Parent / guardian signature</span>
                </div>
                <p className={styles.performanceReportNote}>This report reflects the assessment records currently saved in the school management system.</p>
              </div>
            </section>
          </div>
        )}

        {activeSection === 'Conduct' && (
          <section className={`${styles.singleSection} ${styles.whiteCard} ${styles.conductPanel}`} aria-labelledby="conduct-title">
            <header className={styles.conductHeader}>
              <div className={styles.assessmentPageIcon}><FaUserCheck /></div>
              <div>
                <h2 id="conduct-title">Student conduct</h2>
                <p>Record conduct separately from CAT and COCA marks, with preserved originals and reasoned adjustments.</p>
              </div>
              <span className={styles.assessmentHistoryCount}>{conductStudents.filter((student) => student.conduct).length} recorded</span>
            </header>

            <div className={styles.conductFilters}>
              <label htmlFor="conduct-class">
                <span>Class</span>
                <select
                  id="conduct-class"
                  className={styles.formControl}
                  value={conductClassName}
                  onChange={(event) => { setConductClassName(event.target.value); resetConductRoster(); }}
                  disabled={conductLoading || !assignedConductClasses.length}
                >
                  <option value="" disabled>Select class</option>
                  {assignedConductClasses.map((className) => <option key={className}>{className}</option>)}
                </select>
              </label>
              <label htmlFor="conduct-term">
                <span>Term</span>
                <select
                  id="conduct-term"
                  className={styles.formControl}
                  value={conductTerm}
                  onChange={(event) => { setConductTerm(event.target.value); resetConductRoster(); }}
                  disabled={conductLoading}
                >
                  <option>Term 1</option><option>Term 2</option><option>Term 3</option>
                </select>
              </label>
              <label htmlFor="conduct-year">
                <span>Academic year</span>
                <select
                  id="conduct-year"
                  className={styles.formControl}
                  value={conductAcademicYear}
                  onChange={(event) => { setConductAcademicYear(event.target.value); resetConductRoster(); }}
                  disabled={conductLoading}
                >
                  {conductYearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
              <label htmlFor="conduct-maximum">
                <span>Maximum marks</span>
                <input
                  id="conduct-maximum"
                  className={styles.formControl}
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={conductMaximumMarks}
                  onChange={(event) => { setConductMaximumMarks(event.target.value); resetConductRoster(); }}
                  disabled={conductLoading}
                />
              </label>
              <button type="button" className={styles.btnPrimary} onClick={loadConductStudents} disabled={conductLoading || !assignedConductClasses.length}>
                <FaUsers /> {conductLoading ? 'Loading students…' : 'Load Students'}
              </button>
            </div>
            <p className={styles.conductPolicy}>Conduct marks do not automatically change assessment marks. Every saved adjustment needs a reason and remains in the learner’s history.</p>

            {!assignedConductClasses.length && (
              <div className={styles.assignmentNotice} role="alert">
                <FaUsers /><span>No classes are assigned to your account yet. Contact the Dean of Studies before recording conduct.</span>
              </div>
            )}
            {!conductLoaded && assignedConductClasses.length > 0 && (
              <div className={styles.assessmentEmpty}>
                <span className={styles.assessmentEmptyIcon}><FaUserCheck /></span>
                <strong>Load a class to begin</strong>
                <span>Select the term and academic year, confirm the maximum marks, then load the class roster.</span>
              </div>
            )}
            {conductLoaded && !conductStudents.length && (
              <div className={styles.assessmentEmpty}><FaUserGraduate /><strong>No students found</strong><span>There are no enrolled students in this class.</span></div>
            )}
            {conductLoaded && conductStudents.length > 0 && (
              <div className={styles.conductGrid}>
                {conductStudents.map((student) => {
                  const record = student.conduct;
                  const recordId = record ? String(record._id) : '';
                  const draft = conductDrafts[student._id] || { marks: '', reason: '', conductRemark: '', teacherRemarks: '' };
                  const adjustmentDraft = conductAdjustmentDrafts[recordId] || { delta: '', reason: '' };
                  const errors = { ...(conductErrors[student._id] || {}), ...(conductErrors[recordId] || {}) };
                  const busy = Boolean(conductBusyKey);
                  const originalBusy = conductBusyKey === `original:${student._id}`;
                  const adjustmentBusy = conductBusyKey === `adjustment:${recordId}`;
                  const remarksBusy = conductBusyKey === `remarks:${recordId}`;
                  const conductAdjustmentTotal = record
                    ? Math.round((record.adjustments || []).reduce((total, adjustment) => total + Number(adjustment.delta || 0), 0) * 100) / 100
                    : 0;
                  return (
                    <article className={styles.conductCard} key={student._id} aria-labelledby={`conduct-student-${student._id}`}>
                      <header className={styles.conductCardHeader}>
                        <div>
                          <h3 id={`conduct-student-${student._id}`}>{student.name}</h3>
                          <span>{student.studentId || 'No student ID'} · {student.class}</span>
                        </div>
                        <span className={`${styles.conductMarkBadge} ${record ? styles.conductMarkBadgeSaved : ''}`}>
                          {record ? `${record.marks} / ${record.maximumMarks}` : 'Not recorded'}
                        </span>
                      </header>

                      {!record ? (
                        <div className={styles.conductCardBody}>
                          <div className={styles.conductOriginalFields}>
                            <label htmlFor={`conduct-original-${student._id}`}>
                              <span>Original conduct marks</span>
                              <input
                                id={`conduct-original-${student._id}`}
                                className={styles.formControl}
                                type="number"
                                min="0"
                                max={conductMaximumMarks}
                                step="0.01"
                                value={draft.marks}
                                onChange={(event) => updateConductDraft(student._id, 'marks', event.target.value)}
                                aria-invalid={Boolean(errors.marks)}
                                aria-describedby={errors.marks ? `conduct-original-${student._id}-error` : undefined}
                                placeholder={`0–${conductMaximumMarks}`}
                                disabled={busy}
                                required
                              />
                              <FieldError id={`conduct-original-${student._id}-error`} message={errors.marks} />
                            </label>
                            <label htmlFor={`conduct-reason-${student._id}`}>
                              <span>Original reason</span>
                              <input
                                id={`conduct-reason-${student._id}`}
                                className={styles.formControl}
                                type="text"
                                value={draft.reason}
                                onChange={(event) => updateConductDraft(student._id, 'reason', event.target.value)}
                                maxLength="500"
                                placeholder="Reason for these conduct marks"
                                aria-invalid={Boolean(errors.reason)}
                                aria-describedby={errors.reason ? `conduct-reason-${student._id}-error` : undefined}
                                disabled={busy}
                                required
                              />
                              <FieldError id={`conduct-reason-${student._id}-error`} message={errors.reason} />
                            </label>
                          </div>
                          <div className={styles.conductRemarkFields}>
                            <label htmlFor={`conduct-remark-${student._id}`}>
                              <span>Conduct remark</span>
                              <textarea
                                id={`conduct-remark-${student._id}`}
                                className={styles.formControl}
                                value={draft.conductRemark}
                                onChange={(event) => updateConductDraft(student._id, 'conductRemark', event.target.value)}
                                maxLength="1000"
                                placeholder="e.g. Excellent conduct"
                                disabled={busy}
                              />
                              <FieldError id={`conduct-remark-${student._id}-error`} message={errors.conductRemark} />
                            </label>
                            <label htmlFor={`conduct-teacher-remarks-${student._id}`}>
                              <span>Teacher remarks</span>
                              <textarea
                                id={`conduct-teacher-remarks-${student._id}`}
                                className={styles.formControl}
                                value={draft.teacherRemarks}
                                onChange={(event) => updateConductDraft(student._id, 'teacherRemarks', event.target.value)}
                                maxLength="2000"
                                placeholder="Report-card remark for this learner"
                                disabled={busy}
                              />
                              <FieldError id={`conduct-teacher-remarks-${student._id}-error`} message={errors.teacherRemarks} />
                            </label>
                          </div>
                          <button type="button" className={styles.btnPrimary} onClick={() => handleSaveOriginalConduct(student)} disabled={busy}>
                            <FaSave /> {originalBusy ? 'Saving conduct…' : 'Save original conduct'}
                          </button>
                        </div>
                      ) : (
                        <div className={styles.conductCardBody}>
                          <dl className={styles.conductTotals}>
                            <div><dt>Original</dt><dd>{record.originalMarks} / {record.maximumMarks}</dd></div>
                            <div><dt>Adjustments</dt><dd>{conductAdjustmentTotal >= 0 ? '+' : ''}{conductAdjustmentTotal}</dd></div>
                            <div><dt>Final</dt><dd>{record.marks} / {record.maximumMarks}</dd></div>
                          </dl>
                          <div className={styles.conductAdjustmentFields}>
                            <label htmlFor={`conduct-adjustment-${recordId}`}>
                              <span>Adjustment (+ / −)</span>
                              <input
                                id={`conduct-adjustment-${recordId}`}
                                className={styles.formControl}
                                type="number"
                                step="0.01"
                                value={adjustmentDraft.delta}
                                onChange={(event) => {
                                  setConductAdjustmentDrafts((current) => ({ ...current, [recordId]: { ...adjustmentDraft, delta: event.target.value } }));
                                  setConductErrors((current) => ({ ...current, [recordId]: { ...(current[recordId] || {}), delta: '' } }));
                                }}
                                placeholder="+5 or -5"
                                aria-invalid={Boolean(errors.delta)}
                                aria-describedby={errors.delta ? `conduct-adjustment-${recordId}-error` : undefined}
                                disabled={busy}
                              />
                              <FieldError id={`conduct-adjustment-${recordId}-error`} message={errors.delta} />
                            </label>
                            <label htmlFor={`conduct-adjustment-reason-${recordId}`}>
                              <span>Adjustment reason</span>
                              <input
                                id={`conduct-adjustment-reason-${recordId}`}
                                className={styles.formControl}
                                type="text"
                                value={adjustmentDraft.reason}
                                onChange={(event) => {
                                  setConductAdjustmentDrafts((current) => ({ ...current, [recordId]: { ...adjustmentDraft, reason: event.target.value } }));
                                  setConductErrors((current) => ({ ...current, [recordId]: { ...(current[recordId] || {}), reason: '' } }));
                                }}
                                maxLength="500"
                                placeholder="Reason required"
                                aria-invalid={Boolean(errors.reason)}
                                aria-describedby={errors.reason ? `conduct-adjustment-reason-${recordId}-error` : undefined}
                                disabled={busy}
                              />
                              <FieldError id={`conduct-adjustment-reason-${recordId}-error`} message={errors.reason} />
                            </label>
                            <button type="button" className={styles.btnPrimary} onClick={() => handleAdjustConduct(student)} disabled={busy}>
                              {adjustmentBusy ? 'Saving…' : 'Apply adjustment'}
                            </button>
                          </div>
                          <div className={styles.conductRemarkFields}>
                            <label htmlFor={`conduct-saved-remark-${student._id}`}>
                              <span>Conduct remark</span>
                              <textarea
                                id={`conduct-saved-remark-${student._id}`}
                                className={styles.formControl}
                                value={draft.conductRemark}
                                onChange={(event) => updateConductDraft(student._id, 'conductRemark', event.target.value)}
                                maxLength="1000"
                                placeholder="e.g. Excellent conduct"
                                aria-invalid={Boolean(errors.conductRemark)}
                                disabled={busy}
                              />
                              <FieldError id={`conduct-saved-remark-${student._id}-error`} message={errors.conductRemark} />
                            </label>
                            <label htmlFor={`conduct-saved-teacher-remarks-${student._id}`}>
                              <span>Teacher remarks</span>
                              <textarea
                                id={`conduct-saved-teacher-remarks-${student._id}`}
                                className={styles.formControl}
                                value={draft.teacherRemarks}
                                onChange={(event) => updateConductDraft(student._id, 'teacherRemarks', event.target.value)}
                                maxLength="2000"
                                placeholder="Report-card remark for this learner"
                                aria-invalid={Boolean(errors.teacherRemarks)}
                                disabled={busy}
                              />
                              <FieldError id={`conduct-saved-teacher-remarks-${student._id}-error`} message={errors.teacherRemarks} />
                            </label>
                          </div>
                          <button type="button" className={styles.btnSecondary} onClick={() => handleSaveConductRemarks(student)} disabled={busy}>
                            <FaSave /> {remarksBusy ? 'Saving remarks…' : 'Save report-card remarks'}
                          </button>
                          <details className={styles.markHistory}>
                            <summary>Conduct history ({1 + (record.adjustments?.length || 0)})</summary>
                            <div className={styles.markHistoryList}>
                              <div>
                                <strong>Original conduct recorded</strong>
                                <span>{record.initialReason}</span>
                                <small>{record.enteredByName || 'Teacher'}{record.createdAt ? ` · ${new Date(record.createdAt).toLocaleString()}` : ''}</small>
                              </div>
                              {(record.adjustments || []).map((adjustment, adjustmentIndex) => (
                                <div key={adjustment._id || `conduct-adjustment-history-${adjustmentIndex}`}>
                                  <strong>{Number(adjustment.delta) >= 0 ? '+' : ''}{adjustment.delta} marks</strong>
                                  <span>{adjustment.previousMarks} → {adjustment.finalMarks} · {adjustment.reason}</span>
                                  <small>{adjustment.adjustedByName || (String(adjustment.adjustedBy) === String(user?.id) ? user?.name : 'Staff member')}{adjustment.adjustedAt ? ` · ${new Date(adjustment.adjustedAt).toLocaleString()}` : ''}</small>
                                </div>
                              ))}
                            </div>
                          </details>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeSection === 'Online Assessments' && (
          <section className={styles.singleSection}>
            <TeacherOnlineAssessments moduleAssignments={moduleAssignments} />
          </section>
        )}

        {activeSection === 'Assignments' && (
          <section className={styles.singleSection}>
            <TeacherAssignments moduleAssignments={moduleAssignments} students={students} />
          </section>
        )}

        {activeSection === 'Registration Codes' && (
          <section className={styles.singleSection}>
            <TeacherRegistrationCodes moduleAssignments={moduleAssignments} />
          </section>
        )}

        {activeSection === 'Settings' && (
          <section className={styles.singleSection}>
            <article className={styles.whiteCard}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}><FaCog /> Account settings</h2>
                <span className={styles.secondaryText}>Teacher profile</span>
              </div>
              <ProfilePictureEditor
                value={user?.profilePic || ''}
                name={user?.name || 'Teacher'}
                onSaved={saveProfilePicture}
              />
              <form className={styles.teacherProfileForm} onSubmit={saveProfile}>
                <div className={styles.teacherProfileFields}>
                  <label>Display name
                    <input className={styles.formControl} value={profileForm.name} maxLength={80} onChange={(event) => setProfileForm((current) => ({ ...current, name: event.target.value }))} required />
                  </label>
                  <label>Email address
                    <input className={styles.formControl} type="email" value={profileForm.email} maxLength={254} onChange={(event) => setProfileForm((current) => ({ ...current, email: event.target.value }))} required />
                  </label>
                  <label>Current password <small>Required to change your password</small>
                    <input className={styles.formControl} type="password" autoComplete="current-password" value={profileForm.currentPassword} onChange={(event) => setProfileForm((current) => ({ ...current, currentPassword: event.target.value }))} />
                  </label>
                  <label>New password <small>At least 8 characters</small>
                    <input className={styles.formControl} type="password" autoComplete="new-password" minLength={8} maxLength={72} value={profileForm.newPassword} onChange={(event) => setProfileForm((current) => ({ ...current, newPassword: event.target.value }))} />
                  </label>
                </div>
                {profileError && <p className={styles.formError} role="alert">{profileError}</p>}
                {profileNotice && <p className={styles.profileSavedNotice} role="status">{profileNotice}</p>}
                <div className={styles.teacherProfileActions}>
                  <button type="submit" className={styles.btnPrimary} disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save account details'}</button>
                </div>
              </form>
              <div className={styles.settingsFacts}>
                <div><span>Role</span><strong>Teacher</strong></div>
              </div>
            </article>
          </section>
        )}

        {activeSection === 'Student Records' && <section className={styles.whiteCard} id="records">
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}><FaClipboardList /> Recent Student Marks</h2>
            <span className={styles.secondaryText}>Marks entered by you</span>
          </div>
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr><th>Student</th><th>Class</th><th>Subject</th><th>Assessment</th><th>Term</th><th>Score</th><th>Date entered</th></tr>
              </thead>
              <tbody>
                {marks.length ? marks.slice(0, 10).map((mark) => (
                  <tr key={mark._id}>
                    <td>{mark.student?.name || 'Student unavailable'}</td>
                    <td>{mark.student?.class || '—'}</td>
                    <td>{mark.subject}</td>
                    <td>{mark.testName || 'Assessment'}</td>
                    <td>{mark.term}</td>
                    <td>{mark.marks} / {mark.totalMarks || 100} ({mark.totalMarks ? Math.round((mark.marks / mark.totalMarks) * 100) : Math.round(mark.marks)}%)</td>
                    <td>{mark.createdAt ? new Date(mark.createdAt).toLocaleDateString() : '—'}</td>
                  </tr>
                )) : (
                  <tr><td colSpan="7" className={styles.emptyState}>No marks have been recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>}

        {activeSection === 'Messages' && <PortalMessages />}

        {['Assessments', 'My Classes', 'Dashboard'].includes(activeSection) && <section className={`${styles.bottomGrid} ${activeSection === 'Dashboard' ? styles.dashboardActions : ''} ${activeSection === 'My Classes' ? styles.classSection : ''}`}>

          {activeSection === 'Assessments' && <article className={`${styles.whiteCard} ${styles.assessmentCard}`} id="marks">
            <header className={styles.assessmentPageHeader}>
              <div className={styles.assessmentPageIcon}><FaClipboardList /></div>
              <div className={styles.assessmentPageHeading}>
                <h2>Assessments</h2>
                <p>Create CAT and COCA assessments, enter marks, and correct saved scores with a short reason.</p>
              </div>
              <button
                ref={assessmentModalTriggerRef}
                type="button"
                className={styles.assessmentCreateButton}
                onClick={openAssessmentModal}
                disabled={!moduleAssignments.length || isCreatingAssessment}
              >
                <FaPlus /> Create Assessment
              </button>
            </header>

            {assessmentHistoryError && (
              <div className={styles.assessmentHistoryError} role="alert">
                <FaTimesCircle />
                <span>{assessmentHistoryError} Your assigned modules and classes are still available.</span>
              </div>
            )}

            {assessments.length > 0 && (
              <section className={styles.assessmentHistory} aria-label="Previous assessments">
                <div className={styles.assessmentHistoryHeader}>
                  <div>
                    <h3>Previous assessments</h3>
                    <p>Select a record to load its students and saved marks.</p>
                  </div>
                  <span className={styles.assessmentHistoryCount}>{assessments.length} record{assessments.length === 1 ? '' : 's'}</span>
                </div>
                <div className={styles.assessmentHistoryList}>
                  {assessments.map((assessment) => {
                    const isSelected = String(activeAssessmentId) === String(assessment._id);
                    const studentCount = assessment.students?.length || assessment.assignedStudents?.length || 0;
                    return (
                      <div
                        key={assessment._id}
                        className={`${styles.assessmentHistoryItem} ${isSelected ? styles.assessmentHistoryItemSelected : ''}`}
                      >
                        <button
                          type="button"
                          className={styles.assessmentHistorySelect}
                          onClick={() => handleOpenAssessment(assessment)}
                          disabled={isSavingMark || Boolean(markAdjustmentSavingId) || dirtyValidAssessmentScores.length > 0 || isSelected}
                          aria-pressed={isSelected}
                          aria-label={`${isSelected ? 'Editing' : 'Edit'} ${assessment.assessmentType} ${assessment.assessmentNumber} for ${assessment.className}`}
                        >
                          <span className={styles.assessmentHistoryIcon}><FaClipboardList /></span>
                          <span className={styles.assessmentHistoryContent}>
                            <strong>{assessment.assessmentCategory || 'Formative Assessment'} · {assessment.assessmentType} {assessment.assessmentNumber}</strong>
                            <span>{assessment.module} · {assessment.className} · {assessment.term}</span>
                            <small>{assessment.savedCount || 0} of {studentCount} marks saved</small>
                          </span>
                          <span className={styles.assessmentHistoryMeta}>
                            <span>{assessment.createdAt ? new Date(assessment.createdAt).toLocaleDateString() : 'Just now'}</span>
                            <strong>{isSelected ? 'Editing' : 'Edit marks'} <FaArrowRight /></strong>
                          </span>
                        </button>
                        <button type="button" className={styles.assessmentHistoryDelete} onClick={() => handleDeleteAssessment(assessment)} disabled={isSavingMark || Boolean(markAdjustmentSavingId) || dirtyValidAssessmentScores.length > 0}>
                          {markAdjustmentSavingId === `assessment-${assessment._id}` ? 'Deleting…' : 'Delete assessment'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {!activeAssessment && <section className={styles.assessmentStep}>
              <div className={styles.assessmentStepHeading}>
                <span className={styles.assessmentStepNumber}>1</span>
                <div>
                  <h3>Create new assessment</h3>
                  <p>Set up the assessment details before entering marks.</p>
                </div>
              </div>
              {!moduleAssignments.length && (
                <div className={styles.assignmentNotice}>
                  <FaUsers />
                  <span>No modules are assigned to your account yet. Contact the Dean of Studies to get a module and class assigned.</span>
                </div>
              )}
              <div className={styles.assessmentCreatePromptText}>
                <strong>Ready to create an assessment?</strong>
                <span>Choose the module, class, and assessment details using the Create Assessment button above.</span>
              </div>
            </section>}

            {activeAssessment && (
              <section className={`${styles.createdAssessment} ${isEditingAssessment ? styles.createdAssessmentEditing : ''}`} aria-label={isEditingAssessment ? 'Previous assessment details' : 'Created assessment details'} aria-live="polite">
                <div className={styles.createdAssessmentHeader}>
                  <span className={styles.createdAssessmentIcon}>{isEditingAssessment ? <FaClipboardList /> : <FaCheckCircle />}</span>
                  <div className={styles.createdAssessmentTitle}>
                    <span>{isEditingAssessment ? 'Previous assessment loaded' : 'Assessment created successfully'}</span>
                    <h3>{activeAssessment.assessmentCategory || 'Formative Assessment'} · {activeAssessment.assessmentType} {activeAssessment.assessmentNumber}</h3>
                    <p>{activeAssessment.module} · {activeAssessment.className} · {activeAssessment.term}</p>
                  </div>
                  <span className={`${styles.assessmentStatus} ${assessmentSaveState === 'saved' ? styles.assessmentStatusSaved : assessmentSaveState === 'error' ? styles.assessmentStatusError : ''}`}>
                    {assessmentSaveState === 'saved' ? 'Marks recorded' : assessmentSaveState === 'saving' ? 'Saving marks' : 'Ready for marks'}
                  </span>
                </div>

                <dl className={styles.assessmentDetailsGrid}>
                  {assessmentDetailItems.map((detail) => (
                    <div key={detail.label}>
                      <dt>{detail.label}</dt>
                      <dd>{detail.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className={styles.assessmentDescriptionPreview}>
                  <span>Description</span>
                  <p>{activeAssessment.description}</p>
                </div>

                <div className={styles.createdAssessmentActions}>
                  <span>
                    {assessmentSaveState === 'saved'
                      ? 'Saved marks can be changed directly in the original score field.'
                      : assessmentSaveState === 'saving'
                        ? 'Saving new original marks to the database…'
                        : assessmentSaveState === 'error'
                          ? 'Automatic save failed. Check your connection and try again.'
                          : 'Enter each original score once; valid unsaved marks save automatically.'}
                  </span>
                  <div className={styles.createdAssessmentButtons}>
                    <button
                      ref={assessmentModalTriggerRef}
                      type="button"
                      className={styles.btnSecondary}
                      onClick={openAssessmentModal}
                      disabled={isCreatingAssessment}
                    >
                      <FaPlus /> New assessment
                    </button>
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => assessmentMarksRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    >
                      <FaSave /> {assessmentSaveState === 'saved' ? 'View and edit marks' : 'Enter student marks'}
                    </button>
                  </div>
                </div>
              </section>
            )}

            {assessmentPendingDeletion && (
              <div className={styles.assessmentModalBackdrop}>
                <section className={styles.assessmentDeleteDialog} role="dialog" aria-modal="true" aria-labelledby="assessment-delete-title">
                  <span className={styles.assessmentDeleteIcon}><FaTimesCircle /></span>
                  <h2 id="assessment-delete-title">Delete this assessment?</h2>
                  <p><strong>{assessmentPendingDeletion.assessmentType} {assessmentPendingDeletion.assessmentNumber}</strong> for {assessmentPendingDeletion.className} and its saved marks will be permanently deleted.</p>
                  <div className={styles.assessmentModalActions}>
                    <button type="button" className={styles.assessmentModalCancel} onClick={() => setAssessmentPendingDeletion(null)} disabled={markAdjustmentSavingId === `assessment-${assessmentPendingDeletion._id}`}>Cancel</button>
                    <button type="button" className={styles.assessmentDeleteConfirm} onClick={confirmDeleteAssessment} disabled={markAdjustmentSavingId === `assessment-${assessmentPendingDeletion._id}`}>
                      {markAdjustmentSavingId === `assessment-${assessmentPendingDeletion._id}` ? 'Deleting…' : 'Delete assessment'}
                    </button>
                  </div>
                </section>
              </div>
            )}

            {isAssessmentModalOpen && (
              <div
                className={styles.assessmentModalBackdrop}
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) closeAssessmentModal();
                }}
              >
                <section
                  ref={assessmentModalRef}
                  className={styles.assessmentModal}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="assessment-modal-title"
                  aria-describedby="assessment-modal-description"
                  tabIndex={-1}
                >
                  <header className={styles.assessmentModalHeader}>
                    <div>
                      <h2 id="assessment-modal-title">Create New Assessment</h2>
                      <p id="assessment-modal-description">Enter assessment information below.</p>
                    </div>
                    <button
                      type="button"
                      className={styles.assessmentModalClose}
                      onClick={closeAssessmentModal}
                      aria-label="Close assessment form"
                      disabled={isCreatingAssessment}
                    >
                      <FaTimesCircle />
                    </button>
                  </header>

                  <form className={styles.assessmentModalForm} onSubmit={handleCreateAssessment} noValidate>
                    {error && <div className={styles.assessmentModalError} role="alert">{error}</div>}

                    <div className={styles.formGroup}>
                      <label htmlFor="new-assessment-module">Module</label>
                      <select
                        id="new-assessment-module"
                        className={`${styles.formControl} ${styles.assessmentModalControl} ${assessmentFieldErrors.module ? styles.formControlInvalid : ''}`}
                        value={newAssessmentForm.module}
                        onChange={(event) => {
                          const module = event.target.value;
                          const firstClass = moduleAssignments.find((assignment) => assignment.name === module)?.className || '';
                          setNewAssessmentForm((current) => ({ ...current, module, className: firstClass }));
                          setAssessmentFieldErrors((current) => {
                            const next = { ...current };
                            delete next.module;
                            delete next.className;
                            return next;
                          });
                        }}
                        onBlur={() => validateAssessmentField('module')}
                        aria-invalid={Boolean(assessmentFieldErrors.module)}
                        aria-describedby={assessmentFieldErrors.module ? 'new-assessment-module-error' : undefined}
                        disabled={!newAssessmentModules.length || isCreatingAssessment}
                        required
                      >
                        <option value="" disabled>Select module</option>
                        {newAssessmentModules.map((moduleName) => <option key={moduleName} value={moduleName}>{moduleName}</option>)}
                      </select>
                      <FieldError id="new-assessment-module-error" message={assessmentFieldErrors.module} />
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="new-assessment-class">Class Name</label>
                      <select
                        id="new-assessment-class"
                        className={`${styles.formControl} ${styles.assessmentModalControl} ${assessmentFieldErrors.className ? styles.formControlInvalid : ''}`}
                        value={newAssessmentForm.className}
                        onChange={(event) => updateAssessmentField('className', event.target.value)}
                        onBlur={() => validateAssessmentField('className')}
                        aria-invalid={Boolean(assessmentFieldErrors.className)}
                        aria-describedby={assessmentFieldErrors.className ? 'new-assessment-class-error' : undefined}
                        disabled={!newAssessmentClasses.length || isCreatingAssessment}
                        required
                      >
                        <option value="" disabled>Select class</option>
                        {newAssessmentClasses.map((className) => <option key={className} value={className}>{className}</option>)}
                      </select>
                      <FieldError id="new-assessment-class-error" message={assessmentFieldErrors.className} />
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="new-assessment-category">Assessment Type</label>
                      <select
                        id="new-assessment-category"
                        className={`${styles.formControl} ${styles.assessmentModalControl} ${assessmentFieldErrors.assessmentCategory ? styles.formControlInvalid : ''}`}
                        value={newAssessmentForm.assessmentCategory}
                        onChange={(event) => updateAssessmentField('assessmentCategory', event.target.value)}
                        onBlur={() => validateAssessmentField('assessmentCategory')}
                        aria-invalid={Boolean(assessmentFieldErrors.assessmentCategory)}
                        aria-describedby={assessmentFieldErrors.assessmentCategory ? 'new-assessment-category-error' : undefined}
                        disabled={isCreatingAssessment}
                        required
                      >
                        <option value="" disabled>Select assessment type</option>
                        {ASSESSMENT_CATEGORIES.map(({ value }) => <option key={value} value={value}>{value}</option>)}
                      </select>
                      <small>{ASSESSMENT_CATEGORIES.find(({ value }) => value === newAssessmentForm.assessmentCategory)?.purpose || 'Choose the learning purpose for this module assessment.'}</small>
                      <FieldError id="new-assessment-category-error" message={assessmentFieldErrors.assessmentCategory} />
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="new-assessment-marks">Maximum Marks</label>
                      <input
                        id="new-assessment-marks"
                        className={`${styles.formControl} ${styles.assessmentModalControl} ${assessmentFieldErrors.maximumMarks ? styles.formControlInvalid : ''}`}
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={newAssessmentForm.maximumMarks}
                        onChange={(event) => updateAssessmentField('maximumMarks', event.target.value)}
                        onBlur={() => validateAssessmentField('maximumMarks')}
                        aria-invalid={Boolean(assessmentFieldErrors.maximumMarks)}
                        aria-describedby={assessmentFieldErrors.maximumMarks ? 'new-assessment-marks-error' : undefined}
                        placeholder="e.g. 100"
                        disabled={isCreatingAssessment}
                        required
                      />
                      <FieldError id="new-assessment-marks-error" message={assessmentFieldErrors.maximumMarks} />
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="new-assessment-number">Assessment Number</label>
                      <select
                        id="new-assessment-number"
                        className={`${styles.formControl} ${styles.assessmentModalControl} ${assessmentFieldErrors.assessmentNumber ? styles.formControlInvalid : ''}`}
                        value={newAssessmentForm.assessmentNumber}
                        onChange={(event) => updateAssessmentField('assessmentNumber', event.target.value)}
                        onBlur={() => validateAssessmentField('assessmentNumber')}
                        aria-invalid={Boolean(assessmentFieldErrors.assessmentNumber)}
                        aria-describedby={assessmentFieldErrors.assessmentNumber ? 'new-assessment-number-error' : undefined}
                        disabled={isCreatingAssessment}
                        required
                      >
                        <option value="" disabled>Select assessment number</option>
                        {ASSESSMENT_NUMBERS.map((assessmentNumber) => (
                          <option key={assessmentNumber} value={assessmentNumber}>{assessmentNumber}</option>
                        ))}
                      </select>
                      <FieldError id="new-assessment-number-error" message={assessmentFieldErrors.assessmentNumber} />
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="new-assessment-term">Term</label>
                      <select
                        id="new-assessment-term"
                        className={`${styles.formControl} ${styles.assessmentModalControl} ${assessmentFieldErrors.term ? styles.formControlInvalid : ''}`}
                        value={newAssessmentForm.term}
                        onChange={(event) => updateAssessmentField('term', event.target.value)}
                        onBlur={() => validateAssessmentField('term')}
                        aria-invalid={Boolean(assessmentFieldErrors.term)}
                        aria-describedby={assessmentFieldErrors.term ? 'new-assessment-term-error' : undefined}
                        disabled={isCreatingAssessment}
                        required
                      >
                        <option>Term 1</option><option>Term 2</option><option>Term 3</option>
                      </select>
                      <FieldError id="new-assessment-term-error" message={assessmentFieldErrors.term} />
                    </div>

                    <div className={styles.formGroup}>
                      <label htmlFor="new-assessment-description">Description</label>
                      <textarea
                        id="new-assessment-description"
                        className={`${styles.formControl} ${styles.assessmentModalControl} ${styles.assessmentModalTextarea} ${assessmentFieldErrors.description ? styles.formControlInvalid : ''}`}
                        value={newAssessmentForm.description}
                        onChange={(event) => updateAssessmentField('description', event.target.value)}
                        onBlur={() => validateAssessmentField('description')}
                        aria-invalid={Boolean(assessmentFieldErrors.description)}
                        aria-describedby={assessmentFieldErrors.description ? 'new-assessment-description-error' : undefined}
                        placeholder="Enter assessment description..."
                        maxLength="5000"
                        disabled={isCreatingAssessment}
                        required
                      />
                      <FieldError id="new-assessment-description-error" message={assessmentFieldErrors.description} />
                    </div>

                    <div className={styles.assessmentModalActions}>
                      <button type="button" className={styles.assessmentModalCancel} onClick={closeAssessmentModal} disabled={isCreatingAssessment}>
                        Cancel
                      </button>
                      <button type="submit" className={styles.assessmentModalSubmit} disabled={!moduleAssignments.length || isCreatingAssessment}>
                        <FaPlus /> {isCreatingAssessment ? 'Creating assessment…' : 'Create Assessment'}
                      </button>
                    </div>
                  </form>
                </section>
              </div>
            )}

            <section className={`${styles.assessmentStep} ${styles.markEntryStep}`} ref={assessmentMarksRef}>
              <div className={styles.assessmentStepHeading}>
                <span className={styles.assessmentStepNumber}>2</span>
                <div>
                  <h3>Assessment marks</h3>
                  <p>Enter or change an original score; valid scores save automatically.</p>
                </div>
                <span className={styles.studentCount}>{assessmentStudents.length} students</span>
              </div>
              {activeAssessment && (
                <div className={styles.activeAssessmentSummary}>
                  <strong>{activeAssessment.module}</strong>
                  <span>{activeAssessment.className}</span>
                  <span>{activeAssessment.assessmentType} {activeAssessment.assessmentNumber}</span>
                  <span>{activeAssessment.term}</span>
                  <span>Out of {activeAssessment.maximumMarks}</span>
                  <span className={`${styles.summaryStatus} ${assessmentSaveState === 'saved' ? styles.summaryStatusSaved : styles.summaryStatusPending}`}>
                    {assessmentSaveState === 'saved' ? 'Marks saved' : assessmentSaveState === 'saving' ? 'Saving…' : assessmentSaveState === 'error' ? 'Save failed' : 'Marks pending'}
                  </span>
                </div>
              )}
              {activeAssessmentId && assessmentStudents.length > 0 && (
                <div className={styles.markEntryProgress}>
                  <div>
                    <span>Score completion</span>
                    <strong>{enteredAssessmentScores} of {assessmentStudents.length} entered · {savedAssessmentScoreCount} saved</strong>
                  </div>
                  <div className={styles.markProgressTrack} aria-hidden="true">
                    <span style={{ width: `${(enteredAssessmentScores / assessmentStudents.length) * 100}%` }} />
                  </div>
                </div>
              )}
              {activeAssessmentId && assessmentStudents.length > 0 && (
                <div
                  className={`${styles.autoSaveStatus} ${assessmentSaveState === 'saved' ? styles.autoSaveStatusSaved : ''} ${assessmentSaveState === 'saving' ? styles.autoSaveStatusSaving : ''} ${assessmentSaveState === 'error' ? styles.autoSaveStatusError : ''}`}
                  role="status"
                  aria-live="polite"
                >
                  <span className={styles.autoSaveStatusIcon}>
                    {assessmentSaveState === 'saved'
                      ? <FaCheckCircle />
                      : assessmentSaveState === 'saving'
                        ? <FaClock />
                        : assessmentSaveState === 'error'
                          ? <FaTimesCircle />
                          : <FaSave />}
                  </span>
                  <div>
                    <strong>
                      {assessmentSaveState === 'saved'
                        ? 'Marks saved'
                        : assessmentSaveState === 'saving'
                          ? 'Saving original marks…'
                          : assessmentSaveState === 'error'
                            ? 'Save failed'
                            : 'Automatic saving is on for new originals'}
                    </strong>
                    <span>
                      {assessmentSaveState === 'saved'
                        ? 'Change any original score directly in its field; updates save automatically.'
                        : assessmentSaveState === 'saving'
                          ? 'Storing original obtained marks in the database. Please wait.'
                          : assessmentSaveState === 'error'
                            ? 'Review your connection, then retry with Save remaining original marks.'
                            : allAssessmentScoresEntered
                            ? 'All original scores are valid. Saving begins after 5 seconds.'
                            : 'Each valid original score saves after 5 seconds when entered or changed.'}
                    </span>
                  </div>
                </div>
              )}
              {assessmentStudents.length ? (
                <form onSubmit={handleSaveAssessment} noValidate>
                  <div className={styles.tableContainer}>
                    <table className={`${styles.table} ${styles.assessmentMarksTable}`}>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Student</th>
                          <th>Student ID</th>
                          <th>Obtained marks</th>
                          <th>Final marks</th>
                          <th>Original score</th>
                          <th>History</th>
                        </tr>
                      </thead>
                      <tbody>
                        {assessmentStudents.map((student, index) => {
                          const studentId = String(student._id);
                          const mark = assessmentMarkByStudent.get(studentId);
                          const scoreSaveState = scoreSaveStates[student._id] || 'idle';
                          const adjustmentDraft = markAdjustmentDrafts[studentId] || { newMarks: '', reason: '' };
                          const adjustmentErrors = markAdjustmentErrors[studentId] || {};
                          const isAdjusting = markAdjustmentSavingId === studentId;
                          const isEditingMark = editingMarkStudentId === studentId;
                          const scoreValue = isEditingMark ? adjustmentDraft.newMarks : assessmentScores[student._id];
                          const scoreError = getAssessmentScoreError(scoreValue, assessmentForm.totalMarks);
                          const showScoreError = !isEditingMark && Boolean(scoreError && (touchedAssessmentScores[student._id] || scoreSaveState === 'invalid'));
                          const scoreStatusLabel = scoreSaveState === 'saved'
                            ? 'Saved'
                            : scoreSaveState === 'saving'
                              ? 'Saving'
                              : scoreSaveState === 'error' || scoreSaveState === 'invalid'
                                ? 'Check score'
                                : '';
                          const adjustedObtained = mark
                            ? Math.round((Number(mark.originalMarks ?? mark.marks) + Number(mark.adjustmentTotal || 0)) * 100) / 100
                            : null;
                          const historyCount = (mark?.markAdjustments?.length || 0) + (mark?.disciplineDeductions?.length || 0);

                          return (
                            <tr key={student._id}>
                              <td>{index + 1}</td>
                              <td><strong>{student.name}</strong></td>
                              <td>{student.studentId}</td>
                              <td>
                                <div className={styles.scoreField}>
                                  <div className={`${styles.scoreInputShell} ${scoreSaveState === 'invalid' || (isEditingMark && adjustmentErrors.delta) ? styles.scoreInputShellInvalid : ''}`}>
                                    <label className={styles.visuallyHidden} htmlFor={`assessment-score-${student._id}`}>{isEditingMark ? `Edit obtained marks for ${student.name}` : `Obtained marks for ${student.name}`}</label>
                                    <input
                                      id={`assessment-score-${student._id}`}
                                      className={styles.scoreInput}
                                      type="number"
                                      min="0"
                                      max={assessmentForm.totalMarks || undefined}
                                      step="0.01"
                                      readOnly={Boolean(mark) && !isEditingMark}
                                      value={isEditingMark ? adjustmentDraft.newMarks : assessmentScores[student._id] ?? ''}
                                      onChange={(event) => {
                                        const nextScore = event.target.value;
                                        setTouchedAssessmentScores((current) => ({ ...current, [student._id]: true }));
                                        latestAssessmentScoresRef.current = {
                                          ...latestAssessmentScoresRef.current,
                                          [student._id]: nextScore
                                        };
                                        setAssessmentScores((current) => ({
                                          ...current,
                                          [student._id]: nextScore
                                        }));
                                        const nextIsValid = isValidAssessmentScore(nextScore, assessmentForm.totalMarks);
                                        const nextIsSaved = nextIsValid && scoresMatch(nextScore, savedAssessmentScoresRef.current[student._id]);
                                        setScoreSaveStates((current) => ({
                                          ...current,
                                          [student._id]: nextScore === '' ? 'idle' : nextIsSaved ? 'saved' : nextIsValid ? 'idle' : 'invalid'
                                        }));
                                        const hasUnsavedScores = assessmentStudents.some((assessmentStudent) => {
                                          const score = latestAssessmentScoresRef.current[assessmentStudent._id];
                                          return isValidAssessmentScore(score, assessmentForm.totalMarks)
                                            && !scoresMatch(score, savedAssessmentScoresRef.current[assessmentStudent._id]);
                                        });
                                        setAssessmentSaveState(hasUnsavedScores ? 'idle' : nextIsSaved ? 'saved' : 'idle');
                                      }}
                                      placeholder={`0–${assessmentForm.totalMarks}`}
                                      onBlur={() => setTouchedAssessmentScores((current) => ({ ...current, [student._id]: true }))}
                                      aria-invalid={showScoreError || (isEditingMark && Boolean(adjustmentErrors.delta))}
                                      aria-describedby={showScoreError ? `assessment-score-${student._id}-error` : isEditingMark && adjustmentErrors.delta ? `mark-adjustment-${student._id}-error` : undefined}
                                      required
                                    />
                                    <span className={styles.scoreTotal} aria-hidden="true">/{assessmentForm.totalMarks}</span>
                                    {scoreSaveState === 'saved' && (
                                      <span className={`${styles.scoreSaveIndicator} ${styles.scoreSaveIndicatorInline}`} aria-hidden="true"><FaCheck /></span>
                                    )}
                                  </div>
                                  <span
                                    className={`${styles.scoreSaveSlot} ${scoreSaveState === 'saved' ? styles.scoreSaveSlotSaved : ''} ${scoreSaveState === 'saving' ? styles.scoreSaveSlotSaving : ''} ${scoreSaveState === 'error' || scoreSaveState === 'invalid' ? styles.scoreSaveSlotError : ''}`}
                                    role="status"
                                    aria-live="polite"
                                    aria-label={scoreStatusLabel ? `${student.name}: ${scoreStatusLabel}` : undefined}
                                  >
                                    {scoreSaveState === 'saving' && (
                                      <><span className={`${styles.scoreSaveIndicator} ${styles.scoreSaveIndicatorSaving}`} /><span>Saving…</span></>
                                    )}
                                    {(scoreSaveState === 'error' || scoreSaveState === 'invalid') && (
                                      scoreSaveState === 'invalid'
                                        ? <><span className={`${styles.scoreSaveIndicator} ${styles.scoreSaveIndicatorError}`}><FaTimesCircle /></span><span>Invalid</span></>
                                        : <button
                                            type="button"
                                            className={styles.retryScoreSave}
                                            disabled={isSavingMark}
                                            onClick={() => saveAssessmentRecords([{
                                              studentId: student._id,
                                              marks: Number(assessmentScores[student._id])
                                            }])}
                                          ><FaRedo /><span>Retry</span></button>
                                    )}
                                  </span>
                                </div>
                                <FieldError
                                  id={`assessment-score-${student._id}-error`}
                                  message={showScoreError ? scoreError : ''}
                                />
                                <FieldError id={`mark-adjustment-${student._id}-error`} message={isEditingMark ? adjustmentErrors.delta : ''} />
                              </td>
                              <td>
                                <span className={styles.finalMarkBadge}>
                                  {mark ? Number(mark.finalMarks ?? mark.marks) : '—'} / {mark?.totalMarks ?? activeAssessment.maximumMarks}
                                </span>
                                <span className={styles.finalMarkBreakdown}>
                                  {mark ? `Obtained ${adjustedObtained} · Dean deductions −${Number(mark.deductionTotal || 0)}` : 'Original mark not saved'}
                                </span>
                              </td>
                              <td>
                                {mark ? (
                                  isEditingMark ? (
                                    <div className={styles.markAdjustmentFields}>
                                      <label htmlFor={`mark-adjustment-${studentId}-new`}>
                                        <span>Adjustment for {student.name}</span>
                                        <input
                                          id={`mark-adjustment-${studentId}-new`}
                                          type="number"
                                          min="0"
                                          max={assessmentForm.totalMarks}
                                          step="0.01"
                                          value={adjustmentDraft.newMarks}
                                          onChange={(event) => setMarkAdjustmentDrafts((current) => ({
                                            ...current,
                                            [studentId]: { ...adjustmentDraft, newMarks: event.target.value }
                                          }))}
                                        />
                                      </label>
                                      <label htmlFor={`mark-reason-${studentId}`}>
                                        <span>Adjustment reason for {student.name}</span>
                                        <input
                                          id={`mark-reason-${studentId}`}
                                          type="text"
                                          maxLength="500"
                                          value={adjustmentDraft.reason}
                                          onChange={(event) => setMarkAdjustmentDrafts((current) => ({
                                            ...current,
                                            [studentId]: { ...adjustmentDraft, reason: event.target.value }
                                          }))}
                                        />
                                      </label>
                                      <button type="button" className={styles.btnPrimary} onClick={() => handleApplyMarkAdjustment(student)} disabled={isAdjusting}>
                                        {isAdjusting ? 'Saving…' : 'Apply adjustment'}
                                      </button>
                                      <button type="button" className={styles.btnSecondary} onClick={() => {
                                        setEditingMarkStudentId('');
                                        setMarkAdjustmentErrors((current) => ({ ...current, [studentId]: {} }));
                                      }} disabled={isAdjusting}>
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div className={styles.markAdjustmentFields}>
                                      <span className={styles.markHistoryEmpty}><strong>Locked</strong> · Use adjustment for corrections.</span>
                                      <button type="button" className={styles.btnSecondary} onClick={() => {
                                        setEditingMarkStudentId(studentId);
                                        setMarkAdjustmentDrafts((current) => ({
                                          ...current,
                                          [studentId]: { newMarks: String(adjustedObtained ?? ''), reason: '' }
                                        }));
                                      }}>
                                        Edit mark
                                      </button>
                                      <button type="button" className={styles.btnSecondary} onClick={() => handleDeleteAssessmentMark(student)} disabled={Boolean(markAdjustmentSavingId) || isSavingMark}>
                                        {markAdjustmentSavingId === studentId ? 'Deleting…' : 'Delete mark'}
                                      </button>
                                    </div>
                                  )
                                ) : <span className={styles.markHistoryEmpty}>Enter an original score above.</span>}
                              </td>
                              <td>
                                <details className={styles.markHistory}>
                                  <summary>History ({historyCount})</summary>
                                  {historyCount ? (
                                    <div className={styles.markHistoryList}>
                                      {(mark.markAdjustments || []).map((adjustment, adjustmentIndex) => (
                                        <div key={adjustment._id || `adjustment-${adjustmentIndex}`}>
                                          <strong>{Number(adjustment.delta) >= 0 ? '+' : ''}{adjustment.delta} marks</strong>
                                          <span>{adjustment.previousObtained} → {adjustment.adjustedObtained} obtained · final {adjustment.finalMarks}</span>
                                          <span>{adjustment.reason}</span>
                                          <small>{adjustment.adjustedByName || (String(adjustment.adjustedBy) === String(user?.id) ? user?.name : 'Staff member')}{adjustment.adjustedAt ? ` · ${new Date(adjustment.adjustedAt).toLocaleString()}` : ''}</small>
                                        </div>
                                      ))}
                                      {(mark.disciplineDeductions || []).map((deduction, deductionIndex) => (
                                        <div key={deduction._id || `deduction-${deductionIndex}`}>
                                          <strong>−{deduction.points} Dean deduction</strong>
                                          <span>{deduction.reason}</span>
                                          <small>{deduction.deductedByName || 'Dean of Discipline'}{deduction.deductedAt ? ` · ${new Date(deduction.deductedAt).toLocaleString()}` : ''}</small>
                                        </div>
                                      ))}
                                    </div>
                                  ) : <span className={styles.markHistoryEmpty}>No changes recorded.</span>}
                                </details>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className={styles.markEntryActions}>
                    <span>Original scores save automatically as you enter or change them; final marks include adjustments and Dean deductions.</span>
                    <button
                      className={`${styles.btnPrimary} ${styles.saveAssessmentMarks} ${assessmentSaveState === 'saved' ? styles.saveAssessmentMarksSaved : ''}`}
                      type="submit"
                      disabled={isSavingMark || !allAssessmentScoresEntered}
                    >
                      {assessmentSaveState === 'saved' ? <FaCheckCircle /> : <FaSave />}
                      {isSavingMark ? 'Saving original marks…' : 'Save remaining original marks'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className={styles.assessmentEmpty}>
                  <span className={styles.assessmentEmptyIcon}><FaUserGraduate /></span>
                  <strong>{activeAssessmentId ? 'No students found for this assessment' : 'Create an assessment to load the class roster'}</strong>
                  <span>{activeAssessmentId ? 'There are no enrolled students in the selected class.' : 'Once created, every enrolled student will appear here for mark entry.'}</span>
                </div>
              )}
            </section>
          </article>}

          {activeSection === 'My Classes' && <article className={`${styles.whiteCard} ${styles.classesCard}`} id="classes">
            <div className={styles.classCardHeading}>
              <div className={styles.classCardTitle}>
                <span className={styles.classCardIcon}><FaUsers /></span>
                <div>
                  <h2>My Assigned Modules</h2>
                  <p>Review your modules and open attendance for a class.</p>
                </div>
              </div>
              <span className={styles.moduleCount}>{moduleAssignments.length} {moduleAssignments.length === 1 ? 'module' : 'modules'}</span>
            </div>
            {moduleAssignments.length ? (
              <div className={styles.tableContainer}>
                <table className={`${styles.table} ${styles.classesTable}`}>
                  <thead><tr><th>Module</th><th>Code</th><th>Class</th><th>Students</th><th>Attendance</th></tr></thead>
                  <tbody>
                    {moduleAssignments.map((assignment) => (
                      <tr key={assignment._id}>
                        <td><strong className={styles.moduleName}>{assignment.name}</strong></td>
                        <td><span className={styles.moduleCode}>{assignment.code || '—'}</span></td>
                        <td><span className={styles.classBadge}>{assignment.className}</span></td>
                        <td>
                          <span className={styles.studentCount}>
                            <FaUsers />
                            {students.filter((student) => student.class === assignment.className).length}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={styles.classAttendanceButton}
                            onClick={() => {
                              setSelectedClass(assignment.className);
                              selectSection('Take Attendance');
                            }}
                          >
                            <FaCalendarCheck /> Take attendance
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <div className={styles.classesEmptyState}>
              <span className={styles.classCardIcon}><FaUsers /></span>
              <strong>No modules assigned yet</strong>
              <span>Contact the Dean of Studies to get your classes and modules assigned.</span>
            </div>}
          </article>}

          {activeSection === 'Dashboard' && <>
            <article className={styles.whiteCard}>
              <div className={styles.quickActionsHeading}>
                <div>
                  <span className={styles.sectionEyebrow}>Shortcuts</span>
                  <h2 className={styles.cardTitle}><FaBolt /> Quick actions</h2>
                </div>
                <p>Jump straight into your most-used teaching tasks.</p>
              </div>
              <div className={styles.quickActions}>
                <button type="button" className={`${styles.qaBtn} ${styles.qaBlue}`} onClick={() => selectSection('Take Attendance')}>
                  <span className={styles.qaIcon}><FaCalendarCheck /></span>
                  <span className={styles.qaText}><strong>Take attendance</strong><small>Open today’s class register</small></span>
                  <FaArrowRight className={styles.qaArrow} />
                </button>
                <button type="button" className={`${styles.qaBtn} ${styles.qaGreen}`} onClick={() => selectSection('Assessments')}>
                  <span className={styles.qaIcon}><FaChartLine /></span>
                  <span className={styles.qaText}><strong>Record a mark</strong><small>Create or update an assessment</small></span>
                  <FaArrowRight className={styles.qaArrow} />
                </button>
                <button type="button" className={`${styles.qaBtn} ${styles.qaPurple}`} onClick={() => selectSection('Messages')}>
                  <span className={styles.qaIcon}><FaEnvelope /></span>
                  <span className={styles.qaText}><strong>Message headmaster</strong><small>Send a note to school leadership</small></span>
                  <FaArrowRight className={styles.qaArrow} />
                </button>
                <button type="button" className={`${styles.qaBtn} ${styles.qaOrange}`} onClick={() => selectSection('Manage Marks')}>
                  <span className={styles.qaIcon}><FaUserGraduate /></span>
                  <span className={styles.qaText}><strong>View performance</strong><small>Track individual student progress</small></span>
                  <FaArrowRight className={styles.qaArrow} />
                </button>
              </div>
            </article>

            <section className={styles.overviewGrid} aria-label="Teaching overview">
              <article className={`${styles.whiteCard} ${styles.overviewCard}`}>
                <header className={styles.sectionHeader}>
                  <div>
                    <span className={styles.sectionEyebrow}>Teaching load</span>
                    <h2><FaBookOpen /> Your modules</h2>
                  </div>
                  <button type="button" className={styles.textButton} onClick={() => selectSection('My Classes')}>
                    View all <FaArrowRight />
                  </button>
                </header>
                {moduleAssignments.length ? (
                  <div className={styles.moduleList}>
                    {moduleAssignments.slice(0, 4).map((assignment) => (
                      <button
                        type="button"
                        className={styles.moduleRow}
                        key={assignment._id}
                        onClick={() => {
                          setSelectedClass(assignment.className);
                          selectSection('Take Attendance');
                        }}
                      >
                        <span className={styles.moduleIcon}><FaBookOpen /></span>
                        <span className={styles.moduleInfo}>
                          <strong>{assignment.name}</strong>
                          <small>{assignment.code || 'Module'} · {assignment.className}</small>
                        </span>
                        <span className={styles.moduleStudents}>
                          <FaUsers /> {students.filter((student) => student.class === assignment.className).length}
                        </span>
                        <FaChevronRight className={styles.moduleChevron} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className={styles.overviewEmpty}>
                    <span><FaBookOpen /></span>
                    <strong>No modules assigned yet</strong>
                    <p>Your assigned teaching modules will appear here.</p>
                  </div>
                )}
              </article>

              <article className={`${styles.whiteCard} ${styles.overviewCard}`}>
                <header className={styles.sectionHeader}>
                  <div>
                    <span className={styles.sectionEyebrow}>Latest updates</span>
                    <h2><FaClock /> Recent marks</h2>
                  </div>
                  <button type="button" className={styles.textButton} onClick={() => selectSection('Student Records')}>
                    View records <FaArrowRight />
                  </button>
                </header>
                {marks.length ? (
                  <div className={styles.recentList}>
                    {marks.slice(0, 4).map((mark) => {
                      const studentName = mark.student?.name || 'Student unavailable';
                      const initials = studentName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
                      const score = mark.totalMarks ? Math.round((mark.marks / mark.totalMarks) * 100) : Math.round(mark.marks);
                      return (
                        <div className={styles.recentRow} key={mark._id}>
                          <span className={styles.recentAvatar}>{initials}</span>
                          <span className={styles.recentInfo}>
                            <strong>{studentName}</strong>
                            <small>{mark.subject} · {mark.term}</small>
                          </span>
                          <span className={`${styles.scoreBadge} ${score < 60 ? styles.scoreNeedsSupport : ''}`}>{score}%</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.overviewEmpty}>
                    <span><FaClipboardList /></span>
                    <strong>No marks recorded yet</strong>
                    <p>Recent assessment results will appear here.</p>
                  </div>
                )}
              </article>
            </section>
          </>}

        </section>}

        {isLoading && <p className={styles.loadingNote}><FaBell /> Loading your teacher data…</p>}
      </main>
      {isQrModalOpen && attendanceQr && (
        <div
          className={styles.qrModalBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeAttendanceQrModal();
          }}
        >
          <section
            className={styles.qrModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="attendance-qr-title"
            aria-describedby="attendance-qr-description"
            tabIndex="-1"
            ref={attendanceQrModalRef}
          >
            <header className={styles.qrModalHeader}>
              <div className={styles.qrModalIcon}><FaQrcode /></div>
              <div>
                <h2 id="attendance-qr-title">Attendance QR check-in</h2>
                <p id="attendance-qr-description">Students in {attendanceQr.className} can scan this code to mark themselves present.</p>
              </div>
              <button
                type="button"
                className={styles.qrModalClose}
                onClick={closeAttendanceQrModal}
                disabled={isGeneratingQr}
                aria-label="Close QR check-in"
              >
                <FaTimesCircle />
              </button>
            </header>
            <div className={styles.qrModalBody}>
              <div className={`${styles.qrExpiry} ${qrSecondsRemaining <= 30 ? styles.qrExpiryUrgent : ''}`} role="status" aria-live="polite">
                <FaClock />
                {qrSecondsRemaining > 0
                  ? <>Code expires in <strong>{Math.floor(qrSecondsRemaining / 60)}:{String(qrSecondsRemaining % 60).padStart(2, '0')}</strong></>
                  : <><strong>Code expired</strong><span>Generate a new code so students can check in.</span></>}
              </div>
              <div className={`${styles.qrCodeFrame} ${qrSecondsRemaining === 0 ? styles.qrCodeFrameExpired : ''}`}>
                <QRCodeSVG
                  value={attendanceQr.token}
                  size={230}
                  level="M"
                  marginSize={2}
                  title="Attendance check-in QR code"
                  aria-label="Attendance check-in QR code"
                />
                {qrSecondsRemaining === 0 && <span>Expired</span>}
              </div>
              <p className={styles.qrModalDate}>
                <FaCalendarAlt /> {new Date(`${attendanceQr.date}T00:00:00`).toLocaleDateString(undefined, {
                  weekday: 'short',
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric'
                })}
              </p>
              <label className={styles.qrTokenLabel} htmlFor="attendance-qr-token">
                Or share the check-in code
              </label>
              <div className={styles.qrTokenRow}>
                <input
                  id="attendance-qr-token"
                  className={styles.qrTokenInput}
                  value={attendanceQr.token}
                  readOnly
                  onFocus={(event) => event.target.select()}
                />
                <button
                  type="button"
                  className={styles.qrCopyButton}
                  onClick={handleCopyAttendanceQr}
                  disabled={qrCopyState === 'copying' || qrSecondsRemaining === 0}
                >
                  {qrCopyState === 'copied' ? <FaCheck /> : <FaCopy />}
                  {qrCopyState === 'copied' ? 'Copied' : qrCopyState === 'copying' ? 'Copying…' : 'Copy'}
                </button>
              </div>
              <p className={`${styles.qrCopyFeedback} ${qrCopyState === 'error' ? styles.qrCopyFeedbackError : ''}`} role="status" aria-live="polite">
                {qrCopyState === 'copied'
                  ? 'Check-in code copied to the clipboard.'
                  : qrCopyState === 'error'
                    ? 'Copy is unavailable here. Select the code above and copy it manually.'
                    : 'Students can paste this code into QR Check-in if they cannot use their camera.'}
              </p>
            </div>
            <footer className={styles.qrModalActions}>
              <button type="button" className={styles.btnSecondary} onClick={closeAttendanceQrModal} disabled={isGeneratingQr}>
                Close
              </button>
              <button type="button" className={styles.btnPrimary} onClick={openAttendanceQrModal} disabled={isGeneratingQr}>
                <FaRedo /> {isGeneratingQr ? 'Generating…' : 'Generate new code'}
              </button>
            </footer>
          </section>
        </div>
      )}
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
                className={styles.cancelLogoutButton}
                autoFocus
                onClick={() => setLogoutDialogOpen(false)}
              >
                Cancel
              </button>
              <button type="button" className={styles.confirmLogoutButton} onClick={confirmLogout}>
                Log out
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default TeacherDashboard;
