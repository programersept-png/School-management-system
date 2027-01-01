const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const Mark = require('../models/Mark');
const Attendance = require('../models/Attendance');
const loadAttendanceSessionHistory = require('../utils/attendanceSessionHistory');
const ConductMark = require('../models/ConductMark');
const Notification = require('../models/Notification');
const Message = require('../models/Message');
const categorizeMessage = require('../utils/messageCategory');
const Student = require('../models/Student');
const User = require('../models/User');
const Assessment = require('../models/Assessment');
const SchoolClass = require('../models/SchoolClass');
const ModuleAssignment = require('../models/ModuleAssignment');
const ParentSmsDraft = require('../models/ParentSmsDraft');
const { createDeductionSmsDrafts } = require('../utils/parentSmsDrafts');
const { hasAssessmentNumberConflict, assessmentNumberConflictMessage } = require('../utils/assessmentNumber');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');
const {
  getAdjustedMarks,
  getDeductionTotal,
  getFinalMarks,
  getMarkBreakdown,
  getOriginalMarks,
  roundMark
} = require('../utils/markCalculations');
const {
  getReportOptions,
  loadLearnerReport,
  refreshRankingsForMarks,
  validateReportRequest
} = require('../utils/learnerAssessmentReport');

router.use(protect, authorize('dean_of_discipline'));

router.get('/parent-sms/drafts', async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  try {
    const drafts = await ParentSmsDraft.find({
      sourceType: { $in: ['assessment-mark-deduction', 'conduct-mark-deduction'] },
      ...(className ? { className } : {})
    })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    res.set('Cache-Control', 'no-store').json({ drafts });
  } catch (error) {
    res.status(500).json({ message: 'Unable to load pending parent SMS drafts.' });
  }
});

router.delete('/parent-sms/drafts/:draftId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.draftId)) {
    return res.status(400).json({ message: 'Choose a valid parent SMS draft.' });
  }
  try {
    const draft = await ParentSmsDraft.findOneAndDelete({
      _id: req.params.draftId,
      sourceType: { $in: ['assessment-mark-deduction', 'conduct-mark-deduction'] }
    });
    if (!draft) return res.status(404).json({ message: 'Pending parent SMS draft not found.' });
    await recordActivity(req.user, {
      action: 'Parent SMS draft archived',
      details: `A pending ${draft.category.toLowerCase()} SMS draft for ${draft.studentName} was archived.`,
      targetId: draft._id
    });
    return res.json({ message: 'Draft removed from pending parent messages.' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to archive this parent SMS draft.' });
  }
});

const isAttendanceDateOnly = (value) => (
  typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
);

const getAttendanceDayRange = (date) => {
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
};

const getAcademicYearForDate = (value) => {
  const date = new Date(value);
  const startYear = date.getUTCMonth() >= 7 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  return `${startYear}-${startYear + 1}`;
};

