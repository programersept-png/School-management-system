import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FaBookOpen, FaDownload, FaPaperclip } from 'react-icons/fa';
import api from '../services/api';
import styles from '../pages/TeacherDashboard.module.css';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'csv',
  'png', 'jpg', 'jpeg', 'webp'
];
const FILE_ACCEPT = ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(',');
const FILE_TYPE_ERROR = 'Choose a PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT, CSV, PNG, JPG, JPEG, or WEBP file.';
const CONTENT_ERROR = 'Add written instructions or attach a file.';
const INITIAL_FORM = {
  title: '',
  moduleId: '',
  className: '',
  targetType: 'class',
  studentId: '',
  gradingEnabled: false,
  assessmentId: '',
  instructions: '',
  attachment: null
};
const FIELD_IDS = {
  title: 'teacher-homework-title',
  moduleId: 'teacher-homework-module',
  className: 'teacher-homework-class',
  targetType: 'teacher-homework-target-class',
  studentId: 'teacher-homework-student',
  gradingEnabled: 'teacher-homework-grading-enabled',
  assessmentId: 'teacher-homework-assessment',
  instructions: 'teacher-homework-instructions',
  attachment: 'teacher-homework-attachment'
};
const FIELD_ORDER = Object.keys(FIELD_IDS);

const asText = (value) => String(value ?? '').trim();

const getErrorMessage = (error, fallback) => {
  const message = error?.response?.data?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
};

const formatDate = (value) => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const formatFileSize = (size) => {
  const bytes = Number(size);
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size unavailable';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / (1024 ** unitIndex);
  return `${value.toFixed(unitIndex === 0 ? 0 : 1).replace(/\.0$/, '')} ${units[unitIndex]}`;
};

const safeAttachmentFilename = (originalName, homeworkId) => {
  const fallbackId = asText(homeworkId).replace(/[^a-zA-Z0-9_-]/g, '-') || 'attachment';
  const basename = Array.from(asText(originalName).split(/[\\/]/).pop())
    .map((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127 || /[<>:"/\\|?*]/.test(character) ? '_' : character;
    })
    .join('')
    .replace(/^\.+/, '')
    .trim();
  const name = basename || `homework-${fallbackId}`;
  const extensionIndex = name.lastIndexOf('.');
  const extension = extensionIndex > 0 ? name.slice(extensionIndex).slice(0, 20) : '';
  const stem = (extensionIndex > 0 ? name.slice(0, extensionIndex) : name)
    .replace(/[. ]+$/g, '') || 'homework-attachment';
  return `${stem.slice(0, 120)}${extension}`;
};

const triggerBlobDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
};

const getAttachmentError = (file) => {
  if (!file) return '';
  const extension = file.name.trim().split('.').pop()?.toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(extension)) return FILE_TYPE_ERROR;
  if (file.size > MAX_FILE_SIZE) return 'Attachment must be 10 MB or smaller.';
  return '';
};

const validateForm = (form, moduleOptions, classOptions, classStudents, assessmentOptions) => {
  const errors = {};
  const title = asText(form.title);
  const instructions = asText(form.instructions);

  if (!title) errors.title = 'Enter a homework title.';
  else if (title.length > 120) errors.title = 'Title must be 120 characters or fewer.';

  if (!form.moduleId) errors.moduleId = 'Select a module.';
  else if (!moduleOptions.some((module) => module.id === form.moduleId)) {
    errors.moduleId = 'Select a module assigned to you.';
  }

  if (!form.className) errors.className = 'Select a class.';
  else if (!classOptions.includes(form.className)) {
    errors.className = 'Select a class assigned to this module.';
  }

  if (!['class', 'student'].includes(form.targetType)) errors.targetType = 'Select who should receive this homework.';
  if (form.targetType === 'student') {
    if (!form.studentId) errors.studentId = 'Select a student.';
    else if (!classStudents.some((student) => student.id === form.studentId)) {
      errors.studentId = 'Select a student from the selected class.';
    }
  }

  if (form.gradingEnabled) {
    if (!form.assessmentId) errors.assessmentId = 'Select an assessment for AI grading.';
    else if (!assessmentOptions.some((assessment) => assessment.id === form.assessmentId)) {
      errors.assessmentId = 'Select an assessment for this module, class, and recipient.';
    }
  }

  if (instructions.length > 5000) errors.instructions = 'Instructions must be 5,000 characters or fewer.';
  else if (!instructions && !form.attachment) errors.instructions = CONTENT_ERROR;

  const attachmentError = getAttachmentError(form.attachment);
  if (attachmentError) errors.attachment = attachmentError;

  return errors;
};

const FieldError = ({ id, message }) => (
  message ? <span id={id} className={styles.fieldError}>{message}</span> : null
);

