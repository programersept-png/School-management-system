const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Mark = require('../models/Mark');
const Student = require('../models/Student');
const User = require('../models/User');
const SchoolClass = require('../models/SchoolClass');
const Module = require('../models/Module');
const ModuleAssignment = require('../models/ModuleAssignment');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');

router.use(protect, authorize('dean_of_studies'));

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
    const [teachers, schoolClasses, studentClasses] = await Promise.all([
      User.find({ role: 'teacher' }).select('name email').sort({ name: 1 }).lean(),
      SchoolClass.find().select('name').sort({ name: 1 }).lean(),
      Student.distinct('class')
    ]);
    const classesByName = new Map();
    [...schoolClasses.map(({ name }) => name), ...studentClasses]
      .filter((name) => typeof name === 'string' && name.trim())
      .forEach((name) => classesByName.set(name.trim().toLowerCase(), name.trim()));
    res.json({
      teachers,
      classes: [...classesByName.values()].sort((left, right) => left.localeCompare(right))
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/dean-studies/modules/:id/assignments
router.post('/modules/:id/assignments', async (req, res) => {
  const { teacherId, className } = req.body;
  const normalizedClass = typeof className === 'string' ? className.trim() : '';
  if (!mongoose.Types.ObjectId.isValid(req.params.id)
    || !mongoose.Types.ObjectId.isValid(teacherId)
    || !normalizedClass || normalizedClass.length > 50) {
    return res.status(400).json({ message: 'Select a module, teacher, and valid class.' });
  }
  try {
    const [module, teacher, schoolClasses, studentClasses] = await Promise.all([
      Module.findById(req.params.id).select('name'),
      User.findOne({ _id: teacherId, role: 'teacher' }).select('name email'),
      SchoolClass.find().select('name').lean(),
      Student.distinct('class')
    ]);
    if (!module) return res.status(404).json({ message: 'Module not found.' });
    if (!teacher) return res.status(404).json({ message: 'Teacher not found.' });
    const validClasses = [...schoolClasses.map((item) => item.name), ...studentClasses];
    const canonicalClass = validClasses.find((name) => (
      typeof name === 'string' && name.trim().toLowerCase() === normalizedClass.toLowerCase()
    ))?.trim();
    if (!canonicalClass) {
      return res.status(400).json({ message: 'Choose a class registered with the school.' });
    }
    const assignment = await ModuleAssignment.create({
      module: module._id,
      teacher: teacher._id,
      className: canonicalClass
    });
    await recordActivity(req.user, {
      action: 'Module assigned to teacher',
      details: `${module.name} was assigned to ${teacher.name} for ${canonicalClass}.`,
      targetId: assignment.id
    });
    res.status(201).json({
      _id: assignment._id,
      module: module._id,
      teacher,
      className: assignment.className
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This module is already assigned to that teacher for this class.' });
    }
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
      SchoolClass.find().sort({ name: 1 }).lean(),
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
        studentCount: studentCounts[schoolClass.name.toLowerCase()] || 0
      });
    });
    [...new Set(students.map((student) => student.class).filter(Boolean))]
      .forEach((className) => {
        const key = className.toLowerCase();
        if (!classesByName.has(key)) {
          classesByName.set(key, {
            _id: null,
            name: className,
            studentCount: studentCounts[key] || 0
          });
        }
      });

    res.json([...classesByName.values()].sort((left, right) => left.name.localeCompare(right.name)));
  } catch (error) {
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

// @route GET /api/dean-studies/performance-overview
router.get('/performance-overview', async (req, res) => {
  try {
    // Aggregation to get average marks by term
    const performance = await Mark.aggregate([
      { $group: { _id: { term: '$term', subject: '$subject' }, average: { $avg: '$marks' } } }
    ]);
    res.json(performance);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-studies/at-risk-students
router.get('/at-risk-students', async (req, res) => {
  try {
    // Find students with average marks below 50
    const atRisk = await Mark.aggregate([
      { $group: { _id: '$student', average: { $avg: '$marks' } } },
      { $match: { average: { $lt: 50 } } },
      { $lookup: { from: 'students', localField: '_id', foreignField: '_id', as: 'studentInfo' } }
    ]);
    res.json(atRisk);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;