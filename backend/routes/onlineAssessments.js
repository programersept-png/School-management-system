const express = require('express');
const path = require('node:path');
const router = express.Router();
const Assessment = require('../models/Assessment');
const AssessmentSubmission = require('../models/AssessmentSubmission');
const AuditLog = require('../models/AuditLog');
const Mark = require('../models/Mark');
const Message = require('../models/Message');
const Module = require('../models/Module');
const ModuleAssignment = require('../models/ModuleAssignment');
const Student = require('../models/Student');
const { protect, authorize } = require('../middleware/authMiddleware');
const { uploadHomework, handleHomeworkUploadError } = require('../middleware/homeworkUpload');
const {
  deleteHomeworkAttachment,
  generateStoredName,
  readHomeworkAttachment,
  validateAttachmentFile,
  writeHomeworkAttachment
} = require('../utils/homework');
const {
  buildAiSuggestion,
  getAssessmentAvailabilityError,
  getUnansweredQuestionIds,
  htmlToPlainText,
  isRecord,
  isValidObjectId,
  roundMark,
  sanitizeAnswers,
  serializeAttachment,
  serializeStudentAssessment,
  serializeStudentQuestion,
  validateAssessmentInput
} = require('../utils/onlineAssessment');
const { refreshRankingsForMarks } = require('../utils/learnerAssessmentReport');
const { hasAssessmentNumberConflict, assessmentNumberConflictMessage } = require('../utils/assessmentNumber');

const ASSESSMENT_UPLOAD_DIRECTORY = path.join(__dirname, '..', 'uploads', 'assessments');
const aiReviewRequests = new Map();
const AI_REVIEW_PROCESSING_TIMEOUT_MS = 10 * 60 * 1000;

router.use(protect);

const allowAiReview = (teacherId) => {
  const now = Date.now();
  const recent = (aiReviewRequests.get(String(teacherId)) || []).filter((time) => now - time < 60000);
  if (recent.length >= 8) return false;
  recent.push(now);
  aiReviewRequests.set(String(teacherId), recent);
  return true;
};

const writeAudit = (actor, action, details, targetId) => AuditLog.create({
  actor: actor.id,
  actorName: actor.name || 'School user',
  actorRole: actor.role,
  action,
  details,
  targetId: targetId ? String(targetId) : ''
}).catch((error) => console.error('Unable to write online assessment audit:', error.message));