const TeacherAssignments = ({ moduleAssignments = [], students = [] }) => {
  const formRef = useRef(null);
  const attachmentInputRef = useRef(null);
  const pendingFocusRef = useRef(null);
  const [form, setForm] = useState({ ...INITIAL_FORM });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [assignments, setAssignments] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [downloadStates, setDownloadStates] = useState({});
  const [assessmentOptions, setAssessmentOptions] = useState([]);
  const [assessmentsLoading, setAssessmentsLoading] = useState(false);
  const [assessmentsLoaded, setAssessmentsLoaded] = useState(false);
  const [assessmentsError, setAssessmentsError] = useState('');
  const [reviewDrafts, setReviewDrafts] = useState({});
  const [reviewErrors, setReviewErrors] = useState({});
  const [reviewNotices, setReviewNotices] = useState({});
  const [reviewSaving, setReviewSaving] = useState({});

  const moduleOptions = useMemo(() => {
    const options = new Map();
    (Array.isArray(moduleAssignments) ? moduleAssignments : []).forEach((assignment) => {
      const id = asText(assignment?.moduleId);
      const name = asText(assignment?.name);
      if (!id || !name || options.has(id)) return;
      options.set(id, { id, name, code: asText(assignment?.code) });
    });
    return [...options.values()].sort((left, right) => left.name.localeCompare(right.name));
  }, [moduleAssignments]);

  const classOptions = useMemo(() => (
    [...new Set((Array.isArray(moduleAssignments) ? moduleAssignments : [])
      .filter((assignment) => asText(assignment?.moduleId) === form.moduleId)
      .map((assignment) => asText(assignment?.className))
      .filter(Boolean))].sort((left, right) => left.localeCompare(right))
  ), [moduleAssignments, form.moduleId]);

  const classStudents = useMemo(() => (
    (Array.isArray(students) ? students : [])
      .filter((student) => asText(student?.class || student?.className) === form.className && asText(student?._id))
      .map((student) => ({
        id: asText(student._id),
        name: asText(student.name) || 'Student',
        studentId: asText(student.studentId)
      }))
      .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' }))
  ), [students, form.className]);

  const gradingAssessmentOptions = useMemo(() => {
    const moduleName = asText(moduleOptions.find((module) => module.id === form.moduleId)?.name).toLowerCase();
    return assessmentOptions.filter((assessment) => (
      asText(assessment.module).toLowerCase() === moduleName
      && asText(assessment.className) === form.className
      && (form.targetType !== 'student'
        || !Array.isArray(assessment.assignedStudents)
        || assessment.assignedStudents.map(asText).includes(form.studentId))
    ));
  }, [assessmentOptions, moduleOptions, form.moduleId, form.className, form.targetType, form.studentId]);

  useEffect(() => {
    if (!form.gradingEnabled || assessmentsLoaded) return undefined;
    let active = true;
    setAssessmentsLoading(true);
    setAssessmentsError('');
    api.get('/teacher/assessments')
      .then(({ data }) => {
        if (!active) return;
        if (!Array.isArray(data)) throw new Error('Unexpected assessments response');
        setAssessmentOptions(data);
        setAssessmentsLoaded(true);
      })
      .catch((loadError) => {
        if (active) setAssessmentsError(getErrorMessage(loadError, 'Unable to load assessments. Please try again.'));
      })
      .finally(() => {
        if (active) setAssessmentsLoading(false);
      });
    return () => { active = false; };
  }, [form.gradingEnabled, assessmentsLoaded]);

  useEffect(() => {
    let active = true;
    setHistoryLoading(true);
    setHistoryError('');
    api.get('/teacher/homework')
      .then(({ data }) => {
        if (!active) return;
        if (!Array.isArray(data)) throw new Error('Unexpected homework response');
        setAssignments(data);
      })
      .catch((loadError) => {
        if (active) setHistoryError(getErrorMessage(loadError, 'Unable to load assignment history. Please try again.'));
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => {
    setForm((current) => {
      const moduleExists = moduleOptions.some((module) => module.id === current.moduleId);
      const className = moduleExists && classOptions.includes(current.className) ? current.className : '';
      const studentExists = current.targetType === 'student'
        && classStudents.some((student) => student.id === current.studentId);
      const studentId = studentExists ? current.studentId : '';
      if (current.moduleId === (moduleExists ? current.moduleId : '')
        && current.className === className
        && current.studentId === studentId) {
        return current;
      }
      return {
        ...current,
        moduleId: moduleExists ? current.moduleId : '',
        className,
        studentId
      };
    });
  }, [moduleOptions, classOptions, classStudents]);

  useEffect(() => {
    if (isSaving || !pendingFocusRef.current) return;
    const fieldId = pendingFocusRef.current;
    pendingFocusRef.current = null;
    document.getElementById(fieldId)?.focus();
  }, [isSaving, fieldErrors, formError, notice]);

  const clearErrors = (fields) => {
    setFieldErrors((current) => {
      const next = { ...current };
      fields.forEach((field) => { delete next[field]; });
      return next;
    });
  };

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    clearErrors(field === 'instructions' || field === 'attachment'
      ? [field, 'instructions', 'attachment']
      : [field]);
    setNotice('');
  };

  const updateModule = (moduleId) => {
    setForm((current) => ({ ...current, moduleId, className: '', studentId: '', assessmentId: '' }));
    clearErrors(['moduleId', 'className', 'studentId', 'assessmentId']);
    setNotice('');
  };

  const updateClass = (className) => {
    setForm((current) => ({ ...current, className, studentId: '', assessmentId: '' }));
    clearErrors(['className', 'studentId', 'assessmentId']);
    setNotice('');
  };

  const updateGrading = (enabled) => {
    setForm((current) => ({ ...current, gradingEnabled: enabled, assessmentId: '' }));
    clearErrors(['gradingEnabled', 'assessmentId']);
    setNotice('');
  };

  const updateTargetType = (targetType) => {
    setForm((current) => ({ ...current, targetType, studentId: targetType === 'student' ? current.studentId : '', assessmentId: '' }));
    clearErrors(['targetType', 'studentId', 'assessmentId']);
    setNotice('');
  };

  const updateStudent = (studentId) => {
    setForm((current) => ({ ...current, studentId, assessmentId: '' }));
    clearErrors(['studentId', 'assessmentId']);
    setNotice('');
  };

  const validateField = (field) => {
    const errors = validateForm(form, moduleOptions, classOptions, classStudents, gradingAssessmentOptions);
    setFieldErrors((current) => ({ ...current, [field]: errors[field] }));
  };

  const focusFirstInvalid = (errors) => {
    const firstInvalidField = FIELD_ORDER.find((field) => errors[field]);
    if (firstInvalidField) document.getElementById(FIELD_IDS[firstInvalidField])?.focus();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSaving) return;
    setFormError('');
    setNotice('');
    const errors = validateForm(form, moduleOptions, classOptions, classStudents, gradingAssessmentOptions);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setFormError('Please correct the highlighted homework fields.');
      focusFirstInvalid(errors);
      return;
    }

    const payload = new FormData();
    payload.append('title', asText(form.title));
    payload.append('moduleId', form.moduleId);
    payload.append('className', form.className);
    payload.append('targetType', form.targetType);
    if (form.targetType === 'student') payload.append('studentId', form.studentId);
    if (form.gradingEnabled) {
      payload.append('gradingEnabled', 'true');
      payload.append('assessmentId', form.assessmentId);
    }
    payload.append('instructions', asText(form.instructions));
    if (form.attachment) payload.append('attachment', form.attachment);

    setIsSaving(true);
    try {
      const { data } = await api.post('/teacher/homework', payload);
      setForm({ ...INITIAL_FORM });
      formRef.current?.reset();
      setFieldErrors({});
      setNotice(data?.message || 'Homework assigned successfully.');
      setReloadKey((current) => current + 1);
      pendingFocusRef.current = FIELD_IDS.title;
    } catch (saveError) {
      const serverFields = saveError.response?.data?.fields;
      const errorsFromServer = {};
      if (serverFields && typeof serverFields === 'object') {
        FIELD_ORDER.forEach((field) => {
          const message = field === 'attachment'
            ? serverFields.attachment || serverFields.file
            : field === 'moduleId'
              ? serverFields.moduleId || serverFields.module
              : serverFields[field];
          if (typeof message === 'string' && message.trim()) errorsFromServer[field] = message;
        });
      }
      setFieldErrors(errorsFromServer);
      setFormError(getErrorMessage(saveError, 'Unable to assign this homework. Please try again.'));
      const firstInvalidField = FIELD_ORDER.find((field) => errorsFromServer[field]);
      pendingFocusRef.current = firstInvalidField ? FIELD_IDS[firstInvalidField] : null;
    } finally {
      setIsSaving(false);
    }
  };

  const updateReviewDraft = (submissionId, field, value) => {
    setReviewDrafts((current) => ({
      ...current,
      [submissionId]: { ...(current[submissionId] || {}), [field]: value }
    }));
    setReviewErrors((current) => ({
      ...current,
      [submissionId]: { ...(current[submissionId] || {}), [field]: '' }
    }));
    setReviewNotices((current) => ({ ...current, [submissionId]: '' }));
  };

  const handleRetryGrade = async (assignment, submission) => {
    const submissionId = asText(submission._id);
    if (!submissionId || reviewSaving[submissionId] === 'grading') return;
    setReviewSaving((current) => ({ ...current, [submissionId]: 'grading' }));
    setReviewNotices((current) => ({ ...current, [submissionId]: '' }));
    try {
      await api.post(`/teacher/homework/${encodeURIComponent(assignment._id)}/submissions/${encodeURIComponent(submissionId)}/grade`);
      setReviewNotices((current) => ({ ...current, [submissionId]: 'AI grading requested. The student will be notified when it is ready.' }));
      setReloadKey((current) => current + 1);
    } catch (gradeError) {
      setReviewNotices((current) => ({
        ...current,
        [submissionId]: getErrorMessage(gradeError, 'Unable to grade this answer right now.')
      }));
    } finally {
      setReviewSaving((current) => ({ ...current, [submissionId]: '' }));
    }
  };

  const handleApproveGrade = async (assignment, submission) => {
    const submissionId = asText(submission._id);
    if (!submissionId || reviewSaving[submissionId] === 'approving') return;
    const draft = reviewDrafts[submissionId] || {};
    const marks = draft.marks ?? submission.grade?.suggestedMarks ?? '';
    const feedback = draft.feedback ?? submission.grade?.feedback ?? '';
    const maximumMarks = Number(assignment.grading?.assessment?.maximumMarks || submission.grade?.maximumMarks);
    const errors = {};
    const numericMarks = Number(marks);
    if (marks === '' || !Number.isFinite(numericMarks)) errors.marks = 'Enter a valid official mark.';
    else if (numericMarks < 0 || numericMarks > maximumMarks) errors.marks = `Enter a mark between 0 and ${maximumMarks}.`;
    else if (Math.abs(numericMarks * 100 - Math.round(numericMarks * 100)) > 0.000001) errors.marks = 'Use no more than two decimal places.';
    if (feedback.length > 2000) errors.feedback = 'Feedback must be 2,000 characters or fewer.';
    setReviewErrors((current) => ({ ...current, [submissionId]: errors }));
    setReviewNotices((current) => ({ ...current, [submissionId]: '' }));
    if (Object.keys(errors).length) {
      document.getElementById(`homework-grade-marks-${submissionId}`)?.focus();
      return;
    }

    setReviewSaving((current) => ({ ...current, [submissionId]: 'approving' }));
    try {
      const { data } = await api.post(
        `/teacher/homework/${encodeURIComponent(assignment._id)}/submissions/${encodeURIComponent(submissionId)}/approve`,
        { marks: numericMarks, feedback }
      );
      setReviewNotices((current) => ({ ...current, [submissionId]: data?.message || 'Official mark confirmed.' }));
      setReloadKey((current) => current + 1);
    } catch (approveError) {
      const serverFields = approveError.response?.data?.fields;
      setReviewErrors((current) => ({
        ...current,
        [submissionId]: {
          marks: typeof serverFields?.marks === 'string' ? serverFields.marks : '',
          feedback: typeof serverFields?.feedback === 'string' ? serverFields.feedback : ''
        }
      }));
      setReviewNotices((current) => ({
        ...current,
        [submissionId]: getErrorMessage(approveError, 'Unable to confirm this official mark.')
      }));
    } finally {
      setReviewSaving((current) => ({ ...current, [submissionId]: '' }));
    }
  };

  const handleDownload = async (assignment) => {
    const homeworkId = asText(assignment._id);
    if (!homeworkId || downloadStates[assignment._id]?.status === 'downloading') return;
    setDownloadStates((current) => ({
      ...current,
      [assignment._id]: { status: 'downloading', message: '' }
    }));
    try {
      const { data } = await api.get(`/teacher/homework/${encodeURIComponent(homeworkId)}/attachment`, {
        responseType: 'blob'
      });
      const blob = data instanceof Blob ? data : new Blob([data], { type: assignment.attachment?.mimeType });
      triggerBlobDownload(blob, safeAttachmentFilename(assignment.attachment?.originalName, homeworkId));
      setDownloadStates((current) => ({
        ...current,
        [assignment._id]: { status: 'success', message: 'Download started.' }
      }));
    } catch (downloadError) {
      setDownloadStates((current) => ({
        ...current,
        [assignment._id]: {
          status: 'error',
          message: getErrorMessage(downloadError, 'Unable to download this attachment. Please try again.')
        }
      }));
    }
  };

  return (
    <section className={styles.homeworkSection} aria-labelledby="teacher-assignments-title">
      <div className={styles.homeworkPageHeading}>
        <div>
          <span className={styles.sectionEyebrow}>Homework</span>
          <h2 id="teacher-assignments-title">Homework &amp; assignments</h2>
          <p>Share instructions, a file, or both. Optionally link an assessment for AI-assisted grading and teacher-confirmed marks.</p>
        </div>
        <span className={styles.homeworkHeadingIcon} aria-hidden="true"><FaBookOpen /></span>
      </div>

      {notice && <div className={styles.alertSuccess} role="status">{notice}</div>}

      <div className={styles.homeworkLayout}>
        <article className={`${styles.whiteCard} ${styles.homeworkCard}`}>
          <div className={styles.homeworkCardHeader}>
            <div>
              <h3>Assign homework</h3>
              <p>Choose your module and class, then add the work students should complete.</p>
            </div>
          </div>

          <form ref={formRef} onSubmit={handleSubmit} noValidate aria-label="Assign homework" aria-busy={isSaving}>
            {formError && <div className={styles.formError} role="alert">{formError}</div>}
            {!moduleOptions.length && (
              <div className={styles.assignmentNotice}>
                <FaBookOpen aria-hidden="true" />
                <span>No modules are assigned to your account yet. Contact the Dean of Studies before assigning homework.</span>
              </div>
            )}

            <div className={styles.homeworkFormGrid}>
              <div className={`${styles.formGroup} ${styles.homeworkFullWidth}`}>
                <label htmlFor={FIELD_IDS.title}>Title</label>
                <input
                  id={FIELD_IDS.title}
                  className={`${styles.formControl} ${fieldErrors.title ? styles.formControlInvalid : ''}`}
                  type="text"
                  value={form.title}
                  onChange={(event) => updateField('title', event.target.value)}
                  onBlur={() => validateField('title')}
                  aria-invalid={Boolean(fieldErrors.title)}
                  aria-describedby={fieldErrors.title ? `${FIELD_IDS.title}-error` : undefined}
                  maxLength="120"
                  placeholder="e.g. Chapter 4 review questions"
                  disabled={isSaving}
                  required
                />
                <FieldError id={`${FIELD_IDS.title}-error`} message={fieldErrors.title} />
              </div>

              <div className={styles.formGroup}>
                <label htmlFor={FIELD_IDS.moduleId}>Module</label>
                <select
                  id={FIELD_IDS.moduleId}
                  className={`${styles.formControl} ${fieldErrors.moduleId ? styles.formControlInvalid : ''}`}
                  value={form.moduleId}
                  onChange={(event) => updateModule(event.target.value)}
                  onBlur={() => validateField('moduleId')}
                  aria-invalid={Boolean(fieldErrors.moduleId)}
                  aria-describedby={fieldErrors.moduleId ? `${FIELD_IDS.moduleId}-error` : undefined}
                  disabled={!moduleOptions.length || isSaving}
                  required
                >
                  <option value="">Select module</option>
                  {moduleOptions.map((module) => (
                    <option key={module.id} value={module.id}>
                      {module.name}{module.code ? ` (${module.code})` : ''}
                    </option>
                  ))}
                </select>
                <FieldError id={`${FIELD_IDS.moduleId}-error`} message={fieldErrors.moduleId} />
              </div>

              <div className={styles.formGroup}>
                <label htmlFor={FIELD_IDS.className}>Class</label>
                <select
                  id={FIELD_IDS.className}
                  className={`${styles.formControl} ${fieldErrors.className ? styles.formControlInvalid : ''}`}
                  value={form.className}
                  onChange={(event) => updateClass(event.target.value)}
                  onBlur={() => validateField('className')}
                  aria-invalid={Boolean(fieldErrors.className)}
                  aria-describedby={fieldErrors.className ? `${FIELD_IDS.className}-error` : undefined}
                  disabled={!classOptions.length || isSaving}
                  required
                >
                  <option value="">Select class</option>
                  {classOptions.map((className) => <option key={className} value={className}>{className}</option>)}
                </select>
                <FieldError id={`${FIELD_IDS.className}-error`} message={fieldErrors.className} />
              </div>

              <fieldset
                className={`${styles.formGroup} ${styles.homeworkFullWidth} ${styles.homeworkTargetFieldset}`}
                aria-describedby={fieldErrors.targetType ? `${FIELD_IDS.targetType}-error` : undefined}
                disabled={isSaving}
              >
                <legend>Audience</legend>
                <div className={styles.homeworkTargetOptions}>
                  <label>
                    <input
                      id={FIELD_IDS.targetType}
                      type="radio"
                      name="targetType"
                      value="class"
                      checked={form.targetType === 'class'}
                      onChange={(event) => updateTargetType(event.target.value)}
                    />
                    Whole class
                  </label>
                  <label>
                    <input
                      id="teacher-homework-target-student"
                      type="radio"
                      name="targetType"
                      value="student"
                      checked={form.targetType === 'student'}
                      onChange={(event) => updateTargetType(event.target.value)}
                    />
                    Individual student
                  </label>
                </div>
                <FieldError id={`${FIELD_IDS.targetType}-error`} message={fieldErrors.targetType} />
              </fieldset>

              {form.targetType === 'student' && (
                <div className={`${styles.formGroup} ${styles.homeworkFullWidth}`}>
                  <label htmlFor={FIELD_IDS.studentId}>Student</label>
                  <select
                    id={FIELD_IDS.studentId}
                    className={`${styles.formControl} ${fieldErrors.studentId ? styles.formControlInvalid : ''}`}
                    value={form.studentId}
                    onChange={(event) => updateStudent(event.target.value)}
                    onBlur={() => validateField('studentId')}
                    aria-invalid={Boolean(fieldErrors.studentId)}
                    aria-describedby={fieldErrors.studentId ? `${FIELD_IDS.studentId}-error` : undefined}
                    disabled={!classStudents.length || isSaving}
                    required
                  >
                    <option value="">Select student</option>
                    {classStudents.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.name}{student.studentId ? ` (${student.studentId})` : ''}
                      </option>
                    ))}
                  </select>
                  {!classStudents.length && form.className && (
                    <span className={styles.homeworkHint} id="teacher-homework-no-students">No students are available in this class.</span>
                  )}
                  <FieldError id={`${FIELD_IDS.studentId}-error`} message={fieldErrors.studentId} />
                </div>
              )}

              <div className={`${styles.formGroup} ${styles.homeworkFullWidth}`}>
                <div className={styles.homeworkGradingOption}>
                  <label>
                    <input
                      id={FIELD_IDS.gradingEnabled}
                      type="checkbox"
                      checked={form.gradingEnabled}
                      onChange={(event) => updateGrading(event.target.checked)}
                      disabled={isSaving}
                    />
                    Use AI-assisted grading
                  </label>
                  <span id="teacher-homework-grading-hint">
                    Students receive a provisional AI result and review it before you can confirm the official mark.
                  </span>
                </div>
                {form.gradingEnabled && (
                  <div className={styles.homeworkGradingFields}>
                    <label htmlFor={FIELD_IDS.assessmentId}>Graded assessment</label>
                    <select
                      id={FIELD_IDS.assessmentId}
                      className={`${styles.formControl} ${fieldErrors.assessmentId ? styles.formControlInvalid : ''}`}
                      value={form.assessmentId}
                      onChange={(event) => updateField('assessmentId', event.target.value)}
                      onBlur={() => validateField('assessmentId')}
                      aria-invalid={Boolean(fieldErrors.assessmentId)}
                      aria-describedby={`teacher-homework-grading-hint${fieldErrors.assessmentId ? ` ${FIELD_IDS.assessmentId}-error` : ''}`}
                      disabled={!form.moduleId || !form.className || assessmentsLoading || isSaving}
                      required
                    >
                      <option value="">{assessmentsLoading ? 'Loading assessments…' : 'Select assessment'}</option>
                      {gradingAssessmentOptions.map((assessment) => (
                        <option key={assessment._id} value={assessment._id}>
                          {assessment.assessmentType} {assessment.assessmentNumber} · {assessment.term} · {assessment.maximumMarks} marks
                        </option>
                      ))}
                    </select>
                    <FieldError id={`${FIELD_IDS.assessmentId}-error`} message={fieldErrors.assessmentId} />
                    {assessmentsError && (
                      <div className={styles.assignmentNotice} role="alert">
                        <span>{assessmentsError}</span>
                        <button type="button" className={styles.btnSecondary} onClick={() => setAssessmentsLoaded(false)}>Retry</button>
                      </div>
                    )}
                    {!assessmentsLoading && !assessmentsError && !gradingAssessmentOptions.length && (
                      <span className={styles.homeworkHint}>No matching assessment is available. Create one in the Assessments area first.</span>
                    )}
                  </div>
                )}
              </div>

              <div className={`${styles.formGroup} ${styles.homeworkFullWidth}`}>
                <label htmlFor={FIELD_IDS.instructions}>Written instructions</label>
                <textarea
                  id={FIELD_IDS.instructions}
                  className={`${styles.formControl} ${styles.textarea} ${fieldErrors.instructions ? styles.formControlInvalid : ''}`}
                  value={form.instructions}
                  onChange={(event) => updateField('instructions', event.target.value)}
                  onBlur={() => validateField('instructions')}
                  aria-invalid={Boolean(fieldErrors.instructions)}
                  aria-describedby={`teacher-homework-content-hint${fieldErrors.instructions ? ` ${FIELD_IDS.instructions}-error` : ''}`}
                  maxLength="5000"
                  placeholder="Explain what students need to do. Line breaks will be preserved."
                  disabled={isSaving}
                />
                <span className={styles.homeworkHint} id="teacher-homework-content-hint">Add instructions, attach a file, or provide both.</span>
                <FieldError id={`${FIELD_IDS.instructions}-error`} message={fieldErrors.instructions} />
              </div>

              <div className={`${styles.formGroup} ${styles.homeworkFullWidth}`}>
                <label htmlFor={FIELD_IDS.attachment}>Attachment (optional)</label>
                <div className={styles.homeworkFilePicker}>
                  <input
                    ref={attachmentInputRef}
                    id={FIELD_IDS.attachment}
                    className={styles.homeworkFileInput}
                    type="file"
                    accept={FILE_ACCEPT}
                    onChange={(event) => updateField('attachment', event.target.files?.[0] || null)}
                    onBlur={() => validateField('attachment')}
                    aria-invalid={Boolean(fieldErrors.attachment)}
                    aria-describedby={`teacher-homework-file-hint${fieldErrors.attachment ? ` ${FIELD_IDS.attachment}-error` : ''}`}
                    disabled={isSaving}
                    tabIndex={-1}
                  />
                  <button
                    type="button"
                    className={`${styles.homeworkFileButton} ${fieldErrors.attachment ? styles.homeworkFileButtonInvalid : ''}`}
                    onClick={() => attachmentInputRef.current?.click()}
                    disabled={isSaving}
                  >
                    <FaPaperclip aria-hidden="true" /> {form.attachment ? 'Change file' : 'Choose file'}
                  </button>
                  <span className={styles.homeworkFileName}>{form.attachment ? `${form.attachment.name} · ${formatFileSize(form.attachment.size)}` : 'No file chosen'}</span>
                </div>
                <span className={styles.homeworkHint} id="teacher-homework-file-hint">One file, up to 10 MB. Allowed: PDF, Word, PowerPoint, Excel, TXT, CSV, PNG, JPG, JPEG, or WEBP.</span>
                <FieldError id={`${FIELD_IDS.attachment}-error`} message={fieldErrors.attachment} />
              </div>
            </div>

            <div className={styles.homeworkFormActions}>
              <button type="submit" className={styles.btnPrimary} disabled={!moduleOptions.length || isSaving}>
                <FaBookOpen aria-hidden="true" /> {isSaving ? 'Assigning homework…' : 'Assign homework'}
              </button>
              <span>Students will see this in their Assignments area.</span>
            </div>
          </form>
        </article>

        <article className={`${styles.whiteCard} ${styles.homeworkCard}`}>
          <div className={styles.homeworkCardHeader}>
            <div>
              <h3>Assignment history</h3>
              <p>Homework you have previously assigned.</p>
            </div>
            {!historyLoading && !historyError && (
              <div className={styles.homeworkHistoryActions}>
                <span className={styles.moduleCount}>{assignments.length} record{assignments.length === 1 ? '' : 's'}</span>
                <button type="button" className={styles.btnSecondary} onClick={() => setReloadKey((current) => current + 1)}>Refresh</button>
              </div>
            )}
          </div>

          {historyError && (
            <div className={styles.alertError} role="alert">
              <span>{historyError}</span>
              <button type="button" className={styles.btnSecondary} onClick={() => setReloadKey((current) => current + 1)}>Retry</button>
            </div>
          )}
          {historyLoading && (
            <p className={styles.homeworkHistoryStatus} role="status">
              {assignments.length ? 'Refreshing assignment history…' : 'Loading assignment history…'}
            </p>
          )}
          {!historyLoading && !historyError && !assignments.length && (
            <div className={styles.emptyState}>No homework has been assigned yet.</div>
          )}
          {assignments.length > 0 && (
            <ul className={styles.homeworkHistoryList} aria-label="Previous homework">
              {assignments.map((assignment) => {
                const downloadState = downloadStates[assignment._id] || { status: 'idle', message: '' };
                const headingId = `teacher-homework-record-${assignment._id}`;
                const audience = assignment.targetType === 'student'
                  ? `Individual · ${assignment.targetStudent?.name || 'Student'}${assignment.targetStudent?.studentId ? ` (${assignment.targetStudent.studentId})` : ''}`
                  : 'Whole class';
                return (
                  <li key={assignment._id}>
                    <article className={styles.homeworkHistoryItem} aria-labelledby={headingId}>
                      <div className={styles.homeworkItemHeading}>
                        <h4 id={headingId}>{assignment.title}</h4>
                        <span className={styles.homeworkAudienceBadge}>{audience}</span>
                      </div>
                      <dl className={styles.homeworkMetadata}>
                        <div>
                          <dt>Module</dt>
                          <dd>{assignment.module?.name || 'Module unavailable'}{assignment.module?.code ? ` · ${assignment.module.code}` : ''}</dd>
                        </div>
                        <div>
                          <dt>Class</dt>
                          <dd>{assignment.className || '—'}</dd>
                        </div>
                        <div>
                          <dt>Recipients</dt>
                          <dd>{assignment.recipientCount ?? '—'}</dd>
                        </div>
                        <div>
                          <dt>Assigned by</dt>
                          <dd>{assignment.createdBy?.name || 'Teacher'}</dd>
                        </div>
                        <div>
                          <dt>Date</dt>
                          <dd><time dateTime={assignment.createdAt || undefined}>{formatDate(assignment.createdAt)}</time></dd>
                        </div>
                      </dl>
                      {assignment.instructions && (
                        <div className={styles.homeworkInstructions}>
                          <h5>Instructions</h5>
                          <p>{assignment.instructions}</p>
                        </div>
                      )}
                      {assignment.attachment && (
                        <div className={styles.homeworkAttachment}>
                          <FaPaperclip aria-hidden="true" />
                          <div className={styles.homeworkAttachmentInfo}>
                            <strong>{assignment.attachment.originalName}</strong>
                            <span>{formatFileSize(assignment.attachment.size)}{assignment.attachment.mimeType ? ` · ${assignment.attachment.mimeType}` : ''}</span>
                            {downloadState.status === 'error' && <span className={styles.homeworkDownloadError} role="alert">{downloadState.message}</span>}
                            {downloadState.status === 'success' && <span className={styles.homeworkDownloadStatus} role="status">{downloadState.message}</span>}
                          </div>
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            onClick={() => handleDownload(assignment)}
                            disabled={downloadState.status === 'downloading'}
                            aria-busy={downloadState.status === 'downloading'}
                            aria-label={`Download attachment for ${assignment.title}`}
                          >
                            <FaDownload aria-hidden="true" />
                            {downloadState.status === 'downloading' ? 'Downloading…' : downloadState.status === 'success' ? 'Download again' : 'Download'}
                          </button>
                        </div>
                      )}
                      <section className={styles.homeworkSubmissions} aria-label={`Submissions for ${assignment.title}`}>
                        <h5>Student submissions <span>{assignment.submissions?.length || 0}</span></h5>
                        {assignment.submissions?.length ? (
                          <ul>
                            {assignment.submissions.map((submission, index) => {
                              const submissionId = asText(submission._id);
                              const grade = submission.grade;
                              const draft = reviewDrafts[submissionId] || {};
                              const errors = reviewErrors[submissionId] || {};
                              const notice = reviewNotices[submissionId] || '';
                              const saving = reviewSaving[submissionId] || '';
                              const marksValue = draft.marks ?? grade?.suggestedMarks ?? '';
                              const feedbackValue = draft.feedback ?? grade?.feedback ?? '';
                              const gradeStatus = {
                                pending: 'Waiting to grade',
                                processing: 'AI grading in progress',
                                awaiting_student: 'Waiting for student review',
                                ready: 'Ready for teacher review',
                                failed: 'AI grading unavailable',
                                approved: 'Official mark confirmed',
                                rejected: 'AI result rejected'
                              }[grade?.status] || '';
                              return (
                                <li key={submissionId || `${submission.student?._id || 'student'}-${index}`}>
                                  <div className={styles.homeworkSubmissionHeading}>
                                    <strong>{submission.student?.name || 'Student'}{submission.student?.studentId ? ` · ${submission.student.studentId}` : ''}</strong>
                                    <time dateTime={submission.submittedAt || undefined}>{formatDate(submission.submittedAt)}</time>
                                  </div>
                                  <p>{submission.answer}</p>
                                  {grade && (
                                    <div className={`${styles.homeworkGradePanel} ${grade.status === 'approved' ? styles.homeworkGradeApproved : ''}`}>
                                      <div className={styles.homeworkGradeHeading}>
                                        <strong>AI-assisted result</strong>
                                        <span>{gradeStatus}</span>
                                      </div>
                                      {grade.status === 'awaiting_student' && (
                                        <p>The provisional result stays hidden from teachers until the student reviews it.</p>
                                      )}
                                      {grade.status === 'ready' && (
                                        <>
                                          <p><strong>Provisional AI suggestion:</strong> {grade.suggestedMarks} / {grade.maximumMarks}</p>
                                          {grade.feedback && <p>{grade.feedback}</p>}
                                          <span className={styles.homeworkHint}>
                                            Student reviewed {formatDate(grade.studentReviewedAt)}. You may edit the score and feedback before confirming.
                                          </span>
                                          <div className={styles.homeworkGradeForm}>
                                            <div>
                                              <label htmlFor={`homework-grade-marks-${submissionId}`}>Official marks</label>
                                              <input
                                                id={`homework-grade-marks-${submissionId}`}
                                                type="number"
                                                min="0"
                                                max={grade.maximumMarks}
                                                step="0.01"
                                                value={marksValue}
                                                onChange={(event) => updateReviewDraft(submissionId, 'marks', event.target.value)}
                                                aria-invalid={Boolean(errors.marks)}
                                                aria-describedby={errors.marks ? `homework-grade-marks-${submissionId}-error` : undefined}
                                                disabled={saving === 'approving'}
                                              />
                                              {errors.marks && <span id={`homework-grade-marks-${submissionId}-error`} className={styles.fieldError}>{errors.marks}</span>}
                                            </div>
                                            <div>
                                              <label htmlFor={`homework-grade-feedback-${submissionId}`}>Feedback to student</label>
                                              <textarea
                                                id={`homework-grade-feedback-${submissionId}`}
                                                rows="2"
                                                maxLength="2000"
                                                value={feedbackValue}
                                                onChange={(event) => updateReviewDraft(submissionId, 'feedback', event.target.value)}
                                                aria-invalid={Boolean(errors.feedback)}
                                                aria-describedby={errors.feedback ? `homework-grade-feedback-${submissionId}-error` : undefined}
                                                disabled={saving === 'approving'}
                                              />
                                              {errors.feedback && <span id={`homework-grade-feedback-${submissionId}-error`} className={styles.fieldError}>{errors.feedback}</span>}
                                            </div>
                                            <button
                                              type="button"
                                              className={styles.btnPrimary}
                                              onClick={() => handleApproveGrade(assignment, submission)}
                                              disabled={saving === 'approving'}
                                              aria-busy={saving === 'approving'}
                                            >
                                              {saving === 'approving' ? 'Confirming…' : 'Confirm official mark'}
                                            </button>
                                          </div>
                                        </>
                                      )}
                                      {grade.status === 'approved' && (
                                        <>
                                          <p><strong>Official mark:</strong> {grade.approvedMarks} / {grade.maximumMarks}</p>
                                          {grade.approvedFeedback && <p>{grade.approvedFeedback}</p>}
                                          <span className={styles.homeworkHint}>Confirmed {formatDate(grade.reviewedAt)}. The student has been notified.</span>
                                        </>
                                      )}
                                      {grade.status === 'failed' && (
                                        <>
                                          <p>{grade.error || 'AI grading is unavailable right now.'} You can retry or record the mark manually in Assessments.</p>
                                          <button
                                            type="button"
                                            className={styles.btnSecondary}
                                            onClick={() => handleRetryGrade(assignment, submission)}
                                            disabled={saving === 'grading'}
                                            aria-busy={saving === 'grading'}
                                          >
                                            {saving === 'grading' ? 'Grading…' : 'Retry AI grading'}
                                          </button>
                                        </>
                                      )}
                                      {['pending', 'processing'].includes(grade.status) && (
                                        <p>The student will receive a notification when the provisional result is ready.</p>
                                      )}
                                      {notice && <p className={styles.homeworkGradeNotice} role="status">{notice}</p>}
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        ) : <p className={styles.homeworkNoSubmissions}>No answers submitted yet.</p>}
                      </section>
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </div>
    </section>
  );
};

export default TeacherAssignments;
