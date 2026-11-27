const mongoose = require('mongoose');
const { COMMENT_LIMITS } = require('../models/LearnerReportComment');
const { selectAuthoritativeAttendance } = require('./attendanceRecords');

const REPORT_TERMS = ['Term 1', 'Term 2', 'Term 3'];
const COMMENT_FIELDS = Object.keys(COMMENT_LIMITS);
const REQUEST_FIELDS = ['studentId', 'academicYear', 'term'];

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const roundValue = (value) => Math.round(value * 10) / 10;
const percentage = (obtained, maximum) => (
  maximum > 0 ? roundValue((obtained / maximum) * 100) : null
);
const referenceId = (value) => String(value?._id || value || '');
const displayPercentage = (value) => Number.isFinite(value) ? `${value.toFixed(1)}%` : 'N/A';

const isValidAcademicYear = (value) => (
  typeof value === 'string'
  && /^\d{4}-\d{4}$/.test(value)
  && Number(value.slice(4)) === Number(value.slice(0, 4)) + 1
);

const getAcademicDateRange = (academicYear, term) => {
  const startYear = Number(academicYear.slice(0, 4));
  const endYear = startYear + 1;
  const ranges = {
    'Term 1': [`${startYear}-08-01`, `${endYear}-01-01`],
    'Term 2': [`${endYear}-01-01`, `${endYear}-05-01`],
    'Term 3': [`${endYear}-05-01`, `${endYear}-08-01`]
  };
  const [start, end] = ranges[term];
  return {
    start: new Date(`${start}T00:00:00.000Z`),
    end: new Date(`${end}T00:00:00.000Z`)
  };
};

const sanitizeCommentText = (value) => String(value)
  .replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

const validateCommentRequest = (body) => {
  if (!isRecord(body)) {
    return { error: 'Student and report term details are required.', fields: { _form: 'Submit a valid comment request.' } };
  }
  const fields = {};
  REQUEST_FIELDS.forEach((field) => {
    if (!Object.prototype.hasOwnProperty.call(body, field)) fields[field] = 'This field is required.';
  });
  const unknownFields = Object.keys(body).filter((field) => !REQUEST_FIELDS.includes(field));
  if (unknownFields.length) fields._form = `Unsupported field(s): ${unknownFields.join(', ')}.`;
  if (!mongoose.Types.ObjectId.isValid(body.studentId)) fields.studentId = 'Choose a valid student.';
  if (!isValidAcademicYear(body.academicYear)) fields.academicYear = 'Choose a valid academic year.';
  if (!REPORT_TERMS.includes(body.term)) fields.term = 'Choose Term 1, Term 2, or Term 3.';
  if (Object.keys(fields).length) return { error: Object.values(fields)[0], fields };
  return {
    value: {
      studentId: String(body.studentId),
      academicYear: body.academicYear,
      term: body.term
    }
  };
};

const normalizeComments = (comments, { requireContent = false } = {}) => {
  const fields = {};
  const value = {};
  if (!isRecord(comments)) return { error: 'Comment suggestions are required.', fields: { comments: 'Provide all five comment fields.' } };
  const unknownFields = Object.keys(comments).filter((field) => !COMMENT_FIELDS.includes(field));
  if (unknownFields.length) fields.comments = `Unsupported comment field(s): ${unknownFields.join(', ')}.`;
  COMMENT_FIELDS.forEach((field) => {
    if (typeof comments[field] !== 'string') {
      fields[field] = 'Enter comment text.';
      return;
    }
    const text = sanitizeCommentText(comments[field]);
    if (text.length > COMMENT_LIMITS[field]) {
      fields[field] = `Use ${COMMENT_LIMITS[field]} characters or fewer.`;
      return;
    }
    value[field] = text;
  });
  if (requireContent && Object.values(value).every((text) => !text)) {
    fields.comments = 'Write or generate at least one comment before approving.';
  }
  if (Object.keys(fields).length) return { error: Object.values(fields)[0], fields };
  return { value };
};

const validateApprovalRequest = (body) => {
  if (!isRecord(body)) {
    return { error: 'Approved comment details are required.', fields: { _form: 'Submit a valid approval.' } };
  }
  const requestValidation = validateCommentRequest({
    studentId: body.studentId,
    academicYear: body.academicYear,
    term: body.term
  });
  const commentsValidation = normalizeComments(body.comments, { requireContent: true });
  const fields = { ...requestValidation.fields, ...commentsValidation.fields };
  const allowedFields = [...REQUEST_FIELDS, 'comments'];
  const unknownFields = Object.keys(body).filter((field) => !allowedFields.includes(field));
  if (unknownFields.length) fields._form = `Unsupported field(s): ${unknownFields.join(', ')}.`;
  if (Object.keys(fields).length) {
    return { error: Object.values(fields)[0], fields };
  }
  return {
    value: {
      ...requestValidation.value,
      comments: commentsValidation.value
    }
  };
};

