const express = require('express');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const router = express.Router();
const Attendance = require('../models/Attendance');
const ConductMark = require('../models/ConductMark');
const Mark = require('../models/Mark');
const LearnerReportComment = require('../models/LearnerReportComment');
const Assessment = require('../models/Assessment');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const categorizeMessage = require('../utils/messageCategory');
const Module = require('../models/Module');
const ModuleAssignment = require('../models/ModuleAssignment');
const SchoolClass = require('../models/SchoolClass');
const Student = require('../models/Student');
const User = require('../models/User');
const RegistrationCode = require('../models/RegistrationCode');
const {
  generateRegistrationCode,
  hashRegistrationCode,
  getRegistrationCodeExpiry
} = require('../utils/registrationCode');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');
const { syncApprovedAdmissionsForClasses } = require('../utils/syncApprovedAdmissions');
const { TOKEN_TTL_SECONDS, createAttendanceQrToken, getToday } = require('../utils/attendanceQr');
const loadAttendanceSessionHistory = require('../utils/attendanceSessionHistory');
const {
  getAdjustmentTotal,
  getDeductionTotal,
  getFinalMarks,
  getMarkBreakdown,
  getOriginalMarks,
  roundMark
} = require('../utils/markCalculations');
const { suggestReportComments } = require('../utils/mlService');
const { hasAssessmentNumberConflict, assessmentNumberConflictMessage } = require('../utils/assessmentNumber');
const {
  buildCommentContext,
  buildFallbackComments,
  getAcademicDateRange,
  normalizeComments,
  serializeApprovedComment,
  validateApprovalRequest,
  validateCommentRequest
} = require('../utils/reportComments');
const Homework = require('../models/Homework');
const HomeworkSubmission = require('../models/HomeworkSubmission');
const {
  HomeworkGradingError,
  approveSubmission,
  gradeSubmission,
  serializeTeacherGrade
} = require('../utils/homeworkGrading');
const { uploadHomework, handleHomeworkUploadError } = require('../middleware/homeworkUpload');
const { refreshRankingsForMarks } = require('../utils/learnerAssessmentReport');
const {
  deleteHomeworkAttachment,
  generateStoredName,
  isValidObjectId,
  readHomeworkAttachment,
  serializeHomework,
  validateAttachmentFile,
  validateHomeworkInput,
  writeHomeworkAttachment
} = require('../utils/homework');

router.use(protect);

router.patch('/profile', authorize('teacher'), async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const currentPassword = req.body?.currentPassword;
  const newPassword = req.body?.newPassword;
  if (!name || name.length > 80) return res.status(400).json({ message: 'Name must be between 1 and 80 characters.' });
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: 'Enter a valid email address.' });
  }
  const changingPassword = Boolean(currentPassword || newPassword);
  if (changingPassword && (typeof currentPassword !== 'string' || !currentPassword
    || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72)) {
    return res.status(400).json({ message: 'Enter your current password and a new password of 8 to 72 characters.' });
  }

  try {
    const profile = await User.findById(req.user.id);
    if (!profile || profile.role !== 'teacher') return res.status(404).json({ message: 'Teacher account not found.' });
    const existingEmail = await User.findOne({ email, _id: { $ne: profile._id } }).select('_id').lean();
    if (existingEmail) return res.status(409).json({ message: 'That email address is already in use.' });
    if (changingPassword && !(await bcrypt.compare(currentPassword, profile.password))) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    profile.name = name;
    profile.email = email;
    if (changingPassword) profile.password = await bcrypt.hash(newPassword, 10);
    await profile.save();
    await recordActivity(req.user, {
      action: 'Teacher profile updated',
      details: 'Teacher account details were updated.',
      targetId: profile.id
    });
    res.json({ _id: profile._id, name: profile.name, email: profile.email, role: profile.role, profilePic: profile.profilePic });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'That email address is already in use.' });
    res.status(500).json({ message: error.message });
  }
});

