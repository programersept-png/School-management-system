const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const router = express.Router();
const Mark = require('../models/Mark');
const Student = require('../models/Student');
const User = require('../models/User');
const SchoolClass = require('../models/SchoolClass');
const Module = require('../models/Module');
const ModuleAssignment = require('../models/ModuleAssignment');
const Trade = require('../models/Trade');
const CompetencyCategory = require('../models/CompetencyCategory');
const { ensureDefaultCompetencyCategories, getActiveCompetencyCategoriesForClass } = require('../utils/competencyCategories');
const Assessment = require('../models/Assessment');
const Attendance = require('../models/Attendance');
const loadAttendanceSessionHistory = require('../utils/attendanceSessionHistory');
const Incident = require('../models/Incident');
const Message = require('../models/Message');
const categorizeMessage = require('../utils/messageCategory');
const Notification = require('../models/Notification');
const SupportPlan = require('../models/SupportPlan');
const LearnerReportApproval = require('../models/LearnerReportApproval');
const AuditLog = require('../models/AuditLog');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');
const {
  getMarkBreakdown,
  roundMark
} = require('../utils/markCalculations');
const { selectAuthoritativeAttendance } = require('../utils/attendanceRecords');
const {
  ATTENDANCE_SOURCE,
  buildAttendanceDeductionKey,
  getAttendanceDeduction,
  getAvailableAttendanceDeduction,
  reconcileAttendanceMark
} = require('../utils/attendanceDeductions');
const {
  asId,
  buildAssessmentCompletion,
  summarizeCompletion
} = require('../utils/assessmentCompletion');
const {
  getReportOptions,
  loadLearnerReports,
  loadLearnerReport,
  refreshRankingsForMarks,
  validateClassReportRequest,
  validateReportRequest
} = require('../utils/learnerAssessmentReport');

router.use(protect, authorize('dean_of_studies'));

const roundValue = (value) => (
  value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Math.round(value * 10) / 10
);

const cleanFilter = (value, maxLength = 80) => (
  typeof value === 'string' && value.trim() && value.trim().length <= maxLength
    ? value.trim()
    : ''
);

const parsePositiveInteger = (value, fallback, maximum) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, maximum)
    : fallback;
};

const loadAssessmentCompletion = async (assessments) => {
  if (!assessments.length) return [];
  const assessmentIds = assessments.map((assessment) => assessment._id);
  const assignedIds = [...new Set(assessments.flatMap((assessment) => (
    (assessment.assignedStudents || []).map(asId).filter(Boolean)
  )))];
  const classNames = [...new Map(assessments
    .filter((assessment) => !(assessment.assignedStudents || []).length && assessment.className)
    .map((assessment) => [assessment.className.toLowerCase(), assessment.className]))
    .values()];
  const studentClauses = [];
  if (assignedIds.length) studentClauses.push({ _id: { $in: assignedIds } });
  if (classNames.length) studentClauses.push({ class: { $in: classNames } });
  const [students, marks] = await Promise.all([
    studentClauses.length
      ? Student.find({ $or: studentClauses }).select('_id studentId name class stream').lean()
      : [],
    Mark.find({ assessment: { $in: assessmentIds } })
      .populate('enteredBy', 'name')
      .sort({ updatedAt: -1, createdAt: -1, _id: -1 })
      .lean()
  ]);
  return buildAssessmentCompletion(assessments, students, marks);
};

const totalMarksExpression = { $ifNull: ['$totalMarks', 100] };
const percentageExpression = {
  $cond: [
    { $gt: [totalMarksExpression, 0] },
    { $multiply: [{ $divide: ['$marks', totalMarksExpression] }, 100] },
    null
  ]
};

const getMarkPipeline = async (filters = {}) => {
  const match = { marks: { $type: 'number' } };
  if (filters.term) match.term = filters.term;
  if (filters.subject) match.subject = filters.subject;
  if (filters.className) {
    const studentIds = await Student.distinct('_id', { class: filters.className });
    match.student = { $in: studentIds };
  }

  return [
    { $match: match },
    {
      $lookup: {
        from: 'students',
        localField: 'student',
        foreignField: '_id',
        as: 'studentDoc'
      }
    },
    { $unwind: '$studentDoc' },
    { $set: { percentage: percentageExpression } },
    { $match: { percentage: { $ne: null } } }
  ];
};

const getPerformance = async (filters = {}) => {
  const [result] = await Mark.aggregate([
    ...await getMarkPipeline(filters),
    {
      $facet: {
        summary: [{
          $group: {
            _id: null,
            markRecords: { $sum: 1 },
            percentageSum: { $sum: '$percentage' },
            passedRecords: { $sum: { $cond: [{ $gte: ['$percentage', 50] }, 1, 0] } },
            students: { $addToSet: '$student' }
          }
        }],
        atRisk: [
          { $group: { _id: '$student', average: { $avg: '$percentage' } } },
          { $match: { average: { $lt: 50 } } },
          { $count: 'count' }
        ],
        bySubject: [
          {
            $group: {
              _id: '$subject',
              markRecords: { $sum: 1 },
              percentageSum: { $sum: '$percentage' },
              passedRecords: { $sum: { $cond: [{ $gte: ['$percentage', 50] }, 1, 0] } },
              students: { $addToSet: '$student' }
            }
          },
          { $sort: { _id: 1 } }
        ],
        byTerm: [
          {
            $group: {
              _id: '$term',
              markRecords: { $sum: 1 },
              percentageSum: { $sum: '$percentage' },
              passedRecords: { $sum: { $cond: [{ $gte: ['$percentage', 50] }, 1, 0] } },
              students: { $addToSet: '$student' }
            }
          },
          { $sort: { _id: 1 } }
        ],
        studentAverages: [
          {
            $group: {
              _id: '$student',
              className: { $first: '$studentDoc.class' },
              name: { $first: '$studentDoc.name' },
              studentId: { $first: '$studentDoc.studentId' },
              averagePercentage: { $avg: '$percentage' },
              markRecords: { $sum: 1 }
            }
          },
          { $sort: { className: 1, averagePercentage: -1, name: 1 } }
        ],
        byClass: [
          {
            $group: {
              _id: '$studentDoc.class',
              markRecords: { $sum: 1 },
              percentageSum: { $sum: '$percentage' },
              passedRecords: { $sum: { $cond: [{ $gte: ['$percentage', 50] }, 1, 0] } },
              students: { $addToSet: '$student' }
            }
          },
          { $sort: { _id: 1 } }
        ]
      }
    }
  ]);

  const summary = result?.summary?.[0] || {};
  const formatBreakdown = (items, keyName) => (items || []).map((item) => ({
    [keyName]: item._id,
    markRecords: item.markRecords,
    averagePercentage: roundValue(item.percentageSum / item.markRecords),
    passRate: roundValue((item.passedRecords / item.markRecords) * 100),
    studentsWithMarks: item.students?.length || 0
  }));
  const studentsByClass = new Map();
  (result?.studentAverages || []).forEach((student) => {
    const className = student.className || 'Unassigned';
    const list = studentsByClass.get(className) || [];
    list.push({
      name: student.name,
      studentId: student.studentId,
      averagePercentage: roundValue(student.averagePercentage),
      markRecords: student.markRecords
    });
    studentsByClass.set(className, list);
  });

  return {
    markRecords: summary.markRecords || 0,
    studentsWithMarks: summary.students?.length || 0,
    averagePercentage: summary.markRecords
      ? roundValue(summary.percentageSum / summary.markRecords)
      : null,
    passRate: summary.markRecords
      ? roundValue((summary.passedRecords / summary.markRecords) * 100)
      : null,
    atRiskStudents: result?.atRisk?.[0]?.count || 0,
    bySubject: formatBreakdown(result?.bySubject, 'subject'),
    byTerm: formatBreakdown(result?.byTerm, 'term'),
    byClass: formatBreakdown(result?.byClass, 'className'),
    classRankings: [...studentsByClass.entries()].map(([className, students]) => {
      students.sort((left, right) => right.averagePercentage - left.averagePercentage || left.name.localeCompare(right.name));
      const lowestFirst = [...students].sort((left, right) => left.averagePercentage - right.averagePercentage || left.name.localeCompare(right.name));
      return { className, students, topStudent: students[0], lowestStudent: lowestFirst[0] };
    })
  };
};

const getAtRiskStudents = async (filters = {}) => {
  const students = await Mark.aggregate([
    ...await getMarkPipeline(filters),
    {
      $group: {
        _id: '$student',
        percentageSum: { $sum: '$percentage' },
        markRecords: { $sum: 1 },
        subjects: { $addToSet: '$subject' },
        terms: { $addToSet: '$term' }
      }
    },
    {
      $set: {
        averagePercentage: { $divide: ['$percentageSum', '$markRecords'] }
      }
    },
    { $match: { averagePercentage: { $lt: 50 } } },
    {
      $lookup: {
        from: 'students',
        localField: '_id',
        foreignField: '_id',
        as: 'student'
      }
    },
    { $unwind: '$student' },
    {
      $project: {
        _id: 1,
        averagePercentage: 1,
        markRecords: 1,
        subjects: 1,
        terms: 1,
        studentId: '$student.studentId',
        name: '$student.name',
        class: '$student.class',
        stream: '$student.stream'
      }
    },
    { $sort: { averagePercentage: 1, name: 1 } }
  ]);

  return students.map((student) => ({
    ...student,
    averagePercentage: roundValue(student.averagePercentage),
    subjects: student.subjects.filter(Boolean).sort(),
    terms: student.terms.filter(Boolean).sort()
  }));
};

