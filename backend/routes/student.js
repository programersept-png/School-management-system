const express = require('express');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const router = express.Router();
const Mark = require('../models/Mark');
const { getVisibleStudentMarkFilter } = require('../utils/assessmentVisibility');
const ConductMark = require('../models/ConductMark');
const Attendance = require('../models/Attendance');
const Incident = require('../models/Incident');
const Message = require('../models/Message');
const categorizeMessage = require('../utils/messageCategory');
const ModuleAssignment = require('../models/ModuleAssignment');
const Student = require('../models/Student');
const GeneratedReport = require('../models/GeneratedReport');
const LearnerReportCardHistory = require('../models/LearnerReportCardHistory');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/authMiddleware');
const { verifyAttendanceQrToken } = require('../utils/attendanceQr');
const { selectAuthoritativeAttendance } = require('../utils/attendanceRecords');
const Homework = require('../models/Homework');
const HomeworkSubmission = require('../models/HomeworkSubmission');
const {
  HomeworkGradingError,
  gradeSubmission,
  hashAnswer,
  markStudentReviewed,
  pendingGrade,
  serializeStudentGrade
} = require('../utils/homeworkGrading');
const {
  isValidObjectId,
  readHomeworkAttachment,
  sanitizeOriginalFilename,
  serializeHomework
} = require('../utils/homework');
const {
  loadLearnerReport,
  REPORT_MODES
} = require('../utils/learnerAssessmentReport');

router.use(protect, authorize('student'));

