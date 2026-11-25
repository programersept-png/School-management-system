const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Attendance = require('../models/Attendance');
const Mark = require('../models/Mark');
const Assessment = require('../models/Assessment');
const Message = require('../models/Message');
const Module = require('../models/Module');
const ModuleAssignment = require('../models/ModuleAssignment');
const Student = require('../models/Student');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');

router.use(protect, authorize('teacher'));

const isDateOnly = (value) => (
  typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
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
  const module = await Module.findOne({ nameKey: moduleName.trim().toLowerCase() }).select('_id');
  if (!module) return false;
  return Boolean(await ModuleAssignment.exists({
    module: module._id,
    teacher: teacherId,
    className
  }));
};

const getAssignedClassNames = async (teacherId) => {
  const classNames = await ModuleAssignment.distinct('className', { teacher: teacherId });
  return classNames.sort((left, right) => left.localeCompare(right));
};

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
    const assignedClasses = await getAssignedClassNames(req.user.id);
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

router.get('/attendance', async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  if (!isDateOnly(date)) {
    return res.status(400).json({ message: 'Date must be a valid YYYY-MM-DD date' });
  }

  try {
    const assignedClasses = await getAssignedClassNames(req.user.id);
    if (req.query.class && !assignedClasses.includes(req.query.class)) {
      return res.status(403).json({ message: 'You are not assigned to this class.' });
    }
    const visibleClasses = req.query.class ? [req.query.class] : assignedClasses;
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
        date: { $gte: start, $lt: end }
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

router.post('/attendance', async (req, res) => {
  const { records, date = new Date().toISOString().slice(0, 10) } = req.body;
  const allowedStatuses = ['Present', 'Absent', 'Late'];
  if (!isDateOnly(date) || !Array.isArray(records) || records.length === 0 || records.length > 500) {
    return res.status(400).json({ message: 'A valid date and between 1 and 500 attendance records are required' });
  }
  if (records.some((record) => (
    !record
    || !mongoose.Types.ObjectId.isValid(record.studentId)
    || !allowedStatuses.includes(record.status)
    || (record.remarks !== undefined && (typeof record.remarks !== 'string' || record.remarks.length > 250))
  ))) {
    return res.status(400).json({ message: 'Each record needs a valid student, status, and remarks of at most 250 characters' });
  }

  const studentIds = records.map((record) => String(record.studentId));
  if (new Set(studentIds).size !== studentIds.length) {
    return res.status(400).json({ message: 'Attendance may only include each student once' });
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
          date: { $gte: start, $lt: end }
        },
        update: {
          $set: {
            student: record.studentId,
            markedBy: req.user.id,
            date: start,
            status: record.status,
            remarks: (record.remarks || '').trim()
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

router.post('/assessments', async (req, res) => {
  const { module, className, assessmentType, term, maximumMarks, assessmentNumber, description } = req.body;
  const parsedMaximumMarks = Number(maximumMarks);
  const allowedTypes = ['CAT', 'Quiz', 'Assignment', 'Practical', 'Examination'];
  const allowedTerms = ['Term 1', 'Term 2', 'Term 3'];

  if (typeof module !== 'string' || !module.trim() || module.length > 80
    || typeof className !== 'string' || !className.trim() || className.length > 50
    || !allowedTypes.includes(assessmentType)
    || !allowedTerms.includes(term)
    || !Number.isFinite(parsedMaximumMarks) || parsedMaximumMarks <= 0
    || typeof assessmentNumber !== 'string' || !assessmentNumber.trim() || assessmentNumber.length > 50
    || typeof description !== 'string' || !description.trim() || description.length > 5000) {
    return res.status(400).json({ message: 'Provide all assessment fields with valid values' });
  }

  try {
    if (!(await isModuleAssigned(req.user.id, module, className.trim()))) {
      return res.status(403).json({ message: 'You must be assigned this module for the selected class before creating an assessment.' });
    }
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
      term,
      maximumMarks: parsedMaximumMarks,
      assessmentNumber: assessmentNumber.trim(),
      description: description.trim(),
      assignedStudents: assignedStudents.map((student) => student._id),
      createdBy: req.user.id
    });
    await recordActivity(req.user, {
      action: 'Assessment created',
      details: `${module.trim()} - ${assessmentType} ${assessmentNumber.trim()} was created for ${className.trim()}.`,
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

router.post('/marks/bulk', async (req, res) => {
  const { assessmentId, term, records } = req.body;

  if (!mongoose.Types.ObjectId.isValid(assessmentId)
    || typeof term !== 'string' || !term.trim()
    || term.length > 40
    || !Array.isArray(records) || records.length === 0 || records.length > 500) {
    return res.status(400).json({ message: 'Provide a valid assessment, term, and at least one student mark' });
  }

  if (records.some((record) => (
    !record
    || !mongoose.Types.ObjectId.isValid(record.studentId)
    || (typeof record.marks !== 'number' && typeof record.marks !== 'string')
  ))) {
    return res.status(400).json({ message: 'Each mark needs a valid student and score' });
  }

  try {
    const assessment = await Assessment.findOne({
      _id: assessmentId,
      createdBy: req.user.id
    });
    if (!assessment) return res.status(404).json({ message: 'Assessment not found' });
    if (term.trim() !== assessment.term) {
      return res.status(400).json({ message: 'The term must match the selected assessment' });
    }

    const className = assessment.className;
    const subject = assessment.module;
    const testName = `${assessment.assessmentType} ${assessment.assessmentNumber}`;
    const parsedTotal = assessment.maximumMarks;
    const studentIds = records.map((record) => String(record.studentId));
    if (new Set(studentIds).size !== studentIds.length) {
      return res.status(400).json({ message: 'Each student may appear only once in this assessment' });
    }

    if (!(await isModuleAssigned(req.user.id, subject, className.trim()))) {
      return res.status(403).json({ message: 'You are not assigned to teach this module for the selected class.' });
    }
    const assignedStudentIds = assessment.assignedStudents.map((studentId) => String(studentId));
    if (studentIds.some((studentId) => !assignedStudentIds.includes(studentId))) {
      return res.status(400).json({ message: 'One or more students are not assigned to this assessment' });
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
      return res.status(400).json({ message: `All scores must be numbers between 0 and ${parsedTotal}` });
    }

    const students = await Student.find({
      _id: { $in: studentIds },
      class: className.trim()
    }).select('_id name').lean();
    if (students.length !== studentIds.length) {
      return res.status(400).json({ message: 'One or more students do not belong to the selected class' });
    }

    await Mark.bulkWrite(parsedRecords.map((record) => ({
      updateOne: {
        filter: {
          assessment: assessment.id,
          student: record.studentId,
          enteredBy: req.user.id
        },
        update: {
          $set: {
            subject: subject.trim(),
            term: term.trim(),
            testName: testName.trim(),
            marks: record.marks,
            totalMarks: parsedTotal,
            enteredBy: req.user.id,
            assessment: assessment.id
          }
        },
        upsert: true
      }
    })), { ordered: false });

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
    const savedMarks = [...marksByStudent.values()];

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

router.post('/marks', async (req, res) => {
  const { studentId, subject, term, testName, marks, totalMarks } = req.body;
  const parsedMarks = Number(marks);
  const parsedTotal = Number(totalMarks);
  if (!mongoose.Types.ObjectId.isValid(studentId)
    || typeof subject !== 'string' || !subject.trim()
    || typeof term !== 'string' || !term.trim()
    || typeof testName !== 'string' || !testName.trim()
    || subject.length > 80 || term.length > 40 || testName.length > 100
    || (typeof marks === 'string' && !marks.trim())
    || (typeof totalMarks === 'string' && !totalMarks.trim())
    || !Number.isFinite(parsedMarks) || !Number.isFinite(parsedTotal)
    || parsedTotal <= 0 || parsedMarks < 0 || parsedMarks > parsedTotal) {
    return res.status(400).json({ message: 'Provide a student, subject, term, assessment name, and valid marks' });
  }

  try {
    const student = await Student.findById(studentId).select('_id class');
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (!(await isModuleAssigned(req.user.id, subject, student.class))) {
      return res.status(403).json({ message: 'You are not assigned to teach this module for the student’s class.' });
    }

    const mark = await Mark.create({
      student: studentId,
      subject: subject.trim(),
      term: term.trim(),
      testName: testName.trim(),
      marks: parsedMarks,
      totalMarks: parsedTotal,
      enteredBy: req.user.id
    });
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
  const { receiverId, subject, body } = req.body;
  if (!mongoose.Types.ObjectId.isValid(receiverId)
    || typeof subject !== 'string' || !subject.trim()
    || typeof body !== 'string' || !body.trim()
    || subject.length > 120 || body.length > 5000) {
    return res.status(400).json({ message: 'A headmaster, subject, and message are required' });
  }

  try {
    const recipient = await User.findOne({ _id: receiverId, role: 'headmaster' }).select('_id');
    if (!recipient) return res.status(404).json({ message: 'Headmaster not found' });

    const message = await Message.create({
      sender: req.user.id,
      senderModel: 'User',
      receiver: recipient.id,
      receiverModel: 'User',
      subject: subject.trim(),
      body: body.trim()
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
