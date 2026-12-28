const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const router = express.Router();
const Assessment = require('../models/Assessment');
const CompetencyCategory = require('../models/CompetencyCategory');
const AuditLog = require('../models/AuditLog');
const GeneratedReport = require('../models/GeneratedReport');
const LearnerReportApproval = require('../models/LearnerReportApproval');
const Module = require('../models/Module');
const ReportSettings = require('../models/ReportSettings');
const SchoolClass = require('../models/SchoolClass');
const Student = require('../models/Student');
const Trade = require('../models/Trade');
const User = require('../models/User');
const ModuleAssignment = require('../models/ModuleAssignment');
const { ensureDefaultCompetencyCategories } = require('../utils/competencyCategories');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');

router.use(protect, authorize('super_admin'));

const STAFF_ROLES = ['teacher', 'dean_of_studies', 'headmaster', 'dean_of_discipline', 'admission_officer'];

router.patch('/profile', async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { currentPassword, newPassword } = req.body || {};
  if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ message: 'Enter a valid display name and email address.' });
  }
  if (newPassword !== undefined && newPassword !== ''
    && (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72)) {
    return res.status(400).json({ message: 'Use a password between 8 and 72 characters.' });
  }

  try {
    const account = await User.findOne({ _id: req.user.id, role: 'super_admin' });
    if (!account) return res.status(404).json({ message: 'Super Admin account not found.' });

    const changingEmail = email !== account.email;
    const changingPassword = Boolean(newPassword);
    if (changingEmail || changingPassword) {
      if (typeof currentPassword !== 'string' || !currentPassword
        || !(await bcrypt.compare(currentPassword, account.password))) {
        return res.status(400).json({ message: 'Enter your current password to change your email or password.' });
      }
    }

    if (changingEmail) {
      const [existingUser, existingStudent] = await Promise.all([
        User.exists({ _id: { $ne: account._id }, email }),
        Student.exists({ email })
      ]);
      if (existingUser || existingStudent) return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    account.name = name;
    account.email = email;
    if (changingPassword) account.password = await bcrypt.hash(newPassword, 12);
    await account.save();
    await recordActivity({ ...req.user, name: account.name }, {
      action: 'Super Admin profile updated',
      details: 'The Super Admin updated their account profile or security settings.',
      targetId: account.id
    });
    const token = jwt.sign(
      { id: account.id, role: account.role, name: account.name },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );
    res.json({
      user: { name: account.name, email: account.email, profilePic: account.profilePic || '', themePreference: account.themePreference },
      token
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An account with this email already exists.' });
    res.status(500).json({ message: error.message });
  }
});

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
      User.find(userQuery).select('name email role approvalStatus isActive createdAt').sort({ createdAt: -1 }).limit(300).lean(),
      role && role !== 'student' ? [] : Student.find(studentQuery)
        .select('name email studentId class createdAt registeredAt')
        .sort({ createdAt: -1 })
        .limit(300)
        .lean()
    ]);
    const accounts = [
      ...staff.map((user) => ({
        _id: String(user._id), name: user.name, email: user.email,
        role: user.role, approvalStatus: user.approvalStatus || 'Approved',
        isActive: user.isActive !== false, createdAt: user.createdAt, accountType: 'Staff'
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

router.get('/staff', async (req, res) => {
  try {
    const staff = await User.find({ role: { $in: STAFF_ROLES } })
      .select('name email role approvalStatus isActive createdAt')
      .sort({ approvalStatus: 1, createdAt: -1 })
      .limit(500)
      .lean();
    res.set('Cache-Control', 'no-store').json({ staff: staff.map((user) => ({
      ...user,
      _id: String(user._id),
      approvalStatus: user.approvalStatus || 'Approved',
      isActive: user.isActive !== false
    })) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/staff', async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { password, role } = req.body || {};
  if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
    || typeof password !== 'string' || password.length < 8 || password.length > 72 || !STAFF_ROLES.includes(role)) {
    return res.status(400).json({ message: 'Enter a valid name, email, password, and staff role.' });
  }

  try {
    const [existingUser, existingStudent] = await Promise.all([
      User.exists({ email }),
      Student.exists({ email })
    ]);
    if (existingUser || existingStudent) return res.status(409).json({ message: 'An account with this email already exists.' });

    const requiresDeanApproval = role === 'teacher';
    const user = await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 12),
      role,
      approvalStatus: requiresDeanApproval ? 'Pending' : 'Approved',
      isActive: !requiresDeanApproval
    });
    await recordActivity(req.user, {
      action: 'Staff account created',
      details: `A ${role.replaceAll('_', ' ')} account was created for ${user.name}.`,
      targetId: user.id
    });
    res.status(201).json({ staff: {
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      approvalStatus: user.approvalStatus,
      isActive: user.isActive,
      createdAt: user.createdAt
    } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An account with this email already exists.' });
    res.status(500).json({ message: error.message });
  }
});

router.patch('/staff/:staffId/approval', async (req, res) => {
  const { staffId } = req.params;
  const { approvalStatus } = req.body || {};
  if (!mongoose.isValidObjectId(staffId)) return res.status(400).json({ message: 'Invalid staff account ID.' });
  if (!['Approved', 'Rejected'].includes(approvalStatus)) {
    return res.status(400).json({ message: 'Choose Approved or Rejected.' });
  }
  try {
    const existingStaff = await User.findById(staffId).select('role');
    if (!existingStaff) return res.status(404).json({ message: 'Staff account not found.' });
    if (existingStaff.role === 'teacher') {
      return res.status(403).json({ message: 'Teacher accounts must be approved by the Dean of Studies.' });
    }
    const staff = await User.findOneAndUpdate(
      { _id: staffId, role: { $in: STAFF_ROLES } },
      { $set: { approvalStatus, isActive: approvalStatus === 'Approved' } },
      { new: true, runValidators: true }
    ).select('name email role approvalStatus isActive createdAt');
    if (!staff) return res.status(404).json({ message: 'Staff account not found.' });
    await recordActivity(req.user, {
      action: `Staff account ${approvalStatus.toLowerCase()}`,
      details: `${staff.name}'s ${staff.role.replaceAll('_', ' ')} account was ${approvalStatus.toLowerCase()}.`,
      targetId: staff.id
    });
    res.json({ staff });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/staff/:staffId/status', async (req, res) => {
  const { staffId } = req.params;
  const { isActive } = req.body || {};
  if (!mongoose.isValidObjectId(staffId)) return res.status(400).json({ message: 'Invalid staff account ID.' });
  if (typeof isActive !== 'boolean') return res.status(400).json({ message: 'Choose whether the account is active.' });
  try {
    const staff = await User.findOne({ _id: staffId, role: { $in: STAFF_ROLES } });
    if (!staff) return res.status(404).json({ message: 'Staff account not found.' });
    if (isActive && staff.approvalStatus !== 'Approved') {
      return res.status(409).json({ message: 'Approve this staff account before activating it.' });
    }
    staff.isActive = isActive;
    await staff.save();
    await recordActivity(req.user, {
      action: `Staff account ${isActive ? 'activated' : 'deactivated'}`,
      details: `${staff.name}'s ${staff.role.replaceAll('_', ' ')} account was ${isActive ? 'activated' : 'deactivated'}.`,
      targetId: staff.id
    });
    res.json({ staff: {
      _id: staff.id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      approvalStatus: staff.approvalStatus,
      isActive: staff.isActive,
      createdAt: staff.createdAt
    } });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/staff/:staffId', async (req, res) => {
  const { staffId } = req.params;
  if (!mongoose.isValidObjectId(staffId)) return res.status(400).json({ message: 'Invalid staff account ID.' });
  try {
    const staff = await User.findOneAndDelete({ _id: staffId, role: { $in: STAFF_ROLES } }).select('name role');
    if (!staff) return res.status(404).json({ message: 'Staff account not found.' });
    await recordActivity(req.user, {
      action: 'Staff account deleted',
      details: `${staff.name}'s ${staff.role.replaceAll('_', ' ')} account was deleted.`,
      targetId: staffId
    });
    res.json({ message: 'Staff account deleted.' });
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

const normalizeTradeList = (value, maxLength) => {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => String(item || '').trim()).filter(Boolean))]
    .filter((item) => item.length <= maxLength);
};

const resolveTradeDepartments = async (value) => {
  if (!Array.isArray(value)) return null;
  const requested = normalizeTradeList(value, 120);
  const departments = await Trade.distinct('department');
  const departmentByKey = new Map(departments
    .filter((department) => typeof department === 'string' && department.trim())
    .map((department) => [department.trim().toLowerCase(), department.trim()]));
  const resolved = requested.map((department) => departmentByKey.get(department.toLowerCase()));
  return resolved.every(Boolean) ? resolved : null;
};

const validateTradeReferences = async (classes, modules, competencies) => {
  const [classCount, moduleCount, categoryCount] = await Promise.all([
    SchoolClass.countDocuments({ name: { $in: classes } }),
    Module.countDocuments({ _id: { $in: modules } }),
    CompetencyCategory.countDocuments({ _id: { $in: competencies } })
  ]);
  return classCount === classes.length && moduleCount === modules.length && categoryCount === competencies.length;
};

router.get('/trades/options', async (req, res) => {
  try {
    await ensureDefaultCompetencyCategories();
    const [classes, modules, competencies] = await Promise.all([
      SchoolClass.find().select('_id name').sort({ name: 1 }).lean(),
      Module.find().select('_id name code').sort({ name: 1 }).lean(),
      CompetencyCategory.find().select('_id name active').sort({ name: 1 }).lean()
    ]);
    res.set('Cache-Control', 'no-store').json({ classes, modules, competencies });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/trades', async (req, res) => {
  try {
    const trades = await Trade.find().populate('modules', 'name code').populate('competencyCategories', 'name active').sort({ name: 1 }).lean();
    res.set('Cache-Control', 'no-store').json({ trades });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/trades', async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const department = typeof req.body?.department === 'string' ? req.body.department.trim() : '';
  const levels = normalizeTradeList(req.body?.levels, 50);
  const classes = normalizeTradeList(req.body?.classes, 100);
  const academicYears = normalizeTradeList(req.body?.academicYears, 9);
  const modules = normalizeTradeList(req.body?.modules, 30);
  const competencyCategories = normalizeTradeList(req.body?.competencyCategories, 30);
  if (!name || name.length > 120 || !department || department.length > 120
    || !Array.isArray(req.body?.levels) || !levels.length
    || !Array.isArray(req.body?.classes) || !classes.length
    || !Array.isArray(req.body?.academicYears) || !academicYears.length
    || academicYears.some((year) => !/^\d{4}-\d{4}$/.test(year))
    || modules.some((id) => !mongoose.Types.ObjectId.isValid(id))
    || competencyCategories.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    return res.status(400).json({ message: 'Enter a trade name and department, valid academic years, and valid modules.' });
  }
  try {
    if (!(await validateTradeReferences(classes, modules, competencyCategories))) {
      return res.status(400).json({ message: 'Choose existing classes, modules, and active competency categories.' });
    }
    const trade = await Trade.create({
      name,
      nameKey: name.toLowerCase(),
      department,
      levels,
      classes,
      academicYears,
      modules,
      competencyCategories
    });
    const populated = await Trade.findById(trade._id).populate('modules', 'name code').populate('competencyCategories', 'name active').lean();
    return res.status(201).json({ trade: populated });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A trade with this name already exists.' });
    return res.status(500).json({ message: error.message });
  }
});

router.patch('/trades/:tradeId', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.tradeId)) return res.status(400).json({ message: 'Select a valid trade.' });
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const department = typeof req.body?.department === 'string' ? req.body.department.trim() : '';
  const levels = normalizeTradeList(req.body?.levels, 50);
  const classes = normalizeTradeList(req.body?.classes, 100);
  const academicYears = normalizeTradeList(req.body?.academicYears, 9);
  const modules = normalizeTradeList(req.body?.modules, 30);
  const competencyCategories = normalizeTradeList(req.body?.competencyCategories, 30);
  if (!name || name.length > 120 || !department || department.length > 120
    || !Array.isArray(req.body?.levels) || !levels.length
    || !Array.isArray(req.body?.classes) || !classes.length
    || !Array.isArray(req.body?.academicYears) || !academicYears.length
    || academicYears.some((year) => !/^\d{4}-\d{4}$/.test(year))
    || modules.some((id) => !mongoose.Types.ObjectId.isValid(id))
    || competencyCategories.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    return res.status(400).json({ message: 'Enter a trade name and department, valid academic years, and valid modules.' });
  }
  try {
    if (!(await validateTradeReferences(classes, modules, competencyCategories))) {
      return res.status(400).json({ message: 'Choose existing classes, modules, and active competency categories.' });
    }
    const trade = await Trade.findByIdAndUpdate(req.params.tradeId, {
      name, nameKey: name.toLowerCase(), department, levels, classes, academicYears, modules, competencyCategories
    }, { new: true, runValidators: true }).populate('modules', 'name code').populate('competencyCategories', 'name active').lean();
    if (!trade) return res.status(404).json({ message: 'Trade not found.' });
    return res.json({ trade });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A trade with this name already exists.' });
    return res.status(500).json({ message: error.message });
  }
});

router.patch('/trades/:tradeId/status', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.tradeId) || typeof req.body?.active !== 'boolean') {
    return res.status(400).json({ message: 'Choose a valid trade and active status.' });
  }
  try {
    const trade = await Trade.findByIdAndUpdate(req.params.tradeId, { active: req.body.active }, { new: true })
      .populate('modules', 'name code').populate('competencyCategories', 'name active').lean();
    if (!trade) return res.status(404).json({ message: 'Trade not found.' });
    return res.json({ trade });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

router.get('/competencies', async (req, res) => {
  try {
    await ensureDefaultCompetencyCategories();
    const [categories, trades, assignments] = await Promise.all([
      CompetencyCategory.find().sort({ name: 1 }).lean(),
      Trade.find().select('competencyCategories department').lean(),
      ModuleAssignment.find().select('competencySection').lean()
    ]);
    const counts = new Map();
    trades.forEach((trade) => (trade.competencyCategories || []).forEach((id) => {
      const key = String(id);
      counts.set(key, (counts.get(key) || 0) + 1);
    }));
    const assignmentCounts = new Map();
    assignments.forEach(({ competencySection }) => assignmentCounts.set(
      competencySection,
      (assignmentCounts.get(competencySection) || 0) + 1
    ));
    const sectors = [...new Set([
      ...trades.map((trade) => typeof trade.department === 'string' ? trade.department.trim() : ''),
      ...categories.flatMap((category) => category.sectors || [])
    ].filter(Boolean))].sort((left, right) => left.localeCompare(right));
    res.set('Cache-Control', 'no-store').json({ categories: categories.map((category) => ({
      ...category,
      assignedTradeCount: counts.get(String(category._id)) || 0,
      assignedSectorCount: (category.sectors || []).length,
      assignedModuleCount: assignmentCounts.get(category.name) || 0
    })), sectors });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/competencies', async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 100) return res.status(400).json({ message: 'Enter a category name of 1 to 100 characters.' });
  try {
    const sectors = await resolveTradeDepartments(req.body?.sectors || []);
    if (!sectors) return res.status(400).json({ message: 'Choose sectors configured in Trade Management.' });
    const category = await CompetencyCategory.create({ name, nameKey: name.toLowerCase(), sectors, active: true });
    return res.status(201).json({ category });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A competency category with this name already exists.' });
    return res.status(500).json({ message: error.message });
  }
});

router.patch('/competencies/:categoryId', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.categoryId)) return res.status(400).json({ message: 'Select a valid competency category.' });
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 100) return res.status(400).json({ message: 'Enter a category name of 1 to 100 characters.' });
  try {
    const category = await CompetencyCategory.findById(req.params.categoryId);
    if (!category) return res.status(404).json({ message: 'Competency category not found.' });
    const sectors = req.body?.sectors === undefined ? category.sectors || [] : await resolveTradeDepartments(req.body.sectors);
    if (!sectors) return res.status(400).json({ message: 'Choose sectors configured in Trade Management.' });
    const previousName = category.name;
    category.name = name;
    category.nameKey = name.toLowerCase();
    category.sectors = sectors;
    await category.save();
    if (previousName !== name) await ModuleAssignment.updateMany({ competencySection: previousName }, { $set: { competencySection: name } });
    return res.json({ category });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A competency category with this name already exists.' });
    return res.status(500).json({ message: error.message });
  }
});

router.patch('/competencies/:categoryId/status', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.categoryId) || typeof req.body?.active !== 'boolean') {
    return res.status(400).json({ message: 'Choose a valid category and status.' });
  }
  try {
    const category = await CompetencyCategory.findByIdAndUpdate(req.params.categoryId, { active: req.body.active }, { new: true });
    if (!category) return res.status(404).json({ message: 'Competency category not found.' });
    return res.json({ category });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

router.delete('/competencies/:categoryId', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.categoryId)) return res.status(400).json({ message: 'Select a valid competency category.' });
  try {
    const category = await CompetencyCategory.findById(req.params.categoryId);
    if (!category) return res.status(404).json({ message: 'Competency category not found.' });
    const [tradeUsage, assignmentUsage] = await Promise.all([
      Trade.countDocuments({ competencyCategories: category._id }),
      ModuleAssignment.countDocuments({ competencySection: category.name })
    ]);
    if (tradeUsage || assignmentUsage || (category.sectors || []).length) {
      return res.status(409).json({ message: 'This category is assigned to a sector, trade, or module. Remove those assignments before deleting it.' });
    }
    await category.deleteOne();
    return res.json({ message: 'Competency category deleted.' });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

module.exports = router;