const getAcademicOptions = async () => {
  const [terms, subjects, schoolClasses, studentClasses] = await Promise.all([
    Mark.distinct('term'),
    Mark.distinct('subject'),
    SchoolClass.find().select('name').lean(),
    Student.distinct('class')
  ]);
  const classesByName = new Map();
  [...schoolClasses.map((item) => item.name), ...studentClasses]
    .filter((name) => typeof name === 'string' && name.trim())
    .forEach((name) => classesByName.set(name.trim().toLowerCase(), name.trim()));

  return {
    terms: terms.filter(Boolean).sort((left, right) => left.localeCompare(right, undefined, { numeric: true })),
    subjects: subjects.filter(Boolean).sort((left, right) => left.localeCompare(right)),
    classes: [...classesByName.values()].sort((left, right) => left.localeCompare(right))
  };
};

const isDateOnly = (value) => (
  typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
);

const getDateKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
};

const getAttendanceSummary = async (date, className = '') => {
  if (!isDateOnly(date)) throw new Error('Date must be a valid YYYY-MM-DD date.');
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  const studentQuery = className ? { class: className } : {};
  const [students, records] = await Promise.all([
    Student.find(studentQuery).select('_id').lean(),
    Attendance.find({ date: { $gte: start, $lt: end } })
      .select('student status source markedByRole createdAt updatedAt')
      .lean()
  ]);
  const studentIds = new Set(students.map((student) => String(student._id)));
  const relevantRecords = records.filter((record) => studentIds.has(String(record.student)));
  const latestRecords = selectAuthoritativeAttendance(relevantRecords);
  const countStatus = (status) => latestRecords.filter((record) => record.status === status).length;
  const present = countStatus('Present');
  const absent = countStatus('Absent');
  const late = countStatus('Late');
  const markedStudents = latestRecords.length;

  return {
    date,
    totalStudents: students.length,
    markedStudents,
    unmarkedStudents: Math.max(0, students.length - markedStudents),
    totalRecords: relevantRecords.length,
    duplicateRecords: Math.max(0, relevantRecords.length - markedStudents),
    present,
    absent,
    late,
    coveragePercentage: students.length ? roundValue((markedStudents / students.length) * 100) : null,
    presentRate: markedStudents ? roundValue((present / markedStudents) * 100) : null
  };
};

const serializeMark = (mark) => {
  const breakdown = getMarkBreakdown(mark);
  const totalMarks = mark.totalMarks ?? 100;
  return {
    _id: mark._id,
    student: mark.student,
    class: mark.student?.class || '',
    stream: mark.student?.stream || '',
    subject: mark.subject,
    term: mark.term,
    assessment: mark.assessment,
    assessmentName: mark.assessment?.assessmentNumber || mark.testName || 'Assessment',
    marks: breakdown.finalMarks,
    originalMarks: breakdown.originalMarks,
    adjustmentTotal: breakdown.adjustmentTotal,
    deductionTotal: breakdown.deductionTotal,
    totalMarks,
    percentage: totalMarks > 0
      ? roundValue((breakdown.finalMarks / totalMarks) * 100)
      : null,
    teacher: mark.enteredBy,
    recordedAt: mark.createdAt
  };
};

