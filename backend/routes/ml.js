const express = require('express');
const mongoose = require('mongoose');
const Mark = require('../models/Mark');
const Message = require('../models/Message');
const SchoolClass = require('../models/SchoolClass');
const Student = require('../models/Student');
const { getVisibleStudentMarkFilter } = require('../utils/assessmentVisibility');
const { protect, authorize } = require('../middleware/authMiddleware');
const { analyzeMarks, classifyMessage } = require('../utils/mlService');

const MESSAGE_CATEGORIES = ['Academic', 'Examination', 'Meeting', 'Attendance', 'General'];

const router = express.Router();

router.use(protect, authorize('headmaster', 'dean_of_studies', 'teacher', 'student'));

router.get('/marks-analysis', async (req, res) => {
  const { studentId, class: className, subject } = req.query;
  const query = {};

  if (studentId) {
    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      return res.status(400).json({ message: 'Invalid student ID' });
    }
    if (req.user.role === 'student' && String(req.user.id) !== String(studentId)) {
      return res.status(403).json({ message: 'You can only analyze your own marks' });
    }
    query.student = studentId;
  }

  if (req.user.role === 'student') {
    query.student = req.user.id;
    Object.assign(query, await getVisibleStudentMarkFilter());
  }
  if (req.user.role === 'teacher') {
    query.enteredBy = req.user.id;
  }
  if (subject) query.subject = subject;

  try {
    if (className) {
      const classStudents = await Student.find({ class: className }).select('_id').lean();
      const classStudentIds = new Set(classStudents.map((student) => String(student._id)));
      if (query.student && !classStudentIds.has(String(query.student))) {
        return res.json({
          model_version: 'marks-linear-regression-v1',
          records_analyzed: 0,
          students: [],
          generatedAt: new Date(),
          truncated: false
        });
      }
      if (!query.student) {
        query.student = { $in: classStudents.map((student) => student._id) };
      }
    }

    const marks = await Mark.find(query)
      .populate('student', 'name studentId class')
      .select('student subject term marks totalMarks createdAt')
      .sort({ createdAt: -1, _id: -1 })
      .limit(5001)
      .lean();

    const truncated = marks.length > 5000;
    const records = marks.slice(0, 5000).reverse().flatMap((mark) => {
      const totalMarks = mark.totalMarks ?? 100;
      if (!mark.student || totalMarks <= 0) return [];
      const percentage = Math.round((mark.marks / totalMarks) * 1000) / 10;
      if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) return [];
      return [{
        student_id: mark.student.studentId || String(mark.student._id),
        student_name: mark.student.name,
        class_name: mark.student.class || '',
        subject: mark.subject,
        term: mark.term || '',
        percentage,
        assessed_at: mark.createdAt
      }];
    });

    const analysis = await analyzeMarks(records);
    let classes;
    if (['headmaster', 'dean_of_studies'].includes(req.user.role)) {
      const [schoolClasses, studentClasses] = await Promise.all([
        SchoolClass.find().select('name').lean(),
        Student.distinct('class')
      ]);
      const classesByName = new Map();
      [...schoolClasses.map((item) => item.name), ...studentClasses]
        .filter((name) => typeof name === 'string' && name.trim())
        .forEach((name) => {
          const normalizedName = name.trim();
          const key = normalizedName.toLowerCase();
          if (!classesByName.has(key)) classesByName.set(key, normalizedName);
        });
      classes = [...classesByName.values()].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
    } else {
      classes = [...new Set(records.map((record) => record.class_name).filter(Boolean))]
        .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
    }

    res.json({ ...analysis, classes, generatedAt: new Date(), truncated });
  } catch (error) {
    console.error('Unable to analyze student marks:', error.message);
    res.status(503).json({ message: 'Marks analysis is temporarily unavailable' });
  }
});

router.post('/classify-message', async (req, res) => {
  const { subject = '', body } = req.body || {};
  if (typeof body !== 'string' || !body.trim() || body.trim().length > 5000) {
    return res.status(400).json({ message: 'Enter a message to classify' });
  }

  try {
    const result = await classifyMessage(`${subject}\n${body}`.trim().slice(0, 5000));
    res.json(result);
  } catch (error) {
    res.status(503).json({ message: 'Message classification is temporarily unavailable' });
  }
});

router.patch('/messages/:id/category', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: 'Invalid message ID' });
  }
  const { category } = req.body || {};
  if (!MESSAGE_CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Choose a valid message category' });
  }

  try {
    const senderModel = req.user.role === 'student' ? 'Student' : 'User';
    const message = await Message.findOneAndUpdate(
      { _id: req.params.id, sender: req.user.id, senderModel },
      {
        category,
        categoryConfidence: 1,
        categorySource: 'manual',
        categoryReviewed: true
      },
      { new: true }
    );
    if (!message) return res.status(404).json({ message: 'Sent message not found' });
    res.json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
