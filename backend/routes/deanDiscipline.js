const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const Message = require('../models/Message');
const Student = require('../models/Student');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');

router.use(protect, authorize('dean_of_discipline'));

// @route POST /api/dean-discipline/incident
router.post('/incident', async (req, res) => {
  try {
    const { studentId, issue, severity, actionTaken } = req.body;
    if (!mongoose.isValidObjectId(studentId)
      || typeof issue !== 'string' || !issue.trim() || issue.trim().length > 200
      || !['Minor', 'Serious'].includes(severity)
      || (actionTaken !== undefined && (typeof actionTaken !== 'string' || actionTaken.trim().length > 300))) {
      return res.status(400).json({ message: 'Choose a student, describe the issue in 200 characters or fewer, select a valid severity, and keep the action within 300 characters.' });
    }
    const student = await Student.findById(studentId);
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const newIncident = await Incident.create({
      student: studentId, issue: issue.trim(), severity, actionTaken: actionTaken?.trim() || '', reportedBy: req.user.id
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
    const message = await Message.create({
      sender: req.user.id,
      senderModel: 'User',
      receiver: recipient._id,
      receiverModel: 'User',
      subject: subject.trim(),
      body: body.trim()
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
      { _id: req.params.id, receiver: req.user.id, receiverModel: 'User' },
      { isRead: true },
      { new: true }
    );
    if (!message) return res.status(404).json({ message: 'Message not found.' });
    res.json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route GET /api/dean-discipline/profile
router.get('/profile', async (req, res) => {
  try {
    const profile = await User.findById(req.user.id).select('name email role');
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
    res.json({ _id: profile._id, name: profile.name, email: profile.email, role: profile.role });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/dean-discipline/incidents/:id/action
router.patch('/incidents/:id/action', async (req, res) => {
  try {
    const { actionTaken } = req.body;
    if (!mongoose.isValidObjectId(req.params.id)
      || typeof actionTaken !== 'string' || !actionTaken.trim() || actionTaken.trim().length > 300) {
      return res.status(400).json({ message: 'Enter an action of 300 characters or fewer.' });
    }
    const incident = await Incident.findByIdAndUpdate(
      req.params.id,
      { actionTaken: actionTaken.trim() },
      { new: true }
    ).populate('student', 'name class studentId');
    if (!incident) return res.status(404).json({ message: 'Incident not found.' });
    res.json(incident);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;