const csvCell = (value) => {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const toCsv = (rows) => rows.map((row) => row.map(csvCell).join(',')).join('\r\n');

// @route GET /api/dean-studies/overview
router.get('/overview', async (req, res) => {
  try {
    const today = getDateKey();
    const [
      performance,
      atRiskStudents,
      attendanceToday,
      totalStudents,
      totalTeachers,
      totalModules,
      totalAssessments,
      schoolClasses,
      studentClasses,
      totalIncidents,
      seriousIncidents,
      unreadMessages,
      unreadNotifications,
      recentMarks,
      recentActivities
    ] = await Promise.all([
      getPerformance(),
      getAtRiskStudents(),
      getAttendanceSummary(today),
      Student.countDocuments(),
      User.countDocuments({ role: 'teacher' }),
      Module.countDocuments(),
      Assessment.countDocuments(),
      SchoolClass.find().select('name').lean(),
      Student.distinct('class'),
      Incident.countDocuments(),
      Incident.countDocuments({ severity: 'Serious' }),
      Message.countDocuments({ receiver: req.user.id, receiverModel: 'User', isRead: false }),
      Notification.countDocuments({ recipient: req.user.id, isRead: false }),
      Mark.find()
        .populate('student', 'name studentId class stream')
        .populate('assessment', 'assessmentNumber assessmentType maximumMarks')
        .populate('enteredBy', 'name')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      AuditLog.find()
        .select('actorName actorRole action details createdAt')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean()
    ]);
    const classNames = new Set([
      ...schoolClasses.map((item) => item.name),
      ...studentClasses
    ].filter((name) => typeof name === 'string' && name.trim().toLowerCase()));

    res.json({
      generatedAt: new Date(),
      totals: {
        students: totalStudents,
        classes: classNames.size,
        teachers: totalTeachers,
        modules: totalModules
      },
      academic: {
        assessmentCount: totalAssessments,
        markRecords: performance.markRecords,
        studentsWithMarks: performance.studentsWithMarks,
        averagePercentage: performance.averagePercentage,
        passRate: performance.passRate,
        atRiskStudents: performance.atRiskStudents
      },
      attendanceToday,
      discipline: {
        totalIncidents,
        minorIncidents: totalIncidents - seriousIncidents,
        seriousIncidents
      },
      unreadMessages,
      unreadNotifications,
      performance,
      atRiskStudents: atRiskStudents.slice(0, 5),
      recentMarks: recentMarks.map(serializeMark),
      recentActivities
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/performance
router.get('/performance', async (req, res) => {
  try {
    const filters = {
      term: cleanFilter(req.query.term, 40),
      className: cleanFilter(req.query.className, 50),
      subject: cleanFilter(req.query.subject, 80)
    };
    const [performance, options] = await Promise.all([
      getPerformance(filters),
      getAcademicOptions()
    ]);
    res.json({
      generatedAt: new Date(),
      filters,
      options,
      ...performance
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/at-risk-students
router.get('/at-risk-students', async (req, res) => {
  try {
    const filters = {
      term: cleanFilter(req.query.term, 40),
      className: cleanFilter(req.query.className, 50),
      subject: cleanFilter(req.query.subject, 80)
    };
    const students = await getAtRiskStudents(filters);
    res.json({
      generatedAt: new Date(),
      criteria: {
        metric: 'averagePercentage',
        threshold: 50,
        operator: 'lt',
        ...filters
      },
      total: students.length,
      students
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

const SUPPORT_STATUSES = ['Open', 'In progress', 'Completed'];
const SUPPORT_PRIORITIES = ['Low', 'Medium', 'High'];

const loadSupportPlan = async (id) => SupportPlan.findById(id)
  .populate('student', 'name studentId class stream')
  .populate('assignedTo', 'name email')
  .populate('createdBy', 'name')
  .lean();

// @route GET /api/dean-studies/support-plans
router.get('/support-plans', async (req, res) => {
  try {
    const status = SUPPORT_STATUSES.includes(req.query.status) ? req.query.status : '';
    const className = cleanFilter(req.query.className, 50);
    const search = cleanFilter(req.query.search, 80);
    const query = {};
    if (status) query.status = status;

    const [classStudentIds, searchStudentIds] = await Promise.all([
      className ? Student.distinct('_id', { class: className }) : Promise.resolve(null),
      search ? Student.find({
        $or: [
          { name: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
          { studentId: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }
        ]
      }).distinct('_id') : Promise.resolve(null)
    ]);

    if (classStudentIds) {
      const matchingIds = searchStudentIds
        ? searchStudentIds.filter((id) => classStudentIds.some((classId) => String(classId) === String(id)))
        : classStudentIds;
      query.student = { $in: matchingIds };
    }
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const conditions = [{ title: regex }, { plan: regex }];
      if (searchStudentIds?.length) conditions.push({ student: { $in: searchStudentIds } });
      query.$or = conditions;
    }

    const [plans, total, open, inProgress, completed, overdue] = await Promise.all([
      SupportPlan.find(query)
        .populate('student', 'name studentId class stream')
        .populate('assignedTo', 'name email')
        .populate('createdBy', 'name')
        .sort({ dueDate: 1, createdAt: -1 })
        .limit(200)
        .lean(),
      SupportPlan.countDocuments(query),
      SupportPlan.countDocuments({ status: 'Open' }),
      SupportPlan.countDocuments({ status: 'In progress' }),
      SupportPlan.countDocuments({ status: 'Completed' }),
      SupportPlan.countDocuments({
        status: { $in: ['Open', 'In progress'] },
        dueDate: { $lt: new Date(`${getDateKey()}T00:00:00.000Z`) }
      })
    ]);

    res.json({
      plans,
      total,
      summary: { total: open + inProgress + completed, open, inProgress, completed, overdue },
      filters: { status, className, search }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-studies/support-plans
router.post('/support-plans', async (req, res) => {
  const { studentId, assignedTo, title, plan, priority = 'Medium', dueDate } = req.body || {};
  const requestedClassName = typeof req.body?.className === 'string' ? req.body.className.trim() : '';
  const classWide = Boolean(requestedClassName);
  const normalizedTitle = typeof title === 'string' ? title.trim() : '';
  const normalizedPlan = typeof plan === 'string' ? plan.trim() : '';
  const hasValidTarget = classWide
    ? !studentId && requestedClassName.length <= 40
    : mongoose.isValidObjectId(studentId) && !requestedClassName;
  if (!hasValidTarget
    || !mongoose.isValidObjectId(assignedTo)
    || !normalizedTitle || normalizedTitle.length > 120
    || !normalizedPlan || normalizedPlan.length > 4000
    || !SUPPORT_PRIORITIES.includes(priority)
    || !isDateOnly(dueDate)
    || dueDate < getDateKey()) {
    return res.status(400).json({ message: 'Choose a student or class and teacher, describe the plan, and select a valid future due date.' });
  }

  try {
    const [schoolClass, teacher] = await Promise.all([
      classWide ? SchoolClass.findOne({ nameKey: requestedClassName.toLowerCase() }).select('name').lean() : Promise.resolve(null),
      User.findOne({ _id: assignedTo, role: 'teacher' }).select('name email')
    ]);
    if (!teacher) return res.status(404).json({ message: 'Teacher not found.' });
    if (classWide && !schoolClass) return res.status(404).json({ message: 'Class not found.' });

    const students = classWide
      ? await Student.find({ class: schoolClass.name }).select('name studentId class').sort({ name: 1 }).lean()
      : [await Student.findById(studentId).select('name studentId class').lean()];
    if (students.some((student) => !student)) return res.status(404).json({ message: 'Student not found.' });
    if (!students.length) return res.status(404).json({ message: `There are no students in ${schoolClass.name}.` });

    const className = classWide ? schoolClass.name : students[0].class || '';
    const supportPlans = await SupportPlan.insertMany(students.map((student) => ({
      student: student._id,
      createdBy: req.user.id,
      assignedTo: teacher._id,
      title: normalizedTitle,
      plan: normalizedPlan,
      priority,
      dueDate: new Date(`${dueDate}T00:00:00.000Z`)
    })));

    await recordActivity(req.user, {
      action: 'Academic support plan created',
      details: classWide
        ? `${supportPlans.length} students in ${className} received a ${priority.toLowerCase()} priority support plan assigned to ${teacher.name}.`
        : `${students[0].name} received a ${priority.toLowerCase()} priority plan assigned to ${teacher.name}.`,
      targetId: supportPlans[0].id
    });
    await Notification.create({
      recipient: teacher._id,
      title: 'New academic support plan',
      message: classWide
        ? `${supportPlans.length} support plans for ${className}: ${normalizedTitle}. Due ${dueDate}.`
        : `${students[0].name}: ${normalizedTitle}. Due ${dueDate}.`,
      type: 'academic'
    }).catch((error) => console.error('Unable to notify the assigned teacher:', error));

    const messageSubject = `Support plan: ${normalizedTitle}`.slice(0, 120);
    const messages = students.flatMap((student) => {
      const studentPlan = `${messageSubject}\n\nAn academic support plan has been created for you by the Dean of Studies.\n\nClass: ${student.class || 'Unassigned'}\nAssigned teacher: ${teacher.name}\nPriority: ${priority}\nReview due: ${dueDate}\n\nAction plan:\n${normalizedPlan}`;
      const teacherPlan = `${messageSubject}\n\nA support plan has been assigned to you.\n\nStudent: ${student.name} (${student.studentId})\nClass: ${student.class || 'Unassigned'}\nPriority: ${priority}\nReview due: ${dueDate}\n\nAction plan:\n${normalizedPlan}`;
      return [
        { sender: req.user.id, senderModel: 'User', receiver: student._id, receiverModel: 'Student', subject: messageSubject, body: studentPlan, category: 'Academic' },
        { sender: req.user.id, senderModel: 'User', receiver: teacher._id, receiverModel: 'User', subject: messageSubject, body: teacherPlan, category: 'Academic' }
      ];
    });
    await Message.insertMany(messages).catch((error) => console.error('Unable to send support plan messages:', error));

    const plans = await Promise.all(supportPlans.map((supportPlan) => loadSupportPlan(supportPlan._id)));
    res.status(201).json({ created: plans.length, className, plans });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-studies/support-plans/:id
router.patch('/support-plans/:id', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: 'Invalid support plan.' });
  }
  const { status } = req.body || {};
  if (!SUPPORT_STATUSES.includes(status)) {
    return res.status(400).json({ message: 'Choose Open, In progress, or Completed.' });
  }

  try {
    const supportPlan = await SupportPlan.findById(req.params.id);
    if (!supportPlan) return res.status(404).json({ message: 'Support plan not found.' });
    if (supportPlan.status !== status) {
      supportPlan.status = status;
      supportPlan.resolvedAt = status === 'Completed' ? new Date() : null;
      await supportPlan.save();
      await recordActivity(req.user, {
        action: 'Academic support plan updated',
        details: `${supportPlan.title} moved to ${status}.`,
        targetId: supportPlan.id
      });
    }
    res.json(await loadSupportPlan(supportPlan.id));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/academic-options
router.get('/academic-options', async (req, res) => {
  try {
    res.json(await getAcademicOptions());
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/attendance
router.get('/attendance', async (req, res) => {
  try {
    const date = req.query.date || getDateKey();
    const className = cleanFilter(req.query.className, 50);
    res.json(await getAttendanceSummary(date, className));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

const serializeAttendanceAssessment = (assessment) => ({
  _id: assessment._id,
  module: assessment.module?.name || assessment.module,
  className: assessment.className,
  assessmentType: assessment.assessmentType,
  assessmentNumber: assessment.assessmentNumber,
  title: assessment.title,
  term: assessment.term,
  maximumMarks: assessment.maximumMarks,
  deliveryMode: assessment.deliveryMode,
  status: assessment.status
});

const serializeRosterMark = (mark, attendance, assessmentId) => {
  if (!mark) return null;
  const breakdown = getMarkBreakdown(mark);
  const key = attendance && assessmentId
    ? buildAttendanceDeductionKey(attendance._id, assessmentId)
    : '';
  const currentDeduction = key ? getAttendanceDeduction(mark, key) : null;
  const currentPoints = currentDeduction && !currentDeduction.reversedAt
    ? roundMark(Number(currentDeduction.points) || 0)
    : 0;
  return {
    _id: mark._id,
    originalMarks: breakdown.originalMarks,
    adjustmentTotal: breakdown.adjustmentTotal,
    deductionTotal: breakdown.deductionTotal,
    finalMarks: breakdown.finalMarks,
    totalMarks: mark.totalMarks ?? 100,
    currentAttendanceDeduction: currentDeduction,
    currentAttendanceDeductionPoints: currentPoints,
    availableAttendanceDeduction: getAvailableAttendanceDeduction(mark, currentDeduction)
  };
};

// @route GET /api/dean-studies/attendance-deductions/options
router.get('/attendance-deductions/history', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store').json(await loadAttendanceSessionHistory({ userId: req.user.id, role: 'dean_of_studies' }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/attendance-deductions/options', async (req, res) => {
  try {
    const [options, assessments, assignments] = await Promise.all([
      getAcademicOptions(),
      Assessment.find()
        .select('module className assessmentType assessmentNumber title term maximumMarks deliveryMode status')
        .populate('module', 'name')
        .sort({ className: 1, term: 1, createdAt: -1 })
        .limit(500)
        .lean(),
      ModuleAssignment.find().populate('module', 'name').select('className module').sort({ className: 1 }).lean()
    ]);
    const subjectsByClass = new Map();
    assignments.forEach((assignment) => {
      const name = assignment.module?.name?.trim();
      if (!name) return;
      const key = `${assignment.className.toLowerCase()}::${name.toLowerCase()}`;
      if (!subjectsByClass.has(key)) subjectsByClass.set(key, { className: assignment.className, name });
    });
    res.json({
      classes: options.classes,
      subjects: [...subjectsByClass.values()].sort((left, right) => left.className.localeCompare(right.className) || left.name.localeCompare(right.name)),
      assessments: assessments.map(serializeAttendanceAssessment)
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/attendance-deductions/roster
router.get('/attendance-deductions/roster', async (req, res) => {
  const className = cleanFilter(req.query.className, 50);
  const date = req.query.date || getDateKey();
  const assessmentId = typeof req.query.assessmentId === 'string' ? req.query.assessmentId.trim() : '';
  const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
  if (!className || !isDateOnly(date)
    || subject.length > 100
    || (assessmentId && !mongoose.Types.ObjectId.isValid(assessmentId))) {
    return res.status(400).json({ message: 'Choose a class, a valid date, and a valid assessment if deductions are needed.' });
  }

  try {
    const start = new Date(`${date}T00:00:00.000Z`);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    const assessment = assessmentId
      ? await Assessment.findById(assessmentId)
        .select('module className assessmentType assessmentNumber title term maximumMarks deliveryMode status')
        .lean()
      : null;
    if (assessmentId && !assessment) return res.status(404).json({ message: 'Assessment not found.' });
    if (assessment && assessment.className.toLowerCase() !== className.toLowerCase()) {
      return res.status(400).json({ message: 'The selected assessment belongs to another class.' });
    }
    if (assessment && subject && String(assessment.module) !== subject) {
      return res.status(400).json({ message: 'The selected assessment belongs to another subject.' });
    }

    const students = await Student.find({ class: className })
      .select('name studentId class stream')
      .sort({ name: 1 })
      .lean();
    const studentIds = students.map((student) => student._id);
    const [records, marks] = await Promise.all([
      studentIds.length
        ? Attendance.find({ student: { $in: studentIds }, date: { $gte: start, $lt: end }, subject })
          .select('student status remarks source markedByRole updatedAt createdAt')
          .lean()
        : [],
      assessment && studentIds.length
        ? Mark.find({ assessment: assessment._id, student: { $in: studentIds } })
          .select('student assessment originalMarks marks totalMarks markAdjustments disciplineDeductions')
          .lean()
        : []
    ]);
    const marksByStudent = new Map();
    marks.forEach((mark) => {
      const studentId = String(mark.student);
      const studentMarks = marksByStudent.get(studentId) || [];
      studentMarks.push(mark);
      marksByStudent.set(studentId, studentMarks);
    });
    const duplicate = students.find((student) => (marksByStudent.get(String(student._id)) || []).length > 1);
    if (duplicate) {
      return res.status(409).json({ message: `More than one mark exists for ${duplicate.name} in this assessment. Resolve the duplicate before applying deductions.` });
    }

    const attendanceByStudent = new Map(
      selectAuthoritativeAttendance(records).map((record) => [String(record.student), record])
    );
    res.json({
      className,
      date,
      assessment: assessment ? serializeAttendanceAssessment(assessment) : null,
      students: students.map((student) => {
        const attendance = attendanceByStudent.get(String(student._id)) || null;
        const mark = (marksByStudent.get(String(student._id)) || [])[0] || null;
        return {
          ...student,
          attendance: attendance ? {
            _id: attendance._id,
            status: attendance.status,
            remarks: attendance.remarks || '',
            source: attendance.source || '',
            markedByRole: attendance.markedByRole || ''
          } : null,
          mark: serializeRosterMark(mark, attendance, assessment?._id)
        };
      })
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

const parseAttendanceDeductionPoints = (value, label, allowFull = false) => {
  if (allowFull && (value === null || value === undefined || value === '')) return null;
  const points = roundMark(Number(value));
  if (!Number.isFinite(points) || points <= 0 || points > 100000) {
    throw new Error(`${label} must be a positive number of 100,000 marks or fewer.`);
  }
  return points;
};

// @route POST /api/dean-studies/attendance-deductions
router.post('/attendance-deductions', async (req, res) => {
  const body = req.body || {};
  const className = typeof body.className === 'string' ? body.className.trim() : '';
  const date = body.date;
  const assessmentId = typeof body.assessmentId === 'string' ? body.assessmentId.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const records = body.records;
  const statuses = ['Present', 'Absent', 'Late'];
  if (!className || className.length > 50 || !isDateOnly(date)
    || subject.length > 100
    || (assessmentId && !mongoose.Types.ObjectId.isValid(assessmentId))
    || !Array.isArray(records) || !records.length || records.length > 500) {
    return res.status(400).json({ message: 'Choose a class and valid date, then submit between 1 and 500 attendance records.' });
  }
  if (records.some((record) => (
    !record || typeof record !== 'object' || Array.isArray(record)
    || !mongoose.Types.ObjectId.isValid(record.studentId)
    || !statuses.includes(record.status)
    || (record.remarks !== undefined && (typeof record.remarks !== 'string' || record.remarks.length > 250))
  ))) {
    return res.status(400).json({ message: 'Each student needs a valid status and a remark of 250 characters or fewer.' });
  }
  const studentIds = records.map((record) => String(record.studentId));
  if (new Set(studentIds).size !== studentIds.length) {
    return res.status(400).json({ message: 'Each student can only appear once in an attendance submission.' });
  }

  let latePoints = null;
  let absentPoints = null;
  try {
    if (assessmentId && records.some((record) => record.status === 'Late')) {
      latePoints = parseAttendanceDeductionPoints(body.lateDeduction, 'Late deduction');
    }
    if (assessmentId && records.some((record) => record.status === 'Absent')) {
      absentPoints = parseAttendanceDeductionPoints(body.absentDeduction, 'Absent deduction', true);
    }
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }

  try {
    const start = new Date(`${date}T00:00:00.000Z`);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    const [assessment, students] = await Promise.all([
      assessmentId
        ? Assessment.findById(assessmentId).select('module className term maximumMarks').lean()
        : Promise.resolve(null),
      Student.find({ class: className, _id: { $in: studentIds } }).select('_id name class').lean()
    ]);
    if (assessmentId && !assessment) return res.status(404).json({ message: 'Assessment not found.' });
    if (assessment && assessment.className.toLowerCase() !== className.toLowerCase()) {
      return res.status(400).json({ message: 'The selected assessment belongs to another class.' });
    }
    if (assessment && subject && String(assessment.module) !== subject) {
      return res.status(400).json({ message: 'The selected assessment belongs to another subject.' });
    }
    if (students.length !== studentIds.length) {
      return res.status(400).json({ message: 'One or more selected students do not belong to this class.' });
    }
    const studentById = new Map(students.map((student) => [String(student._id), student]));

    const markClauses = [];
    if (assessmentId) markClauses.push({ assessment: assessment._id });
    if (records.some((record) => record.status === 'Present')) {
      markClauses.push({
        'disciplineDeductions.source': ATTENDANCE_SOURCE,
        'disciplineDeductions.attendanceDate': start
      });
    }
    const marks = markClauses.length
      ? await Mark.find({ student: { $in: studentIds }, $or: markClauses })
        .select('student assessment originalMarks marks totalMarks markAdjustments disciplineDeductions updatedAt')
        .lean()
      : [];
    const marksByStudent = new Map();
    marks.forEach((mark) => {
      const key = String(mark.student);
      const list = marksByStudent.get(key) || [];
      list.push(mark);
      marksByStudent.set(key, list);
    });

    const skipped = [];
    const pointsByStudent = new Map();
    for (const record of records) {
      if (!assessmentId || record.status === 'Present') continue;
      const studentMarks = (marksByStudent.get(String(record.studentId)) || [])
        .filter((mark) => String(mark.assessment) === String(assessmentId));
      if (studentMarks.length > 1) {
        return res.status(409).json({ message: `More than one mark exists for ${studentById.get(String(record.studentId)).name} in this assessment. Resolve the duplicate before applying deductions.` });
      }
      const mark = studentMarks[0];
      if (!mark) {
        skipped.push({ studentId: record.studentId, name: studentById.get(String(record.studentId)).name, reason: 'No mark recorded for this assessment.' });
        continue;
      }
      const existing = (mark.disciplineDeductions || []).find((deduction) => (
        deduction.source === ATTENDANCE_SOURCE
        && deduction.attendanceDate
        && new Date(deduction.attendanceDate).toISOString().slice(0, 10) === date
      ));
      const available = getAvailableAttendanceDeduction(mark, existing);
      const points = record.status === 'Absent' && absentPoints === null
        ? available
        : record.status === 'Absent' ? absentPoints : latePoints;
      if (points > available) {
        return res.status(400).json({ message: `The deduction for ${studentById.get(String(record.studentId)).name} cannot exceed the available ${roundMark(available)} mark(s).` });
      }
      if (points === 0 && !existing) {
        skipped.push({ studentId: record.studentId, name: studentById.get(String(record.studentId)).name, reason: 'No marks remain to deduct.' });
        continue;
      }
      pointsByStudent.set(String(record.studentId), points);
    }

    await Attendance.bulkWrite(records.map((record) => ({
      updateOne: {
        filter: { student: record.studentId, markedBy: req.user.id, date: start, subject },
        update: {
          $set: {
            student: record.studentId,
            markedBy: req.user.id,
            markedByRole: 'dean_of_studies',
            source: 'dean_of_studies',
            date: start,
            status: record.status,
            remarks: (record.remarks || '').trim(),
            subject
          }
        },
        upsert: true
      }
    })), { ordered: true });

    const savedAttendance = await Attendance.find({
      student: { $in: studentIds },
      markedBy: req.user.id,
      source: 'dean_of_studies',
      date: start,
      subject
    }).select('student status remarks').lean();
    const attendanceByStudent = new Map(savedAttendance.map((record) => [String(record.student), record]));

    const now = new Date();
    const updatesByMark = new Map();
    let deductedStudents = 0;
    let totalPoints = 0;
    let reversedStudents = 0;
    for (const record of records) {
      const attendance = attendanceByStudent.get(String(record.studentId));
      if (!attendance) throw new Error('Attendance could not be reloaded after saving.');
      const studentMarks = marksByStudent.get(String(record.studentId)) || [];
      const targetMarks = record.status === 'Present'
        ? studentMarks
        : assessmentId
          ? studentMarks.filter((mark) => String(mark.assessment) === String(assessmentId))
          : [];
      for (const mark of targetMarks) {
        const points = pointsByStudent.get(String(record.studentId));
        if (record.status !== 'Present' && points === undefined) continue;
        const reconciled = reconcileAttendanceMark(mark, {
          status: record.status,
          attendanceId: attendance._id,
          attendanceDate: start,
          assessmentId: assessmentId || '',
          points,
          actorId: req.user.id,
          reason: record.status === 'Present'
            ? `Attendance corrected to Present on ${date}.`
            : `Attendance marked ${record.status} on ${date}.`,
          deductionId: new mongoose.Types.ObjectId(),
          now
        });
        updatesByMark.set(String(mark._id), { original: mark, reconciled });
        if (record.status === 'Present') reversedStudents += 1;
        else {
          deductedStudents += 1;
          totalPoints += points;
        }
      }
    }

    if (updatesByMark.size) {
      const result = await Mark.bulkWrite([...updatesByMark.values()].map(({ original, reconciled }) => ({
        updateOne: {
          filter: { _id: original._id, updatedAt: original.updatedAt },
          update: {
            $set: {
              originalMarks: reconciled.originalMarks,
              marks: reconciled.marks,
              disciplineDeductions: reconciled.disciplineDeductions
            }
          }
        }
      })), { ordered: true });
      if (result.matchedCount !== updatesByMark.size) {
        return res.status(409).json({ message: 'Marks changed while this attendance was being saved. Refresh the roster and try again.' });
      }
      await refreshRankingsForMarks([...updatesByMark.values()].map(({ original }) => original));
    }

    const skippedNames = skipped.map((item) => item.name).join(', ');
    await recordActivity(req.user, {
      action: 'Dean attendance and deductions saved',
      details: `${records.length} attendance record(s) saved for ${className} on ${date}. ${deductedStudents} mark deduction(s) applied or updated, ${reversedStudents} restored, ${skipped.length} skipped${skippedNames ? `: ${skippedNames}` : ''}.`,
      targetId: assessmentId || date
    });

    res.json({
      message: `Attendance saved for ${records.length} student(s).${deductedStudents ? ` ${roundMark(totalPoints)} mark(s) deducted or updated.` : ''}${reversedStudents ? ` Attendance deductions restored for ${reversedStudents} mark record(s).` : ''}${skipped.length ? ` ${skipped.length} student(s) had no mark or no marks remaining to deduct.` : ''}`,
      saved: records.length,
      deductedStudents,
      totalPoints: roundMark(totalPoints),
      reversedStudents,
      skipped
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This attendance deduction was already updated. Refresh the roster and try again.' });
    }
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/marks
router.get('/marks', async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const filters = {
      term: cleanFilter(req.query.term, 40),
      className: cleanFilter(req.query.className, 50),
      subject: cleanFilter(req.query.subject, 80)
    };
    const search = cleanFilter(req.query.search, 80);
    const query = {};
    if (filters.term) query.term = filters.term;
    if (filters.subject) query.subject = filters.subject;

    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const [classStudentIds, searchStudentIds, options] = await Promise.all([
      filters.className ? Student.distinct('_id', { class: filters.className }) : Promise.resolve(null),
      search ? Student.find({
        $or: [
          { name: { $regex: escapedSearch, $options: 'i' } },
          { studentId: { $regex: escapedSearch, $options: 'i' } }
        ]
      }).distinct('_id') : Promise.resolve(null),
      getAcademicOptions()
    ]);
    const matchingStudentIds = classStudentIds && searchStudentIds
      ? searchStudentIds.filter((id) => classStudentIds.some((classId) => String(classId) === String(id)))
      : classStudentIds || searchStudentIds;
    if (matchingStudentIds) query.student = { $in: matchingStudentIds };

    const markCount = await Mark.countDocuments(query);
    const pages = Math.max(1, Math.ceil(markCount / limit));
    const currentPage = Math.min(page, pages);
    const marks = await Mark.find(query)
      .populate('student', 'name studentId class stream')
      .populate('assessment', 'assessmentNumber assessmentType maximumMarks')
      .populate('enteredBy', 'name')
      .sort({ createdAt: -1 })
      .skip((currentPage - 1) * limit)
      .limit(limit)
      .lean();

    res.json({
      marks: marks.map(serializeMark),
      options,
      filters: { ...filters, search },
      total: markCount,
      page: currentPage,
      limit,
      pages
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/reports/export
router.get('/reports/export', async (req, res) => {
  try {
    const reportType = req.query.reportType === 'summary' ? 'summary' : 'marks';
    const filters = {
      term: cleanFilter(req.query.term, 40),
      className: cleanFilter(req.query.className, 50),
      subject: cleanFilter(req.query.subject, 80)
    };
    const query = {};
    if (filters.term) query.term = filters.term;
    if (filters.subject) query.subject = filters.subject;
    if (filters.className) query.student = { $in: await Student.distinct('_id', { class: filters.className }) };

    let rows;
    if (reportType === 'summary') {
      const performance = await getPerformance(filters);
      rows = [
        ['Mubuga Technical Secondary School'],
        ['Academic performance summary'],
        ['Generated at', new Date().toISOString()],
        ['Term', filters.term || 'All terms'],
        ['Class', filters.className || 'All classes'],
        ['Subject', filters.subject || 'All subjects'],
        [],
        ['Metric', 'Value'],
        ['Mark records', performance.markRecords],
        ['Students with marks', performance.studentsWithMarks],
        ['Average percentage', performance.averagePercentage ?? 'No valid marks'],
        ['Mark pass rate', performance.passRate === null ? 'No valid marks' : `${performance.passRate}%`],
        ['Students below 50%', performance.atRiskStudents],
        [],
        ['Subject', 'Mark records', 'Average percentage', 'Pass rate'],
        ...performance.bySubject.map((item) => [item.subject, item.markRecords, item.averagePercentage, item.passRate]),
        [],
        ['Term', 'Mark records', 'Average percentage', 'Pass rate'],
        ...performance.byTerm.map((item) => [item.term, item.markRecords, item.averagePercentage, item.passRate])
      ];
    } else {
      const marks = await Mark.find(query)
        .populate('student', 'name studentId class stream')
        .populate('assessment', 'assessmentNumber assessmentType')
        .populate('enteredBy', 'name')
        .sort({ term: 1, subject: 1, createdAt: -1 })
        .lean();
      rows = [
        ['Student ID', 'Student name', 'Class', 'Stream', 'Term', 'Subject', 'Assessment', 'Type', 'Original marks', 'Adjustments', 'Deductions', 'Final marks', 'Total marks', 'Percentage', 'Teacher', 'Recorded at'],
        ...marks.map((mark) => {
          const serialized = serializeMark(mark);
          return [
            serialized.student?.studentId,
            serialized.student?.name,
            serialized.class,
            serialized.stream,
            serialized.term,
            serialized.subject,
            serialized.assessmentName,
            serialized.assessment?.assessmentType,
            serialized.originalMarks,
            serialized.adjustmentTotal,
            serialized.deductionTotal,
            serialized.marks,
            serialized.totalMarks,
            serialized.percentage,
            serialized.teacher?.name,
            serialized.recordedAt
          ];
        })
      ];
    }

    await recordActivity(req.user, {
      action: 'Academic report exported',
      details: `${reportType === 'summary' ? 'Performance summary' : 'Marks register'} exported${filters.term ? ` for ${filters.term}` : ''}${filters.className ? ` (${filters.className})` : ''}.`
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mubuga-${reportType}-${getDateKey()}.csv"`);
    res.send(`\uFEFF${toCsv(rows)}`);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/learner-reports
router.get('/learner-reports/class', async (req, res) => {
  const validation = validateClassReportRequest({
    className: req.query.className,
    term: req.query.term
  });
  if (validation.error) return res.status(400).json({ message: validation.error });

  try {
    const approval = await LearnerReportApproval.findOne({
      className: validation.value.className,
      term: validation.value.term,
      requestedBy: req.user.id,
      status: 'Approved',
      student: null
    }).sort({ reviewedAt: -1 }).lean();
    if (!approval) return res.status(403).json({ message: 'Headmaster approval is required before generating this class report.' });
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
    const approval = await LearnerReportApproval.findOne({
      className: validation.value.className,
      term: validation.value.term,
      requestedBy: req.user.id,
      status: 'Approved',
      $or: [{ student: null }, { student: validation.value.studentId }]
    }).sort({ reviewedAt: -1 }).lean();
    if (!approval) return res.status(403).json({ message: 'Headmaster approval is required before generating this learner report.' });
    const report = await loadLearnerReport(validation.value);
    if (!report) return res.status(404).json({ message: 'Student not found in the selected class.' });
    res.json(report);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/learner-reports/approval-requests', async (req, res) => {
  const className = typeof req.body?.className === 'string' ? req.body.className.trim() : '';
  const studentId = typeof req.body?.studentId === 'string' && req.body.studentId ? req.body.studentId : null;
  const term = req.body?.term;
  if (!className || className.length > 100 || !['Term 1', 'Term 2', 'Term 3', 'Annual'].includes(term)) {
    return res.status(400).json({ message: 'Choose a class and valid report term.' });
  }
  try {
    let student = null;
    if (studentId) {
      if (!mongoose.Types.ObjectId.isValid(studentId)) return res.status(400).json({ message: 'Choose a valid student.' });
      student = await Student.findOne({ _id: studentId, class: className }).select('_id name').lean();
      if (!student) return res.status(404).json({ message: 'Student not found in the selected class.' });
    }
    const scope = { className, term, student: student?._id || null };
    const existing = await LearnerReportApproval.findOne({
      ...scope,
      requestedBy: req.user.id,
      status: { $in: ['Pending', 'Approved'] }
    })
      .sort({ createdAt: -1 }).lean();
    if (existing) return res.json({ request: existing, alreadyApproved: existing.status === 'Approved' });
    const request = await LearnerReportApproval.create({
      ...scope,
      studentName: student?.name || '',
      requestedBy: req.user.id
    });
    await recordActivity(req.user, {
      action: 'Learner report approval requested',
      details: `${term} learner report approval requested for ${student ? `${student.name} (${className})` : `class ${className}`}.`,
      targetId: request.id
    });
    res.status(201).json({ request, alreadyApproved: false });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/teacher-accounts/pending
router.get('/teacher-accounts/pending', async (req, res) => {
  try {
    const pendingTeachers = await User.find({ role: 'teacher', approvalStatus: 'Pending' })
      .select('name email approvalStatus createdAt')
      .sort({ createdAt: 1 })
      .lean();
    res.set('Cache-Control', 'no-store').json(pendingTeachers);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-studies/teacher-accounts/:id/approval
router.patch('/teacher-accounts/:id/approval', async (req, res) => {
  const { id } = req.params;
  const { approvalStatus } = req.body || {};
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Invalid teacher account ID.' });
  if (!['Approved', 'Rejected'].includes(approvalStatus)) {
    return res.status(400).json({ message: 'Choose Approved or Rejected.' });
  }

  try {
    const teacher = await User.findOneAndUpdate(
      { _id: id, role: 'teacher', approvalStatus: 'Pending' },
      { $set: { approvalStatus, isActive: approvalStatus === 'Approved' } },
      { new: true, runValidators: true }
    ).select('name email role approvalStatus isActive createdAt');
    if (!teacher) return res.status(404).json({ message: 'Pending teacher account not found.' });
    await recordActivity(req.user, {
      action: `Teacher account ${approvalStatus.toLowerCase()}`,
      details: `${teacher.name}'s teacher account was ${approvalStatus.toLowerCase()} by the Dean of Studies.`,
      targetId: teacher.id
    });
    res.json({ teacher });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/teachers
router.get('/teachers', async (req, res) => {
  try {
    const [teachers, assignments, assessmentCounts, markCounts] = await Promise.all([
      User.find({ role: 'teacher', approvalStatus: { $in: ['Approved', null] }, isActive: { $ne: false } })
        .select('name email profilePic').sort({ name: 1 }).lean(),
      ModuleAssignment.find().populate('module', 'name code').sort({ className: 1 }).lean(),
      Assessment.aggregate([{ $group: { _id: '$createdBy', count: { $sum: 1 } } }]),
      Mark.aggregate([{ $group: { _id: '$enteredBy', count: { $sum: 1 } } }])
    ]);
    const assessmentsByTeacher = new Map(assessmentCounts.map((item) => [String(item._id), item.count]));
    const marksByTeacher = new Map(markCounts.map((item) => [String(item._id), item.count]));

    res.json(teachers.map((teacher) => ({
      ...teacher,
      assignments: assignments
        .filter((assignment) => String(assignment.teacher) === String(teacher._id) && assignment.module)
        .map((assignment) => ({
          _id: assignment._id,
          module: assignment.module.name,
          code: assignment.module.code,
          className: assignment.className
        })),
      assessmentCount: assessmentsByTeacher.get(String(teacher._id)) || 0,
      markCount: marksByTeacher.get(String(teacher._id)) || 0
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/modules
router.get('/modules', async (req, res) => {
  try {
    const [modules, assignments] = await Promise.all([
      Module.find().sort({ name: 1 }).lean(),
      ModuleAssignment.find()
        .populate('teacher', 'name email')
        .sort({ className: 1 })
        .lean()
    ]);
    const assignmentsByModule = new Map();
    assignments.forEach((assignment) => {
      const key = String(assignment.module);
      const moduleAssignments = assignmentsByModule.get(key) || [];
      moduleAssignments.push({
        _id: assignment._id,
        className: assignment.className,
        competencySection: assignment.competencySection || 'Specific Competencies',
        weight: Number(assignment.weight) || 10,
        teacher: assignment.teacher
      });
      assignmentsByModule.set(key, moduleAssignments);
    });
    res.json(modules.map((module) => ({
      ...module,
      assignments: assignmentsByModule.get(String(module._id)) || []
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-studies/modules
router.post('/modules', async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  if (!name || name.length > 80 || !code || code.length > 20 || description.length > 500) {
    return res.status(400).json({ message: 'Provide a module name and code. Name, code, and description must be within their length limits.' });
  }
  try {
    const module = await Module.create({
      name,
      nameKey: name.toLowerCase(),
      code,
      codeKey: code.toLowerCase(),
      description
    });
    await recordActivity(req.user, {
      action: 'Academic module created',
      details: `${module.name} (${module.code}) was added to the curriculum.`,
      targetId: module.id
    });
    res.status(201).json({ _id: module.id, name: module.name, code: module.code, description: module.description, assignments: [] });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A module with this name or code already exists.' });
    }
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/module-options
router.get('/module-options', async (req, res) => {
  try {
    const [teachers, schoolClasses, studentClasses, trades] = await Promise.all([
      User.find({ role: 'teacher', approvalStatus: { $in: ['Approved', null] }, isActive: { $ne: false } }).select('name email').sort({ name: 1 }).lean(),
      SchoolClass.find().select('name').sort({ name: 1 }).lean(),
      Student.distinct('class'),
      Trade.find({ active: true }).select('name department levels classes modules academicYears').populate('modules', 'name code').sort({ name: 1 }).lean()
    ]);
    const classesByName = new Map();
    [...schoolClasses.map(({ name }) => name), ...studentClasses]
      .filter((name) => typeof name === 'string' && name.trim())
      .forEach((name) => classesByName.set(name.trim().toLowerCase(), name.trim()));
    res.json({
      teachers,
      classes: [...classesByName.values()].sort((left, right) => left.localeCompare(right)),
      trades
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/competency-categories', async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  const tradeId = typeof req.query.tradeId === 'string' ? req.query.tradeId.trim() : '';
  if (!className || className.length > 50) return res.status(400).json({ message: 'Choose a valid class.' });
  if (tradeId && !mongoose.Types.ObjectId.isValid(tradeId)) return res.status(400).json({ message: 'Choose a valid trade.' });
  try {
    await ensureDefaultCompetencyCategories();
    let categories;
    if (tradeId) {
      const trade = await Trade.findOne({ _id: tradeId, active: true }).select('department competencyCategories').lean();
      if (!trade) return res.status(404).json({ message: 'Active trade not found.' });
      const departmentKey = String(trade.department || '').trim().toLowerCase();
      const tradeCategoryIds = new Set((trade.competencyCategories || []).map(String));
      categories = (await CompetencyCategory.find({ active: true }).sort({ name: 1 }).lean()).filter((category) => (
        tradeCategoryIds.has(String(category._id))
        || !(category.sectors || []).length
        || (category.sectors || []).some((sector) => String(sector).trim().toLowerCase() === departmentKey)
      ));
    } else {
      categories = await getActiveCompetencyCategoriesForClass(className);
    }
    res.set('Cache-Control', 'no-store').json({ categories: categories.map(({ _id, name }) => ({ _id, name })) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-studies/modules/:id/assignments
router.post('/modules/:id/assignments', async (req, res) => {
  const { teacherId, className, competencySection } = req.body;
  const tradeId = typeof req.body?.tradeId === 'string' ? req.body.tradeId.trim() : '';
  const selectedLevel = typeof req.body?.level === 'string' ? req.body.level.trim() : '';
  const weight = req.body.weight === undefined ? 10 : Number(req.body.weight);
  const normalizedClass = typeof className === 'string' ? className.trim() : '';
  if (!mongoose.Types.ObjectId.isValid(req.params.id)
    || !mongoose.Types.ObjectId.isValid(teacherId)
    || (tradeId && !mongoose.Types.ObjectId.isValid(tradeId))
    || (tradeId && (!selectedLevel || selectedLevel.length > 50))
    || !normalizedClass || normalizedClass.length > 50
    || typeof competencySection !== 'string' || competencySection.trim().length > 100
    || !Number.isFinite(weight) || weight < 0.1 || weight > 10000) {
    return res.status(400).json({ message: 'Select a module, teacher, class, and competency section, and enter a module max weight greater than 0 and no more than 10000.' });
  }
  try {
    const [module, teacher, schoolClasses, studentClasses, activeTradeCount] = await Promise.all([
      Module.findById(req.params.id).select('name'),
      User.findOne({ _id: teacherId, role: 'teacher', approvalStatus: { $in: ['Approved', null] }, isActive: { $ne: false } }).select('name email'),
      SchoolClass.find().select('name').lean(),
      Student.distinct('class'),
      Trade.countDocuments({ active: true })
    ]);
    if (!module) return res.status(404).json({ message: 'Module not found.' });
    if (!teacher) return res.status(404).json({ message: 'Teacher not found.' });
    if (activeTradeCount && !tradeId) {
      return res.status(400).json({ message: 'Select a configured trade before assigning this module.' });
    }
    const validClasses = [...schoolClasses.map((item) => item.name), ...studentClasses];
    const canonicalClass = validClasses.find((name) => (
      typeof name === 'string' && name.trim().toLowerCase() === normalizedClass.toLowerCase()
    ))?.trim();
    if (!canonicalClass) {
      return res.status(400).json({ message: 'Choose a class registered with the school.' });
    }
    let trade = null;
    if (tradeId) {
      trade = await Trade.findOne({ _id: tradeId, active: true }).select('department levels classes competencyCategories').lean();
      if (!trade) return res.status(400).json({ message: 'Choose an active trade.' });
      const normalizeTradeLevel = (value) => String(value || '').match(/\d+/)?.[0] || String(value || '').replace(/\s+/g, '').toLowerCase();
      const configuredLevels = (trade.levels || []).map(normalizeTradeLevel);
      const normalizedSelectedLevel = normalizeTradeLevel(selectedLevel);
      if (!configuredLevels.includes(normalizedSelectedLevel)) {
        return res.status(400).json({ message: 'Choose a level configured for this trade.' });
      }
      const classLevelValue = canonicalClass.match(/^L\s*\d+/i)?.[0];
      const classLevel = classLevelValue ? normalizeTradeLevel(classLevelValue) : '';
      if (!classLevel || classLevel !== normalizedSelectedLevel) {
        return res.status(400).json({ message: 'Choose a class at the selected trade level.' });
      }
    }
    let availableCategories;
    if (trade) {
      const departmentKey = String(trade.department || '').trim().toLowerCase();
      const tradeCategoryIds = new Set((trade.competencyCategories || []).map(String));
      availableCategories = (await CompetencyCategory.find({ active: true }).lean()).filter((category) => (
        tradeCategoryIds.has(String(category._id))
        || !(category.sectors || []).length
        || (category.sectors || []).some((sector) => String(sector).trim().toLowerCase() === departmentKey)
      ));
    } else {
      availableCategories = await getActiveCompetencyCategoriesForClass(canonicalClass);
    }
    if (!availableCategories.some((category) => category.name === competencySection)) {
      return res.status(400).json({ message: 'Choose an active competency category available to this trade’s department.' });
    }
    const assignment = await ModuleAssignment.findOneAndUpdate(
      { module: module._id, teacher: teacher._id, className: canonicalClass },
      { $set: { competencySection, weight } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).populate('teacher', 'name email');
    await ModuleAssignment.updateMany(
      { module: module._id, className: canonicalClass },
      { $set: { competencySection, weight } }
    );
    if (trade) {
      await Trade.updateOne({ _id: trade._id }, {
        $addToSet: { classes: canonicalClass, modules: module._id }
      });
    }
    await recordActivity(req.user, {
      action: 'Module assigned to teacher',
      details: `${module.name} was assigned to ${teacher.name} for ${canonicalClass}.`,
      targetId: assignment.id
    });
    res.status(201).json({
      _id: assignment._id,
      module: module._id,
      teacher,
      className: assignment.className,
      competencySection: assignment.competencySection,
      weight: assignment.weight
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route DELETE /api/dean-studies/modules/:moduleId/assignments/:assignmentId
router.delete('/modules/:moduleId/assignments/:assignmentId', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.moduleId)
    || !mongoose.Types.ObjectId.isValid(req.params.assignmentId)) {
    return res.status(400).json({ message: 'Invalid module assignment.' });
  }
  try {
    const assignment = await ModuleAssignment.findOneAndDelete({
      _id: req.params.assignmentId,
      module: req.params.moduleId
    }).populate('teacher', 'name');
    if (!assignment) return res.status(404).json({ message: 'Module assignment not found.' });
    const module = await Module.findById(req.params.moduleId).select('name');
    await recordActivity(req.user, {
      action: 'Teacher module assignment removed',
      details: `${module?.name || 'A module'} was unassigned from ${assignment.teacher?.name || 'a teacher'} for ${assignment.className}.`,
      targetId: assignment.id
    });
    res.json({ message: 'Module assignment removed.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/classes
router.get('/classes', async (req, res) => {
  try {
    const [schoolClasses, students] = await Promise.all([
      SchoolClass.find().populate('classTeacher', 'name email').sort({ name: 1 }).lean(),
      Student.find().select('_id name studentId class').sort({ class: 1, name: 1 }).lean()
    ]);
    const studentCounts = students.reduce((counts, student) => {
      if (student.class) counts[student.class.toLowerCase()] = (counts[student.class.toLowerCase()] || 0) + 1;
      return counts;
    }, {});

    const classesByName = new Map();
    schoolClasses.forEach((schoolClass) => {
      classesByName.set(schoolClass.name.toLowerCase(), {
        _id: schoolClass._id,
        name: schoolClass.name,
        studentCount: studentCounts[schoolClass.name.toLowerCase()] || 0,
        classTeacher: schoolClass.classTeacher || null
      });
    });
    [...new Set(students.map((student) => student.class).filter(Boolean))]
      .forEach((className) => {
        const key = className.toLowerCase();
        if (!classesByName.has(key)) {
          classesByName.set(key, {
            _id: null,
            name: className,
            studentCount: studentCounts[key] || 0,
            classTeacher: null
          });
        }
      });

    res.json([...classesByName.values()].sort((left, right) => left.name.localeCompare(right.name)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-studies/classes/class-teacher
// Assign or remove the class teacher for one registered class.
router.patch('/classes/class-teacher', async (req, res) => {
  const className = typeof req.body.className === 'string' ? req.body.className.trim() : '';
  const teacherId = typeof req.body.teacherId === 'string' ? req.body.teacherId.trim() : '';
  if (!className || className.length > 40) {
    return res.status(400).json({ message: 'Choose a valid class.' });
  }
  if (teacherId && !mongoose.Types.ObjectId.isValid(teacherId)) {
    return res.status(400).json({ message: 'Choose a valid teacher.' });
  }
  try {
    const [existingClass, teacher] = await Promise.all([
      SchoolClass.findOne({ nameKey: className.toLowerCase() }),
      teacherId
        ? User.findOne({ _id: teacherId, role: 'teacher', approvalStatus: { $in: ['Approved', null] }, isActive: { $ne: false } }).select('name email')
        : Promise.resolve(null)
    ]);
    if (teacherId && !teacher) {
      return res.status(404).json({ message: 'That teacher account is not available for assignment.' });
    }

    const canonicalClass = existingClass?.name || className;
    const schoolClass = existingClass || new SchoolClass({
      name: canonicalClass,
      nameKey: canonicalClass.toLowerCase()
    });
    schoolClass.classTeacher = teacher?._id || null;
    await schoolClass.save();

    await recordActivity(req.user, {
      action: teacher ? 'Class teacher assigned' : 'Class teacher removed',
      details: teacher
        ? `${teacher.name} was assigned as class teacher for ${schoolClass.name}.`
        : `The class teacher assignment was removed from ${schoolClass.name}.`,
      targetId: schoolClass.id
    });
    res.json({
      _id: schoolClass._id,
      name: schoolClass.name,
      classTeacher: teacher ? { _id: teacher._id, name: teacher.name, email: teacher.email } : null
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'This class changed while the assignment was being saved. Refresh and try again.' });
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-studies/classes
router.post('/classes', async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 40) {
    return res.status(400).json({ message: 'Provide a class name of up to 40 characters.' });
  }
  try {
    const studentClasses = await Student.distinct('class');
    if (studentClasses.some((className) => className.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ message: 'This class already exists.' });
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
      studentCount: 0
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This class already exists.' });
    }
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/students
router.get('/students', async (req, res) => {
  try {
    const students = await Student.find()
      .select('_id studentId name email class stream')
      .sort({ class: 1, name: 1 })
      .lean();
    res.json(students);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-studies/students/:id/class
router.patch('/students/:id/class', async (req, res) => {
  const className = typeof req.body.className === 'string' ? req.body.className.trim() : '';
  if (!mongoose.Types.ObjectId.isValid(req.params.id) || !className || className.length > 40) {
    return res.status(400).json({ message: 'Select a valid student and class.' });
  }
  try {
    const [student, schoolClasses, studentClasses] = await Promise.all([
      Student.findById(req.params.id),
      SchoolClass.find().select('name').lean(),
      Student.distinct('class')
    ]);
    if (!student) return res.status(404).json({ message: 'Student not found.' });
    const validClasses = [...schoolClasses.map((item) => item.name), ...studentClasses];
    const canonicalClass = validClasses.find((name) => (
      typeof name === 'string' && name.trim().toLowerCase() === className.toLowerCase()
    ))?.trim();
    if (!canonicalClass) {
      return res.status(400).json({ message: 'Select a class created in the class management tab.' });
    }
    const previousClass = student.class;
    student.class = canonicalClass;
    await student.save();
    await recordActivity(req.user, {
      action: 'Student assigned to class',
      details: `${student.name} was moved from ${previousClass || 'no class'} to ${canonicalClass}.`,
      targetId: student.id
    });
    res.json({
      _id: student.id,
      studentId: student.studentId,
      name: student.name,
      class: student.class
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/assessment-monitor
router.get('/assessment-monitor', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const filters = {
    term: cleanFilter(req.query.term, 40),
    className: cleanFilter(req.query.className, 50),
    subject: cleanFilter(req.query.subject, 80),
    status: cleanFilter(req.query.status, 30),
    search: cleanFilter(req.query.search, 120)
  };
  if (filters.status && !['not_started', 'in_progress', 'complete'].includes(filters.status)) {
    return res.status(400).json({ message: 'Choose a valid assessment completion status.' });
  }

  try {
    const assessmentQuery = {};
    if (filters.term) assessmentQuery.term = filters.term;
    if (filters.className) assessmentQuery.className = filters.className;
    if (filters.subject) assessmentQuery.module = filters.subject;
    const assessments = await Assessment.find(assessmentQuery)
      .populate('createdBy', 'name')
      .sort({ term: 1, className: 1, module: 1, assessmentNumber: 1, createdAt: -1 })
      .lean();
    const completion = await loadAssessmentCompletion(assessments);
    const options = {
      terms: [...new Set(assessments.map((item) => item.term).filter(Boolean))].sort(),
      classes: [...new Set(assessments.map((item) => item.className).filter(Boolean))].sort(),
      subjects: [...new Set(assessments.map((item) => item.module).filter(Boolean))].sort()
    };
    const search = filters.search.toLowerCase();
    const matching = completion.filter((item) => {
      if (filters.status && item.status !== filters.status) return false;
      if (!search) return true;
      return [
        item.assessment.assessmentNumber,
        item.assessment.assessmentType,
        item.assessment.module,
        item.assessment.className,
        item.assessment.term,
        item.assessment.createdBy?.name
      ].some((value) => String(value || '').toLowerCase().includes(search));
    });
    const summary = summarizeCompletion(matching);
    summary.completionPercentage = summary.expectedStudents
      ? roundValue((summary.submittedStudents / summary.expectedStudents) * 100)
      : 0;
    summary.notStarted = matching.filter((item) => item.status === 'not_started').length;
    summary.inProgress = matching.filter((item) => item.status === 'in_progress').length;
    summary.complete = matching.filter((item) => item.status === 'complete').length;

    const limit = parsePositiveInteger(req.query.limit, 20, 100);
    const pages = Math.max(1, Math.ceil(matching.length / limit));
    const page = Math.min(parsePositiveInteger(req.query.page, 1, 10000), pages);
    const pageItems = matching.slice((page - 1) * limit, page * limit);
    res.json({
      assessments: pageItems.map(({ students, ...item }) => item),
      options,
      summary,
      filters,
      total: matching.length,
      page,
      limit,
      pages
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/assessment-monitor/:assessmentId/students
router.get('/assessment-monitor/:assessmentId/students', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!mongoose.Types.ObjectId.isValid(req.params.assessmentId)) {
    return res.status(400).json({ message: 'Invalid assessment.' });
  }
  const status = cleanFilter(req.query.status, 20) || 'all';
  if (!['all', 'submitted', 'missing'].includes(status)) {
    return res.status(400).json({ message: 'Choose a valid learner submission status.' });
  }

  try {
    const assessment = await Assessment.findById(req.params.assessmentId)
      .populate('createdBy', 'name')
      .lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found.' });
    const [completion] = await loadAssessmentCompletion([assessment]);
    const matchingStudents = (completion?.students || []).filter((row) => (
      status === 'all' || row.status === status
    ));
    const limit = parsePositiveInteger(req.query.limit, 50, 100);
    const pages = Math.max(1, Math.ceil(matchingStudents.length / limit));
    const page = Math.min(parsePositiveInteger(req.query.page, 1, 10000), pages);
    res.json({
      assessment: completion?.assessment,
      rosterSource: completion?.assessment.rosterSource,
      students: matchingStudents.slice((page - 1) * limit, page * limit),
      total: matchingStudents.length,
      page,
      limit,
      pages
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/performance-overview
router.get('/performance-overview', async (req, res) => {
  try {
    const performance = await Mark.aggregate([
      ...await getMarkPipeline(),
      {
        $group: {
          _id: { term: '$term', subject: '$subject' },
          average: { $avg: '$percentage' }
        }
      },
      { $sort: { '_id.term': 1, '_id.subject': 1 } }
    ]);
    res.json(performance.map((item) => ({
      _id: item._id,
      average: roundValue(item.average)
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/notifications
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

// @route PATCH /api/dean-studies/notifications/read-all
router.patch('/notifications/read-all', async (req, res) => {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user.id, isRead: false },
      { isRead: true }
    );
    res.json({ updated: result.modifiedCount || 0 });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-studies/notifications/:id/read
router.patch('/notifications/:id/read', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: 'Invalid notification.' });
  }
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user.id },
      { isRead: true },
      { new: true }
    ).lean();
    if (!notification) return res.status(404).json({ message: 'Notification not found.' });
    res.json(notification);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/messages
router.get('/messages', async (req, res) => {
  try {
    const folder = ['inbox', 'sent'].includes(req.query.folder) ? req.query.folder : 'all';
    const query = folder === 'inbox'
      ? { receiver: req.user.id, receiverModel: 'User' }
      : folder === 'sent'
        ? { sender: req.user.id, senderModel: 'User' }
        : {
          $or: [
            { sender: req.user.id, senderModel: 'User' },
            { receiver: req.user.id, receiverModel: 'User' }
          ]
        };
    const messages = await Message.find(query).sort({ createdAt: -1 }).limit(100).lean();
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

// @route GET /api/dean-studies/recipients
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
      role: person.role,
      model: 'User'
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-studies/messages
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

// @route PATCH /api/dean-studies/messages/:id/read
router.patch('/messages/:id/read', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: 'Invalid message.' });
  }
  try {
    const message = await Message.findOneAndUpdate(
      { _id: req.params.id, receiver: req.user.id, receiverModel: 'User', isRead: { $ne: true } },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    ).lean();
    if (!message) return res.status(404).json({ message: 'Message not found.' });
    res.json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/profile
router.get('/profile', async (req, res) => {
  try {
    const profile = await User.findById(req.user.id).select('name email role profilePic').lean();
    if (!profile) return res.status(404).json({ message: 'Account not found.' });
    res.json(profile);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-studies/profile
router.patch('/profile', async (req, res) => {
  try {
    const { name, currentPassword, newPassword } = req.body;
    const profile = await User.findById(req.user.id);
    if (!profile) return res.status(404).json({ message: 'Account not found.' });
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) {
        return res.status(400).json({ message: 'Name must be between 1 and 80 characters.' });
      }
      profile.name = name.trim();
    }
    if (currentPassword !== undefined || newPassword !== undefined) {
      if (typeof currentPassword !== 'string' || !currentPassword
        || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
        return res.status(400).json({ message: 'Enter your current password and a new password of 8 to 72 characters.' });
      }
      if (!(await bcrypt.compare(currentPassword, profile.password))) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
      profile.password = await bcrypt.hash(newPassword, 10);
    }
    await profile.save();
    res.json({
      _id: profile._id,
      name: profile.name,
      email: profile.email,
      role: profile.role,
      profilePic: profile.profilePic
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
