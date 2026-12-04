const express = require('express');
const router = express.Router();
const Assessment = require('../models/Assessment');
const AuditLog = require('../models/AuditLog');
const GeneratedReport = require('../models/GeneratedReport');
const LearnerReportApproval = require('../models/LearnerReportApproval');
const Module = require('../models/Module');
const ReportSettings = require('../models/ReportSettings');
const SchoolClass = require('../models/SchoolClass');
const Student = require('../models/Student');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('super_admin'));

router.get('/overview', async (req, res) => {
  try {
    const [
      studentCount,
      staffCount,
      classRecords,
      studentClassNames,
      moduleCount,
      onlineAssessmentCount,
      openOnlineAssessments,
      pendingReportApprovals,
      totalAccounts,
      staffByRole,
      studentsByClass,
      recentActivity,
      recentRegistrations,
      schoolSettings
    ] = await Promise.all([
      Student.countDocuments(),
      User.countDocuments({ role: { $ne: 'super_admin' } }),
      SchoolClass.find().select('name').sort({ name: 1 }).lean(),
      Student.distinct('class'),
      Module.countDocuments(),
      Assessment.countDocuments({ deliveryMode: 'online' }),
      Assessment.countDocuments({ deliveryMode: 'online', status: 'open' }),
      GeneratedReport.countDocuments({ status: 'Successful', publishable: 'Yes', publishedAt: null }),
      Promise.all([User.countDocuments(), Student.countDocuments()]).then(([users, students]) => users + students),
      User.aggregate([
        { $match: { role: { $ne: 'super_admin' } } },
        { $group: { _id: '$role', count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      Student.aggregate([
        { $match: { class: { $type: 'string', $ne: '' } } },
        { $group: { _id: '$class', students: { $sum: 1 } } },
        { $sort: { students: -1, _id: 1 } },
        { $limit: 10 }
      ]),
      AuditLog.find().select('actorName actorRole action details createdAt').sort({ createdAt: -1 }).limit(8).lean(),
      Student.find({ registrationSource: 'teacher_code' })
        .select('name studentId class registeredAt createdAt')
        .sort({ registeredAt: -1, createdAt: -1 })
        .limit(6)
        .lean(),
      ReportSettings.getSingleton()
    ]);

    const classNames = new Set([
      ...classRecords.map((record) => record.name),
      ...studentClassNames.filter((name) => typeof name === 'string' && name.trim())
    ]);

    res.set('Cache-Control', 'no-store').json({
      counts: {
        students: studentCount,
        staff: staffCount,
        classes: classNames.size,
        modules: moduleCount,
        onlineAssessments: onlineAssessmentCount,
        openOnlineAssessments,
        pendingReportApprovals,
        accounts: totalAccounts
      },
      staffByRole,
      studentsByClass,
      recentActivity,
      recentRegistrations,
      school: {
        name: schoolSettings.schoolName,
        address: schoolSettings.address,
        phone: schoolSettings.phone,
        email: schoolSettings.email,
        motto: schoolSettings.motto,
        headteacherName: schoolSettings.headteacherName
      },
      system: {
        database: 'connected',
        uptimeSeconds: Math.floor(process.uptime()),
        generatedAt: new Date().toISOString()
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/users', async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : '';
  const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
  const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const userQuery = {};
  const studentQuery = {};
  if (role && role !== 'student') userQuery.role = role;
  if (role === 'student') userQuery.role = '__no_match__';
  if (search) {
    const matcher = { $regex: escapedSearch, $options: 'i' };
    userQuery.$or = [{ name: matcher }, { email: matcher }, { role: matcher }];
    studentQuery.$or = [{ name: matcher }, { email: matcher }, { studentId: matcher }, { class: matcher }];
  }

  try {
    const [staff, students] = await Promise.all([
      User.find(userQuery).select('name email role createdAt').sort({ createdAt: -1 }).limit(300).lean(),
      role && role !== 'student' ? [] : Student.find(studentQuery)
        .select('name email studentId class createdAt registeredAt')
        .sort({ createdAt: -1 })
        .limit(300)
        .lean()
    ]);
    const accounts = [
      ...staff.map((user) => ({
        _id: String(user._id), name: user.name, email: user.email,
        role: user.role, createdAt: user.createdAt, accountType: 'Staff'
      })),
      ...students.map((student) => ({
        _id: String(student._id), name: student.name, email: student.email,
        role: 'student', className: student.class, studentId: student.studentId,
        createdAt: student.registeredAt || student.createdAt, accountType: 'Student'
      }))
    ].sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0));
    res.set('Cache-Control', 'no-store').json({ accounts });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/operations', async (req, res) => {
  try {
    const [classes, modules, approvals, approvalCounts, reports, reportCounts, assessmentCounts, auditCount] = await Promise.all([
      SchoolClass.find().select('name createdAt').sort({ name: 1 }).lean(),
      Module.find().select('name code description createdAt').sort({ name: 1 }).lean(),
      LearnerReportApproval.find().select('className studentName term status requestedAt reviewedAt')
        .populate('requestedBy', 'name role').populate('student', 'name studentId')
        .sort({ requestedAt: -1 }).limit(30).lean(),
      LearnerReportApproval.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      GeneratedReport.find().select('category reportTypeLabel format publishable targetType status reportingDate academicYear term className generatedAt publishedAt')
        .populate('generatedBy', 'name role').sort({ generatedAt: -1 }).limit(30).lean(),
      GeneratedReport.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Assessment.aggregate([
        { $match: { deliveryMode: 'online' } },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      AuditLog.countDocuments()
    ]);
    res.set('Cache-Control', 'no-store').json({
      classes,
      modules,
      approvals: approvals.map((item) => ({
        _id: String(item._id), className: item.className, studentName: item.student?.name || item.studentName || 'Whole class',
        studentId: item.student?.studentId || '', term: item.term, status: item.status,
        requestedAt: item.requestedAt, reviewedAt: item.reviewedAt,
        requestedBy: item.requestedBy?.name || 'Staff', requestedByRole: item.requestedBy?.role || ''
      })),
      approvalCounts: Object.fromEntries(approvalCounts.map(({ _id, count }) => [_id, count])),
      reports: reports.map((item) => ({
        _id: String(item._id), category: item.category, reportType: item.reportTypeLabel,
        format: item.format, publishable: item.publishable, targetType: item.targetType,
        status: item.status, reportingDate: item.reportingDate, academicYear: item.academicYear,
        term: item.term, className: item.className, generatedAt: item.generatedAt,
        publishedAt: item.publishedAt, generatedBy: item.generatedBy?.name || 'Staff'
      })),
      reportCounts: Object.fromEntries(reportCounts.map(({ _id, count }) => [_id, count])),
      assessmentCounts: Object.fromEntries(assessmentCounts.map(({ _id, count }) => [_id || 'unspecified', count])),
      auditCount
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