router.get('/published-reports', async (req, res) => {
  try {
    const student = await Student.findById(req.user.id).select('_id name studentId class').lean();
    if (!student) return res.status(404).json({ message: 'Student account not found.' });

    const reports = await GeneratedReport.find({
      publishedAt: { $ne: null },
      status: 'Successful',
      publishable: 'Yes',
      $or: [
        { targetType: 'Student', student: student._id },
        { targetType: 'Class', className: student.class }
      ]
    })
      .populate('generatedBy', 'name')
      .sort({ publishedAt: -1 })
      .limit(100)
      .lean();

    const visibleReports = reports.flatMap((report) => {
      let payload = report.payload;
      if (report.targetType === 'Class') {
        if (payload?.kind !== 'class-report-cards' || !Array.isArray(payload.cards)) return [];
        const cards = payload.cards.filter((card) => (
          String(card.student?._id || '') === String(student._id)
          || (student.studentId && card.student?.studentId === student.studentId)
        ));
        if (!cards.length) return [];
        payload = { ...payload, cards };
      }

      return [{
        _id: report._id,
        reportTypeLabel: report.reportTypeLabel,
        format: report.format,
        targetType: report.targetType,
        academicYear: report.academicYear,
        term: report.term,
        className: report.className,
        generatedBy: report.generatedBy?.name || '',
        generatedAt: report.generatedAt,
        publishedAt: report.publishedAt,
        payload
      }];
    });

    res.set('Cache-Control', 'no-store');
    res.json({ reports: visibleReports });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/homework', async (req, res) => {
  try {
    const homework = await Homework.find({ assignedStudents: req.user.id })
      .populate('module', 'name code')
      .populate('grading.assessment')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1, _id: -1 })
      .limit(100)
      .lean();
    const submissions = await HomeworkSubmission.find({
      homework: { $in: homework.map((item) => item._id) },
      student: req.user.id
    }).select('homework answer answerHash grade createdAt updatedAt').lean();
    const submissionByHomework = new Map(submissions.map((submission) => [String(submission.homework), submission]));
    res.json(homework.map((item) => ({
      ...serializeHomework(item, { includeAudience: true }),
      submission: submissionByHomework.get(String(item._id))
        ? {
          answer: submissionByHomework.get(String(item._id)).answer,
          submittedAt: submissionByHomework.get(String(item._id)).updatedAt || submissionByHomework.get(String(item._id)).createdAt,
          grade: item.grading?.enabled ? serializeStudentGrade(submissionByHomework.get(String(item._id))) : null
        }
        : null
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/homework/:id/submission', async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: 'Homework assignment not found.' });
  }
  const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
  if (!answer || answer.length > 5000) {
    return res.status(400).json({ message: 'Write an answer of 1 to 5,000 characters.' });
  }

  try {
    const assignment = await Homework.findOne({ _id: req.params.id, assignedStudents: req.user.id })
      .select('_id grading')
      .lean();
    if (!assignment) return res.status(404).json({ message: 'Homework assignment not found.' });

    const existing = await HomeworkSubmission.findOne({ homework: assignment._id, student: req.user.id }).lean();
    if (existing?.grade?.status === 'approved') {
      return res.status(409).json({ message: 'This answer has an official mark and can no longer be edited.' });
    }

    const answerHash = hashAnswer(answer);
    const update = {
      $set: {
        answer,
        answerHash,
        grade: pendingGrade(answerHash)
      }
    };
    let submission;
    try {
      submission = await HomeworkSubmission.findOneAndUpdate(
        { homework: assignment._id, student: req.user.id, 'grade.status': { $ne: 'approved' } },
        update,
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      submission = await HomeworkSubmission.findOneAndUpdate(
        { homework: assignment._id, student: req.user.id, 'grade.status': { $ne: 'approved' } },
        update,
        { new: true, runValidators: true }
      );
    }
    if (!submission) {
      return res.status(409).json({ message: 'This answer has an official mark and can no longer be edited.' });
    }

    if (assignment.grading?.enabled) await gradeSubmission(submission._id);
    submission = await HomeworkSubmission.findById(submission._id).select('answer grade createdAt updatedAt').lean();
    const grade = assignment.grading?.enabled ? serializeStudentGrade(submission) : null;
    let message = 'Your answer was submitted to your teacher.';
    if (grade?.status === 'ready') message = 'Your answer was submitted and your provisional AI result is ready to review.';
    else if (grade?.status === 'failed') message = 'Your answer was submitted. AI grading is unavailable, but your teacher can still review it.';
    else if (assignment.grading?.enabled) message = 'Your answer was submitted and AI grading is in progress.';

    return res.status(200).json({
      message,
      submission: {
        answer: submission.answer,
        submittedAt: submission.updatedAt || submission.createdAt,
        grade
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to submit your answer right now.' });
  }
});

router.post('/homework/:id/grade/review', async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: 'Homework assignment not found.' });
  }
  try {
    const submission = await markStudentReviewed({ homeworkId: req.params.id, studentId: req.user.id });
    return res.json({
      message: 'Provisional result marked as reviewed. Your teacher can now confirm the official mark.',
      submission: {
        answer: submission.answer,
        submittedAt: submission.updatedAt || submission.createdAt,
        grade: serializeStudentGrade(submission)
      }
    });
  } catch (error) {
    if (error instanceof HomeworkGradingError) {
      return res.status(error.status).json({ message: error.message, fields: error.fields });
    }
    return res.status(500).json({ message: 'Unable to record your result review.' });
  }
});

router.get('/homework/:id/attachment', async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: 'Homework attachment not found.' });
  }

  try {
    const homework = await Homework.findOne({ _id: req.params.id, assignedStudents: req.user.id })
      .select('attachment')
      .lean();
    if (!homework?.attachment) {
      return res.status(404).json({ message: 'Homework attachment not found.' });
    }

    const file = await readHomeworkAttachment(homework.attachment.storedName);
    if (req.query.inline === 'true') {
      const safeFilename = sanitizeOriginalFilename(homework.attachment.originalName);
      res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(safeFilename)}`);
    } else {
      res.attachment(homework.attachment.originalName);
    }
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

const getMarkRecordedAt = (mark) => (
  mark.createdAt || mark._id?.getTimestamp?.() || mark.updatedAt || null
);

router.get('/my-marks', async (req, res) => {
  try {
    const marks = await Mark.find({ student: req.user.id, ...(await getVisibleStudentMarkFilter()) });
    res.json(marks);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/my-attendance', async (req, res) => {
  try {
    const records = selectAuthoritativeAttendance(
      await Attendance.find({ student: req.user.id }).sort({ date: -1 }).lean()
    );
    const presentDays = records.filter((record) => record.status === 'Present').length;
    const percentage = records.length ? Math.round((presentDays / records.length) * 100) : 0;
    res.json({ percentage: `${percentage}%`, records });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/dashboard', async (req, res) => {
  try {
    const visibleMarkFilter = await getVisibleStudentMarkFilter();
    const [student, marks, attendance, incidents, messages, staff, conductRecords] = await Promise.all([
      Student.findById(req.user.id).select('-password').lean(),
      Mark.find({ student: req.user.id, ...visibleMarkFilter })
        .populate('enteredBy', 'name')
        .sort({ createdAt: -1 })
        .lean(),
      Attendance.find({ student: req.user.id }).sort({ date: -1 }).lean(),
      Incident.find({ student: req.user.id }).sort({ date: -1 }).lean(),
      Message.find({
        $or: [
          { sender: req.user.id, senderModel: 'Student' },
          { receiver: req.user.id, receiverModel: 'Student' }
        ]
      }).sort({ createdAt: -1 }).limit(100).lean(),
      User.find({ role: { $in: ['teacher', 'headmaster', 'dean_of_studies', 'dean_of_discipline'] } })
        .select('name email role')
        .sort({ name: 1 })
        .lean(),
      ConductMark.find({ student: req.user.id })
        .populate('adjustments.adjustedBy', 'name')
        .sort({ academicYear: -1, term: 1 })
        .lean()
    ]);

    if (!student) return res.status(404).json({ message: 'Student account not found.' });

    const publishedReports = await GeneratedReport.find({
      publishedAt: { $ne: null },
      status: 'Successful',
      publishable: 'Yes',
      reportType: { $in: ['student-periodic-report', 'student-termly-report', 'detailed-nesa-report', 'reb-annual-report-card', 'rtb-report-card'] },
      $or: [
        { targetType: 'Student', student: student._id },
        { targetType: 'Class', className: student.class }
      ]
    }).sort({ publishedAt: -1 }).limit(25).select('targetType payload academicYear term publishedAt').lean();
    const publishedReportCard = publishedReports.reduce((matchedCard, report) => {
      if (matchedCard) return matchedCard;
      if (report.targetType === 'Student' && report.payload?.learner) {
        return { learner: report.payload.learner, academicYear: report.academicYear, term: report.term };
      }
      const card = report.payload?.cards?.find((candidate) => (
        String(candidate.student?._id || '') === String(student._id)
        || (student.studentId && candidate.student?.studentId === student.studentId)
      ));
      return card?.learner
        ? { learner: card.learner, academicYear: report.academicYear, term: report.term }
        : null;
    }, null);

    const userIds = [...new Set(messages.flatMap((message) => [
      message.senderModel === 'User' ? String(message.sender) : null,
      message.receiverModel === 'User' ? String(message.receiver) : null
    ]).filter(Boolean))];
    const users = userIds.length
      ? await User.find({ _id: { $in: userIds } }).select('name').lean()
      : [];
    const names = new Map([
      ...users.map((user) => [String(user._id), user.name]),
      [String(student._id), student.name]
    ]);
    const normalizedMessages = messages.map((message) => ({
      ...message,
      senderName: names.get(String(message.sender)) || 'School staff',
      receiverName: names.get(String(message.receiver)) || student.name,
      direction: String(message.sender) === String(student._id) ? 'sent' : 'inbox'
    }));

    const validMarks = marks.map((mark) => ({
      ...mark,
      recordedAt: getMarkRecordedAt(mark),
      totalMarks: mark.totalMarks > 0 ? mark.totalMarks : 100,
      percentage: mark.totalMarks > 0
        ? Math.round((mark.marks / mark.totalMarks) * 1000) / 10
        : Math.round(mark.marks * 10) / 10
    }));
    const average = validMarks.length
      ? Math.round((validMarks.reduce((total, mark) => total + mark.percentage, 0) / validMarks.length) * 10) / 10
      : null;
    const authoritativeAttendance = selectAuthoritativeAttendance(attendance);
    const attendanceCounts = authoritativeAttendance.reduce((counts, record) => {
      counts[record.status] = (counts[record.status] || 0) + 1;
      return counts;
    }, {});
    const totalAttendance = authoritativeAttendance.length;

    res.json({
      profile: student,
      reportCard: publishedReportCard,
      marks: validMarks,
      conductRecords,
      average,
      attendance: {
        records: authoritativeAttendance,
        counts: attendanceCounts,
        total: totalAttendance,
        percentage: totalAttendance
          ? Math.round(((attendanceCounts.Present || 0) / totalAttendance) * 100)
          : null
      },
      incidents,
      messages: normalizedMessages,
      recipients: staff.map((person) => ({
        id: person._id,
        name: person.name,
        email: person.email,
        role: person.role
      }))
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/assessment-report', async (req, res) => {
  const { term } = req.query;
  if (!REPORT_MODES.includes(term)) {
    return res.status(400).json({ message: 'Choose Term 1, Term 2, Term 3, or Annual.' });
  }

  try {
    const student = await Student.findById(req.user.id).select('_id class').lean();
    if (!student) return res.status(404).json({ message: 'Student account not found.' });
    const report = await loadLearnerReport({
      className: student.class,
      studentId: String(student._id),
      term,
      refreshPreviousRanking: false,
      persistRankings: false,
      previousRankingStudentId: String(student._id)
    });
    if (!report) return res.status(404).json({ message: 'No assessment report is available for this student.' });
    res.set('Cache-Control', 'no-store');
    res.json(report);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/learner-reports', async (req, res) => {
  const { term } = req.query;
  if (!REPORT_MODES.includes(term)) {
    return res.status(400).json({ message: 'Choose Term 1, Term 2, Term 3, or Annual.' });
  }

  try {
    const reportCard = await LearnerReportCardHistory.findOne({
      student: req.user.id,
      term
    })
      .sort({ generatedAt: -1 })
      .select('studentName studentId className term generatedAt payload')
      .lean();
    if (!reportCard) {
      return res.status(404).json({ message: `Your ${term} report has not been generated by the school yet.` });
    }
    res.set('Cache-Control', 'no-store');
    return res.json({ report: reportCard.payload, generatedAt: reportCard.generatedAt });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to load your generated report.' });
  }
});

router.post('/attendance/check-in', async (req, res) => {
  const token = req.body?.token;
  if (typeof token !== 'string' || !token.trim() || token.length > 4096) {
    return res.status(400).json({ message: 'Scan a valid attendance QR code or paste the check-in code.' });
  }

  let payload;
  try {
    payload = verifyAttendanceQrToken(token.trim());
  } catch {
    return res.status(401).json({ message: 'This QR code is invalid or expired. Ask your teacher for a new code.' });
  }

  if (!mongoose.Types.ObjectId.isValid(payload.sub)) {
    return res.status(401).json({ message: 'This QR code is invalid or expired. Ask your teacher for a new code.' });
  }

  try {
    const [student, teacher, assignment] = await Promise.all([
      Student.findById(req.user.id).select('class').lean(),
      User.findOne({ _id: payload.sub, role: 'teacher' }).select('_id').lean(),
      ModuleAssignment.exists({ teacher: payload.sub, className: payload.className })
    ]);

    if (!student) return res.status(404).json({ message: 'Student account not found.' });
    if (student.class !== payload.className) {
      return res.status(403).json({ message: 'This QR code is for another class.' });
    }
    if (!teacher || !assignment) {
      return res.status(403).json({ message: 'This attendance session is no longer active.' });
    }

    const date = new Date(`${payload.date}T00:00:00.000Z`);
    const deanRecord = await Attendance.findOne({
      student: req.user.id,
      date,
      source: 'dean_of_studies',
      subject: payload.subject || ''
    }).select('status remarks').lean();
    if (deanRecord) {
      return res.json({
        message: `Attendance was already recorded by the Dean of Studies as ${deanRecord.status}.`,
        alreadyRecorded: true,
        status: deanRecord.status,
        date: payload.date
      });
    }
    const filter = { student: req.user.id, markedBy: payload.sub, date, subject: payload.subject || '' };
    const existing = await Attendance.findOne(filter).select('status remarks').lean();
    if (existing) {
      return res.json({
        message: `Attendance was already recorded as ${existing.status}.`,
        alreadyRecorded: true,
        status: existing.status,
        date: payload.date
      });
    }

    try {
      await Attendance.updateOne(filter, {
        $setOnInsert: {
          student: req.user.id,
          markedBy: payload.sub,
          date,
          subject: payload.subject || '',
          status: 'Present',
          remarks: 'QR self check-in',
          markedByRole: 'teacher',
          source: 'student_qr'
        }
      }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }

    const attendance = await Attendance.findOne(filter).select('status remarks').lean();
    return res.status(201).json({
      message: 'Attendance recorded successfully.',
      alreadyRecorded: false,
      status: attendance.status,
      date: payload.date
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/profile', async (req, res) => {
  try {
    const { name, phone, currentPassword, newPassword } = req.body;
    const student = await Student.findById(req.user.id);
    if (!student) return res.status(404).json({ message: 'Student account not found.' });

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: 'Name cannot be empty.' });
      }
      student.name = name.trim();
    }
    if (phone !== undefined) {
      if (typeof phone !== 'string') return res.status(400).json({ message: 'Phone must be text.' });
      student.phone = phone.trim();
    }
    if (currentPassword || newPassword) {
      if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({ message: 'Enter your current password and a new password of at least 8 characters.' });
      }
      if (!(await bcrypt.compare(currentPassword, student.password))) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
      student.password = await bcrypt.hash(newPassword, 10);
    }

    await student.save();
    res.json({
      _id: student._id,
      name: student.name,
      email: student.email,
      studentId: student.studentId,
      class: student.class,
      stream: student.stream,
      phone: student.phone,
      profilePic: student.profilePic
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/messages', async (req, res) => {
  const { receiverId, subject, body } = req.body;
  if (!mongoose.isValidObjectId(receiverId)
    || typeof subject !== 'string' || !subject.trim()
    || subject.trim().length > 120
    || typeof body !== 'string' || !body.trim() || body.trim().length > 5000) {
    return res.status(400).json({ message: 'Choose a recipient and provide a subject and message.' });
  }

  try {
    const recipient = await User.findOne({
      _id: receiverId,
      role: { $in: ['teacher', 'headmaster', 'dean_of_studies', 'dean_of_discipline'] }
    }).select('_id');
    if (!recipient) return res.status(404).json({ message: 'Staff recipient not found.' });

    const category = await categorizeMessage(subject.trim(), body.trim());
    const message = await Message.create({
      sender: req.user.id,
      senderModel: 'Student',
      receiver: recipient._id,
      receiverModel: 'User',
      subject: subject.trim(),
      body: body.trim(),
      ...category
    });
    res.status(201).json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/messages/:id/read', async (req, res) => {
  try {
    const message = await Message.findOneAndUpdate(
      { _id: req.params.id, receiver: req.user.id, receiverModel: 'Student', isRead: { $ne: true } },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    );
    if (!message) return res.status(404).json({ message: 'Message not found.' });
    res.json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
