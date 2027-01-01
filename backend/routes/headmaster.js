const express = require('express');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const router = express.Router();
const User = require('../models/User');
const Student = require('../models/Student');
const SchoolClass = require('../models/SchoolClass');
const Incident = require('../models/Incident');
const Mark = require('../models/Mark');
const Assessment = require('../models/Assessment');
const Attendance = require('../models/Attendance');
const ConductMark = require('../models/ConductMark');
const Message = require('../models/Message');
const categorizeMessage = require('../utils/messageCategory');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const LearnerReportApproval = require('../models/LearnerReportApproval');
const GeneratedReport = require('../models/GeneratedReport');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');
const {
  getAdjustmentTotal,
  getDeductionTotal,
  getFinalMarks,
  getMarkBreakdown,
  getOriginalMarks,
  roundMark
} = require('../utils/markCalculations');
const {
  getReportOptions,
  loadLearnerReports,
  loadLearnerReport,
  refreshRankingsForMarks,
  validateClassReportRequest,
  validateReportRequest
} = require('../utils/learnerAssessmentReport');
const { buildClassRoster } = require('../utils/classRoster');
const { selectAuthoritativeAttendance } = require('../utils/attendanceRecords');

router.use(protect, authorize('headmaster'));

const totalMarksExpression = { $ifNull: ['$totalMarks', 100] };
const percentageExpression = {
  $cond: [
    { $gt: [totalMarksExpression, 0] },
    { $multiply: [{ $divide: ['$marks', totalMarksExpression] }, 100] },
    null
  ]
};

const getMarkSummary = () => Mark.aggregate([
  { $project: { percentage: percentageExpression } },
  { $match: { percentage: { $ne: null } } },
  {
    $group: {
      _id: null,
      overallAverage: { $avg: '$percentage' },
      totalAssessments: { $sum: 1 },
      passedAssessments: {
        $sum: { $cond: [{ $gte: ['$percentage', 50] }, 1, 0] }
      }
    }
  }
]);

const getTodayAttendance = async () => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const records = selectAuthoritativeAttendance(await Attendance.find({ date: { $gte: start, $lt: end } })
    .select('student date status source markedByRole updatedAt createdAt')
    .lean());
  const present = records.filter((record) => record.status === 'Present').length;
  const total = records.length;
  return { present, total, percentage: total ? Math.round((present / total) * 100) : 0 };
};

const getStaffBreakdown = () => User.aggregate([
  { $group: { _id: '$role', count: { $sum: 1 } } },
  { $sort: { _id: 1 } }
]);