const sendSystemMessage = async ({ sender, senderModel, receiver, receiverModel, subject, body, eventKey }) => {
  try {
    await Message.updateOne(
      { eventKey },
      {
        $setOnInsert: {
          sender,
          senderModel,
          receiver,
          receiverModel,
          subject,
          body,
          category: 'Examination',
          categorySource: 'manual',
          categoryReviewed: true,
          isRead: false,
          eventKey
        }
      },
      { upsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) console.error('Unable to send online assessment message:', error.message);
  }
};

const isTeacherAssignedToAssessment = async (teacherId, assessment) => {
  const module = await Module.findOne({ nameKey: assessment.module.trim().toLowerCase() }).select('_id').lean();
  if (!module) return false;
  return Boolean(await ModuleAssignment.exists({
    module: module._id,
    teacher: teacherId,
    className: assessment.className
  }));
};

const getTeacherAssessment = async (assessmentId, user) => {
  if (!isValidObjectId(assessmentId)) return null;
  if (user.role !== 'teacher') {
    return Assessment.findOne({ _id: assessmentId, createdBy: user.id, deliveryMode: 'online' });
  }
  const assessment = await Assessment.findOne({ _id: assessmentId, deliveryMode: 'online' });
  if (!assessment || !(await isTeacherAssignedToAssessment(user.id, assessment))) return null;
  return assessment;
};

const getStudentAssessment = async (assessmentId, studentId) => {
  if (!isValidObjectId(assessmentId)) return null;
  return Assessment.findOne({ _id: assessmentId, assignedStudents: studentId, deliveryMode: 'online' });
};

const getOrCreateDraft = async (assessment, studentId) => {
  const existing = await AssessmentSubmission.findOne({ assessment: assessment._id, student: studentId });
  if (existing) return existing;
  try {
    return await AssessmentSubmission.create({ assessment: assessment._id, student: studentId });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const current = await AssessmentSubmission.findOne({ assessment: assessment._id, student: studentId });
    if (!current) throw error;
    return current;
  }
};

const getAttachmentUrl = (role, assessmentId, attachment) => (
  `/online-assessments/${role}/assessments/${assessmentId}/attachments/${attachment.storedName}`
);

const serializeStudentAnswer = (answer, assessmentId) => ({
  questionId: answer.questionId,
  text: answer.text || '',
  selectedOption: answer.selectedOption || '',
  attachment: serializeAttachment(answer.attachment, getAttachmentUrl('student', assessmentId, answer.attachment)),
  updatedAt: answer.updatedAt
});

const serializeSubmissionForStudent = (submission, assessmentId, includeReview = false) => {
  if (!submission) return null;
  return {
    status: submission.status,
    version: submission.version,
    startedAt: submission.startedAt,
    lastAutosavedAt: submission.lastAutosavedAt,
    submittedAt: submission.submittedAt,
    isLate: submission.isLate,
    answers: submission.answers.map((answer) => serializeStudentAnswer(answer, assessmentId)),
    review: {
      status: submission.review?.status || 'pending',
      score: includeReview ? (submission.review?.score ?? null) : null,
      feedback: includeReview ? (submission.review?.feedback || '') : ''
    }
  };
};

const serializeReceipt = (assessment, submission) => ({
  receiptId: `${assessment._id}:${submission.student}:${submission.attempts.length}`,
  assessmentId: assessment._id,
  title: assessment.title,
  submittedAt: submission.submittedAt,
  isLate: submission.isLate,
  attemptNumber: submission.attempts.length,
  answerCount: submission.answers.filter((answer) => (
    answer.selectedOption || htmlToPlainText(answer.text) || answer.attachment?.storedName
  )).length,
  maximumMarks: assessment.maximumMarks
});

const buildAttemptPayload = (assessment, submission, now = new Date()) => {
  const expiresAt = assessment.durationMinutes && submission?.startedAt
    ? new Date(submission.startedAt.getTime() + assessment.durationMinutes * 60000)
    : null;
  const resultPublished = Boolean(assessment.resultsPublishedAt && submission?.review?.status === 'reviewed');
  return {
    assessment: serializeStudentAssessment(assessment, submission),
    questions: assessment.questions.map(serializeStudentQuestion),
    submission: serializeSubmissionForStudent(submission, assessment._id, Boolean(assessment.resultsPublishedAt)),
    serverTime: now,
    expiresAt,
    receipt: submission?.status === 'submitted' ? serializeReceipt(assessment, submission) : null,
    result: resultPublished ? {
      score: submission.review.score,
      maximumMarks: assessment.maximumMarks,
      feedback: submission.review.feedback,
      publishedAt: assessment.resultsPublishedAt,
      questions: assessment.questions.map((question) => {
        const answer = submission.answers.find((item) => item.questionId === question.id);
        return {
          id: question.id,
          prompt: question.prompt,
          marks: question.marks,
          correctAnswer: question.correctAnswer,
          rubric: question.rubric,
          answer: answer ? serializeStudentAnswer(answer, assessment._id) : null
        };
      })
    } : null
  };
};

const serializeTeacherSubmission = (submission, student) => ({
  _id: submission._id,
  student: student ? { _id: student._id, name: student.name, studentId: student.studentId } : null,
  status: submission.status,
  version: submission.version,
  startedAt: submission.startedAt,
  lastAutosavedAt: submission.lastAutosavedAt,
  submittedAt: submission.submittedAt,
  isLate: submission.isLate,
  attemptCount: submission.attempts.length,
  answers: submission.answers.map((answer) => ({
    questionId: answer.questionId,
    text: answer.text,
    selectedOption: answer.selectedOption,
    attachment: serializeAttachment(answer.attachment, getAttachmentUrl('teacher', submission.assessment, answer.attachment))
  })),
  aiSuggestion: getTeacherAiSuggestion(submission),
  review: {
    ...submission.review,
    score: submission.review?.score ?? null
  }
});

const isAiReviewProcessing = (submission) => {
  if (submission.aiSuggestion?.status !== 'processing') return false;
  const startedAt = new Date(submission.aiSuggestion.generatedAt || submission.updatedAt || submission.submittedAt).getTime();
  return Number.isFinite(startedAt) && Date.now() - startedAt < AI_REVIEW_PROCESSING_TIMEOUT_MS;
};

const getTeacherAiSuggestion = (submission) => {
  const suggestion = submission.aiSuggestion?.toObject?.() || submission.aiSuggestion || { status: 'idle', criteria: [] };
  return submission.aiSuggestion?.status === 'processing' && !isAiReviewProcessing(submission)
    ? { ...suggestion, status: 'error', error: 'Automatic AI review timed out. Retry the AI review.' }
    : suggestion;
};

const completeAiReview = async (assessment, submission) => {
  try {
    const suggestion = await buildAiSuggestion(assessment, submission);
    submission.aiSuggestion = {
      status: 'ready',
      ...suggestion,
      generatedAt: new Date(),
      error: ''
    };
    await submission.save();
    return suggestion;
  } catch (error) {
    submission.aiSuggestion = {
      status: 'error',
      criteria: [],
      error: 'Unable to generate a suggestion right now. Retry the AI review or grade manually.',
      generatedAt: new Date()
    };
    await submission.save().catch(() => {});
    throw error;
  }
};

const queueAutomaticAiReview = (assessment, submission) => {
  setImmediate(() => {
    void completeAiReview(assessment, submission).catch((error) => {
      console.error('Automatic online assessment AI review failed:', error.message);
    });
  });
};

router.get('/teacher/assessments', authorize('teacher', 'headmaster'), async (req, res) => {
  try {
    let scope = { createdBy: req.user.id };
    if (req.user.role === 'teacher') {
      const assignments = await ModuleAssignment.find({ teacher: req.user.id }).populate('module', 'name').lean();
      const assignedPairs = assignments
        .filter((assignment) => assignment.module?.name && assignment.className)
        .map((assignment) => ({ module: assignment.module.name, className: assignment.className }));
      scope = assignedPairs.length ? { $or: assignedPairs } : { _id: { $exists: false } };
    }
    const assessments = await Assessment.find({ ...scope, deliveryMode: 'online' })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    const ids = assessments.map((assessment) => assessment._id);
    const counts = ids.length ? await AssessmentSubmission.aggregate([
      { $match: { assessment: { $in: ids } } },
      { $group: {
        _id: '$assessment',
        total: { $sum: 1 },
        submitted: { $sum: { $cond: [{ $eq: ['$status', 'submitted'] }, 1, 0] } },
        reviewed: { $sum: { $cond: [{ $eq: ['$review.status', 'reviewed'] }, 1, 0] } },
        aiReady: { $sum: { $cond: [{ $eq: ['$aiSuggestion.status', 'ready'] }, 1, 0] } },
        aiProcessing: { $sum: { $cond: [{ $eq: ['$aiSuggestion.status', 'processing'] }, 1, 0] } }
      } }
    ]) : [];
    const countByAssessment = new Map(counts.map((count) => [String(count._id), count]));
    res.json(assessments.map((assessment) => ({
      ...assessment,
      counts: {
        assigned: assessment.assignedStudents.length,
        ...(countByAssessment.get(String(assessment._id)) || { total: 0, submitted: 0, reviewed: 0, aiReady: 0, aiProcessing: 0 })
      }
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/teacher/assessments', authorize('teacher', 'headmaster'), async (req, res) => {
  const validation = validateAssessmentInput(req.body);
  if (!validation.value) {
    return res.status(400).json({ message: 'Provide valid online assessment details.', fields: validation.fields });
  }
  const values = validation.value;
  try {
    const module = await Module.findOne({ nameKey: values.module.toLowerCase() }).select('_id').lean();
    const assigned = module && await ModuleAssignment.exists({
      module: module._id,
      teacher: req.user.id,
      className: values.className
    });
    if (!assigned) {
      return res.status(403).json({
        message: 'You must be assigned this module for the selected class.',
        fields: { module: 'Select an assigned module.', className: 'Select a class assigned to this module.' }
      });
    }
    if (await hasAssessmentNumberConflict(Assessment, values)) {
      return res.status(409).json({
        message: assessmentNumberConflictMessage,
        fields: { assessmentNumber: assessmentNumberConflictMessage }
      });
    }
    const students = await Student.find({ class: values.className }).select('_id').sort({ name: 1 }).lean();
    if (!students.length) return res.status(400).json({ message: 'No students are enrolled in the selected class.' });
    const assessment = await Assessment.create({
      ...values,
      deliveryMode: 'online',
      status: 'draft',
      assignedStudents: students.map((student) => student._id),
      createdBy: req.user.id
    });
    await writeAudit(req.user, 'Online assessment created', `${values.title} was created for ${values.className}.`, assessment._id);
    res.status(201).json({ message: 'Online assessment draft created.', assessment });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/teacher/assessments/:id', authorize('teacher', 'headmaster'), async (req, res) => {
  const assessment = await getTeacherAssessment(req.params.id, req.user);
  if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
  if (assessment.status !== 'draft') return res.status(409).json({ message: 'Only draft assessments can be edited.' });
  const validation = validateAssessmentInput(req.body);
  if (!validation.value) return res.status(400).json({ message: 'Provide valid online assessment details.', fields: validation.fields });
  try {
    const module = await Module.findOne({ nameKey: validation.value.module.toLowerCase() }).select('_id').lean();
    const assigned = module && await ModuleAssignment.exists({
      module: module._id,
      teacher: req.user.id,
      className: validation.value.className
    });
    if (!assigned) return res.status(403).json({ message: 'You are not assigned to the selected module and class.' });
    if (await hasAssessmentNumberConflict(Assessment, validation.value, assessment._id)) {
      return res.status(409).json({
        message: assessmentNumberConflictMessage,
        fields: { assessmentNumber: assessmentNumberConflictMessage }
      });
    }
    const students = await Student.find({ class: validation.value.className }).select('_id').lean();
    if (!students.length) return res.status(400).json({ message: 'No students are enrolled in the selected class.' });
    assessment.set({
      ...validation.value,
      assignedStudents: students.map((student) => student._id),
      questionsRevision: assessment.questionsRevision + 1
    });
    await assessment.save();
    await writeAudit(req.user, 'Online assessment updated', `${assessment.title} was updated.`, assessment._id);
    res.json({ message: 'Online assessment draft updated.', assessment });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/teacher/assessments/:id/open', authorize('teacher', 'headmaster'), async (req, res) => {
  const assessment = await getTeacherAssessment(req.params.id, req.user);
  if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
  if (assessment.status === 'open') return res.json({ message: 'Assessment is already open.', assessment });
  if (assessment.status !== 'draft') return res.status(409).json({ message: 'Only draft assessments can be opened.' });
  if (!assessment.questions.length) return res.status(400).json({ message: 'Add at least one question before opening.' });
  const total = roundMark(assessment.questions.reduce((sum, question) => sum + question.marks, 0));
  if (total !== assessment.maximumMarks) return res.status(400).json({ message: 'Question marks must add up to the maximum marks.' });
  if (!assessment.deadlineAt || assessment.deadlineAt <= new Date()) {
    return res.status(400).json({ message: 'Set a future deadline before opening.' });
  }
  try {
    assessment.status = 'open';
    await assessment.save();
    await writeAudit(req.user, 'Online assessment opened', `${assessment.title} was opened for ${assessment.className}.`, assessment._id);
    res.json({ message: 'Assessment opened. Students can now answer and submit.', assessment });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/teacher/assessments/:id/submissions', authorize('teacher', 'headmaster'), async (req, res) => {
  const assessment = await getTeacherAssessment(req.params.id, req.user);
  if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
  try {
    const [students, submissions] = await Promise.all([
      Student.find({ _id: { $in: assessment.assignedStudents } }).select('name studentId class').sort({ name: 1 }).lean(),
      AssessmentSubmission.find({ assessment: assessment._id }).lean()
    ]);
    const submissionByStudent = new Map(submissions.map((submission) => [String(submission.student), submission]));
    const rows = students.map((student) => {
      const submission = submissionByStudent.get(String(student._id));
      const teacherSubmission = submission ? serializeTeacherSubmission(submission, student) : null;
      return {
        student,
        submission: teacherSubmission,
        state: !submission || submission.status === 'draft'
          ? 'not_submitted'
          : teacherSubmission.aiSuggestion?.status === 'processing'
            ? 'processing'
            : submission.review?.status === 'reviewed'
              ? 'reviewed'
              : 'ready'
      };
    });
    res.json({ assessment, students: rows });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/teacher/assessments/:id/submissions/:submissionId/ai-review', authorize('teacher', 'headmaster'), async (req, res) => {
  if (!allowAiReview(req.user.id)) return res.status(429).json({ message: 'Too many AI review requests. Try again in a minute.' });
  const assessment = await getTeacherAssessment(req.params.id, req.user);
  if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
  if (assessment.resultsPublishedAt) return res.status(409).json({ message: 'Reopen the assessment before generating new suggestions.' });
  if (!isValidObjectId(req.params.submissionId)) return res.status(404).json({ message: 'Submission not found.' });
  const submission = await AssessmentSubmission.findOne({ _id: req.params.submissionId, assessment: assessment._id });
  if (!submission) return res.status(404).json({ message: 'Submission not found.' });
  if (submission.status !== 'submitted') return res.status(409).json({ message: 'Only submitted work can be reviewed.' });
  if (isAiReviewProcessing(submission)) return res.status(409).json({ message: 'AI review is already processing.' });
  try {
    submission.aiSuggestion = { status: 'processing', criteria: [], generatedAt: new Date(), error: '' };
    await submission.save();
    const suggestion = await completeAiReview(assessment, submission);
    await writeAudit(req.user, 'AI assessment suggestion generated', `${assessment.title}: ${suggestion.source}.`, assessment._id);
    res.json({ message: 'Suggestion ready for teacher review.', submission: serializeTeacherSubmission(submission, null) });
  } catch (error) {
    res.status(502).json({ message: 'Unable to generate an AI suggestion right now.' });
  }
});

router.patch('/teacher/assessments/:id/submissions/:submissionId/review', authorize('teacher', 'headmaster'), async (req, res) => {
  const assessment = await getTeacherAssessment(req.params.id, req.user);
  if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
  if (assessment.resultsPublishedAt) return res.status(409).json({ message: 'Reopen the assessment before changing a published result.' });
  if (!isValidObjectId(req.params.submissionId)) return res.status(404).json({ message: 'Submission not found.' });
  const score = Number(req.body?.score);
  const feedback = typeof req.body?.feedback === 'string' ? req.body.feedback.trim() : '';
  if (!isRecord(req.body) || !Number.isFinite(score) || score < 0 || score > assessment.maximumMarks || Math.abs(score * 100 - Math.round(score * 100)) >= 0.000001) {
    return res.status(400).json({ message: `Enter a score from 0 to ${assessment.maximumMarks} with no more than two decimal places.` });
  }
  if (feedback.length > 10000) return res.status(400).json({ message: 'Feedback must be 10,000 characters or fewer.' });
  try {
    const submission = await AssessmentSubmission.findOne({ _id: req.params.submissionId, assessment: assessment._id });
    if (!submission) return res.status(404).json({ message: 'Submission not found.' });
    if (submission.status !== 'submitted') return res.status(409).json({ message: 'Only submitted work can be reviewed.' });
    const aiScore = submission.aiSuggestion?.score;
    submission.review = {
      status: 'reviewed',
      score: roundMark(score),
      feedback,
      reviewedBy: req.user.id,
      reviewedAt: new Date(),
      decision: Number.isFinite(aiScore) ? (roundMark(score) === roundMark(aiScore) ? 'accepted' : 'adjusted') : 'manual'
    };
    await submission.save();
    await writeAudit(req.user, 'Online assessment reviewed', `${assessment.title}: ${submission.review.score}/${assessment.maximumMarks}.`, assessment._id);
    res.json({ message: 'Teacher review saved.', submission: serializeTeacherSubmission(submission, null) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/teacher/assessments/:id/publish', authorize('teacher'), async (req, res) => {
  const assessment = await getTeacherAssessment(req.params.id, req.user);
  if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
  if (assessment.status === 'published' && assessment.resultsPublishedAt) {
    const publishedCount = await AssessmentSubmission.countDocuments({ assessment: assessment._id, status: 'submitted' });
    return res.json({ message: 'Results are already published.', assessment, publishedCount, revision: assessment.resultRevision });
  }
  if (!['open', 'closed'].includes(assessment.status)) return res.status(409).json({ message: 'This assessment cannot be published in its current state.' });
  try {
    const submissions = await AssessmentSubmission.find({ assessment: assessment._id, status: 'submitted' });
    if (!submissions.length) return res.status(400).json({ message: 'There are no submitted assessments to publish.' });
    const unreviewed = submissions.filter((submission) => submission.review?.status !== 'reviewed');
    if (unreviewed.length) return res.status(409).json({ message: `${unreviewed.length} submitted assessment(s) still need teacher review.` });
    const revision = assessment.resultRevision + 1;
    const operations = submissions.map((submission) => ({
      updateOne: {
        filter: { assessment: assessment._id, student: submission.student },
        update: {
          $set: {
            student: submission.student,
            subject: assessment.module,
            term: assessment.term,
            testName: `${assessment.assessmentType} ${assessment.assessmentNumber}`,
            marks: submission.review.score,
            originalMarks: submission.review.score,
            totalMarks: assessment.maximumMarks,
            enteredBy: req.user.id,
            assessment: assessment._id
          },
          $setOnInsert: { disciplineDeductions: [], markAdjustments: [] }
        },
        upsert: true
      }
    }));
    await Mark.bulkWrite(operations);
    assessment.status = 'published';
    assessment.resultsPublishedAt = new Date();
    assessment.publishedBy = req.user.id;
    assessment.resultRevision = revision;
    await assessment.save();
    await refreshRankingsForMarks(await Mark.find({ assessment: assessment._id }).lean());
    await Promise.all(submissions.map((submission) => sendSystemMessage({
      sender: req.user.id,
      senderModel: 'User',
      receiver: submission.student,
      receiverModel: 'Student',
      subject: `Results published: ${assessment.title}`,
      body: `Your ${assessment.module} result is ready: ${submission.review.score}/${assessment.maximumMarks}. Open Online Assessments to view feedback.`,
      eventKey: `assessment-result:${assessment._id}:${revision}:${submission.student}`
    })));
    await writeAudit(req.user, 'Online assessment results published', `${assessment.title}: revision ${revision}, ${submissions.length} result(s).`, assessment._id);
    res.json({ message: 'Results published and students notified.', assessment, publishedCount: submissions.length, revision });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/teacher/assessments/:id/reopen', authorize('teacher'), async (req, res) => {
  const assessment = await getTeacherAssessment(req.params.id, req.user);
  if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
  if (!['published', 'closed'].includes(assessment.status)) return res.status(409).json({ message: 'Only published or closed assessments can be reopened.' });
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  const newDeadlineAt = req.body?.newDeadlineAt ? new Date(req.body.newDeadlineAt) : null;
  if (!reason || reason.length > 1000) return res.status(400).json({ message: 'Enter a reopening reason of 1,000 characters or fewer.' });
  if (!newDeadlineAt || Number.isNaN(newDeadlineAt.getTime()) || newDeadlineAt <= new Date()) {
    return res.status(400).json({ message: 'Enter a future reopening deadline.' });
  }
  try {
    const previousDeadlineAt = assessment.deadlineAt;
    assessment.status = 'open';
    assessment.deadlineAt = newDeadlineAt;
    assessment.resultsPublishedAt = null;
    assessment.publishedBy = null;
    assessment.reopenHistory.push({
      reason,
      reopenedBy: req.user.id,
      reopenedAt: new Date(),
      previousDeadlineAt,
      newDeadlineAt
    });
    await assessment.save();
    await refreshRankingsForMarks(await Mark.find({ assessment: assessment._id }).lean());
    const reset = await AssessmentSubmission.updateMany(
      { assessment: assessment._id, status: 'submitted' },
      {
        $set: {
          status: 'draft',
          startedAt: new Date(),
          submittedAt: null,
          isLate: false,
          review: { status: 'pending', score: null, feedback: '', decision: 'manual' },
          aiSuggestion: { status: 'idle', criteria: [] }
        },
        $inc: { version: 1 }
      }
    );
    await writeAudit(req.user, 'Online assessment reopened', `${assessment.title}: ${reason}`, assessment._id);
    await Promise.all(assessment.assignedStudents.map((studentId) => sendSystemMessage({
      sender: req.user.id,
      senderModel: 'User',
      receiver: studentId,
      receiverModel: 'Student',
      subject: `Assessment reopened: ${assessment.title}`,
      body: `Your teacher reopened this assessment. The new deadline is ${newDeadlineAt.toLocaleString()}. Previous attempts are preserved.`,
      eventKey: `assessment-reopened:${assessment._id}:${assessment.reopenHistory.length}:${studentId}`
    })));
    res.json({ message: 'Assessment reopened. Previous attempts are preserved and results are hidden until republication.', assessment, reopenedSubmissions: reset.modifiedCount || 0 });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/student/assessments', authorize('student'), async (req, res) => {
  try {
    const assessments = await Assessment.find({ assignedStudents: req.user.id, deliveryMode: 'online' })
      .sort({ deadlineAt: 1, createdAt: -1 })
      .limit(100)
      .lean();
    const submissions = await AssessmentSubmission.find({
      assessment: { $in: assessments.map((assessment) => assessment._id) },
      student: req.user.id
    }).lean();
    const submissionByAssessment = new Map(submissions.map((submission) => [String(submission.assessment), submission]));
    res.json(assessments.map((assessment) => serializeStudentAssessment(assessment, submissionByAssessment.get(String(assessment._id)))));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/student/assessments/:id', authorize('student'), async (req, res) => {
  try {
    const assessment = await getStudentAssessment(req.params.id, req.user.id);
    if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
    const submission = await getOrCreateDraft(assessment, req.user.id);
    if (submission.status === 'submitted') return res.json(buildAttemptPayload(assessment, submission));
    const availabilityError = getAssessmentAvailabilityError(assessment, submission);
    if (availabilityError) return res.status(availabilityError.status).json({ message: availabilityError.message });
    res.json(buildAttemptPayload(assessment, submission));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/student/assessments/:id/draft', authorize('student'), async (req, res) => {
  try {
    const assessment = await getStudentAssessment(req.params.id, req.user.id);
    if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
    const submission = await getOrCreateDraft(assessment, req.user.id);
    if (submission.status === 'submitted') return res.status(409).json({ message: 'Submitted answers are locked.' });
    const availabilityError = getAssessmentAvailabilityError(assessment, submission);
    if (availabilityError) return res.status(availabilityError.status).json({ message: availabilityError.message });
    const version = Number(req.body?.version);
    if (!Number.isInteger(version) || version < 0) return res.status(400).json({ message: 'A valid draft version is required.' });
    const sanitized = sanitizeAnswers(req.body?.answers, assessment.questions, submission.answers);
    if (Object.keys(sanitized.fields).length) return res.status(400).json({ message: 'Check the highlighted answers.', fields: sanitized.fields });
    const updated = await AssessmentSubmission.findOneAndUpdate(
      { _id: submission._id, status: 'draft', version },
      { $set: { answers: sanitized.answers, lastAutosavedAt: new Date() }, $inc: { version: 1 } },
      { new: true, runValidators: true }
    );
    if (!updated) {
      const current = await AssessmentSubmission.findById(submission._id);
      return res.status(409).json({
        message: 'Your answers changed in another tab. Reload the latest draft before continuing.',
        submission: serializeSubmissionForStudent(current, assessment._id)
      });
    }
    res.json({ message: 'Draft saved.', submission: serializeSubmissionForStudent(updated, assessment._id), serverTime: new Date() });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/student/assessments/:id/attachments', authorize('student'), uploadHomework, handleHomeworkUploadError, async (req, res) => {
  let storedName;
  try {
    const assessment = await getStudentAssessment(req.params.id, req.user.id);
    if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
    const submission = await getOrCreateDraft(assessment, req.user.id);
    if (submission.status === 'submitted') return res.status(409).json({ message: 'Submitted answers are locked.' });
    const availabilityError = getAssessmentAvailabilityError(assessment, submission);
    if (availabilityError) return res.status(availabilityError.status).json({ message: availabilityError.message });
    const questionId = typeof req.body?.questionId === 'string' ? req.body.questionId : '';
    const question = assessment.questions.find((item) => item.id === questionId);
    if (!question || !['diagram', 'file'].includes(question.type)) {
      return res.status(400).json({ message: 'Select a valid diagram or file question.' });
    }
    const version = Number(req.body?.version);
    if (!Number.isInteger(version) || version < 0) return res.status(400).json({ message: 'A valid draft version is required.' });
    const fileError = validateAttachmentFile(req.file);
    if (fileError) return res.status(400).json({ message: fileError });
    storedName = generateStoredName(req.file.originalname);
    const attachment = await writeHomeworkAttachment(req.file, storedName, ASSESSMENT_UPLOAD_DIRECTORY);
    const updated = await AssessmentSubmission.findOneAndUpdate(
      { _id: submission._id, status: 'draft', version },
      {
        $set: { 'answers.$[answer].attachment': attachment, 'answers.$[answer].updatedAt': new Date(), lastAutosavedAt: new Date() },
        $inc: { version: 1 }
      },
      { new: true, arrayFilters: [{ 'answer.questionId': questionId }] }
    );
    if (!updated) {
      await deleteHomeworkAttachment(storedName, ASSESSMENT_UPLOAD_DIRECTORY).catch(() => {});
      const current = await AssessmentSubmission.findById(submission._id);
      return res.status(409).json({
        message: 'Your answers changed in another tab. Reload the latest draft before uploading.',
        submission: serializeSubmissionForStudent(current, assessment._id)
      });
    }
    res.json({ message: 'Attachment saved.', submission: serializeSubmissionForStudent(updated, assessment._id) });
  } catch (error) {
    if (storedName) await deleteHomeworkAttachment(storedName, ASSESSMENT_UPLOAD_DIRECTORY).catch(() => {});
    res.status(500).json({ message: error.message });
  }
});

const streamAssessmentAttachment = async (req, res, role) => {
  try {
    const assessment = role === 'student'
      ? await getStudentAssessment(req.params.id, req.user.id)
      : await getTeacherAssessment(req.params.id, req.user);
    if (!assessment) return res.status(404).json({ message: 'Assessment attachment not found.' });
    const query = { assessment: assessment._id, 'answers.attachment.storedName': req.params.attachmentId };
    if (role === 'student') query.student = req.user.id;
    const submission = await AssessmentSubmission.findOne(query).select('answers').lean();
    const answer = submission?.answers.find((item) => item.attachment?.storedName === req.params.attachmentId);
    if (!answer?.attachment) return res.status(404).json({ message: 'Assessment attachment not found.' });
    const file = await readHomeworkAttachment(req.params.attachmentId, ASSESSMENT_UPLOAD_DIRECTORY);
    if (req.query.inline === 'true' && answer.attachment.mimeType.startsWith('image/')) {
      res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(answer.attachment.originalName)}`);
    } else {
      res.attachment(answer.attachment.originalName);
    }
    res.type(answer.attachment.mimeType);
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
    res.send(file);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'UNSAFE_STORED_NAME') return res.status(404).json({ message: 'Assessment attachment not found.' });
    res.status(500).json({ message: 'Unable to load attachment.' });
  }
};

router.get('/student/assessments/:id/attachments/:attachmentId', authorize('student'), (req, res) => streamAssessmentAttachment(req, res, 'student'));
router.get('/teacher/assessments/:id/attachments/:attachmentId', authorize('teacher'), (req, res) => streamAssessmentAttachment(req, res, 'teacher'));

router.post('/student/assessments/:id/submit', authorize('student'), async (req, res) => {
  try {
    const assessment = await getStudentAssessment(req.params.id, req.user.id);
    if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
    const submission = await getOrCreateDraft(assessment, req.user.id);
    if (submission.status === 'submitted') return res.json({ message: 'This assessment was already submitted.', receipt: serializeReceipt(assessment, submission) });
    const availabilityError = getAssessmentAvailabilityError(assessment, submission);
    if (availabilityError) return res.status(availabilityError.status).json({ message: availabilityError.message });
    const version = Number(req.body?.version);
    if (!Number.isInteger(version) || version < 0) return res.status(400).json({ message: 'A valid draft version is required.' });
    const unanswered = getUnansweredQuestionIds(assessment.questions, submission.answers);
    if (unanswered.length) {
      return res.status(400).json({ message: 'Answer every question before submitting.', fields: { unanswered } });
    }
    const now = new Date();
    const submitted = await AssessmentSubmission.findOneAndUpdate(
      { _id: submission._id, status: 'draft', version },
      {
        $set: {
          status: 'submitted',
          submittedAt: now,
          isLate: Boolean(assessment.deadlineAt && now > assessment.deadlineAt),
          aiSuggestion: { status: 'processing', criteria: [], generatedAt: now, error: '' }
        },
        $push: {
          attempts: {
            attemptNumber: (submission.attempts?.length || 0) + 1,
            assessmentRevision: assessment.questionsRevision,
            answers: submission.answers,
            submittedAt: now,
            isLate: Boolean(assessment.deadlineAt && now > assessment.deadlineAt)
          }
        },
        $inc: { version: 1 }
      },
      { new: true, runValidators: true }
    );
    if (!submitted) {
      const current = await AssessmentSubmission.findById(submission._id);
      if (current?.status === 'submitted') return res.json({ message: 'This assessment was already submitted.', receipt: serializeReceipt(assessment, current) });
      return res.status(409).json({ message: 'Your draft changed. Save the latest answers and try submitting again.' });
    }
    const teacher = assessment.createdBy;
    await sendSystemMessage({
      sender: req.user.id,
      senderModel: 'Student',
      receiver: teacher,
      receiverModel: 'User',
      subject: `New online submission: ${assessment.title}`,
      body: `A student submitted ${assessment.title}. Open the online assessment review dashboard.`,
      eventKey: `assessment-submission:${assessment._id}:${submitted.student}:${submitted.attempts.length}`
    });
    await writeAudit(req.user, 'Online assessment submitted', `${assessment.title} was submitted${submitted.isLate ? ' late' : ''}.`, assessment._id);
    queueAutomaticAiReview(assessment, submitted);
    res.json({ message: 'Assessment submitted and locked.', receipt: serializeReceipt(assessment, submitted) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/student/assessments/:id/result', authorize('student'), async (req, res) => {
  try {
    const assessment = await getStudentAssessment(req.params.id, req.user.id);
    if (!assessment) return res.status(404).json({ message: 'Online assessment not found.' });
    if (!assessment.resultsPublishedAt) return res.status(409).json({ message: 'Results have not been published yet.' });
    const submission = await AssessmentSubmission.findOne({ assessment: assessment._id, student: req.user.id });
    if (!submission || submission.review?.status !== 'reviewed') return res.status(409).json({ message: 'Your result is not ready yet.' });
    res.json(buildAttemptPayload(assessment, submission).result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