const deduplicateAttendance = (records = []) => selectAuthoritativeAttendance(records);

const buildCommentContext = ({ student, roster = [], marks = [], attendanceRecords = [], conductRecord = null, academicYear, term }) => {
  const studentId = referenceId(student._id);
  const rosterIds = new Set(roster.map((learner) => referenceId(learner._id)));
  const subjects = new Map();
  const validMarks = marks.filter((mark) => (
    rosterIds.has(referenceId(mark.student))
    && Number.isFinite(Number(mark.marks))
    && Number.isFinite(Number(mark.totalMarks))
    && Number(mark.totalMarks) > 0
    && Number(mark.marks) >= 0
    && Number(mark.marks) <= Number(mark.totalMarks)
  ));

  validMarks.forEach((mark) => {
    const subjectName = String(mark.subject || 'Unnamed module').trim() || 'Unnamed module';
    if (!subjects.has(subjectName)) {
      subjects.set(subjectName, {
        name: subjectName,
        obtainedMarks: 0,
        maximumMarks: 0,
        classObtainedMarks: 0,
        classMaximumMarks: 0,
        assessmentCount: 0,
        practicalAssessmentCount: 0,
        percentages: []
      });
    }
    const subject = subjects.get(subjectName);
    const obtained = Number(mark.marks);
    const maximum = Number(mark.totalMarks);
    subject.classObtainedMarks += obtained;
    subject.classMaximumMarks += maximum;
    if (referenceId(mark.student) !== studentId) return;
    const assessmentType = mark.assessment?.assessmentType || mark.testName || '';
    subject.obtainedMarks += obtained;
    subject.maximumMarks += maximum;
    subject.assessmentCount += 1;
    subject.percentages.push({
      value: roundValue((obtained / maximum) * 100),
      date: mark.createdAt ? new Date(mark.createdAt).getTime() : 0
    });
    if (/practical/i.test(String(assessmentType))) subject.practicalAssessmentCount += 1;
  });

  const subjectRows = [...subjects.values()].map((subject) => {
    subject.percentages.sort((left, right) => left.date - right.date);
    const latest = subject.percentages.at(-1)?.value ?? null;
    const previous = subject.percentages.at(-2)?.value ?? null;
    return {
      name: subject.name,
      percentage: percentage(subject.obtainedMarks, subject.maximumMarks),
      classAverage: percentage(subject.classObtainedMarks, subject.classMaximumMarks),
      assessmentCount: subject.assessmentCount,
      practicalAssessmentCount: subject.practicalAssessmentCount,
      latestPercentage: latest,
      previousPercentage: previous,
      change: latest !== null && previous !== null ? roundValue(latest - previous) : null
    };
  }).sort((left, right) => left.name.localeCompare(right.name));

  const learnerMarks = validMarks.filter((mark) => referenceId(mark.student) === studentId);
  const learnerObtained = learnerMarks.reduce((total, mark) => total + Number(mark.marks), 0);
  const learnerMaximum = learnerMarks.reduce((total, mark) => total + Number(mark.totalMarks), 0);
  const classObtained = validMarks.reduce((total, mark) => total + Number(mark.marks), 0);
  const classMaximum = validMarks.reduce((total, mark) => total + Number(mark.totalMarks), 0);
  const uniqueAttendance = deduplicateAttendance(attendanceRecords.filter((record) => referenceId(record.student) === studentId));
  const countStatus = (status) => uniqueAttendance.filter((record) => record.status === status).length;
  const present = countStatus('Present');
  const absent = countStatus('Absent');
  const late = countStatus('Late');
  const attendanceTotal = present + absent + late;

  return {
    academicYear,
    term,
    scope: 'Current class; only marks entered by the requesting teacher are included.',
    subjects: subjectRows,
    overall: {
      percentage: percentage(learnerObtained, learnerMaximum),
      classAverage: percentage(classObtained, classMaximum),
      assessmentCount: learnerMarks.length,
      assessedSubjects: subjectRows.filter((subject) => Number.isFinite(subject.percentage)).length
    },
    attendance: {
      present,
      absent,
      late,
      total: attendanceTotal,
      percentage: percentage(present, attendanceTotal)
    },
    conduct: conductRecord ? {
      obtainedMarks: conductRecord.marks,
      maximumMarks: conductRecord.maximumMarks,
      percentage: percentage(conductRecord.marks, conductRecord.maximumMarks)
    } : null,
    practical: {
      assessmentCount: subjectRows.reduce((total, subject) => total + subject.practicalAssessmentCount, 0)
    },
    dataNotes: [
      'Missing marks and attendance records are unknown, not zero.',
      'Marks are filtered by their recorded date within the selected academic term.',
      'No student names, registration numbers, incident narratives, or free-text attendance remarks are included.'
    ]
  };
};