// @route GET /api/headmaster/overview
router.get('/overview', async (req, res) => {
  try {
    const [totalStudents, registeredStudents, totalStaff, totalTeachers, incidents, marks, attendanceToday, recentActivity, unreadNotifications, recentRegistrations, atRiskSummary] = await Promise.all([
      Student.countDocuments(),
      Student.countDocuments({ registrationSource: 'teacher_code' }),
      User.countDocuments(),
      User.countDocuments({ role: 'teacher' }),
      Incident.countDocuments(),
      getMarkSummary(),
      getTodayAttendance(),
      AuditLog.find().sort({ createdAt: -1 }).limit(5).lean(),
      Notification.countDocuments({ recipient: req.user.id, isRead: false }),
      Student.find({ registrationSource: 'teacher_code' })
        .select('studentId name class registeredAt')
        .sort({ registeredAt: -1 })
        .limit(5)
        .lean(),
      Mark.aggregate([
        { $project: { student: 1, percentage: percentageExpression } },
        { $match: { percentage: { $ne: null } } },
        { $group: { _id: '$student', average: { $avg: '$percentage' } } },
        { $match: { average: { $lt: 50 } } },
        { $lookup: { from: 'students', localField: '_id', foreignField: '_id', as: 'studentRecord' } },
        { $match: { 'studentRecord.0': { $exists: true } } },
        { $count: 'count' }
      ])
    ]);
    const summary = marks[0] || { overallAverage: 0, totalAssessments: 0, passedAssessments: 0 };
    const atRiskStudents = atRiskSummary[0]?.count || 0;

    res.json({
      totalStudents,
      registeredStudents,
      totalStaff,
      totalTeachers,
      incidents,
      atRiskStudents,
      overallAverage: Math.round(summary.overallAverage || 0),
      passRate: summary.totalAssessments
        ? Math.round((summary.passedAssessments / summary.totalAssessments) * 100)
        : 0,
      attendanceToday,
      unreadNotifications,
      recentActivity,
      recentRegistrations
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/reports
router.get('/reports', async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const [totalStudents, totalStaff, staffByRole, marks, attendanceToday, attendanceByStatus, studentsByClass, academicBySubject, atRiskStudents, totalIncidents, recentIncidents] = await Promise.all([
      Student.countDocuments(),
      User.countDocuments(),
      getStaffBreakdown(),
      getMarkSummary(),
      getTodayAttendance(),
      Attendance.aggregate([
        { $match: { date: { $gte: today, $lt: tomorrow } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      Student.aggregate([
        { $group: { _id: '$class', count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      Mark.aggregate([
        { $project: { subject: 1, percentage: percentageExpression } },
        { $match: { percentage: { $ne: null } } },
        {
          $group: {
            _id: '$subject',
            average: { $avg: '$percentage' },
            assessments: { $sum: 1 },
            passed: { $sum: { $cond: [{ $gte: ['$percentage', 50] }, 1, 0] } }
          }
        },
        {
          $project: {
            _id: 0,
            subject: '$_id',
            average: { $round: ['$average', 1] },
            assessments: 1,
            passRate: { $round: [{ $multiply: [{ $divide: ['$passed', '$assessments'] }, 100] }, 0] }
          }
        },
        { $sort: { subject: 1 } }
      ]),
      Mark.aggregate([
        { $project: { student: 1, percentage: percentageExpression } },
        { $match: { percentage: { $ne: null } } },
        { $group: { _id: '$student', average: { $avg: '$percentage' }, assessments: { $sum: 1 } } },
        { $match: { average: { $lt: 50 } } },
        { $lookup: { from: 'students', localField: '_id', foreignField: '_id', as: 'student' } },
        { $unwind: '$student' },
        {
          $project: {
            _id: 0,
            studentId: '$student._id',
            name: '$student.name',
            class: '$student.class',
            average: { $round: ['$average', 1] },
            assessments: 1
          }
        },
        { $sort: { average: 1, name: 1 } },
        { $limit: 20 }
      ]),
      Incident.countDocuments(),
      Incident.find().populate('student', 'name class').sort({ date: -1 }).limit(10).lean()
    ]);
    const summary = marks[0] || { overallAverage: 0, totalAssessments: 0, passedAssessments: 0 };

    res.json({
      generatedAt: new Date(),
      totalStudents,
      totalStaff,
      staffByRole,
      studentsByClass,
      totalIncidents,
      attendanceToday,
      attendanceByStatus,
      academicBySubject,
      atRiskStudents,
      totalAssessments: summary.totalAssessments,
      overallAverage: Math.round(summary.overallAverage || 0),
      passRate: summary.totalAssessments
        ? Math.round((summary.passedAssessments / summary.totalAssessments) * 100)
        : 0,
      recentIncidents
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/performance
router.get('/performance', async (req, res) => {
  try {
    const [students, performance] = await Promise.all([
      Student.find().select('_id studentId name class registrationSource registeredAt').sort({ class: 1, name: 1 }).lean(),
      Mark.aggregate([
        {
          $project: {
            _id: 1,
            student: 1,
            assessment: 1,
            subject: 1,
            term: 1,
            testName: 1,
            marks: 1,
            originalMarks: 1,
            markAdjustments: 1,
            disciplineDeductions: 1,
            totalMarks: totalMarksExpression,
            date: '$createdAt',
            percentage: percentageExpression
          }
        },
        {
          $lookup: {
            from: Assessment.collection.name,
            localField: 'assessment',
            foreignField: '_id',
            as: 'assessmentInfo'
          }
        },
        { $unwind: { path: '$assessmentInfo', preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            assessmentCreatedAt: '$assessmentInfo.createdAt',
            assessmentTitle: '$assessmentInfo.title',
            assessmentType: '$assessmentInfo.assessmentType',
            assessmentNumber: '$assessmentInfo.assessmentNumber'
          }
        },
        { $match: { percentage: { $ne: null } } },
        { $sort: { assessmentCreatedAt: -1, date: -1, subject: 1, term: 1 } },
        {
          $group: {
            _id: '$student',
            results: {
              $push: {
                _id: '$_id',
                assessmentId: '$assessment',
                assessmentCreatedAt: '$assessmentCreatedAt',
                assessmentTitle: '$assessmentTitle',
                assessmentType: '$assessmentType',
                assessmentNumber: '$assessmentNumber',
                subject: '$subject',
                term: '$term',
                testName: '$testName',
                marks: '$marks',
                originalMarks: '$originalMarks',
                markAdjustments: '$markAdjustments',
                disciplineDeductions: '$disciplineDeductions',
                totalMarks: '$totalMarks',
                date: '$date',
                percentage: { $round: ['$percentage', 1] }
              }
            }
          }
        }
      ])
    ]);

    const performanceByStudent = new Map(
      performance.map(({ _id, results }) => [_id.toString(), results])
    );
    res.json(students.map((student) => {
      const results = performanceByStudent.get(student._id.toString()) || [];
      const average = results.length
        ? Math.round((results.reduce((total, result) => total + result.percentage, 0) / results.length) * 10) / 10
        : null;
      return {
        studentId: student._id,
        schoolStudentId: student.studentId,
        name: student.name,
        class: student.class,
        registrationSource: student.registrationSource || 'school',
        registeredAt: student.registeredAt || student.createdAt || null,
        average,
        assessments: results.length,
        results
      };
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/performance/assessments', async (req, res) => {
  try {
    const assessments = await Assessment.find({ deletedAt: null })
      .select('_id module className assessmentType assessmentNumber title term createdAt')
      .sort({ createdAt: -1, _id: -1 })
      .lean();
    res.set('Cache-Control', 'no-store').json({ assessments });
  } catch (error) {
    res.status(500).json({ message: 'Unable to load the assessment filter.' });
  }
});

// @route GET /api/headmaster/learner-reports
router.get('/performance/:studentId/report-card', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.studentId)) {
    return res.status(400).json({ message: 'Invalid student account ID.' });
  }

  try {
    const student = await Student.findById(req.params.studentId).select('_id studentId class').lean();
    if (!student) return res.status(404).json({ message: 'Student account not found.' });

    const reports = await GeneratedReport.find({
      publishedAt: { $ne: null },
      status: 'Successful',
      publishable: 'Yes',
      reportType: { $in: ['student-periodic-report', 'student-termly-report', 'detailed-nesa-report', 'reb-annual-report-card', 'rtb-report-card'] },
      $or: [
        { targetType: 'Student', student: student._id },
        { targetType: 'Class', className: student.class }
      ]
    })
      .select('reportTypeLabel targetType academicYear term className generatedAt generatedBy publishedAt payload')
      .populate('generatedBy', 'name')
      .sort({ publishedAt: -1 })
      .limit(30)
      .lean();

    for (const report of reports) {
      if (report.targetType === 'Student' && report.payload?.learner) {
        return res.json({ report: { ...report, generatedBy: report.generatedBy?.name || '' } });
      }
      const card = report.payload?.cards?.find((candidate) => (
        String(candidate.student?._id || '') === String(student._id)
        || (student.studentId && candidate.student?.studentId === student.studentId)
      ));
      if (card?.learner) {
        return res.json({
          report: {
            ...report,
            generatedBy: report.generatedBy?.name || '',
            payload: { ...report.payload, cards: [card] }
          }
        });
      }
    }

    return res.status(404).json({ message: 'No published report card is available for this student yet.' });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

router.get('/learner-reports/class', async (req, res) => {
  const validation = validateClassReportRequest({
    className: req.query.className,
    term: req.query.term
  });
  if (validation.error) return res.status(400).json({ message: validation.error });
  try {
    const reports = await loadLearnerReports(validation.value);
    if (!reports.length) return res.status(404).json({ message: 'No students were found in the selected class.' });
    res.json({ reports });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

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

router.get('/learner-report-approval-requests', async (req, res) => {
  try {
    const requests = await LearnerReportApproval.find({ status: 'Pending' })
      .populate('requestedBy', 'name')
      .sort({ requestedAt: 1 })
      .lean();
    res.json({ requests: requests.map((request) => ({
      _id: request._id,
      className: request.className,
      studentName: request.studentName || '',
      term: request.term,
      requestedBy: request.requestedBy?.name || 'Dean of Studies',
      requestedAt: request.requestedAt
    })) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/learner-report-approval-requests/:id', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: 'Invalid approval request.' });
  const status = req.body?.approved === true ? 'Approved' : req.body?.approved === false ? 'Rejected' : '';
  if (!status) return res.status(400).json({ message: 'Choose approve or reject.' });
  try {
    const request = await LearnerReportApproval.findOneAndUpdate(
      { _id: req.params.id, status: 'Pending' },
      { $set: { status, reviewedBy: req.user.id, reviewedAt: new Date() } },
      { new: true }
    );
    if (!request) return res.status(404).json({ message: 'Pending approval request not found.' });
    const target = request.studentName ? `${request.studentName} (${request.className})` : `class ${request.className}`;
    const decision = status.toLowerCase();
    await Promise.allSettled([
      Notification.create({
        recipient: request.requestedBy,
        title: `Learner report request ${decision}`,
        message: status === 'Approved'
          ? `The Headmaster approved your ${request.term} report request for ${target}. You can now generate the report card.`
          : `The Headmaster rejected your ${request.term} report request for ${target}. Submit a new request if you still need to generate this report card.`,
        type: 'learner-report-approval'
      }),
      recordActivity(req.user, {
        action: `Learner report request ${decision}`,
        details: `${request.term} report request for ${target} was ${decision}.`,
        targetId: request.id
      })
    ]);
    res.json({ message: `Learner report request ${decision}.`, status });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/marks/:markId', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.markId)) {
    return res.status(400).json({ message: 'Invalid student mark ID' });
  }

  const { marks, totalMarks, reason } = req.body;
  const hasMarks = marks !== undefined && marks !== null && String(marks).trim() !== '';
  const hasTotalMarks = totalMarks !== undefined && totalMarks !== null && String(totalMarks).trim() !== '';
  const parsedMarks = Number(marks);
  const parsedTotalMarks = Number(totalMarks);
  const normalizedReason = typeof reason === 'string' ? reason.trim() : '';

  if (!hasMarks || !hasTotalMarks || !Number.isFinite(parsedMarks) || !Number.isFinite(parsedTotalMarks)
    || parsedTotalMarks <= 0 || parsedMarks < 0 || parsedMarks > parsedTotalMarks) {
    return res.status(400).json({ message: 'Enter an obtained score between 0 and the maximum marks.' });
  }

  try {
    const mark = await Mark.findById(req.params.markId);
    if (!mark) return res.status(404).json({ message: 'Student mark not found' });

    const originalMarks = getOriginalMarks(mark);
    const previousObtained = roundMark(originalMarks + getAdjustmentTotal(mark));
    const delta = roundMark(parsedMarks - previousObtained);
    if (originalMarks > parsedTotalMarks) {
      return res.status(400).json({ message: 'Maximum marks cannot be lower than the preserved original mark.' });
    }
    if (delta !== 0 && (!normalizedReason || normalizedReason.length > 500)) {
      return res.status(400).json({ message: 'Enter a reason of 500 characters or fewer for this mark adjustment.' });
    }

    const previousFinalMarks = getFinalMarks(mark);
    mark.originalMarks = originalMarks;
    mark.totalMarks = parsedTotalMarks;
    if (delta !== 0) {
      mark.markAdjustments.push({
        delta,
        previousObtained,
        adjustedObtained: parsedMarks,
        previousFinalMarks,
        finalMarks: roundMark(Math.max(0, Math.min(parsedTotalMarks, parsedMarks - getDeductionTotal(mark)))),
        reason: normalizedReason,
        adjustedBy: req.user.id,
        adjustedAt: new Date()
      });
    }
    mark.marks = getFinalMarks(mark);
    await mark.save();
    await refreshRankingsForMarks([mark]);

    const student = await Student.findById(mark.student).select('name studentId').lean();
    await recordActivity(req.user, {
      action: 'Student mark updated',
      details: `${mark.subject} - ${mark.testName || 'Assessment'} mark updated for ${student?.name || 'a student'}.${delta !== 0 ? ` Reason: ${normalizedReason}` : ''}`,
      targetId: mark.id
    });

    res.json({
      ...mark.toObject(),
      ...getMarkBreakdown(mark),
      percentage: Math.round((mark.marks / parsedTotalMarks) * 1000) / 10
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/marks/:markId', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.markId)) {
    return res.status(400).json({ message: 'Invalid student mark ID' });
  }

  try {
    const mark = await Mark.findByIdAndDelete(req.params.markId);
    if (!mark) return res.status(404).json({ message: 'Student mark not found' });
    await refreshRankingsForMarks([mark]);

    const student = await Student.findById(mark.student).select('name studentId').lean();
    await recordActivity(req.user, {
      action: 'Student mark deleted',
      details: `${mark.subject} - ${mark.testName || 'Assessment'} mark deleted for ${student?.name || 'a student'}.`,
      targetId: mark.id
    });

    res.json({ message: 'Student mark deleted', markId: mark.id });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/academic-overview
router.get('/academic-overview', async (req, res) => {
  try {
    const subjects = await Mark.aggregate([
      { $project: { subject: 1, term: 1, percentage: percentageExpression } },
      { $match: { percentage: { $ne: null } } },
      {
        $group: {
          _id: { subject: '$subject', term: '$term' },
          average: { $avg: '$percentage' },
          assessments: { $sum: 1 },
          passed: { $sum: { $cond: [{ $gte: ['$percentage', 50] }, 1, 0] } }
        }
      },
      {
        $project: {
          _id: 0,
          subject: '$_id.subject',
          term: '$_id.term',
          average: { $round: ['$average', 1] },
          assessments: 1,
          passRate: { $round: [{ $multiply: [{ $divide: ['$passed', '$assessments'] }, 100] }, 0] }
        }
      },
      { $sort: { term: 1, subject: 1 } }
    ]);
    res.json(subjects);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/behaviour-overview
router.get('/behaviour-overview', async (req, res) => {
  try {
    const [breakdown, totalIncidents, recentIncidents] = await Promise.all([
      Incident.aggregate([{ $group: { _id: '$severity', count: { $sum: 1 } } }]),
      Incident.countDocuments(),
      Incident.find().populate('student', 'name class').sort({ date: -1 }).limit(20).lean()
    ]);
    res.json({ totalIncidents, breakdown, recentIncidents });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/incidents
router.get('/incidents', async (req, res) => {
  try {
    const incidents = await Incident.find()
      .populate('student', 'name class studentId')
      .sort({ date: -1 })
      .lean();
    res.json(incidents);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/behaviour-mark-history
router.get('/behaviour-mark-history', async (req, res) => {
  try {
    const conductRecords = await ConductMark.find({ 'adjustments.delta': { $lt: 0 } })
      .select('student className term academicYear marks maximumMarks adjustments')
      .populate('student', 'name studentId class')
      .populate('adjustments.adjustedBy', 'name')
      .populate('adjustments.editedBy', 'name')
      .lean();
    const deductions = conductRecords.flatMap((record) => {
      const adjustments = record.adjustments || [];
      const restoredAdjustmentIds = new Set(adjustments
        .filter((adjustment) => adjustment.reversesAdjustmentId)
        .map((adjustment) => String(adjustment.reversesAdjustmentId)));

      return adjustments.filter((adjustment) => Number(adjustment.delta) < 0).map((adjustment) => ({
        _id: adjustment._id,
        student: record.student,
        className: record.className || record.student?.class || '',
        term: record.term,
        academicYear: record.academicYear,
        points: Math.abs(Number(adjustment.delta) || 0),
        reason: adjustment.reason || '',
        deductedAt: adjustment.adjustedAt,
        deductedByName: adjustment.adjustedBy?.name || 'Former staff member',
        editedAt: adjustment.editedAt,
        editedByName: adjustment.editedBy?.name || '',
        restored: Boolean(adjustment.reversedAt) || restoredAdjustmentIds.has(String(adjustment._id)),
        currentMarks: record.marks,
        maximumMarks: record.maximumMarks
      }));
    }).sort((left, right) => new Date(right.deductedAt || 0) - new Date(left.deductedAt || 0));

    res.set('Cache-Control', 'no-store').json(deductions);
  } catch (error) {
    res.status(500).json({ message: 'Unable to load behaviour mark history.' });
  }
});

// @route PATCH /api/headmaster/behaviour-mark-history/:deductionId
router.patch('/behaviour-mark-history/:deductionId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.deductionId)) {
    return res.status(400).json({ message: 'Invalid behaviour deduction ID.' });
  }
  const points = roundMark(Number(req.body?.points));
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (!Number.isFinite(points) || points <= 0 || !reason || reason.length > 500) {
    return res.status(400).json({ message: 'Enter a positive deduction amount and a reason of up to 500 characters.' });
  }

  try {
    const conduct = await ConductMark.findOne({ 'adjustments._id': req.params.deductionId });
    if (!conduct) return res.status(404).json({ message: 'Behaviour deduction not found.' });
    const adjustment = conduct.adjustments.id(req.params.deductionId);
    if (!adjustment || Number(adjustment.delta) >= 0) {
      return res.status(404).json({ message: 'Behaviour deduction not found.' });
    }
    if (points > conduct.maximumMarks) {
      return res.status(400).json({ message: `Deduction cannot exceed ${roundMark(conduct.maximumMarks)} marks.` });
    }

    const isRestored = Boolean(adjustment.reversedAt) || conduct.adjustments.some(
      (item) => String(item.reversesAdjustmentId) === String(adjustment._id)
    );
    const previousPoints = Math.abs(Number(adjustment.delta));
    const nextConductMarks = isRestored
      ? conduct.marks
      : roundMark(Number(conduct.marks) + previousPoints - points);
    if (nextConductMarks < 0 || nextConductMarks > conduct.maximumMarks) {
      return res.status(400).json({ message: 'That deduction amount would move the conduct score outside its allowed range.' });
    }

    let relatedMark = null;
    let relatedMarkDeduction = null;
    if (adjustment.sourceMarkDeductionId) {
      relatedMark = await Mark.findOne({ 'disciplineDeductions._id': adjustment.sourceMarkDeductionId });
      relatedMarkDeduction = relatedMark?.disciplineDeductions.id(String(adjustment.sourceMarkDeductionId)) || null;
    }
    if (relatedMark && relatedMarkDeduction) {
      const originalMarks = getOriginalMarks(relatedMark);
      relatedMarkDeduction.points = points;
      relatedMarkDeduction.reason = reason;
      relatedMark.originalMarks = originalMarks;
      relatedMark.marks = getFinalMarks(relatedMark);
      await relatedMark.save();
    }

    adjustment.delta = -points;
    adjustment.reason = reason;
    adjustment.finalMarks = roundMark(Math.max(0, Math.min(conduct.maximumMarks, Number(adjustment.previousMarks) - points)));
    adjustment.editedAt = new Date();
    adjustment.editedBy = req.user.id;
    conduct.marks = nextConductMarks;
    await conduct.save();
    if (relatedMark) await refreshRankingsForMarks([relatedMark]);
    await recordActivity(req.user, {
      action: 'Behaviour mark deduction edited',
      details: `A ${previousPoints}-mark behaviour deduction was changed to ${points} mark(s) for ${conduct.student}. Updated reason: ${reason}`,
      targetId: conduct.student
    });
    res.set('Cache-Control', 'no-store').json({ message: 'Behaviour deduction updated.', marks: conduct.marks, maximumMarks: conduct.maximumMarks });
  } catch (error) {
    res.status(500).json({ message: 'Unable to update this behaviour deduction.' });
  }
});

// @route DELETE /api/headmaster/behaviour-mark-history/:deductionId
router.delete('/behaviour-mark-history/:deductionId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.deductionId)) {
    return res.status(400).json({ message: 'Invalid behaviour deduction ID.' });
  }

  try {
    const conduct = await ConductMark.findOne({ 'adjustments._id': req.params.deductionId });
    if (!conduct) return res.status(404).json({ message: 'Behaviour deduction not found.' });
    const adjustment = conduct.adjustments.id(req.params.deductionId);
    if (!adjustment || Number(adjustment.delta) >= 0) {
      return res.status(404).json({ message: 'Behaviour deduction not found.' });
    }
    const restoredBy = conduct.adjustments.find(
      (item) => String(item.reversesAdjustmentId) === String(adjustment._id)
    );
    const isRestored = Boolean(adjustment.reversedAt || restoredBy);
    const points = Math.abs(Number(adjustment.delta));
    let relatedMark = null;
    if (adjustment.sourceMarkDeductionId) {
      relatedMark = await Mark.findOne({ 'disciplineDeductions._id': adjustment.sourceMarkDeductionId });
      if (relatedMark) {
        const originalMarks = getOriginalMarks(relatedMark);
        relatedMark.disciplineDeductions = relatedMark.disciplineDeductions.filter(
          (item) => String(item._id) !== String(adjustment.sourceMarkDeductionId)
        );
        relatedMark.originalMarks = originalMarks;
        relatedMark.marks = getFinalMarks(relatedMark);
        await relatedMark.save();
      }
    }

    const removedAdjustmentIds = new Set([String(adjustment._id)]);
    if (restoredBy) removedAdjustmentIds.add(String(restoredBy._id));
    conduct.adjustments = conduct.adjustments.filter((item) => !removedAdjustmentIds.has(String(item._id)));
    if (!isRestored) {
      conduct.marks = roundMark(Math.min(conduct.maximumMarks, Number(conduct.marks) + points));
    }
    await conduct.save();
    if (relatedMark) await refreshRankingsForMarks([relatedMark]);
    await recordActivity(req.user, {
      action: 'Behaviour mark deduction deleted',
      details: `${points} behaviour mark(s) and their deduction history were deleted for ${conduct.student}. Reason: ${adjustment.reason}`,
      targetId: conduct.student
    });
    res.set('Cache-Control', 'no-store').json({ message: 'Behaviour deduction history deleted.' });
  } catch (error) {
    res.status(500).json({ message: 'Unable to delete this behaviour deduction.' });
  }
});

// @route GET /api/headmaster/attendance-history
router.get('/attendance-history', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  if (status && !['Present', 'Absent', 'Late'].includes(status)) {
    return res.status(400).json({ message: 'Choose a valid attendance status.' });
  }

  try {
    const query = {};
    if (className) {
      const students = await Student.find({ class: className }).select('_id').lean();
      if (!students.length) return res.json([]);
      query.student = { $in: students.map(({ _id }) => _id) };
    }
    const history = selectAuthoritativeAttendance(await Attendance.find(query)
      .populate('student', 'name studentId class')
      .populate('markedBy', 'name role')
      .sort({ date: -1, createdAt: -1 })
      .limit(1000)
      .lean())
      .filter((record) => !status || record.status === status)
      .sort((left, right) => new Date(right.date) - new Date(left.date));
    res.json(history);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/staff
router.get('/staff', async (req, res) => {
  try {
    const staff = await User.find({ role: { $ne: 'super_admin' } }).select('name email role profilePic dateOfBirth phoneNumber province district sector cell village approvalStatus isActive createdAt').sort({ role: 1, name: 1 }).lean();
    res.json(staff);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/classes/roster
router.get('/classes/roster', async (req, res) => {
  try {
    const [schoolClasses, students] = await Promise.all([
      SchoolClass.find().select('_id name').lean(),
      Student.find().select('_id studentId name class stream').lean()
    ]);
    res.json(buildClassRoster(schoolClasses, students));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/classes
router.get('/classes', async (req, res) => {
  try {
    const [schoolClasses, studentClasses] = await Promise.all([
      SchoolClass.find().select('name').sort({ name: 1 }).lean(),
      Student.distinct('class')
    ]);
    const classesByName = new Map();
    [...schoolClasses.map(({ name }) => name), ...studentClasses]
      .filter((name) => typeof name === 'string' && name.trim())
      .forEach((name) => classesByName.set(name.toLowerCase(), name.trim()));
    res.json([...classesByName.values()].sort((left, right) => left.localeCompare(right)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/headmaster/classes
router.post('/classes', async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name) return res.status(400).json({ message: 'Class name is required' });
  if (name.length > 40) return res.status(400).json({ message: 'Class name cannot exceed 40 characters' });

  try {
    const existingClassNames = await Student.distinct('class');
    if (existingClassNames.some((existingName) => existingName.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ message: 'This class already exists' });
    }

    const schoolClass = await SchoolClass.create({
      name,
      nameKey: name.toLowerCase()
    });
    await recordActivity(req.user, {
      action: 'Class created',
      details: `The ${schoolClass.name} class was created.`,
      targetId: schoolClass.id
    });
    res.status(201).json({
      _id: schoolClass.id,
      name: schoolClass.name,
      createdAt: schoolClass.createdAt
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This class already exists' });
    }
    res.status(500).json({ message: error.message });
  }
});

const createSchoolAccount = async (req, res, fixedRole) => {
  const {
    name,
    email,
    password,
    class: studentClass,
    dateOfBirth,
    studentPhone,
    phoneNumber,
    province,
    district,
    sector,
    cell,
    village
  } = req.body;
  const role = fixedRole || req.body.role;
  const normalizedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const normalizedClass = typeof studentClass === 'string' ? studentClass.trim() : '';
  const normalizedDateOfBirth = typeof dateOfBirth === 'string' ? dateOfBirth.trim() : '';
  const normalizedStudentPhone = typeof studentPhone === 'string' ? studentPhone.trim() : '';
  const normalizedPhoneNumber = typeof phoneNumber === 'string' ? phoneNumber.trim() : '';
  const placeDetails = Object.fromEntries(Object.entries({ province, district, sector, cell, village }).map(([field, value]) => [
    field,
    typeof value === 'string' ? value.trim() : ''
  ]));
  const allowedRoles = ['teacher', 'dean_of_discipline', 'dean_of_studies', 'admission_officer', 'student'];

  if (!normalizedName || !normalizedEmail || typeof password !== 'string'
    || !allowedRoles.includes(role)) {
    return res.status(400).json({ message: 'Name, email, password, and a valid account type are required' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ message: 'Enter a valid email address' });
  }
  if (password.length < 8) {
    return res.status(400).json({ message: 'Password must be at least 8 characters long' });
  }
  if (role === 'student' && !normalizedClass) {
    return res.status(400).json({ message: 'Class is required for student accounts' });
  }
  const parsedDateOfBirth = /^\d{4}-\d{2}-\d{2}$/.test(normalizedDateOfBirth)
    ? new Date(`${normalizedDateOfBirth}T00:00:00.000Z`)
    : null;
  if (!parsedDateOfBirth || Number.isNaN(parsedDateOfBirth.getTime())
    || parsedDateOfBirth.toISOString().slice(0, 10) !== normalizedDateOfBirth
    || normalizedDateOfBirth > new Date().toISOString().slice(0, 10)) {
    return res.status(400).json({ message: 'Enter a valid date of birth that is not in the future.' });
  }
  if (Object.values(placeDetails).some((value) => !value || value.length > 120)) {
    return res.status(400).json({ message: 'Enter a province, district, sector, cell, and village using 120 characters or fewer each.' });
  }
  if (role === 'student' && !/^\d{10}$/.test(normalizedStudentPhone)) {
    return res.status(400).json({ message: 'Enter a student phone number with exactly 10 digits.' });
  }
  if (role !== 'student' && !/^\d{10}$/.test(normalizedPhoneNumber)) {
    return res.status(400).json({ message: 'Enter a phone number with exactly 10 digits.' });
  }

  try {
    const [existingUser, existingStudent, matchingClass, studentClasses] = await Promise.all([
      User.findOne({ email: normalizedEmail }),
      Student.findOne({ email: normalizedEmail }),
      role === 'student' ? SchoolClass.findOne({ nameKey: normalizedClass.toLowerCase() }).select('name') : null,
      role === 'student' ? Student.distinct('class') : []
    ]);
    if (existingUser || existingStudent) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    if (role === 'student' && !matchingClass
      && !studentClasses.some((className) => className.toLowerCase() === normalizedClass.toLowerCase())) {
      return res.status(400).json({ message: 'Select a class from the school class list' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const assignedClass = matchingClass
      ? matchingClass.name
      : role === 'student'
        ? studentClasses.find((className) => className.toLowerCase() === normalizedClass.toLowerCase())
        : normalizedClass;
    const account = role === 'student'
      ? await Student.createWithGeneratedStudentId({
        name: normalizedName,
        email: normalizedEmail,
        password: hashedPassword,
        class: assignedClass,
        dateOfBirth: new Date(`${normalizedDateOfBirth}T00:00:00.000Z`),
        studentPhone: normalizedStudentPhone,
        ...placeDetails
      })
      : await User.create({
        name: normalizedName,
        email: normalizedEmail,
        password: hashedPassword,
        role,
        dateOfBirth: parsedDateOfBirth,
        phoneNumber: normalizedPhoneNumber,
        ...placeDetails,
        approvalStatus: 'Pending',
        isActive: false
      });
    const roleLabel = {
      teacher: 'Teacher',
      dean_of_discipline: 'Dean of Discipline',
      dean_of_studies: 'Dean of Studies',
      admission_officer: 'Admission Officer',
      student: 'Student'
    }[role];
    await recordActivity(req.user, {
      action: `${roleLabel} account created`,
      details: `A ${roleLabel.toLowerCase()} account was created for ${account.name}.`,
      targetId: account.id
    });

    res.status(201).json({
      _id: account.id,
      name: account.name,
      email: account.email,
      role,
      ...(role === 'student' ? {} : {
        approvalStatus: account.approvalStatus,
        isActive: account.isActive
      }),
      ...(role === 'student' ? { studentId: account.studentId, class: account.class } : {}),
      ...(role === 'student' ? {} : {
        dateOfBirth: account.dateOfBirth,
        phoneNumber: account.phoneNumber,
        province: account.province,
        district: account.district,
        sector: account.sector,
        cell: account.cell,
        village: account.village
      }),
      createdAt: account.createdAt
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: role === 'student' && error.keyPattern?.studentId
          ? 'Unable to generate a unique student ID. Please try again.'
          : 'An account with this email already exists'
      });
    }
    res.status(500).json({ message: error.message });
  }
};

// @route POST /api/headmaster/accounts
router.post('/accounts', (req, res) => createSchoolAccount(req, res));

// @route POST /api/headmaster/teachers
router.post('/teachers', (req, res) => createSchoolAccount(req, res, 'teacher'));

// @route GET /api/headmaster/recipients
router.get('/recipients', async (req, res) => {
  try {
    const [staff, students] = await Promise.all([
      User.find({ _id: { $ne: req.user.id } }).select('name email role').lean(),
      Student.find().select('name email class').lean()
    ]);
    res.json([
      ...staff.map((user) => ({ id: user._id, name: user.name, email: user.email, role: user.role, model: 'User' })),
      ...students.map((student) => ({
        id: student._id,
        name: student.name,
        email: student.email,
        role: `Student${student.class ? ` - ${student.class}` : ''}`,
        model: 'Student'
      }))
    ]);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/messages?folder=inbox|sent
router.get('/messages', async (req, res) => {
  const folder = req.query.folder || 'inbox';
  if (!['inbox', 'sent'].includes(folder)) {
    return res.status(400).json({ message: 'Folder must be inbox or sent' });
  }

  try {
    const query = folder === 'sent'
      ? { sender: req.user.id, senderModel: 'User' }
      : { receiver: req.user.id, receiverModel: 'User' };
    const messages = await Message.find(query).sort({ createdAt: -1 }).limit(100).lean();
    const userIds = [...new Set(messages.flatMap((message) => [
      message.senderModel === 'User' ? String(message.sender) : null,
      message.receiverModel === 'User' ? String(message.receiver) : null
    ]).filter(Boolean))];
    const studentIds = [...new Set(messages.flatMap((message) => [
      message.senderModel === 'Student' ? String(message.sender) : null,
      message.receiverModel === 'Student' ? String(message.receiver) : null
    ]).filter(Boolean))];
    const [users, students] = await Promise.all([
      userIds.length ? User.find({ _id: { $in: userIds } }).select('name').lean() : [],
      studentIds.length ? Student.find({ _id: { $in: studentIds } }).select('name').lean() : []
    ]);
    const names = new Map([...users, ...students].map((person) => [String(person._id), person.name]));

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

// @route POST /api/headmaster/messages
router.post('/messages', async (req, res) => {
  const { receiverId, receiverModel, subject, body } = req.body;
  if ((!receiverId && receiverModel !== 'All') || !['User', 'Student', 'All'].includes(receiverModel)
    || typeof subject !== 'string' || !subject.trim()
    || typeof body !== 'string' || !body.trim()) {
    return res.status(400).json({ message: 'Recipient, subject, and message are required' });
  }

  try {
    const category = await categorizeMessage(subject.trim(), body.trim());
    const content = {
      sender: req.user.id,
      senderModel: 'User',
      trackingId: new mongoose.Types.ObjectId().toString(),
      subject: subject.trim(),
      body: body.trim(),
      ...category
    };
    let messages;
    if (receiverModel === 'All') {
      const [staff, students] = await Promise.all([
        User.find({ _id: { $ne: req.user.id } }).select('_id').lean(),
        Student.find().select('_id').lean()
      ]);
      const targets = [
        ...staff.map((person) => ({ receiver: person._id, receiverModel: 'User' })),
        ...students.map((person) => ({ receiver: person._id, receiverModel: 'Student' }))
      ];
      if (!targets.length) return res.status(404).json({ message: 'There are no staff or student accounts to message.' });
      messages = await Message.insertMany(targets.map((target) => ({ ...content, ...target })));
    } else {
      const Recipient = receiverModel === 'Student' ? Student : User;
      const recipient = await Recipient.findById(receiverId).select('_id');
      if (!recipient) return res.status(404).json({ message: 'Recipient not found' });
      messages = [await Message.create({ ...content, receiver: recipient.id, receiverModel })];
    }
    await recordActivity(req.user, {
      action: 'Message sent',
      details: receiverModel === 'All'
        ? `A message was sent to all school accounts (${messages.length}).`
        : 'A message was sent to a school account.',
      targetId: messages[0].id
    });
    res.status(201).json({ ...messages[0].toObject(), recipientCount: messages.length });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/headmaster/messages/:id/read
router.patch('/messages/:id/read', async (req, res) => {
  try {
    const message = await Message.findOneAndUpdate(
      { _id: req.params.id, receiver: req.user.id, receiverModel: 'User', isRead: { $ne: true } },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    );
    if (!message) return res.status(404).json({ message: 'Inbox message not found' });
    res.json({ message: 'Message marked as read' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/notifications
router.get('/notifications', async (req, res) => {
  try {
    const notifications = await Notification.find({ recipient: req.user.id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json(notifications);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/headmaster/notifications/:id/read
router.patch('/notifications/:id/read', async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user.id },
      { isRead: true },
      { new: true }
    );
    if (!notification) return res.status(404).json({ message: 'Notification not found' });
    res.json(notification);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/logs
router.get('/logs', async (req, res) => {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/settings
router.get('/settings', async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name email role profilePic').lean();
    if (!user) return res.status(404).json({ message: 'Headmaster account not found' });
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/headmaster/settings
router.patch('/settings', async (req, res) => {
  const { name, currentPassword, newPassword } = req.body;
  const updates = {};
  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Name cannot be empty' });
    }
    updates.name = name.trim();
  }
  if (newPassword !== undefined) {
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters long' });
    }
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({ message: 'Enter your current password to change it' });
    }
  }
  if (!Object.keys(updates).length && newPassword === undefined) {
    return res.status(400).json({ message: 'Provide a name or a new password to update' });
  }

  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'Headmaster account not found' });
    if (newPassword !== undefined) {
      if (!(await bcrypt.compare(currentPassword, user.password))) {
        return res.status(401).json({ message: 'Current password is incorrect' });
      }
      updates.password = await bcrypt.hash(newPassword, 10);
    }
    Object.assign(user, updates);
    await user.save();
    await recordActivity(req.user, {
      action: 'Headmaster settings updated',
      details: 'The headmaster updated account settings.',
      targetId: user.id
    });
    res.json({ name: user.name, email: user.email, role: user.role, profilePic: user.profilePic });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/headmaster/help
router.get('/help', (req, res) => {
  res.json({
    title: 'Headmaster Help & Support',
    sections: [
      {
        title: 'Dashboard and reports',
        items: [
          'Dashboard shows current student, staff, attendance, and academic figures from school records.',
          'All Reports summarizes school-wide marks, attendance, staff, and discipline data.'
        ]
      },
      {
        title: 'Academic and behaviour records',
        items: [
          'Student Performance and Academic Overview use marks saved by teachers.',
          'Behaviour Overview and Discipline Reports use incidents submitted by the discipline team.'
        ]
      },
      {
        title: 'Staff, messages, and account',
        items: [
          'Register staff in Staff Management and share their initial password securely. Teacher accounts require Dean of Studies approval before login; other staff accounts require Super Admin approval.',
          'Use Messages to contact staff or students and Notifications to review school activity.',
          'System Logs lists recent actions. Settings lets you update your display name and password.'
        ]
      }
    ]
  });
});

module.exports = router;