router.get('/homework', authorize('teacher', 'headmaster'), async (req, res) => {
  try {
    const homework = await Homework.find({ createdBy: req.user.id })
      .populate('module', 'name code')
      .populate('grading.assessment')
      .populate('createdBy', 'name')
      .populate('targetStudent', 'name studentId')
      .sort({ createdAt: -1, _id: -1 })
      .limit(100)
      .lean();
    const submissions = await HomeworkSubmission.find({ homework: { $in: homework.map((item) => item._id) } })
      .populate('student', 'name studentId')
      .sort({ updatedAt: -1 })
      .lean();
    const submissionsByHomework = new Map();
    submissions.forEach((submission) => {
      const key = String(submission.homework);
      if (!submissionsByHomework.has(key)) submissionsByHomework.set(key, []);
      submissionsByHomework.get(key).push({
        _id: submission._id,
        student: submission.student ? {
          _id: submission.student._id,
          name: submission.student.name,
          studentId: submission.student.studentId
        } : null,
        answer: submission.answer,
        submittedAt: submission.updatedAt || submission.createdAt,
        grade: item.grading?.enabled ? serializeTeacherGrade(submission) : null
      });
    });
    res.json(homework.map((item) => ({
      ...serializeHomework(item),
      submissions: submissionsByHomework.get(String(item._id)) || []
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/homework', authorize('teacher', 'headmaster'), uploadHomework, handleHomeworkUploadError, async (req, res) => {
  const validation = validateHomeworkInput(req.body, Boolean(req.file));
  if (req.file) {
    const attachmentError = validateAttachmentFile(req.file);
    if (attachmentError) validation.fields.attachment = attachmentError;
  }
  if (Object.keys(validation.fields).length || !validation.value) {
    return res.status(400).json({
      message: 'Provide valid homework details, instructions or an attachment, and a recipient.',
      fields: validation.fields
    });
  }

  const { title, moduleId, className, targetType, targetStudent, instructions, grading } = validation.value;
  let storedName = null;

  try {
    const assignment = req.user.role === 'headmaster'
      ? await Module.findById(moduleId).select('name code').lean().then((module) => module ? { module } : null)
      : await ModuleAssignment.findOne({
        module: moduleId,
        teacher: req.user.id,
        className
      })
        .select('module')
        .populate('module', 'name code')
        .lean();

    if (!assignment?.module) {
      return res.status(403).json({
        message: req.user.role === 'headmaster'
          ? 'Select a module that exists in the school.'
          : 'You must be assigned this module for the selected class before creating homework.',
        fields: {
          module: req.user.role === 'headmaster' ? 'Select a valid school module.' : 'Select a module assigned to you.',
          className: req.user.role === 'headmaster' ? 'Select a class with enrolled students.' : 'Select a class assigned to this module.'
        }
      });
    }

    let recipients;
    let studentTarget = null;
    if (targetType === 'student') {
      studentTarget = await Student.findOne({ _id: targetStudent, class: className })
        .select('_id name studentId')
        .lean();
      if (!studentTarget) {
        return res.status(404).json({
          message: 'Student not found in the selected class.',
          fields: { studentId: 'Select a student from the selected class.' }
        });
      }
      recipients = [studentTarget];
    } else {
      recipients = await Student.find({ class: className })
        .select('_id')
        .sort({ name: 1 })
        .lean();
      if (!recipients.length) {
        return res.status(400).json({
          message: 'No students are enrolled in the selected class.',
          fields: { className: 'Select a class with enrolled students.' }
        });
      }
    }

    let gradingAssessment = null;
    if (grading.enabled) {
      if (req.user.role !== 'teacher') {
        return res.status(403).json({ message: 'Only teachers can create AI-graded homework.' });
      }
      gradingAssessment = await Assessment.findById(grading.assessment).lean();
      const assessmentModule = String(gradingAssessment?.module || '').trim().toLowerCase();
      const assignedModule = String(assignment.module.name || '').trim().toLowerCase();
      const assessmentStudents = Array.isArray(gradingAssessment?.assignedStudents)
        ? gradingAssessment.assignedStudents.map(String)
        : [];
      if (!gradingAssessment
        || assessmentModule !== assignedModule
        || gradingAssessment.className !== className
        || (assessmentStudents.length && recipients.some((student) => !assessmentStudents.includes(String(student._id))))) {
        return res.status(400).json({
          message: 'Select an assessment for this module, class, and recipient group.',
          fields: { assessmentId: 'Select an assessment that includes every recipient.' }
        });
      }
    }

    let attachment = null;
    if (req.file) {
      storedName = generateStoredName(req.file.originalname);
      attachment = await writeHomeworkAttachment(req.file, storedName);
    }

    let homework;
    try {
      homework = await Homework.create({
        title,
        module: moduleId,
        className,
        targetType,
        targetStudent,
        assignedStudents: recipients.map((student) => student._id),
        instructions,
        attachment,
        grading: {
          enabled: grading.enabled,
          assessment: gradingAssessment?._id || null
        },
        createdBy: req.user.id
      });
    } catch (error) {
      if (storedName) await deleteHomeworkAttachment(storedName).catch(() => {});
      throw error;
    }

    await recordActivity(req.user, {
      action: 'Homework created',
      details: `${title} was assigned to ${recipients.length} student(s) in ${className}.`,
      targetId: homework.id
    });

    return res.status(201).json(serializeHomework({
      ...homework.toObject(),
      module: assignment.module,
      grading: grading.enabled ? { enabled: true, assessment: gradingAssessment } : null,
      createdBy: req.user,
      targetStudent: studentTarget
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/homework/:id/attachment', authorize('teacher', 'headmaster'), async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: 'Homework attachment not found.' });
  }

  try {
    const homework = await Homework.findOne({ _id: req.params.id, createdBy: req.user.id })
      .select('attachment')
      .lean();
    if (!homework?.attachment) {
      return res.status(404).json({ message: 'Homework attachment not found.' });
    }

    const file = await readHomeworkAttachment(homework.attachment.storedName);
    res.attachment(homework.attachment.originalName);
    res.type(homework.attachment.mimeType);
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store'
    });
    return res.send(file);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'UNSAFE_STORED_NAME') {
      return res.status(404).json({ message: 'Homework attachment not found.' });
    }
    return res.status(500).json({ message: 'Unable to download attachment.' });
  }
});

// Keep every other endpoint on this router restricted to teachers.
router.use(authorize('teacher'));

router.post('/homework/:homeworkId/submissions/:submissionId/grade', async (req, res) => {
  if (!isValidObjectId(req.params.homeworkId) || !isValidObjectId(req.params.submissionId)) {
    return res.status(404).json({ message: 'Student submission not found.' });
  }
  try {
    const homework = await Homework.findOne({ _id: req.params.homeworkId, createdBy: req.user.id }).select('_id').lean();
    const submission = homework
      ? await HomeworkSubmission.findOne({ _id: req.params.submissionId, homework: homework._id }).select('_id').lean()
      : null;
    if (!submission) return res.status(404).json({ message: 'Student submission not found.' });
    const graded = await gradeSubmission(submission._id);
    return res.json({
      message: graded?.grade?.status === 'ready' ? 'Provisional AI result sent to the student.' : 'AI grading status updated.',
      submission: {
        answer: graded.answer,
        submittedAt: graded.updatedAt || graded.createdAt,
        grade: serializeTeacherGrade(graded)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to grade this answer right now.' });
  }
});

router.post('/homework/:homeworkId/submissions/:submissionId/approve', async (req, res) => {
  if (!isValidObjectId(req.params.homeworkId) || !isValidObjectId(req.params.submissionId)) {
    return res.status(404).json({ message: 'Student submission not found.' });
  }
  try {
    const { submission, mark } = await approveSubmission({
      homeworkId: req.params.homeworkId,
      submissionId: req.params.submissionId,
      teacherId: req.user.id,
      marks: req.body?.marks,
      feedback: req.body?.feedback
    });
    await recordActivity(req.user, {
      action: 'AI homework mark approved',
      details: `${req.params.homeworkId} result confirmed for ${submission.student}.`,
      targetId: mark.id
    });
    return res.json({
      message: 'Official mark confirmed and the student was notified.',
      submission: {
        answer: submission.answer,
        submittedAt: submission.updatedAt || submission.createdAt,
        grade: serializeTeacherGrade(submission)
      },
      mark: { ...mark.toObject(), ...getMarkBreakdown(mark) }
    });
  } catch (error) {
    if (error instanceof HomeworkGradingError) {
      return res.status(error.status).json({ message: error.message, fields: error.fields });
    }
    return res.status(500).json({ message: 'Unable to confirm this official mark.' });
  }
});

const isDateOnly = (value) => (
  typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
);

const isRecord = (value) => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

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

const isValidText = (value, maximumLength) => (
  typeof value === 'string'
  && value.trim().length > 0
  && value.trim().length <= maximumLength
);

const getDayRange = (date) => {
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
};

const getTeacherMarkAverage = async (teacherId) => {
  const [summary] = await Mark.aggregate([
    { $match: { enteredBy: new mongoose.Types.ObjectId(teacherId) } },
    {
      $project: {
        percentage: {
          $cond: [
            { $gt: [{ $ifNull: ['$totalMarks', 100] }, 0] },
            { $multiply: [{ $divide: ['$marks', { $ifNull: ['$totalMarks', 100] }] }, 100] },
            null
          ]
        }
      }
    },
    { $match: { percentage: { $ne: null } } },
    { $group: { _id: null, average: { $avg: '$percentage' } } }
  ]);
  return Math.round((summary?.average || 0) * 10) / 10;
};

const isModuleAssigned = async (teacherId, moduleName, className) => {
  const normalize = (value) => typeof value === 'string' ? value.trim().toLocaleLowerCase() : '';
  const assignments = await ModuleAssignment.find({ teacher: teacherId })
    .populate('module', 'name')
    .lean();
  return assignments.some((assignment) => (
    normalize(assignment.module?.name) === normalize(moduleName)
    && normalize(assignment.className) === normalize(className)
  ));
};

const getAssignedClassNames = async (teacherId) => {
  const [moduleClasses, classTeacherClasses] = await Promise.all([
    ModuleAssignment.distinct('className', { teacher: teacherId }),
    SchoolClass.distinct('name', { classTeacher: teacherId })
  ]);
  return [...new Set([...moduleClasses, ...classTeacherClasses])]
    .sort((left, right) => left.localeCompare(right));
};

const commentSuggestionRequests = new Map();
const allowCommentSuggestion = (teacherId) => {
  const now = Date.now();
  const recent = (commentSuggestionRequests.get(String(teacherId)) || []).filter((time) => now - time < 60000);
  if (recent.length >= 8) return false;
  recent.push(now);
  commentSuggestionRequests.set(String(teacherId), recent);
  return true;
};

const getAuthorizedCommentStudent = async (teacherId, studentId) => {
  const student = await Student.findById(studentId).select('_id studentId name class').lean();
  if (!student) return { error: 'Student not found.', status: 404 };
  const assignedClasses = await getAssignedClassNames(teacherId);
  if (!assignedClasses.includes(student.class)) {
    return { error: 'You are not assigned to this student’s class.', status: 403 };
  }
  return { student };
};

const getAcademicYear = (date = new Date()) => {
  const year = date.getUTCFullYear();
  const startYear = date.getUTCMonth() >= 7 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
};

const isValidAcademicYear = (value) => (
  typeof value === 'string'
  && /^\d{4}-\d{4}$/.test(value)
  && Number(value.slice(5)) === Number(value.slice(0, 4)) + 1
);

const serializeRegistrationCode = (record, registrationCount = 0) => ({
  _id: record.id,
  className: record.className,
  code: record.code,
  expiresAt: record.expiresAt,
  createdAt: record.createdAt,
  registrationCount,
  isActive: record.expiresAt > new Date()
});

router.get('/report-comments', async (req, res) => {
  const validation = validateCommentRequest(req.query);
  if (validation.error) return res.status(400).json({ message: validation.error, fields: validation.fields });
  try {
    const authorized = await getAuthorizedCommentStudent(req.user.id, validation.value.studentId);
    if (authorized.error) return res.status(authorized.status).json({ message: authorized.error });
    const record = await LearnerReportComment.findOne({
      student: authorized.student._id,
      academicYear: validation.value.academicYear,
      term: validation.value.term,
      approvedBy: req.user.id
    }).lean();
    res.set('Cache-Control', 'no-store');
    res.json({ record: serializeApprovedComment(record, req.user.name) });
  } catch {
    res.status(500).json({ message: 'Unable to load approved report comments.' });
  }
});

router.post('/report-comments/suggestions', async (req, res) => {
  const validation = validateCommentRequest(req.body);
  if (validation.error) return res.status(400).json({ message: validation.error, fields: validation.fields });
  if (!allowCommentSuggestion(req.user.id)) {
    return res.status(429).json({ message: 'Too many comment requests. Wait a minute and try again.' });
  }
  try {
    const authorized = await getAuthorizedCommentStudent(req.user.id, validation.value.studentId);
    if (authorized.error) return res.status(authorized.status).json({ message: authorized.error });
    const { student } = authorized;
    const { academicYear, term } = validation.value;
    const { start, end } = getAcademicDateRange(academicYear, term);
    const roster = await Student.find({ class: student.class }).select('_id').lean();
    const studentIds = roster.map((learner) => learner._id);
    const [marks, attendanceRecords, conductRecord] = await Promise.all([
      Mark.find({
        student: { $in: studentIds },
        term,
        enteredBy: req.user.id,
        createdAt: { $gte: start, $lt: end }
      })
        .select('student subject term testName marks totalMarks assessment createdAt')
        .populate('assessment', 'assessmentType')
        .sort({ createdAt: 1 })
        .limit(5000)
        .lean(),
      Attendance.find({ student: student._id, date: { $gte: start, $lt: end } })
        .select('student date status source markedByRole updatedAt createdAt')
        .sort({ updatedAt: 1, createdAt: 1 })
        .limit(5000)
        .lean(),
      ConductMark.findOne({ student: student._id, academicYear, term }).lean()
    ]);
    const context = buildCommentContext({
      student,
      roster,
      marks,
      attendanceRecords,
      conductRecord,
      academicYear,
      term
    });

    if (!context.overall.assessmentCount && !context.attendance.total && !context.conduct) {
      return res.json({
        suggestions: buildFallbackComments(context),
        source: 'template',
        warning: 'Not enough recorded data is available for AI comments. Editable templates are shown instead.',
        context
      });
    }

    try {
      const result = await suggestReportComments(context);
      const normalized = normalizeComments({
        strengths: result.suggestions?.strengths,
        improvements: result.suggestions?.improvements,
        practicalWork: result.suggestions?.practical_work,
        conduct: result.suggestions?.conduct,
        classTeacherRemarks: result.suggestions?.class_teacher_remarks
      }, { requireContent: true });
      if (normalized.error) throw new Error(normalized.error);
      res.json({ suggestions: normalized.value, source: 'ai', warning: '', context });
    } catch {
      res.json({
        suggestions: buildFallbackComments(context),
        source: 'template',
        warning: 'AI is unavailable or not configured. Editable templates were generated from the recorded data.',
        context
      });
    }
  } catch {
    res.status(500).json({ message: 'Unable to prepare report comment suggestions.' });
  }
});

router.post('/report-comments/approve', async (req, res) => {
  const validation = validateApprovalRequest(req.body);
  if (validation.error) return res.status(400).json({ message: validation.error, fields: validation.fields });
  try {
    const authorized = await getAuthorizedCommentStudent(req.user.id, validation.value.studentId);
    if (authorized.error) return res.status(authorized.status).json({ message: authorized.error });
    const { student } = authorized;
    const { academicYear, term, comments } = validation.value;
    const record = await LearnerReportComment.findOneAndUpdate(
      {
        student: student._id,
        academicYear,
        term,
        approvedBy: req.user.id
      },
      [{
        $set: {
          className: student.class,
          academicYear,
          term,
          ...comments,
          source: 'teacher-approved',
          approvedBy: new mongoose.Types.ObjectId(req.user.id),
          approvedAt: new Date(),
          revision: { $add: [{ $ifNull: ['$revision', 0] }, 1] }
        }
      }],
      { upsert: true, new: true, runValidators: true }
    );
    await recordActivity(req.user, {
      action: 'Report card comments approved',
      details: `Teacher-approved report comments saved for ${student.class}, ${term}, ${academicYear}.`,
      targetId: record.id
    });
    res.status(201).json({
      message: 'Report comments reviewed and approved.',
      record: serializeApprovedComment(record, req.user.name)
    });
  } catch {
    res.status(500).json({ message: 'Unable to save approved report comments.' });
  }
});

router.get('/registration-codes', async (req, res) => {
  try {
    const assignedClasses = await getAssignedClassNames(req.user.id);
    const records = await RegistrationCode.find({ className: { $in: assignedClasses } })
      .select('+code')
      .sort({ className: 1 })
      .lean();
    if (!assignedClasses.length) {
      res.set('Cache-Control', 'no-store');
      return res.json([]);
    }

    const counts = await Student.aggregate([
      { $match: { class: { $in: assignedClasses }, registrationSource: 'teacher_code' } },
      { $group: { _id: '$class', count: { $sum: 1 } } }
    ]);
    const countByClass = new Map(counts.map((item) => [item._id, item.count]));
    const recordByClass = new Map(records.map((record) => [record.className, record]));
    res.set('Cache-Control', 'no-store');
    res.json(assignedClasses.map((className) => {
      const record = recordByClass.get(className);
      const registrationCount = countByClass.get(className) || 0;
      return record
        ? serializeRegistrationCode(record, registrationCount)
        : { _id: null, className, code: null, expiresAt: null, createdAt: null, registrationCount, isActive: false };
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/registration-codes', async (req, res) => {
  const className = typeof req.body?.className === 'string' ? req.body.className.trim() : '';
  if (!isValidText(className, 50)) {
    return res.status(400).json({ message: 'Choose a valid class.' });
  }

  try {
    const assignedClasses = await getAssignedClassNames(req.user.id);
    if (!assignedClasses.includes(className)) {
      return res.status(403).json({ message: 'You are not assigned to this class.' });
    }

    const code = generateRegistrationCode();
    const expiresAt = getRegistrationCodeExpiry();
    const record = await RegistrationCode.findOneAndUpdate(
      { classNameKey: className.toLowerCase() },
      {
        $set: {
          className,
          code,
          codeHash: hashRegistrationCode(code),
          createdBy: req.user.id,
          expiresAt
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    ).select('+code');
    const registrationCount = await Student.countDocuments({
      class: className,
      registrationSource: 'teacher_code'
    });
    await recordActivity(req.user, {
      action: 'Student registration code created',
      details: `A registration code was generated for ${className}.`,
      targetId: record.id
    });
    res.set('Cache-Control', 'no-store').status(201).json(serializeRegistrationCode(record, registrationCount));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/modules', async (req, res) => {
  try {
    const assignments = await ModuleAssignment.find({ teacher: req.user.id })
      .populate('module', 'name code description')
      .sort({ className: 1 })
      .lean();
    res.json(assignments.filter((assignment) => assignment.module).map((assignment) => ({
      _id: assignment._id,
      moduleId: assignment.module._id,
      name: assignment.module.name,
      code: assignment.module.code,
      description: assignment.module.description,
      className: assignment.className
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/dashboard', async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  if (!isDateOnly(date)) {
    return res.status(400).json({ message: 'Date must be a valid YYYY-MM-DD date' });
  }

  try {
    const [assignedClasses, classTeacherClasses] = await Promise.all([
      getAssignedClassNames(req.user.id),
      SchoolClass.distinct('name', { classTeacher: req.user.id })
    ]);
    await syncApprovedAdmissionsForClasses(assignedClasses);
    const [students, marks, attendance, classAverage] = await Promise.all([
      assignedClasses.length
        ? Student.find({ class: { $in: assignedClasses } }).select('name studentId class stream').sort({ class: 1, name: 1 }).lean()
        : Promise.resolve([]),
      Mark.find({ enteredBy: req.user.id })
        .select('student subject term testName marks totalMarks createdAt')
        .populate('student', 'name studentId class stream')
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      (async () => {
        const { start, end } = getDayRange(date);
        return Attendance.find({
          markedBy: req.user.id,
          date: { $gte: start, $lt: end }
        }).select('status').lean();
      })(),
      getTeacherMarkAverage(req.user.id)
    ]);

    const present = attendance.filter((record) => record.status === 'Present').length;

    res.json({
      students,
      marks,
      totalStudents: students.length,
      classes: assignedClasses,
      classTeacherClasses: classTeacherClasses.sort((left, right) => left.localeCompare(right)),
      attendanceToday: {
        present,
        total: attendance.length,
        percentage: attendance.length ? Math.round((present / attendance.length) * 100) : 0
      },
      classAverage
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/attendance/history', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store').json(await loadAttendanceSessionHistory({ userId: req.user.id, role: 'teacher' }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/attendance', async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  if (!isDateOnly(date)) {
    return res.status(400).json({ message: 'Date must be a valid YYYY-MM-DD date', fields: { date: 'Enter a valid YYYY-MM-DD date.' } });
  }
  if (req.query.class !== undefined && !isValidText(req.query.class, 50)) {
    return res.status(400).json({ message: 'Class must be a valid class name', fields: { class: 'Select a valid class.' } });
  }
  const requestedClass = req.query.class?.trim();
  const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
  if (subject.length > 100) return res.status(400).json({ message: 'Subject must be 100 characters or fewer.' });

  try {
    const assignedClasses = await getAssignedClassNames(req.user.id);
    if (requestedClass && !assignedClasses.includes(requestedClass)) {
      return res.status(403).json({ message: 'You are not assigned to this class.' });
    }
    const visibleClasses = requestedClass ? [requestedClass] : assignedClasses;
    const studentQuery = { class: { $in: visibleClasses } };
    const students = await Student.find(studentQuery)
      .select('name studentId class stream')
      .sort({ name: 1 })
      .lean();
    const { start, end } = getDayRange(date);
    const records = students.length
      ? await Attendance.find({
        markedBy: req.user.id,
        student: { $in: students.map((student) => student._id) },
        date: { $gte: start, $lt: end },
        subject
      }).select('student status remarks').lean()
      : [];
    const recordByStudent = new Map(records.map((record) => [String(record.student), record]));

    res.json(students.map((student) => {
      const record = recordByStudent.get(String(student._id));
      return {
        ...student,
        attendance: record ? {
          status: record.status,
          remarks: record.remarks || ''
        } : { status: 'Present', remarks: '' }
      };
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/attendance/qr', async (req, res) => {
  const className = typeof req.body?.className === 'string' ? req.body.className.trim() : '';
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
  const date = req.body?.date;

  if (!isValidText(className, 50) || !isDateOnly(date)) {
    return res.status(400).json({ message: 'Choose a valid class and date.' });
  }
  if (date !== getToday()) {
    return res.status(400).json({ message: 'QR check-in is only available for today.' });
  }

  try {
    const assignedClasses = await getAssignedClassNames(req.user.id);
    if (!assignedClasses.includes(className)) {
      return res.status(403).json({ message: 'You are not assigned to this class.' });
    }

    const token = createAttendanceQrToken({ teacherId: req.user.id, className, date, subject });
    res.set('Cache-Control', 'no-store').json({
      token,
      expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString(),
      serverTime: new Date().toISOString(),
      className,
      subject,
      date
    });
  } catch (error) {
    res.status(500).json({ message: 'Unable to create the attendance QR code.' });
  }
});

router.post('/attendance', async (req, res) => {
  if (!isRecord(req.body)) {
    return res.status(400).json({ message: 'Attendance details are required', fields: { records: 'Submit valid attendance records.' } });
  }
  const { records, date = new Date().toISOString().slice(0, 10) } = req.body;
  const subject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
  if (subject.length > 100) return res.status(400).json({ message: 'Subject must be 100 characters or fewer.' });
  const allowedStatuses = ['Present', 'Absent', 'Late'];
  const fields = {};
  if (!isDateOnly(date)) fields.date = 'Enter a valid YYYY-MM-DD date.';
  if (!Array.isArray(records) || records.length === 0 || records.length > 500) {
    fields.records = 'Submit between 1 and 500 attendance records.';
  }
  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'A valid date and between 1 and 500 attendance records are required', fields });
  }
  if (records.some((record) => (
    !isRecord(record)
    || !mongoose.Types.ObjectId.isValid(record.studentId)
    || !allowedStatuses.includes(record.status)
    || (record.remarks !== undefined && (typeof record.remarks !== 'string' || record.remarks.length > 250))
  ))) {
    return res.status(400).json({
      message: 'Each record needs a valid student, status, and remarks of at most 250 characters',
      fields: { records: 'Check each student ID, attendance status, and 250-character remark limit.' }
    });
  }

  const studentIds = records.map((record) => String(record.studentId));
  if (new Set(studentIds).size !== studentIds.length) {
    return res.status(400).json({ message: 'Attendance may only include each student once', fields: { records: 'Each student may appear only once.' } });
  }

  try {
    const assignedClasses = await getAssignedClassNames(req.user.id);
    const students = await Student.find({ _id: { $in: studentIds } }).select('_id class').lean();
    if (students.length !== studentIds.length) {
      return res.status(404).json({ message: 'One or more students could not be found' });
    }
    if (students.some((student) => !assignedClasses.includes(student.class))) {
      return res.status(403).json({ message: 'You are not assigned to take attendance for one or more students.' });
    }

    const { start, end } = getDayRange(date);
    await Attendance.bulkWrite(records.map((record) => ({
      updateOne: {
        filter: {
          student: record.studentId,
          markedBy: req.user.id,
          date: start,
          subject
        },
        update: {
          $set: {
            student: record.studentId,
            markedBy: req.user.id,
            date: start,
            status: record.status,
            remarks: (record.remarks || '').trim(),
            subject,
            markedByRole: 'teacher',
            source: 'teacher'
          }
        },
        upsert: true
      }
    })));

    await recordActivity(req.user, {
      action: 'Attendance recorded',
      details: `${records.length} student attendance record(s) were submitted.`,
      targetId: date
    });
    try {
      const headmasters = await User.find({ role: 'headmaster' }).select('_id').lean();
      if (headmasters.length) {
        const classNames = [...new Set(students.map((student) => student.class).filter(Boolean))];
        const classDescription = classNames.length ? ` in ${classNames.join(', ')}` : '';
        await Notification.insertMany(headmasters.map(({ _id }) => ({
          recipient: _id,
          title: 'Class attendance recorded',
          message: `${req.user.name || 'A teacher'} recorded attendance for ${records.length} student(s)${classDescription} on ${date}.`,
          type: 'attendance'
        })));
      }
    } catch (notificationError) {
      console.error('Unable to notify headmasters about attendance:', notificationError.message);
    }
    const attendance = await Attendance.find({
      markedBy: req.user.id,
      date: { $gte: start, $lt: end }
    }).select('status').lean();
    const present = attendance.filter((record) => record.status === 'Present').length;
    res.json({
      message: 'Attendance saved successfully',
      saved: records.length,
      attendanceToday: {
        present,
        total: attendance.length,
        percentage: attendance.length ? Math.round((present / attendance.length) * 100) : 0
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/assessments', authorize('teacher', 'headmaster'), async (req, res) => {
  try {
    const assignments = await ModuleAssignment.find({ teacher: req.user.id })
      .populate('module', 'name')
      .lean();
    await syncApprovedAdmissionsForClasses(assignments.map((assignment) => assignment.className));
    const assessmentFilters = req.user.role === 'headmaster' ? [{ createdBy: req.user.id }] : [];
    assignments.forEach((assignment) => {
      if (assignment.module?.name && assignment.className) {
        const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        assessmentFilters.push({
          module: new RegExp(`^${escapeRegex(assignment.module.name.trim())}$`, 'i'),
          className: new RegExp(`^${escapeRegex(assignment.className.trim())}$`, 'i')
        });
      }
    });
    const assessmentScope = assessmentFilters.length ? { $or: assessmentFilters } : { _id: { $exists: false } };
    const assessments = await Assessment.find({ ...assessmentScope, deliveryMode: { $ne: 'online' } })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    const assessmentIds = assessments.map((assessment) => assessment._id);
    const studentIds = [...new Set(assessments.flatMap((assessment) => (
      (Array.isArray(assessment.assignedStudents) ? assessment.assignedStudents : [])
        .map((studentId) => String(studentId))
    )))];
    // Offline assessment rosters must follow the current class roster. Students
    // can be admitted or assigned to a class after an assessment is created.
    const currentRosterClasses = [...new Set(assessments
      .filter((assessment) => assessment.deliveryMode !== 'online')
      .map((assessment) => assessment.className))];
    const studentFilters = [];
    if (studentIds.length) studentFilters.push({ _id: { $in: studentIds } });
    if (currentRosterClasses.length) studentFilters.push({ class: { $in: currentRosterClasses } });

    const [students, marks] = await Promise.all([
      studentFilters.length
        ? Student.find({ $or: studentFilters }).select('name studentId class stream').sort({ class: 1, name: 1 }).lean()
        : Promise.resolve([]),
      assessmentIds.length
        ? Mark.find({
          assessment: { $in: assessmentIds },
          enteredBy: req.user.id
        }).select('assessment student originalMarks marks totalMarks markAdjustments disciplineDeductions updatedAt').lean()
        : Promise.resolve([])
    ]);
    const studentById = new Map(students.map((student) => [String(student._id), student]));
    const studentsByClass = new Map();
    students.forEach((student) => {
      if (!studentsByClass.has(student.class)) studentsByClass.set(student.class, []);
      studentsByClass.get(student.class).push(student);
    });
    const marksByAssessment = new Map();
    marks.forEach((mark) => {
      const assessmentId = String(mark.assessment);
      if (!marksByAssessment.has(assessmentId)) marksByAssessment.set(assessmentId, []);
      marksByAssessment.get(assessmentId).push({
        ...mark,
        ...getMarkBreakdown(mark),
        markAdjustments: (mark.markAdjustments || []).map((adjustment) => ({
          ...adjustment,
          adjustedByName: ''
        })),
        disciplineDeductions: (mark.disciplineDeductions || []).map((deduction) => ({
          ...deduction,
          deductedByName: ''
        }))
      });
    });
    const staffIds = [...new Set(marks.flatMap((mark) => [
      ...(mark.markAdjustments || []).map((adjustment) => String(adjustment.adjustedBy)),
      ...(mark.disciplineDeductions || []).map((deduction) => String(deduction.deductedBy))
    ]).filter(Boolean))];
    const staff = staffIds.length ? await User.find({ _id: { $in: staffIds } }).select('name').lean() : [];
    const staffNames = new Map(staff.map((person) => [String(person._id), person.name]));
    marksByAssessment.forEach((assessmentMarks) => assessmentMarks.forEach((mark) => {
      mark.markAdjustments.forEach((adjustment) => {
        adjustment.adjustedByName = staffNames.get(String(adjustment.adjustedBy)) || 'Former staff member';
      });
      mark.disciplineDeductions.forEach((deduction) => {
        deduction.deductedByName = staffNames.get(String(deduction.deductedBy)) || 'Former staff member';
      });
    }));

    res.json(assessments.map((assessment) => {
      const assessmentMarks = marksByAssessment.get(String(assessment._id)) || [];
      const assignedStudents = Array.isArray(assessment.assignedStudents) ? assessment.assignedStudents : [];
      const assessmentStudents = assessment.deliveryMode === 'online' && assignedStudents.length
        ? assignedStudents.map((studentId) => studentById.get(String(studentId))).filter(Boolean)
        : studentsByClass.get(assessment.className) || [];
      return {
        ...assessment,
        assignedStudents: assessmentStudents.map((student) => student._id),
        students: assessmentStudents,
        marks: assessmentMarks,
        savedCount: assessmentMarks.length
      };
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/assessments', authorize('teacher', 'headmaster'), async (req, res) => {
  if (!isRecord(req.body)) {
    return res.status(400).json({ message: 'Assessment details are required', fields: {} });
  }
  const { module, className, assessmentType, assessmentCategory = 'Formative Assessment', term, maximumMarks, assessmentNumber, description } = req.body;
  const parsedMaximumMarks = Number(maximumMarks);
  const allowedTypes = ['CAT', 'COCA'];
  const allowedCategories = Assessment.ASSESSMENT_CATEGORIES;
  const allowedTerms = ['Term 1', 'Term 2', 'Term 3'];
  const allowedAssessmentNumbers = Array.from({ length: 10 }, (_, index) => `Assessment ${index + 1}`);
  const fields = {};

  if (!isValidText(module, 80)) fields.module = 'Enter a module name of 80 characters or fewer.';
  if (!isValidText(className, 50)) fields.className = 'Enter a class name of 50 characters or fewer.';
  if (!allowedTypes.includes(assessmentType)) fields.assessmentType = 'Select a valid assessment type.';
  if (!allowedCategories.includes(assessmentCategory)) fields.assessmentCategory = 'Select a valid assessment category.';
  if (!allowedTerms.includes(term)) fields.term = 'Select Term 1, Term 2, or Term 3.';
  if (!isNumericInput(maximumMarks)) fields.maximumMarks = 'Enter a valid maximum mark.';
  else if (parsedMaximumMarks <= 0) fields.maximumMarks = 'Maximum marks must be greater than zero.';
  else if (!hasAtMostTwoDecimalPlaces(parsedMaximumMarks)) fields.maximumMarks = 'Use no more than two decimal places.';
  if (!allowedAssessmentNumbers.includes(assessmentNumber)) fields.assessmentNumber = 'Select an assessment number from 1 to 10.';
  if (!isValidText(description, 5000)) fields.description = 'Enter a description of 5,000 characters or fewer.';

  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'Provide all assessment fields with valid values', fields });
  }

  try {
    if (!(await isModuleAssigned(req.user.id, module.trim(), className.trim()))) {
      return res.status(403).json({
        message: 'You must be assigned this module for the selected class before creating an assessment.',
        fields: { module: 'Select a module assigned to you.', className: 'Select a class assigned to this module.' }
      });
    }
    if (await hasAssessmentNumberConflict(Assessment, {
      module, className, assessmentType, assessmentCategory, term, assessmentNumber
    })) {
      return res.status(409).json({
        message: assessmentNumberConflictMessage,
        fields: { assessmentNumber: assessmentNumberConflictMessage }
      });
    }
    await syncApprovedAdmissionsForClasses([className.trim()]);
    const assignedStudents = await Student.find({ class: className.trim() })
      .select('_id name studentId class stream')
      .sort({ name: 1 })
      .lean();
    if (!assignedStudents.length) {
      return res.status(400).json({ message: 'No students are enrolled in the selected class.' });
    }
    const assessment = await Assessment.create({
      module: module.trim(),
      className: className.trim(),
      assessmentType,
      assessmentCategory,
      term,
      maximumMarks: parsedMaximumMarks,
      assessmentNumber: assessmentNumber.trim(),
      description: description.trim(),
      assignedStudents: assignedStudents.map((student) => student._id),
      createdBy: req.user.id
    });
    await recordActivity(req.user, {
      action: 'Assessment created',
      details: `${module.trim()} - ${assessmentCategory} (${assessmentType} ${assessmentNumber.trim()}) was created for ${className.trim()}.`,
      targetId: assessment.id
    });
    res.status(201).json({
      message: 'Assessment created successfully',
      assessment,
      students: assignedStudents
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/assessments/:assessmentId', authorize('teacher', 'headmaster'), async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.assessmentId)) {
    return res.status(400).json({ message: 'Select a valid assessment.' });
  }
  try {
    const assessment = await Assessment.findById(req.params.assessmentId);
    if (!assessment) return res.status(404).json({ message: 'Assessment not found.' });
    if (assessment.deliveryMode === 'online') {
      return res.status(409).json({ message: 'Online assessments must be deleted from the Online Assessments page.' });
    }
    if (req.user.role !== 'headmaster' && !(await isModuleAssigned(req.user.id, assessment.module, assessment.className))) {
      return res.status(403).json({ message: 'You are not assigned to teach this module for the selected class.' });
    }
    const marks = await Mark.find({ assessment: assessment._id });
    await Mark.deleteMany({ assessment: assessment._id });
    await Assessment.deleteOne({ _id: assessment._id });
    if (marks.length) await refreshRankingsForMarks(marks);
    await recordActivity(req.user, {
      action: 'Assessment deleted',
      details: `${assessment.module} - ${assessment.assessmentType} ${assessment.assessmentNumber} for ${assessment.className} deleted with ${marks.length} saved mark(s).`,
      targetId: assessment.id
    });
    return res.json({ message: 'Assessment and its saved marks deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

router.post('/marks/bulk', authorize('teacher', 'headmaster'), async (req, res) => {
  if (!isRecord(req.body)) {
    return res.status(400).json({ message: 'Assessment mark details are required', fields: {} });
  }
  const { assessmentId, term, records } = req.body;
  const fields = {};

  if (!mongoose.Types.ObjectId.isValid(assessmentId)) fields.assessmentId = 'Select a valid assessment.';
  if (!isValidText(term, 40)) fields.term = 'Enter a valid term.';
  if (!Array.isArray(records) || records.length === 0 || records.length > 500) {
    fields.records = 'Submit between 1 and 500 student marks.';
  }
  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'Provide a valid assessment, term, and student marks', fields });
  }

  if (records.some((record) => (
    !isRecord(record)
    || !mongoose.Types.ObjectId.isValid(record.studentId)
    || !isNumericInput(record.marks)
    || !hasAtMostTwoDecimalPlaces(record.marks)
  ))) {
    return res.status(400).json({
      message: 'Each mark needs a valid student and numeric score with at most two decimal places',
      fields: { records: 'Check each student ID and score. Scores must use at most two decimal places.' }
    });
  }

  try {
    const assessment = await Assessment.findById(assessmentId);
    if (!assessment) return res.status(404).json({ message: 'Assessment not found', fields: { assessmentId: 'Assessment not found.' } });
    if (assessment.deliveryMode === 'online') return res.status(409).json({ message: 'Online assessment marks are managed through the review and publish workflow.' });
    if (term.trim() !== assessment.term) {
      return res.status(400).json({ message: 'The term must match the selected assessment', fields: { term: 'The term must match the selected assessment.' } });
    }

    const className = assessment.className;
    const subject = assessment.module;
    const testName = `${assessment.assessmentType} ${assessment.assessmentNumber}`;
    const parsedTotal = assessment.maximumMarks;
    const studentIds = records.map((record) => String(record.studentId));
    if (new Set(studentIds).size !== studentIds.length) {
      return res.status(400).json({ message: 'Each student may appear only once in this assessment', fields: { records: 'Each student may appear only once.' } });
    }

    if (!(await isModuleAssigned(req.user.id, subject, className.trim()))) {
      return res.status(403).json({ message: 'You are not assigned to teach this module for the selected class.' });
    }
    const parsedRecords = records.map((record) => {
      const parsedMarks = Number(record.marks);
      return {
        studentId: record.studentId,
        marks: parsedMarks,
        valid: record.marks !== ''
          && record.marks !== null
          && record.marks !== undefined
          && Number.isFinite(parsedMarks)
          && parsedMarks >= 0
          && parsedMarks <= parsedTotal
      };
    });

    if (parsedRecords.some((record) => !record.valid)) {
      return res.status(400).json({
        message: `All scores must be numbers between 0 and ${parsedTotal}`,
        fields: { records: `Every score must be between 0 and ${parsedTotal}.` }
      });
    }

    const students = await Student.find({
      _id: { $in: studentIds },
      class: className.trim()
    }).select('_id name').lean();
    if (students.length !== studentIds.length) {
      return res.status(400).json({ message: 'One or more students do not belong to the selected class', fields: { records: 'Every student must belong to the selected class.' } });
    }

    const existingMarks = await Mark.find({
      assessment: assessment.id,
      enteredBy: req.user.id,
      student: { $in: studentIds }
    }).lean();
    const existingByStudent = new Map(existingMarks.map((mark) => [String(mark.student), mark]));
    await Mark.bulkWrite(parsedRecords.map((record) => {
      const existing = existingByStudent.get(String(record.studentId));
      const update = {
        $set: {
          subject: subject.trim(),
          term: term.trim(),
          testName: testName.trim(),
          totalMarks: parsedTotal,
          enteredBy: new mongoose.Types.ObjectId(req.user.id),
          assessment: new mongoose.Types.ObjectId(assessment.id)
        }
      };
      if (existing) {
        if (Math.abs(getOriginalMarks(existing) - record.marks) > 0.000001
          || !Number.isFinite(Number(existing.originalMarks))) {
          update.$set.originalMarks = record.marks;
          update.$set.marks = roundMark(record.marks + getAdjustmentTotal(existing) - getDeductionTotal(existing));
        }
      } else {
        update.$setOnInsert = {
          originalMarks: record.marks,
          marks: record.marks
        };
      }
      return {
        updateOne: {
          filter: {
            assessment: assessment.id,
            student: record.studentId,
            enteredBy: req.user.id
          },
          update,
          upsert: true
        }
      };
    }), { ordered: false });

    const storedMarks = await Mark.find({
      assessment: assessment.id,
      enteredBy: req.user.id,
      student: { $in: studentIds }
    }).sort({ updatedAt: -1 }).lean();
    const marksByStudent = new Map();
    storedMarks.forEach((mark) => {
      const studentId = String(mark.student);
      if (!marksByStudent.has(studentId)) marksByStudent.set(studentId, mark);
    });
    const savedMarks = [...marksByStudent.values()].map((mark) => ({
      ...mark,
      ...getMarkBreakdown(mark)
    }));
    try {
      await refreshRankingsForMarks(storedMarks);
    } catch (rankingError) {
      console.error('Unable to refresh academic positions after saving marks:', rankingError);
    }

    await recordActivity(req.user, {
      action: 'Assessment marks recorded',
      details: `${subject.trim()} - ${testName.trim()} was saved or updated for ${savedMarks.length} student(s).`,
      targetId: assessment.id
    });

    res.status(200).json({
      message: `${savedMarks.length} student mark(s) saved successfully`,
      saved: savedMarks.length,
      marks: savedMarks,
      classAverage: await getTeacherMarkAverage(req.user.id)
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/marks/adjustments', authorize('teacher', 'headmaster'), async (req, res) => {
  if (!isRecord(req.body)) {
    return res.status(400).json({ message: 'Mark adjustment details are required', fields: {} });
  }
  const { assessmentId, studentId, delta, reason } = req.body;
  const parsedDelta = Number(delta);
  const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
  const fields = {};

  if (!mongoose.Types.ObjectId.isValid(assessmentId)) fields.assessmentId = 'Select a valid assessment.';
  if (!mongoose.Types.ObjectId.isValid(studentId)) fields.studentId = 'Select a valid student.';
  if (!isNumericInput(delta) || !hasAtMostTwoDecimalPlaces(delta) || parsedDelta === 0) {
    fields.delta = 'Enter a positive or negative adjustment that is not zero.';
  }
  if (!isValidText(reason, 500)) fields.reason = 'Enter a reason of 500 characters or fewer.';
  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'Provide a valid student, adjustment, and reason', fields });
  }

  try {
    const assessment = await Assessment.findById(assessmentId).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found.', fields: { assessmentId: 'Assessment not found.' } });
    if (assessment.deliveryMode === 'online') return res.status(409).json({ message: 'Use the online assessment review workflow to adjust published results.' });
    if (!(await isModuleAssigned(req.user.id, assessment.module, assessment.className))) {
      return res.status(403).json({ message: 'You are not assigned to teach this module for the selected class.' });
    }
    const student = await Student.findOne({ _id: studentId, class: assessment.className }).select('_id').lean();
    if (!student) return res.status(400).json({ message: 'The student does not belong to this assessment class.', fields: { studentId: 'Choose a student in this class.' } });
    const mark = await Mark.findOne({ assessment: assessment.id, student: studentId, enteredBy: req.user.id });
    if (!mark) return res.status(400).json({ message: 'Record the original obtained mark before adjusting it.' });

    const originalMarks = getOriginalMarks(mark);
    const previousObtained = roundMark(originalMarks + getAdjustmentTotal(mark));
    const adjustedObtained = roundMark(previousObtained + parsedDelta);
    if (adjustedObtained < 0 || adjustedObtained > assessment.maximumMarks) {
      return res.status(400).json({
        message: `The adjusted obtained mark must remain between 0 and ${assessment.maximumMarks}.`,
        fields: { delta: `Final obtained marks must remain between 0 and ${assessment.maximumMarks}.` }
      });
    }

    const previousFinalMarks = getFinalMarks(mark);
    mark.markAdjustments.push({
      delta: roundMark(parsedDelta),
      previousObtained,
      adjustedObtained,
      previousFinalMarks,
      finalMarks: roundMark(Math.max(0, Math.min(assessment.maximumMarks, adjustedObtained - getDeductionTotal(mark)))),
      reason: normalizedReason,
      adjustedBy: req.user.id,
      adjustedAt: new Date()
    });
    mark.marks = mark.markAdjustments[mark.markAdjustments.length - 1].finalMarks;
    await mark.save();
    await refreshRankingsForMarks([mark]);

    await recordActivity(req.user, {
      action: 'Assessment mark adjusted',
      details: `${assessment.module} - ${assessment.assessmentType} ${assessment.assessmentNumber} adjusted by ${roundMark(parsedDelta)} for ${studentId}. Reason: ${normalizedReason}`,
      targetId: mark.id
    });
    res.status(201).json({
      message: 'Mark adjustment saved successfully.',
      mark: { ...mark.toObject(), ...getMarkBreakdown(mark) }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/marks/:markId', authorize('teacher', 'headmaster'), async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.markId)) {
    return res.status(400).json({ message: 'Select a valid mark.' });
  }
  try {
    const mark = await Mark.findById(req.params.markId);
    if (!mark) return res.status(404).json({ message: 'Mark not found.' });
    if (!mark.assessment) return res.status(409).json({ message: 'Only marks attached to an assessment can be removed here.' });
    const assessment = await Assessment.findById(mark.assessment).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found.' });
    if (assessment.deliveryMode === 'online') return res.status(409).json({ message: 'Online assessment marks are managed through the review workflow.' });
    if (!(await isModuleAssigned(req.user.id, assessment.module, assessment.className))) {
      return res.status(403).json({ message: 'You are not assigned to teach this module for the selected class.' });
    }
    await Mark.deleteOne({ _id: mark._id });
    await refreshRankingsForMarks([mark]);
    await recordActivity(req.user, {
      action: 'Assessment mark deleted',
      details: `${assessment.module} - ${assessment.assessmentType} ${assessment.assessmentNumber} mark deleted for ${mark.student}.`,
      targetId: mark.id
    });
    return res.json({ message: 'Assessment mark deleted successfully.', markId: mark.id });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

router.post('/marks', authorize('teacher', 'headmaster'), async (req, res) => {
  if (!isRecord(req.body)) {
    return res.status(400).json({ message: 'Student mark details are required', fields: {} });
  }
  const { studentId, subject, term, testName, marks, totalMarks } = req.body;
  const parsedMarks = Number(marks);
  const parsedTotal = Number(totalMarks);
  const fields = {};

  if (!mongoose.Types.ObjectId.isValid(studentId)) fields.studentId = 'Select a valid student.';
  if (!isValidText(subject, 80)) fields.subject = 'Enter a subject of 80 characters or fewer.';
  if (!isValidText(term, 40)) fields.term = 'Enter a term of 40 characters or fewer.';
  if (!isValidText(testName, 100)) fields.testName = 'Enter an assessment name of 100 characters or fewer.';
  if (!isNumericInput(marks) || !hasAtMostTwoDecimalPlaces(marks)) fields.marks = 'Enter a valid score with at most two decimal places.';
  if (!isNumericInput(totalMarks) || !hasAtMostTwoDecimalPlaces(totalMarks)) fields.totalMarks = 'Enter valid maximum marks with at most two decimal places.';
  if (!fields.marks && !fields.totalMarks) {
    if (parsedTotal <= 0) fields.totalMarks = 'Maximum marks must be greater than zero.';
    if (parsedMarks < 0 || parsedMarks > parsedTotal) fields.marks = `Score must be between 0 and ${parsedTotal}.`;
  }
  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'Provide a student, subject, term, assessment name, and valid marks', fields });
  }

  try {
    const student = await Student.findById(studentId).select('_id class');
    if (!student) return res.status(404).json({ message: 'Student not found', fields: { studentId: 'Student not found.' } });
    if (!(await isModuleAssigned(req.user.id, subject.trim(), student.class))) {
      return res.status(403).json({ message: 'You are not assigned to teach this module for the student’s class.', fields: { subject: 'Select a module assigned to this student’s class.' } });
    }

    const mark = await Mark.create({
      student: studentId,
      subject: subject.trim(),
      term: term.trim(),
      testName: testName.trim(),
      marks: parsedMarks,
      originalMarks: parsedMarks,
      totalMarks: parsedTotal,
      enteredBy: req.user.id
    });
    await refreshRankingsForMarks([mark]);
    await recordActivity(req.user, {
      action: 'Assessment mark recorded',
      details: `${subject.trim()} mark recorded for ${testName.trim()}.`,
      targetId: mark.id
    });
    res.status(201).json({
      ...mark.toObject(),
      classAverage: await getTeacherMarkAverage(req.user.id)
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/conduct', async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  const term = typeof req.query.term === 'string' ? req.query.term.trim() : '';
  const academicYear = typeof req.query.academicYear === 'string' ? req.query.academicYear.trim() : '';
  if (!className || !['Term 1', 'Term 2', 'Term 3'].includes(term) || !isValidAcademicYear(academicYear)) {
    return res.status(400).json({ message: 'Choose a valid class, term, and academic year.' });
  }

  try {
    const assignedClasses = await getAssignedClassNames(req.user.id);
    if (!assignedClasses.includes(className)) {
      return res.status(403).json({ message: 'You are not assigned to this class.' });
    }
    const [students, records] = await Promise.all([
      Student.find({ class: className }).select('_id studentId name class').sort({ name: 1 }).lean(),
      ConductMark.find({ className, term, academicYear }).lean()
    ]);
    const recordByStudent = new Map(records.map((record) => [String(record.student), record]));
    const staffIds = [...new Set(records.flatMap((record) => [
      String(record.enteredBy),
      ...(record.adjustments || []).map((adjustment) => String(adjustment.adjustedBy))
    ]).filter(Boolean))];
    const staff = staffIds.length ? await User.find({ _id: { $in: staffIds } }).select('name').lean() : [];
    const staffNames = new Map(staff.map((person) => [String(person._id), person.name]));
    res.json({
      className,
      term,
      academicYear,
      students: students.map((student) => {
        const record = recordByStudent.get(String(student._id));
        return {
          ...student,
          conduct: record ? {
            ...record,
            enteredByName: staffNames.get(String(record.enteredBy)) || 'Former staff member',
            adjustments: (record.adjustments || []).map((adjustment) => ({
              ...adjustment,
              adjustedByName: staffNames.get(String(adjustment.adjustedBy)) || 'Former staff member'
            }))
          } : null
        };
      })
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/conduct', async (req, res) => {
  if (!isRecord(req.body)) {
    return res.status(400).json({ message: 'Conduct mark details are required.', fields: {} });
  }
  const { className, term, academicYear, maximumMarks, records } = req.body;
  const parsedMaximum = Number(maximumMarks ?? 100);
  const normalizedClassName = typeof className === 'string' ? className.trim() : '';
  const fields = {};
  if (!normalizedClassName) fields.className = 'Choose a class.';
  if (!['Term 1', 'Term 2', 'Term 3'].includes(term)) fields.term = 'Choose a valid term.';
  if (!isValidAcademicYear(academicYear)) fields.academicYear = 'Choose a valid academic year.';
  if (!isNumericInput(maximumMarks ?? 100) || !hasAtMostTwoDecimalPlaces(parsedMaximum) || parsedMaximum <= 0) {
    fields.maximumMarks = 'Enter maximum conduct marks greater than zero.';
  }
  if (!Array.isArray(records) || !records.length || records.length > 500) {
    fields.records = 'Submit between 1 and 500 students.';
  } else if (records.some((record) => (
    !isRecord(record)
    || !mongoose.Types.ObjectId.isValid(record.studentId)
    || !isNumericInput(record.marks)
    || !hasAtMostTwoDecimalPlaces(record.marks)
    || Number(record.marks) < 0
    || Number(record.marks) > parsedMaximum
    || !isValidText(record.reason, 500)
    || (record.conductRemark !== undefined && (typeof record.conductRemark !== 'string' || record.conductRemark.trim().length > 1000))
    || (record.teacherRemarks !== undefined && (typeof record.teacherRemarks !== 'string' || record.teacherRemarks.trim().length > 2000))
  ))) {
    fields.records = 'Each student needs valid conduct marks, a reason, and valid remarks.';
  }
  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'Provide valid conduct mark details.', fields });
  }

  const studentIds = records.map((record) => String(record.studentId));
  if (new Set(studentIds).size !== studentIds.length) {
    return res.status(400).json({ message: 'Each student may appear only once.', fields: { records: 'Remove duplicate students.' } });
  }

  try {
    const assignedClasses = await getAssignedClassNames(req.user.id);
    if (!assignedClasses.includes(normalizedClassName)) {
      return res.status(403).json({ message: 'You are not assigned to this class.' });
    }
    const students = await Student.find({ _id: { $in: studentIds }, class: normalizedClassName }).select('_id').lean();
    if (students.length !== studentIds.length) {
      return res.status(400).json({ message: 'One or more students do not belong to this class.', fields: { records: 'Choose students from the selected class.' } });
    }
    const existing = await ConductMark.find({ student: { $in: studentIds }, term, academicYear }).select('student').lean();
    if (existing.length) {
      return res.status(409).json({ message: 'Original conduct marks already exist for one or more students. Use an adjustment instead.' });
    }
    const created = await ConductMark.create(records.map((record) => ({
      student: record.studentId,
      className: normalizedClassName,
      term,
      academicYear,
      originalMarks: roundMark(Number(record.marks)),
      maximumMarks: roundMark(parsedMaximum),
      marks: roundMark(Number(record.marks)),
      conductRemark: record.conductRemark?.trim() || '',
      teacherRemarks: record.teacherRemarks?.trim() || '',
      initialReason: record.reason.trim(),
      enteredBy: req.user.id
    })));
    await recordActivity(req.user, {
      action: 'Conduct marks recorded',
      details: `${created.length} conduct record(s) saved for ${normalizedClassName}, ${term}, ${academicYear}.`,
      targetId: academicYear
    });
    res.status(201).json({ message: 'Conduct marks saved successfully.', records: created });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'Original conduct marks already exist for one or more students.' });
    res.status(500).json({ message: error.message });
  }
});

router.post('/conduct/adjustments', async (req, res) => {
  if (!isRecord(req.body)) {
    return res.status(400).json({ message: 'Conduct adjustment details are required.', fields: {} });
  }
  const { conductMarkId, delta, reason } = req.body;
  const parsedDelta = Number(delta);
  const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
  const fields = {};
  if (!mongoose.Types.ObjectId.isValid(conductMarkId)) fields.conductMarkId = 'Choose a valid conduct record.';
  if (!isNumericInput(delta) || !hasAtMostTwoDecimalPlaces(delta) || parsedDelta === 0) fields.delta = 'Enter a positive or negative adjustment that is not zero.';
  if (!isValidText(reason, 500)) fields.reason = 'Enter a reason of 500 characters or fewer.';
  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'Provide a valid conduct adjustment and reason.', fields });
  }

  try {
    const record = await ConductMark.findById(conductMarkId);
    if (!record) return res.status(404).json({ message: 'Conduct record not found.' });
    const assignedClasses = await getAssignedClassNames(req.user.id);
    if (!assignedClasses.includes(record.className)) {
      return res.status(403).json({ message: 'You are not assigned to this class.' });
    }
    const finalMarks = roundMark(record.marks + parsedDelta);
    if (finalMarks < 0 || finalMarks > record.maximumMarks) {
      return res.status(400).json({ message: `Final conduct marks must remain between 0 and ${record.maximumMarks}.`, fields: { delta: 'This adjustment exceeds the allowed conduct range.' } });
    }
    record.adjustments.push({
      delta: roundMark(parsedDelta),
      previousMarks: record.marks,
      finalMarks,
      reason: normalizedReason,
      adjustedBy: req.user.id,
      adjustedAt: new Date()
    });
    record.marks = finalMarks;
    await record.save();
    await recordActivity(req.user, {
      action: 'Conduct marks adjusted',
      details: `${record.className} ${record.term} conduct adjusted by ${roundMark(parsedDelta)} for ${record.student}. Reason: ${normalizedReason}`,
      targetId: record.id
    });
    res.status(201).json({ message: 'Conduct adjustment saved successfully.', record });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/conduct/:id/remarks', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: 'Invalid conduct record ID.' });
  }
  const conductRemark = typeof req.body?.conductRemark === 'string' ? req.body.conductRemark.trim() : '';
  const teacherRemarks = typeof req.body?.teacherRemarks === 'string' ? req.body.teacherRemarks.trim() : '';
  if (conductRemark.length > 1000 || teacherRemarks.length > 2000) {
    return res.status(400).json({ message: 'Conduct remarks must be within 1,000 characters and teacher remarks within 2,000 characters.' });
  }
  try {
    const record = await ConductMark.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Conduct record not found.' });
    const assignedClasses = await getAssignedClassNames(req.user.id);
    if (!assignedClasses.includes(record.className)) {
      return res.status(403).json({ message: 'You are not assigned to this class.' });
    }
    record.conductRemark = conductRemark;
    record.teacherRemarks = teacherRemarks;
    await record.save();
    res.json({ message: 'Conduct remarks saved successfully.', record });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/recipients', async (req, res) => {
  try {
    const headmasters = await User.find({ role: 'headmaster' })
      .select('name email')
      .sort({ name: 1 })
      .lean();
    res.json(headmasters.map((user) => ({
      id: user._id,
      name: user.name,
      email: user.email,
      model: 'User'
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/messages', async (req, res) => {
  if (!isRecord(req.body)) {
    return res.status(400).json({ message: 'Message details are required', fields: {} });
  }
  const { receiverId, subject, body } = req.body;
  const fields = {};
  if (!mongoose.Types.ObjectId.isValid(receiverId)) fields.receiverId = 'Select a valid headmaster.';
  if (!isValidText(subject, 120)) fields.subject = 'Enter a subject of 120 characters or fewer.';
  if (!isValidText(body, 5000)) fields.body = 'Enter a message of 5,000 characters or fewer.';
  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'A headmaster, subject, and message are required', fields });
  }

  try {
    const recipient = await User.findOne({ _id: receiverId, role: 'headmaster' }).select('_id');
    if (!recipient) return res.status(404).json({ message: 'Headmaster not found', fields: { receiverId: 'Headmaster not found.' } });

    const category = await categorizeMessage(subject.trim(), body.trim());
    const message = await Message.create({
      sender: req.user.id,
      senderModel: 'User',
      receiver: recipient.id,
      receiverModel: 'User',
      subject: subject.trim(),
      body: body.trim(),
      ...category
    });
    await recordActivity(req.user, {
      action: 'Message sent',
      details: `A message was sent to a headmaster.`,
      targetId: message.id
    });
    res.status(201).json({ message: 'Message sent successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
