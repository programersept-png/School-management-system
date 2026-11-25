const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const User = require('../models/User');
const Student = require('../models/Student');
const SchoolClass = require('../models/SchoolClass');
const Incident = require('../models/Incident');
const Mark = require('../models/Mark');
const Attendance = require('../models/Attendance');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');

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
  const [present, total] = await Promise.all([
    Attendance.countDocuments({ date: { $gte: start, $lt: end }, status: 'Present' }),
    Attendance.countDocuments({ date: { $gte: start, $lt: end } })
  ]);
  return { present, total, percentage: total ? Math.round((present / total) * 100) : 0 };
};

const getStaffBreakdown = () => User.aggregate([
  { $group: { _id: '$role', count: { $sum: 1 } } },
  { $sort: { _id: 1 } }
]);

// @route GET /api/headmaster/overview
router.get('/overview', async (req, res) => {
  try {
    const [totalStudents, totalStaff, totalTeachers, incidents, marks, attendanceToday, recentActivity, unreadNotifications] = await Promise.all([
      Student.countDocuments(),
      User.countDocuments(),
      User.countDocuments({ role: 'teacher' }),
      Incident.countDocuments(),
      getMarkSummary(),
      getTodayAttendance(),
      AuditLog.find().sort({ createdAt: -1 }).limit(5).lean(),
      Notification.countDocuments({ recipient: req.user.id, isRead: false })
    ]);
    const summary = marks[0] || { overallAverage: 0, totalAssessments: 0, passedAssessments: 0 };

    res.json({
      totalStudents,
      totalStaff,
      totalTeachers,
      incidents,
      overallAverage: Math.round(summary.overallAverage || 0),
      passRate: summary.totalAssessments
        ? Math.round((summary.passedAssessments / summary.totalAssessments) * 100)
        : 0,
      attendanceToday,
      unreadNotifications,
      recentActivity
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
      Student.find().select('_id studentId name class').sort({ class: 1, name: 1 }).lean(),
      Mark.aggregate([
        {
          $project: {
            student: 1,
            subject: 1,
            term: 1,
            testName: 1,
            marks: 1,
            totalMarks: totalMarksExpression,
            date: '$createdAt',
            percentage: percentageExpression
          }
        },
        { $match: { percentage: { $ne: null } } },
        { $sort: { subject: 1, term: 1 } },
        {
          $group: {
            _id: '$student',
            results: {
              $push: {
                subject: '$subject',
                term: '$term',
                testName: '$testName',
                marks: '$marks',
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
        average,
        assessments: results.length,
        results
      };
    }));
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

// @route GET /api/headmaster/staff
router.get('/staff', async (req, res) => {
  try {
    const staff = await User.find().select('name email role createdAt').sort({ role: 1, name: 1 }).lean();
    res.json(staff);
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
  const { name, email, password, studentId, class: studentClass } = req.body;
  const role = fixedRole || req.body.role;
  const normalizedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const normalizedStudentId = typeof studentId === 'string' ? studentId.trim() : '';
  const normalizedClass = typeof studentClass === 'string' ? studentClass.trim() : '';
  const allowedRoles = ['teacher', 'dean_of_discipline', 'dean_of_studies', 'student'];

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
  if (role === 'student' && (!normalizedStudentId || !normalizedClass)) {
    return res.status(400).json({ message: 'Student ID and class are required for student accounts' });
  }

  try {
    const [existingUser, existingStudent, existingStudentId, matchingClass, studentClasses] = await Promise.all([
      User.findOne({ email: normalizedEmail }),
      Student.findOne({ email: normalizedEmail }),
      role === 'student' ? Student.findOne({ studentId: normalizedStudentId }) : null,
      role === 'student' ? SchoolClass.findOne({ nameKey: normalizedClass.toLowerCase() }).select('name') : null,
      role === 'student' ? Student.distinct('class') : []
    ]);
    if (existingUser || existingStudent) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    if (existingStudentId) {
      return res.status(409).json({ message: 'A student with this ID already exists' });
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
      ? await Student.create({
        studentId: normalizedStudentId,
        name: normalizedName,
        email: normalizedEmail,
        password: hashedPassword,
        class: assignedClass
      })
      : await User.create({
        name: normalizedName,
        email: normalizedEmail,
        password: hashedPassword,
        role
      });
    const roleLabel = {
      teacher: 'Teacher',
      dean_of_discipline: 'Dean of Discipline',
      dean_of_studies: 'Dean of Studies',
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
      ...(role === 'student' ? { studentId: account.studentId, class: account.class } : {}),
      createdAt: account.createdAt
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: role === 'student' && error.keyPattern?.studentId
          ? 'A student with this ID already exists'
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
      receiverName: names.get(String(message.receiver)) || 'Unknown user'
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/headmaster/messages
router.post('/messages', async (req, res) => {
  const { receiverId, receiverModel, subject, body } = req.body;
  if (!receiverId || !['User', 'Student'].includes(receiverModel)
    || typeof subject !== 'string' || !subject.trim()
    || typeof body !== 'string' || !body.trim()) {
    return res.status(400).json({ message: 'Recipient, subject, and message are required' });
  }

  try {
    const Recipient = receiverModel === 'Student' ? Student : User;
    const recipient = await Recipient.findById(receiverId).select('_id');
    if (!recipient) return res.status(404).json({ message: 'Recipient not found' });

    const message = await Message.create({
      sender: req.user.id,
      senderModel: 'User',
      receiver: recipient.id,
      receiverModel,
      subject: subject.trim(),
      body: body.trim()
    });
    await recordActivity(req.user, {
      action: 'Message sent',
      details: 'A message was sent to a school account.',
      targetId: message.id
    });
    res.status(201).json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/headmaster/messages/:id/read
router.patch('/messages/:id/read', async (req, res) => {
  try {
    const message = await Message.findOneAndUpdate(
      { _id: req.params.id, receiver: req.user.id, receiverModel: 'User' },
      { isRead: true },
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
    const user = await User.findById(req.user.id).select('name email role').lean();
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
    res.json({ name: user.name, email: user.email, role: user.role });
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
          'Register teachers in Staff Management and share their initial password securely.',
          'Use Messages to contact staff or students and Notifications to review school activity.',
          'System Logs lists recent actions. Settings lets you update your display name and password.'
        ]
      }
    ]
  });
});

module.exports = router;