// @route GET /api/dean-discipline/attendance/options
router.get('/attendance/options', async (req, res) => {
  try {
    const [schoolClasses, studentClasses, assignments] = await Promise.all([
      SchoolClass.find().select('name').lean(),
      Student.distinct('class'),
      ModuleAssignment.find().populate('module', 'name').select('className module').lean()
    ]);
    const classesByName = new Map();
    [...schoolClasses.map((schoolClass) => schoolClass.name), ...studentClasses]
      .filter((name) => typeof name === 'string' && name.trim())
      .forEach((name) => classesByName.set(name.trim().toLowerCase(), name.trim()));
    res.json({
      classes: [...classesByName.values()].sort((left, right) => left.localeCompare(right)),
      subjects: assignments.filter((item) => item.module?.name).map((item) => ({ className: item.className, name: item.module.name }))
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/attendance?className=S1A&date=YYYY-MM-DD
router.get('/attendance/history', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store').json(await loadAttendanceSessionHistory({ userId: req.user.id, role: 'dean_of_discipline' }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/attendance', async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  if (!className || className.length > 50 || subject.length > 100 || !isAttendanceDateOnly(date)) {
    return res.status(400).json({ message: 'Choose a class and a valid attendance date.' });
  }

  try {
    const students = await Student.find({ class: className })
      .select('name studentId class')
      .sort({ name: 1 })
      .lean();
    const { start, end } = getAttendanceDayRange(date);
    const records = students.length ? await Attendance.find({
      markedBy: req.user.id,
      student: { $in: students.map((student) => student._id) },
      date: { $gte: start, $lt: end },
      subject
    }).select('student status remarks').lean() : [];
    const recordByStudent = new Map(records.map((record) => [String(record.student), record]));

    res.json(students.map((student) => {
      const record = recordByStudent.get(String(student._id));
      return {
        ...student,
        attendance: record
          ? { status: record.status, remarks: record.remarks || '' }
          : { status: 'Present', remarks: '' }
      };
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-discipline/attendance
router.post('/attendance', async (req, res) => {
  const className = typeof req.body?.className === 'string' ? req.body.className.trim() : '';
  const date = req.body?.date;
  const records = req.body?.records;
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
  const statuses = ['Present', 'Absent', 'Late'];
  if (!className || className.length > 50 || subject.length > 100 || !isAttendanceDateOnly(date)
    || !Array.isArray(records) || records.length < 1 || records.length > 500) {
    return res.status(400).json({ message: 'Choose a class and date, then submit at least one student record.' });
  }
  if (records.some((record) => (
    !record || typeof record !== 'object' || Array.isArray(record)
    || !mongoose.isValidObjectId(record.studentId)
    || !statuses.includes(record.status)
    || (record.remarks !== undefined && (typeof record.remarks !== 'string' || record.remarks.length > 250))
  ))) {
    return res.status(400).json({ message: 'Each student needs a valid status and a remark of 250 characters or fewer.' });
  }
  const studentIds = records.map((record) => String(record.studentId));
  if (new Set(studentIds).size !== studentIds.length) {
    return res.status(400).json({ message: 'Each student can only appear once in an attendance submission.' });
  }

  try {
    const classStudents = await Student.find({ class: className, _id: { $in: studentIds } }).select('_id').lean();
    if (classStudents.length !== studentIds.length) {
      return res.status(400).json({ message: 'One or more selected students do not belong to this class.' });
    }
    const { start } = getAttendanceDayRange(date);
    await Attendance.bulkWrite(records.map((record) => ({
      updateOne: {
        filter: { student: record.studentId, markedBy: req.user.id, date: start, subject },
        update: { $set: {
          student: record.studentId,
          markedBy: req.user.id,
          date: start,
          status: record.status,
          remarks: (record.remarks || '').trim(),
          subject,
          markedByRole: 'dean_of_discipline',
          source: 'dean_of_discipline'
        } },
        upsert: true
      }
    })));
    await recordActivity(req.user, {
      action: 'Attendance recorded',
      details: `Attendance recorded for ${records.length} student(s) in ${className}.`,
      targetId: date
    });
    let notifiedHeadmasters = 0;
    try {
      const headmasters = await User.find({ role: 'headmaster' }).select('_id').lean();
      if (headmasters.length) {
        const notifications = await Notification.insertMany(headmasters.map(({ _id }) => ({
          recipient: _id,
          title: 'Class attendance recorded',
          message: `${req.user.name || 'The Dean of Discipline'} recorded attendance for ${records.length} student(s) in ${className} on ${date}.`,
          type: 'attendance'
        })));
        notifiedHeadmasters = notifications.length;
      }
    } catch (notificationError) {
      console.error('Unable to notify headmasters about attendance:', notificationError.message);
    }
    res.json({ message: 'Attendance saved successfully.', saved: records.length, notifiedHeadmasters });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-discipline/incident
router.post('/incident', async (req, res) => {
  try {
    const {
      studentId, issue, category = 'Other', severity, actionTaken = '',
      warningLevel = 'None', caseStatus = 'Reported', investigationNotes = ''
    } = req.body;
    if (!mongoose.isValidObjectId(studentId)
      || typeof issue !== 'string' || !issue.trim() || issue.trim().length > 200
      || !['Minor', 'Serious'].includes(severity)
      || !Incident.CATEGORIES.includes(category)
      || !Incident.CASE_STATUSES.includes(caseStatus)
      || !Incident.WARNING_LEVELS.includes(warningLevel)
      || typeof actionTaken !== 'string' || actionTaken.trim().length > 300
      || typeof investigationNotes !== 'string' || investigationNotes.trim().length > 2000
      || (caseStatus === 'Resolved' && !actionTaken.trim())) {
      return res.status(400).json({ message: 'Choose a student, category, severity, and valid case status. Keep the issue under 200, action under 300, and investigation notes under 2,000 characters.' });
    }
    const student = await Student.findById(studentId);
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const newIncident = await Incident.create({
      student: studentId,
      issue: issue.trim(),
      category,
      severity,
      caseStatus,
      warningLevel,
      investigationNotes: investigationNotes.trim(),
      actionTaken: actionTaken.trim(),
      reportedBy: req.user.id
    });
    await recordActivity(req.user, {
      action: 'Discipline incident reported',
      details: `${severity} incident reported: ${issue}.`,
      targetId: newIncident.id
    });
    res.status(201).json(newIncident);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/incidents
router.get('/incidents', async (req, res) => {
  try {
    const incidents = await Incident.find().populate('student', 'name class studentId').sort({ date: -1 });
    res.json(incidents);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/students
router.get('/students', async (req, res) => {
  try {
    const students = await Student.find()
      .select('_id studentId name class behaviorStatus')
      .sort({ name: 1 });
    res.json(students);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/overview
router.get('/overview', async (req, res) => {
  try {
    const [totalStudents, atRiskCount, totalIncidents, incidents, breakdown, atRiskStudents] = await Promise.all([
      Student.countDocuments(),
      Student.countDocuments({ behaviorStatus: { $nin: ['Excellent', 'Good'] } }),
      Incident.countDocuments(),
      Incident.find().populate('student', 'name class studentId').sort({ date: -1 }).limit(50).lean(),
      Incident.aggregate([
        { $group: { _id: '$severity', count: { $sum: 1 } } }
      ]),
      Student.find({ behaviorStatus: { $nin: ['Excellent', 'Good'] } })
        .select('_id studentId name class behaviorStatus')
        .sort({ name: 1 })
        .limit(20)
        .lean()
    ]);

    const severityCounts = breakdown.reduce((counts, item) => {
      counts[item._id] = item.count;
      return counts;
    }, {});
    res.json({
      totalStudents,
      totalIncidents,
      minorIncidents: severityCounts.Minor || 0,
      seriousIncidents: severityCounts.Serious || 0,
      goodBehaviourCount: totalStudents - atRiskCount,
      atRiskCount,
      goodBehaviourRate: totalStudents
        ? Math.round(((totalStudents - atRiskCount) / totalStudents) * 100)
        : 0,
      atRiskStudents,
      recentIncidents: incidents.slice(0, 10)
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/at-risk
router.get('/at-risk', async (req, res) => {
  try {
    const [students, incidentCounts] = await Promise.all([
      Student.find({ behaviorStatus: { $nin: ['Excellent', 'Good'] } })
        .select('_id studentId name class behaviorStatus')
        .sort({ class: 1, name: 1 })
        .lean(),
      Incident.aggregate([
        { $group: { _id: '$student', incidents: { $sum: 1 } } }
      ])
    ]);
    const counts = new Map(incidentCounts.map((item) => [String(item._id), item.incidents]));
    res.json(students.map((student) => ({
      ...student,
      incidents: counts.get(String(student._id)) || 0
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/behaviour-report
router.get('/behaviour-report', async (req, res) => {
  try {
    const [totalStudents, totalIncidents, severityBreakdown, behaviourBreakdown, monthlyIncidents] = await Promise.all([
      Student.countDocuments(),
      Incident.countDocuments(),
      Incident.aggregate([
        { $group: { _id: '$severity', count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      Student.aggregate([
        { $group: { _id: '$behaviorStatus', count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      Incident.aggregate([
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$date' } },
            count: { $sum: 1 }
          }
        },
        { $sort: { _id: -1 } },
        { $limit: 12 }
      ])
    ]);
    res.json({
      generatedAt: new Date(),
      totalStudents,
      totalIncidents,
      severityBreakdown,
      behaviourBreakdown,
      monthlyIncidents: monthlyIncidents.reverse()
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/messages
router.get('/messages', async (req, res) => {
  try {
    const messages = await Message.find({
      $or: [
        { sender: req.user.id, senderModel: 'User' },
        { receiver: req.user.id, receiverModel: 'User' }
      ]
    }).sort({ createdAt: -1 }).limit(100).lean();
    const staffIds = [...new Set(messages.flatMap((message) => [
      message.senderModel === 'User' ? String(message.sender) : null,
      message.receiverModel === 'User' ? String(message.receiver) : null
    ]).filter(Boolean))];
    const studentIds = [...new Set(messages.flatMap((message) => [
      message.senderModel === 'Student' ? String(message.sender) : null,
      message.receiverModel === 'Student' ? String(message.receiver) : null
    ]).filter(Boolean))];
    const [staff, students] = await Promise.all([
      staffIds.length ? User.find({ _id: { $in: staffIds } }).select('name').lean() : [],
      studentIds.length ? Student.find({ _id: { $in: studentIds } }).select('name').lean() : []
    ]);
    const names = new Map([...staff, ...students].map((person) => [String(person._id), person.name]));
    res.json(messages.map((message) => ({
      ...message,
      senderName: names.get(String(message.sender)) || 'Unknown user',
      receiverName: names.get(String(message.receiver)) || 'Unknown user',
      direction: String(message.sender) === String(req.user.id) ? 'sent' : 'inbox'
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/recipients
router.get('/recipients', async (req, res) => {
  try {
    const recipients = await User.find({
      _id: { $ne: req.user.id },
      role: { $in: ['teacher', 'headmaster', 'dean_of_studies', 'dean_of_discipline'] }
    }).select('name email role').sort({ name: 1 }).lean();
    res.json(recipients.map((person) => ({
      id: person._id,
      name: person.name,
      email: person.email,
      role: person.role
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-discipline/messages
router.post('/messages', async (req, res) => {
  const { receiverId, subject, body } = req.body;
  if (!mongoose.isValidObjectId(receiverId)
    || typeof subject !== 'string' || !subject.trim() || subject.trim().length > 120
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
      senderModel: 'User',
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

// @route PATCH /api/dean-discipline/messages/:id/read
router.patch('/messages/:id/read', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid message ID.' });
    }
    const message = await Message.findOneAndUpdate(
      { _id: req.params.id, receiver: req.user.id, receiverModel: 'User', isRead: { $ne: true } },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    );
    if (!message) return res.status(404).json({ message: 'Message not found.' });
    res.json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/learner-reports
router.get('/learner-reports', async (req, res) => {
  if (!req.query.className && !req.query.studentId) {
    try {
      res.json(await getReportOptions());
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
    return;
  }

  const validation = validateReportRequest({
    className: req.query.className,
    studentId: req.query.studentId,
    term: req.query.term
  });
  if (validation.error) return res.status(400).json({ message: validation.error });

  try {
    const report = await loadLearnerReport(validation.value);
    if (!report) return res.status(404).json({ message: 'Student not found in the selected class.' });
    res.json(report);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/profile
router.get('/profile', async (req, res) => {
  try {
    const profile = await User.findById(req.user.id).select('name email role profilePic');
    if (!profile) return res.status(404).json({ message: 'Account not found.' });
    res.json(profile);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-discipline/profile
router.patch('/profile', async (req, res) => {
  try {
    const { name, currentPassword, newPassword } = req.body;
    const profile = await User.findById(req.user.id);
    if (!profile) return res.status(404).json({ message: 'Account not found.' });
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: 'Name cannot be empty.' });
      }
      profile.name = name.trim();
    }
    if (currentPassword || newPassword) {
      if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({ message: 'Enter your current password and a new password of at least 8 characters.' });
      }
      if (!(await bcrypt.compare(currentPassword, profile.password))) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
      profile.password = await bcrypt.hash(newPassword, 10);
    }
    await profile.save();
    res.json({ _id: profile._id, name: profile.name, email: profile.email, role: profile.role, profilePic: profile.profilePic });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-discipline/incidents/:id/action
router.patch('/incidents/:id/action', async (req, res) => {
  try {
    const { actionTaken, caseStatus, warningLevel, investigationNotes } = req.body;
    if (!mongoose.isValidObjectId(req.params.id)
      || typeof actionTaken !== 'string' || actionTaken.trim().length > 300
      || !Incident.CASE_STATUSES.includes(caseStatus)
      || !Incident.WARNING_LEVELS.includes(warningLevel)
      || typeof investigationNotes !== 'string' || investigationNotes.trim().length > 2000
      || (caseStatus === 'Resolved' && !actionTaken.trim())) {
      return res.status(400).json({ message: 'Choose a case status and warning level. Add an action before resolving a case; actions are limited to 300 characters and investigation notes to 2,000.' });
    }
    const incident = await Incident.findByIdAndUpdate(
      req.params.id,
      {
        actionTaken: actionTaken.trim(),
        caseStatus,
        warningLevel,
        investigationNotes: investigationNotes.trim()
      },
      { new: true }
    ).populate('student', 'name class studentId');
    if (!incident) return res.status(404).json({ message: 'Incident not found.' });
    res.json(incident);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/conduct/options
router.get('/conduct/options', async (req, res) => {
  try {
    const [schoolClasses, studentClasses] = await Promise.all([
      SchoolClass.find().select('name').lean(),
      Student.distinct('class')
    ]);
    const classes = [...new Set([...schoolClasses.map((item) => item.name), ...studentClasses]
      .filter((name) => typeof name === 'string' && name.trim()).map((name) => name.trim()))]
      .sort((left, right) => left.localeCompare(right));
    res.json({ classes });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/conduct/history', async (req, res) => {
  try {
    const records = await ConductMark.find({ 'adjustments.delta': { $lt: 0 } })
      .select('student className term academicYear adjustments')
      .populate('student', 'name studentId')
      .lean();
    const sessionsByKey = new Map();
    records.forEach((record) => {
      const deductions = (record.adjustments || []).filter((adjustment) => adjustment.delta < 0);
      if (!deductions.length) return;
      const key = `${record.className}\u0000${record.term}\u0000${record.academicYear}`;
      const session = sessionsByKey.get(key) || {
        className: record.className,
        term: record.term,
        academicYear: record.academicYear,
        studentIds: new Set(),
        deductionCount: 0,
        restoredCount: 0,
        deductedPoints: 0,
        lastUpdatedAt: null
      };
      session.studentIds.add(String(record.student?._id || record.student));
      const reversedIds = new Set((record.adjustments || [])
        .filter((adjustment) => adjustment.reversesAdjustmentId)
        .map((adjustment) => String(adjustment.reversesAdjustmentId)));
      (record.adjustments || []).forEach((adjustment) => {
        const adjustedAt = adjustment.adjustedAt ? new Date(adjustment.adjustedAt) : null;
        const reversedAt = adjustment.reversedAt ? new Date(adjustment.reversedAt) : null;
        [adjustedAt, reversedAt].filter((date) => date && !Number.isNaN(date.getTime())).forEach((date) => {
          if (!session.lastUpdatedAt || date > session.lastUpdatedAt) session.lastUpdatedAt = date;
        });
      });
      deductions.forEach((adjustment) => {
        const restored = Boolean(adjustment.reversedAt) || reversedIds.has(String(adjustment._id));
        session.deductionCount += 1;
        if (restored) session.restoredCount += 1;
        else session.deductedPoints += Math.abs(Number(adjustment.delta) || 0);
      });
      sessionsByKey.set(key, session);
    });
    const sessions = [...sessionsByKey.values()]
      .map(({ studentIds, ...session }) => ({ ...session, studentCount: studentIds.size }))
      .sort((left, right) => new Date(right.lastUpdatedAt || 0) - new Date(left.lastUpdatedAt || 0)
        || left.className.localeCompare(right.className));
    res.set('Cache-Control', 'no-store').json({ sessions });
  } catch (error) {
    res.status(500).json({ message: 'Unable to load behaviour marks history.' });
  }
});

router.get('/conduct/roster', async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  const term = req.query.term;
  const academicYear = req.query.academicYear;
  if (!className || className.length > 50 || !['Term 1', 'Term 2', 'Term 3'].includes(term)
    || !/^\d{4}-\d{4}$/.test(academicYear || '')) {
    return res.status(400).json({ message: 'Choose a class, term, and valid academic year.' });
  }
  try {
    const students = await Student.find({ class: className }).select('_id studentId name class').sort({ name: 1 }).lean();
    const records = await ConductMark.find({ student: { $in: students.map((student) => student._id) }, term, academicYear }).lean();
    const byStudent = new Map(records.map((record) => [String(record.student), record]));
    res.json({ students: students.map((student) => {
      const record = byStudent.get(String(student._id));
      const maximumMarks = record?.maximumMarks ?? 40;
      const marks = record?.marks ?? 40;
      const adjustments = record?.adjustments || [];
      const reversedIds = new Set(adjustments.filter((item) => item.reversesAdjustmentId).map((item) => String(item.reversesAdjustmentId)));
      return {
        ...student,
        conduct: { recordId: record?._id || null, marks, maximumMarks,
          deductions: adjustments.filter((item) => item.delta < 0 && !item.reversesAdjustmentId).map((item) => ({
            id: item.sourceMarkDeductionId || item._id,
            points: Math.abs(item.delta), reason: item.reason, deductedAt: item.adjustedAt,
            reversed: Boolean(item.reversedAt) || reversedIds.has(String(item._id))
          })) }
      };
    }) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/conduct/deductions', async (req, res) => {
  const { studentId, className, term, academicYear, language = 'en' } = req.body || {};
  const points = roundMark(Number(req.body?.points));
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (!mongoose.isValidObjectId(studentId) || !className || className.length > 50
    || !['Term 1', 'Term 2', 'Term 3'].includes(term) || !/^\d{4}-\d{4}$/.test(academicYear || '')
    || !['en', 'rw', 'fr'].includes(language)
    || !Number.isFinite(points) || points <= 0 || !reason || reason.length > 500) {
    return res.status(400).json({ message: 'Provide a student, term, academic year, positive deduction, and reason.' });
  }
  try {
    const student = await Student.findOne({ _id: studentId, class: className }).select('_id studentId admissionNumber name class').lean();
    if (!student) return res.status(404).json({ message: 'Student not found in the selected class.' });
    let conduct = await ConductMark.findOne({ student: studentId, term, academicYear });
    if (!conduct) {
      conduct = new ConductMark({ student: studentId, className, term, academicYear, originalMarks: 40,
        maximumMarks: 40, marks: 40, initialReason: 'DOD conduct mark baseline (40/40)', enteredBy: req.user.id });
    }
    if (points > conduct.marks) return res.status(400).json({ message: `Deduction cannot exceed ${roundMark(conduct.marks)} remaining mark(s).` });
    const eventId = new mongoose.Types.ObjectId();
    const previousMarks = conduct.marks;
    conduct.marks = roundMark(previousMarks - points);
    conduct.adjustments.push({ delta: -points, previousMarks, finalMarks: conduct.marks, reason,
      adjustedBy: req.user.id, adjustedAt: new Date(), sourceMarkDeductionId: eventId });
    await conduct.save();
    await recordActivity(req.user, { action: 'Conduct mark deducted', details: `${points} conduct mark(s) deducted for ${student.name} in ${className}, ${term}. Reason: ${reason}`, targetId: studentId });
    let parentSmsDrafts = [];
    let parentSmsDraftError = false;
    try {
      const kinyarwandaTerm = {
        'Term 1': 'igihembwe cya mbere',
        'Term 2': 'igihembwe cya kabiri',
        'Term 3': 'igihembwe cya gatatu'
      }[term] || term;
      parentSmsDrafts = await createDeductionSmsDrafts({
        students: [student],
        records: [{ studentId, points, sourceId: eventId }],
        sourceType: 'conduct-mark-deduction',
        category: 'Behaviour mark deduction',
        context: `${term} conduct score (${academicYear})`,
        contextRw: `imyitwarire yo mu ${kinyarwandaTerm} (${academicYear})`,
        reason,
        language,
        createdBy: req.user.id
      });
    } catch {
      parentSmsDraftError = true;
    }
    res.status(201).json({
      message: `Conduct mark updated to ${conduct.marks} / ${conduct.maximumMarks}.`,
      deductionId: eventId,
      marks: conduct.marks,
      maximumMarks: conduct.maximumMarks,
      parentSmsDrafts,
      parentSmsDraftError
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/conduct/deductions/:deductionId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.deductionId)) return res.status(400).json({ message: 'Invalid deduction ID.' });
  try {
    const conduct = await ConductMark.findOne({ 'adjustments.sourceMarkDeductionId': req.params.deductionId });
    if (!conduct) return res.status(404).json({ message: 'Conduct deduction not found.' });
    const adjustment = conduct.adjustments.find((item) => String(item.sourceMarkDeductionId) === req.params.deductionId);
    const alreadyReversed = adjustment.reversedAt || conduct.adjustments.some((item) => String(item.reversesAdjustmentId) === String(adjustment._id));
    if (alreadyReversed) return res.status(400).json({ message: 'This conduct deduction has already been restored.' });
    const previousMarks = conduct.marks;
    const finalMarks = roundMark(Math.min(conduct.maximumMarks, previousMarks + Math.abs(adjustment.delta)));
    adjustment.reversedAt = new Date();
    adjustment.reversedBy = req.user.id;
    conduct.adjustments.push({ delta: finalMarks - previousMarks, previousMarks, finalMarks,
      reason: `Restored deduction: ${adjustment.reason}`, adjustedBy: req.user.id, adjustedAt: new Date(), reversesAdjustmentId: adjustment._id });
    conduct.marks = finalMarks;
    await conduct.save();
    await recordActivity(req.user, { action: 'Conduct mark restored', details: `${finalMarks - previousMarks} conduct mark(s) restored for student ${conduct.student}.`, targetId: conduct.student });
    res.json({ message: `Conduct mark restored to ${conduct.marks} / ${conduct.maximumMarks}.`, marks: conduct.marks, maximumMarks: conduct.maximumMarks });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/mark-deductions/options
router.get('/mark-deductions/options', async (req, res) => {
  try {
    const [schoolClasses, studentClasses] = await Promise.all([
      SchoolClass.find().select('name').lean(),
      Student.distinct('class')
    ]);
    const classesByName = new Map();
    [...schoolClasses.map((schoolClass) => schoolClass.name), ...studentClasses]
      .filter((name) => typeof name === 'string' && name.trim())
      .forEach((name) => classesByName.set(name.trim().toLowerCase(), name.trim()));
    res.json({ classes: [...classesByName.values()].sort((left, right) => left.localeCompare(right)) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/mark-deductions/assessments', async (req, res) => {
  const { module, className, assessmentType, assessmentCategory = 'Formative Assessment', term, maximumMarks, assessmentNumber, description } = req.body || {};
  const normalizedModule = typeof module === 'string' ? module.trim() : '';
  const normalizedClassName = typeof className === 'string' ? className.trim() : '';
  const normalizedDescription = typeof description === 'string' ? description.trim() : '';
  const parsedMaximumMarks = Number(maximumMarks);
  const hasNumericMaximumMarks = typeof maximumMarks === 'number'
    || (typeof maximumMarks === 'string' && maximumMarks.trim() !== '');
  const allowedTypes = ['CAT', 'COCA'];
  const allowedCategories = Assessment.ASSESSMENT_CATEGORIES;
  const allowedTerms = ['Term 1', 'Term 2', 'Term 3'];
  const allowedAssessmentNumbers = Array.from({ length: 10 }, (_, index) => `Assessment ${index + 1}`);
  const fields = {};

  if (!normalizedModule || normalizedModule.length > 80) fields.module = 'Enter an assessment name of 80 characters or fewer.';
  if (!normalizedClassName || normalizedClassName.length > 50) fields.className = 'Select a valid class.';
  if (!allowedTypes.includes(assessmentType)) fields.assessmentType = 'Select a valid assessment type.';
  if (!allowedCategories.includes(assessmentCategory)) fields.assessmentCategory = 'Select a valid assessment category.';
  if (!allowedTerms.includes(term)) fields.term = 'Select Term 1, Term 2, or Term 3.';
  if (!hasNumericMaximumMarks || !Number.isFinite(parsedMaximumMarks) || parsedMaximumMarks <= 0) fields.maximumMarks = 'Enter a maximum mark greater than zero.';
  else if (Math.abs(parsedMaximumMarks * 100 - Math.round(parsedMaximumMarks * 100)) > 1e-8) fields.maximumMarks = 'Use no more than two decimal places.';
  if (!allowedAssessmentNumbers.includes(assessmentNumber)) fields.assessmentNumber = 'Select an assessment number from 1 to 10.';
  if (!normalizedDescription || normalizedDescription.length > 5000) fields.description = 'Enter a description of 5,000 characters or fewer.';

  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'Provide all assessment fields with valid values.', fields });
  }

  try {
    const [schoolClass, hasStudents] = await Promise.all([
      SchoolClass.findOne({ name: normalizedClassName }).select('_id').lean(),
      Student.exists({ class: normalizedClassName })
    ]);
    if (!schoolClass && !hasStudents) {
      return res.status(400).json({ message: 'The selected class does not exist.', fields: { className: 'Select an existing class.' } });
    }
    if (await hasAssessmentNumberConflict(Assessment, {
      module: normalizedModule,
      className: normalizedClassName,
      assessmentType,
      assessmentCategory,
      term,
      assessmentNumber
    })) {
      return res.status(409).json({
        message: assessmentNumberConflictMessage,
        fields: { assessmentNumber: assessmentNumberConflictMessage }
      });
    }
    const assignedStudents = await Student.find({ class: normalizedClassName }).select('_id').lean();
    if (!assignedStudents.length) {
      return res.status(400).json({ message: 'The selected class has no students.', fields: { className: 'Select a class with enrolled students.' } });
    }
    const assessment = await Assessment.create({
      module: normalizedModule,
      className: normalizedClassName,
      assessmentType,
      assessmentCategory,
      term,
      maximumMarks: parsedMaximumMarks,
      assessmentNumber,
      description: normalizedDescription,
      assignedStudents: assignedStudents.map((student) => student._id),
      createdBy: req.user.id
    });
    await recordActivity(req.user, {
      action: 'Assessment created',
      details: `${normalizedModule} - ${assessmentCategory} (${assessmentType} ${assessmentNumber}) was created for ${normalizedClassName}.`,
      targetId: assessment.id
    });
    res.status(201).json({
      message: 'Assessment created successfully.',
      assessment,
      students: assignedStudents
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/mark-deductions/assessments?className=L5%20SODA
router.get('/mark-deductions/assessments', async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  if (!className || className.length > 50) {
    return res.status(400).json({ message: 'Select a valid class.' });
  }
  try {
    const students = await Student.find({ class: className }).select('_id').lean();
    const studentIds = students.map((student) => student._id);
    const [assessments, markCounts] = await Promise.all([
      Assessment.find({ className }).select('module className assessmentType assessmentCategory term maximumMarks assessmentNumber createdAt').sort({ term: 1, module: 1, createdAt: -1 }).lean(),
      Mark.aggregate([
        { $match: { assessment: { $ne: null }, student: { $in: studentIds } } },
        { $group: { _id: '$assessment', count: { $sum: 1 } } }
      ])
    ]);
    const counts = new Map(markCounts.map((item) => [String(item._id), item.count]));
    res.json(assessments.map((assessment) => ({
      ...assessment,
      testName: `${assessment.assessmentType} ${assessment.assessmentNumber}`,
      recordedMarks: counts.get(String(assessment._id)) || 0
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/mark-deductions/roster?className=L5%20SODA&assessmentId=...
router.get('/mark-deductions/roster', async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  const { assessmentId } = req.query;
  if (!className || className.length > 50 || !mongoose.isValidObjectId(assessmentId)) {
    return res.status(400).json({ message: 'Select a valid class and assessment.' });
  }
  try {
    const assessment = await Assessment.findById(assessmentId)
      .select('module className assessmentType assessmentCategory term maximumMarks assessmentNumber createdAt')
      .lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found.' });
    if (assessment.className !== className) {
      return res.status(400).json({ message: 'The assessment does not belong to the selected class.' });
    }
    const students = await Student.find({ class: className })
      .select('_id studentId name class behaviorStatus')
      .sort({ name: 1 })
      .lean();
    const studentIds = students.map((student) => student._id);
    const academicYear = getAcademicYearForDate(assessment.createdAt || new Date());
    const [marks, incidentCounts, conductRecords] = await Promise.all([
      Mark.find({ assessment: assessment._id, student: { $in: studentIds } }).lean(),
      Incident.aggregate([
        { $match: { student: { $in: studentIds } } },
        { $group: { _id: '$student', count: { $sum: 1 } } }
      ]),
      ConductMark.find({ student: { $in: studentIds }, term: assessment.term, academicYear }).lean()
    ]);
    const marksByStudent = new Map(marks.map((mark) => [String(mark.student), mark]));
    const incidentsByStudent = new Map(incidentCounts.map((item) => [String(item._id), item.count]));
    const conductByStudent = new Map(conductRecords.map((record) => [String(record.student), record]));
    res.json({
      assessment: { ...assessment, academicYear, testName: `${assessment.assessmentType} ${assessment.assessmentNumber}` },
      students: students.map((student) => {
        const mark = marksByStudent.get(String(student._id));
        const conduct = conductByStudent.get(String(student._id));
        const deductionTotal = mark ? getDeductionTotal(mark) : 0;
        const originalMarks = mark ? getOriginalMarks(mark) : null;
        return {
          ...student,
          incidents: incidentsByStudent.get(String(student._id)) || 0,
          conduct: conduct ? {
            _id: conduct._id,
            marks: conduct.marks,
            originalMarks: conduct.originalMarks,
            maximumMarks: conduct.maximumMarks
          } : null,
          mark: mark ? {
            _id: mark._id,
            marks: getFinalMarks(mark),
            originalMarks,
            adjustedObtained: getAdjustedMarks(mark),
            totalMarks: mark.totalMarks,
            deductionTotal,
            adjustmentTotal: getMarkBreakdown(mark).adjustmentTotal,
            availableDeduction: roundMark(Math.max(0, getAdjustedMarks(mark) - deductionTotal)),
            deductions: mark.disciplineDeductions || [],
            adjustments: mark.markAdjustments || []
          } : null
        };
      })
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-discipline/mark-deductions
router.post('/mark-deductions', async (req, res) => {
  const { assessmentId, records, reason } = req.body;
  const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
  if (!mongoose.isValidObjectId(assessmentId)
    || !normalizedReason || normalizedReason.length > 500
    || !Array.isArray(records) || !records.length || records.length > 500) {
    return res.status(400).json({ message: 'Select an assessment, choose at least one student, and provide a reason within 500 characters.' });
  }
  const parsedRecords = records.map((record) => ({
    studentId: record?.studentId,
    points: roundMark(Number(record?.points)),
    deductionId: new mongoose.Types.ObjectId()
  }));
  if (parsedRecords.some((record) => (
    !mongoose.isValidObjectId(record.studentId)
    || record.points <= 0
    || !Number.isFinite(record.points)
  )) || new Set(parsedRecords.map((record) => String(record.studentId))).size !== parsedRecords.length) {
    return res.status(400).json({ message: 'Each selected student needs a valid, unique ID and a positive deduction.' });
  }

  try {
    const assessment = await Assessment.findById(assessmentId).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found.' });
    const studentIds = parsedRecords.map((record) => record.studentId);
    const academicYear = getAcademicYearForDate(assessment.createdAt || new Date());
    const [students, marks, conductRecords] = await Promise.all([
      Student.find({ _id: { $in: studentIds }, class: assessment.className }).select('_id studentId admissionNumber name class').lean(),
      Mark.find({ assessment: assessment._id, student: { $in: studentIds } }).lean(),
      ConductMark.find({ student: { $in: studentIds }, term: assessment.term, academicYear }).lean()
    ]);
    if (students.length !== studentIds.length) {
      return res.status(400).json({ message: 'One or more selected students do not belong to this assessment class.' });
    }
    const marksByStudent = new Map(marks.map((mark) => [String(mark.student), mark]));
    const conductByStudent = new Map(conductRecords.map((record) => [String(record.student), record]));
    for (const record of parsedRecords) {
      const mark = marksByStudent.get(String(record.studentId));
      if (!mark) return res.status(400).json({ message: 'Every selected student must already have a mark for this assessment.' });
      const available = Math.max(0, getAdjustedMarks(mark) - getDeductionTotal(mark));
      if (record.points > available) {
        return res.status(400).json({ message: `A deduction cannot exceed the available ${roundMark(available)} mark(s) for a selected student.` });
      }
      const conduct = conductByStudent.get(String(record.studentId));
      if (!conduct) {
        return res.status(400).json({
          message: `Record ${assessment.term} conduct marks for every selected student in academic year ${academicYear} before applying deductions.`
        });
      }
      if (record.points > conduct.marks) {
        return res.status(400).json({
          message: `A deduction cannot exceed ${roundMark(conduct.marks)} conduct mark(s) for a selected student.`
        });
      }
    }

    const deductedAt = new Date();
    const conductOperations = parsedRecords.map((record) => {
      const conduct = conductByStudent.get(String(record.studentId));
      const finalMarks = roundMark(conduct.marks - record.points);
      return {
        updateOne: {
          filter: { _id: conduct._id },
          update: {
            $set: { marks: finalMarks },
            $push: {
              adjustments: {
                delta: -record.points,
                previousMarks: conduct.marks,
                finalMarks,
                reason: normalizedReason,
                adjustedBy: req.user.id,
                adjustedAt: deductedAt,
                sourceMarkDeductionId: record.deductionId,
                sourceAssessmentId: assessment._id,
                sourceAssessmentName: `${assessment.module} - ${assessment.assessmentType} ${assessment.assessmentNumber}`.slice(0, 130)
              }
            }
          }
        }
      };
    });
    const markOperations = parsedRecords.map((record) => {
      const mark = marksByStudent.get(String(record.studentId));
      const originalMarks = getOriginalMarks(mark);
      const deductionTotal = getDeductionTotal(mark) + record.points;
      return {
        updateOne: {
          filter: { _id: mark._id },
          update: {
            $set: {
              originalMarks,
              marks: roundMark(Math.max(0, getAdjustedMarks(mark) - deductionTotal))
            },
            $push: {
              disciplineDeductions: {
                _id: record.deductionId,
                points: record.points,
                reason: normalizedReason,
                deductedBy: req.user.id,
                deductedAt
              }
            }
          }
        }
      };
    });
    await ConductMark.bulkWrite(conductOperations, { ordered: true });
    try {
      await Mark.bulkWrite(markOperations, { ordered: true });
    } catch (error) {
      await ConductMark.bulkWrite(parsedRecords.map((record) => {
        const conduct = conductByStudent.get(String(record.studentId));
        return {
          updateOne: {
            filter: { _id: conduct._id },
            update: {
              $set: { marks: conduct.marks },
              $pull: { adjustments: { sourceMarkDeductionId: record.deductionId } }
            }
          }
        };
      }), { ordered: true });
      throw error;
    }

    const updatedMarks = await Mark.find({ _id: { $in: marks.map((mark) => mark._id) } })
      .populate('student', 'name studentId class')
      .lean();
    await refreshRankingsForMarks(updatedMarks);
    const totalPoints = roundMark(parsedRecords.reduce((total, record) => total + record.points, 0));
    await recordActivity(req.user, {
      action: 'Behavior mark deduction applied',
      details: `${totalPoints} mark(s) deducted from ${updatedMarks.length} student(s) in ${assessment.className} for ${assessment.module}. Reason: ${normalizedReason}`,
      targetId: assessment.id
    });
    let parentSmsDrafts = [];
    let parentSmsDraftError = false;
    try {
      const kinyarwandaTerm = {
        'Term 1': 'igihembwe cya mbere',
        'Term 2': 'igihembwe cya kabiri',
        'Term 3': 'igihembwe cya gatatu'
      }[assessment.term] || assessment.term;
      parentSmsDrafts = await createDeductionSmsDrafts({
        students,
        records: parsedRecords.map((record) => ({ ...record, sourceId: record.deductionId })),
        sourceType: 'assessment-mark-deduction',
        category: 'Behaviour mark deduction',
        context: `${assessment.module} ${assessment.assessmentType} ${assessment.assessmentNumber} result for ${assessment.term}`,
        contextRw: `isuzuma rya ${assessment.module} (${assessment.assessmentType} ${assessment.assessmentNumber}) ryo mu ${kinyarwandaTerm}`,
        reason: normalizedReason,
        createdBy: req.user.id
      });
    } catch {
      parentSmsDraftError = true;
    }
    res.status(201).json({
      message: `${totalPoints} point(s) deducted from the assessment and conduct scores for ${updatedMarks.length} student(s).`,
      totalPoints,
      marks: updatedMarks,
      parentSmsDrafts,
      parentSmsDraftError
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/mark-deductions/history?className=L5%20SODA
router.get('/mark-deductions/history', async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  try {
    const marks = await Mark.find({ 'disciplineDeductions.0': { $exists: true } })
      .select('student subject term testName marks totalMarks originalMarks disciplineDeductions')
      .populate('student', 'name studentId class')
      .sort({ updatedAt: -1 })
      .lean();
    const staffIds = [...new Set(marks.flatMap((mark) => mark.disciplineDeductions.map((deduction) => String(deduction.deductedBy))))];
    const staff = staffIds.length ? await User.find({ _id: { $in: staffIds } }).select('name').lean() : [];
    const staffNames = new Map(staff.map((person) => [String(person._id), person.name]));
    const history = marks.flatMap((mark) => mark.disciplineDeductions.map((deduction) => ({
      _id: deduction._id,
      markId: mark._id,
      student: mark.student,
      subject: mark.subject,
      term: mark.term,
      testName: mark.testName,
      points: deduction.points,
      reason: deduction.reason,
      deductedAt: deduction.deductedAt,
      deductedByName: staffNames.get(String(deduction.deductedBy)) || 'Former staff member',
      currentMarks: mark.marks,
      originalMarks: getOriginalMarks(mark),
      totalMarks: mark.totalMarks
    })))
      .filter((entry) => !className || entry.student?.class === className)
      .sort((left, right) => new Date(right.deductedAt) - new Date(left.deductedAt))
      .slice(0, 200);
    res.json(history);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route DELETE /api/dean-discipline/mark-deductions/:deductionId
router.delete('/mark-deductions/:deductionId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.deductionId)) {
    return res.status(400).json({ message: 'Invalid deduction ID.' });
  }
  try {
    const mark = await Mark.findOne({ 'disciplineDeductions._id': req.params.deductionId });
    if (!mark) return res.status(404).json({ message: 'Deduction not found.' });
    const deduction = mark.disciplineDeductions.find((item) => String(item._id) === String(req.params.deductionId));
    if (deduction.source === 'attendance') {
      return res.status(403).json({ message: 'Attendance deductions are managed by the Dean of Studies.' });
    }
    const originalMarks = getOriginalMarks(mark);
    const remainingDeductions = mark.disciplineDeductions.filter((item) => String(item._id) !== String(req.params.deductionId));
    const conductRecord = await ConductMark.findOne({ 'adjustments.sourceMarkDeductionId': req.params.deductionId });
    if (conductRecord) {
      conductRecord.adjustments = conductRecord.adjustments.filter(
        (adjustment) => String(adjustment.sourceMarkDeductionId) !== String(req.params.deductionId)
      );
      const adjustmentTotal = conductRecord.adjustments.reduce((total, adjustment) => total + Number(adjustment.delta || 0), 0);
      conductRecord.marks = roundMark(Math.max(0, Math.min(
        conductRecord.maximumMarks,
        Number(conductRecord.originalMarks) + adjustmentTotal
      )));
      await conductRecord.save();
    }
    mark.disciplineDeductions = remainingDeductions;
    mark.originalMarks = originalMarks;
    mark.marks = getFinalMarks(mark);
    await mark.save();
    await refreshRankingsForMarks([mark]);
    await recordActivity(req.user, {
      action: 'Behavior mark deduction reversed',
      details: `${deduction.points} mark(s) restored for ${mark.student} in ${mark.subject}. Reason: ${deduction.reason}`,
      targetId: mark._id
    });
    res.json({
      message: conductRecord
        ? 'Deduction reversed. Assessment and conduct marks restored.'
        : 'Deduction reversed and marks restored.',
      mark
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