const buildFallbackComments = (context) => {
  const assessed = context.subjects.filter((subject) => Number.isFinite(subject.percentage));
  const strongest = [...assessed].sort((left, right) => right.percentage - left.percentage);
  const weakest = [...assessed].sort((left, right) => left.percentage - right.percentage);
  const strengths = assessed.length
    ? `Recorded strengths include ${strongest.slice(0, 2).map((subject) => `${subject.name} (${displayPercentage(subject.percentage)})`).join(' and ')}. ${Number.isFinite(context.overall.percentage) ? `The weighted overall result is ${displayPercentage(context.overall.percentage)}.` : ''}`.trim()
    : 'No valid assessment results are recorded for this term. Add evidence-based strengths after reviewing class work.';
  const supportSubjects = weakest.filter((subject) => subject.percentage < 60).slice(0, 3);
  const improvements = supportSubjects.length
    ? `Prioritize revision and targeted practice in ${supportSubjects.map((subject) => `${subject.name} (${displayPercentage(subject.percentage)})`).join(', ')}. Use short retrieval exercises and review corrections with the learner.`
    : assessed.length
      ? 'Continue consistent practice and ask the learner to explain worked examples. Review any individual assessment dips even where the overall result is strong.'
      : 'Record valid assessment marks before identifying achievement gaps. Missing results must not be treated as zero.';
  const practicalWork = context.practical.assessmentCount
    ? `Practical assessment evidence is recorded for ${context.practical.assessmentCount} assessment${context.practical.assessmentCount === 1 ? '' : 's'}. Review the related scores and add specific observed skills only where evidence exists.`
    : 'No practical-work evidence is recorded for this term. Add an observation after reviewing a demonstrated task; do not infer practical skills from theory marks.';
  const conduct = context.conduct
    ? `The recorded conduct score is ${displayPercentage(context.conduct.percentage)} (${context.conduct.obtainedMarks} of ${context.conduct.maximumMarks}). Confirm the final conduct remark against school records before approval.`
    : 'No conduct score is recorded for this term. Verify conduct evidence before adding a conduct comment.';
  const attendanceNote = context.attendance.total
    ? `Attendance records show ${context.attendance.present} present, ${context.attendance.absent} absent, and ${context.attendance.late} late day${context.attendance.total === 1 ? '' : 's'}.`
    : 'No attendance records are available for this term.';
  const classTeacherRemarks = `${strengths} ${improvements} ${attendanceNote} Review these suggestions, edit them to reflect direct observation, and approve only accurate comments.`;

  return normalizeComments({
    strengths,
    improvements,
    practicalWork,
    conduct,
    classTeacherRemarks
  }, { requireContent: true }).value;
};

const selectApprovedComment = (records, studentId, term) => {
  const learnerComments = records
    .filter((record) => referenceId(record.student) === referenceId(studentId));
  if (term !== 'Annual') {
    return learnerComments.find((record) => record.term === term) || null;
  }
  return [...learnerComments].sort((left, right) => (
    new Date(right.approvedAt || 0) - new Date(left.approvedAt || 0)
  ))[0] || null;
};

const serializeApprovedComment = (record, approvedByName) => {
  if (!record) return null;
  return {
    _id: record._id,
    student: referenceId(record.student),
    className: record.className,
    academicYear: record.academicYear,
    term: record.term,
    comments: Object.fromEntries(COMMENT_FIELDS.map((field) => [field, record[field] || ''])),
    revision: record.revision,
    approvedAt: record.approvedAt,
    approvedBy: referenceId(record.approvedBy),
    approvedByName: approvedByName || record.approvedBy?.name || ''
  };
};

module.exports = {
  COMMENT_FIELDS,
  COMMENT_LIMITS,
  REPORT_TERMS,
  buildCommentContext,
  buildFallbackComments,
  getAcademicDateRange,
  normalizeComments,
  selectApprovedComment,
  serializeApprovedComment,
  validateApprovalRequest,
  validateCommentRequest
};
