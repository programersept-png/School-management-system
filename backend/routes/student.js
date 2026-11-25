const express = require('express');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const router = express.Router();
const Mark = require('../models/Mark');
const Attendance = require('../models/Attendance');
const Incident = require('../models/Incident');
const Message = require('../models/Message');
const Student = require('../models/Student');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('student'));

router.get('/my-marks', async (req, res) => {
  try {
    const marks = await Mark.find({ student: req.user.id });
    res.json(marks);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/my-attendance', async (req, res) => {
  try {
    const records = await Attendance.find({ student: req.user.id }).sort({ date: -1 });
    const presentDays = records.filter((record) => record.status === 'Present').length;
    const percentage = records.length ? Math.round((presentDays / records.length) * 100) : 0;
    res.json({ percentage: `${percentage}%`, records });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/dashboard', async (req, res) => {
  try {
    const [student, marks, attendance, incidents, messages, staff] = await Promise.all([
      Student.findById(req.user.id).select('-password').lean(),
      Mark.find({ student: req.user.id })
        .populate('enteredBy', 'name')
        .sort({ createdAt: -1 })
        .lean(),
      Attendance.find({ student: req.user.id }).sort({ date: -1 }).lean(),
      Incident.find({ student: req.user.id }).sort({ date: -1 }).lean(),
      Message.find({
        $or: [
          { sender: req.user.id, senderModel: 'Student' },
          { receiver: req.user.id, receiverModel: 'Student' }
        ]
      }).sort({ createdAt: -1 }).limit(100).lean(),
      User.find({ role: { $in: ['teacher', 'headmaster', 'dean_of_studies', 'dean_of_discipline'] } })
        .select('name email role')
        .sort({ name: 1 })
        .lean()
    ]);

    if (!student) return res.status(404).json({ message: 'Student account not found.' });

    const userIds = [...new Set(messages.flatMap((message) => [
      message.senderModel === 'User' ? String(message.sender) : null,
      message.receiverModel === 'User' ? String(message.receiver) : null
    ]).filter(Boolean))];
    const users = userIds.length
      ? await User.find({ _id: { $in: userIds } }).select('name').lean()
      : [];
    const names = new Map([
      ...users.map((user) => [String(user._id), user.name]),
      [String(student._id), student.name]
    ]);
    const normalizedMessages = messages.map((message) => ({
      ...message,
      senderName: names.get(String(message.sender)) || 'School staff',
      receiverName: names.get(String(message.receiver)) || student.name,
      direction: String(message.sender) === String(student._id) ? 'sent' : 'inbox'
    }));

    const validMarks = marks.map((mark) => ({
      ...mark,
      totalMarks: mark.totalMarks > 0 ? mark.totalMarks : 100,
      percentage: mark.totalMarks > 0
        ? Math.round((mark.marks / mark.totalMarks) * 1000) / 10
        : Math.round(mark.marks * 10) / 10
    }));
    const average = validMarks.length
      ? Math.round((validMarks.reduce((total, mark) => total + mark.percentage, 0) / validMarks.length) * 10) / 10
      : null;
    const attendanceCounts = attendance.reduce((counts, record) => {
      counts[record.status] = (counts[record.status] || 0) + 1;
      return counts;
    }, {});
    const totalAttendance = attendance.length;

    res.json({
      profile: student,
      marks: validMarks,
      average,
      attendance: {
        records: attendance,
        counts: attendanceCounts,
        total: totalAttendance,
        percentage: totalAttendance
          ? Math.round(((attendanceCounts.Present || 0) / totalAttendance) * 100)
          : null
      },
      incidents,
      messages: normalizedMessages,
      recipients: staff.map((person) => ({
        id: person._id,
        name: person.name,
        email: person.email,
        role: person.role
      }))
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/profile', async (req, res) => {
  try {
    const { name, phone, currentPassword, newPassword } = req.body;
    const student = await Student.findById(req.user.id);
    if (!student) return res.status(404).json({ message: 'Student account not found.' });

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: 'Name cannot be empty.' });
      }
      student.name = name.trim();
    }
    if (phone !== undefined) {
      if (typeof phone !== 'string') return res.status(400).json({ message: 'Phone must be text.' });
      student.phone = phone.trim();
    }
    if (currentPassword || newPassword) {
      if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({ message: 'Enter your current password and a new password of at least 8 characters.' });
      }
      if (!(await bcrypt.compare(currentPassword, student.password))) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
      student.password = await bcrypt.hash(newPassword, 10);
    }

    await student.save();
    res.json({
      _id: student._id,
      name: student.name,
      email: student.email,
      studentId: student.studentId,
      class: student.class,
      stream: student.stream,
      phone: student.phone
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/messages', async (req, res) => {
  const { receiverId, subject, body } = req.body;
  if (!mongoose.isValidObjectId(receiverId)
    || typeof subject !== 'string' || !subject.trim()
    || subject.trim().length > 120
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
      senderModel: 'Student',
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

router.patch('/messages/:id/read', async (req, res) => {
  try {
    const message = await Message.findOneAndUpdate(
      { _id: req.params.id, receiver: req.user.id, receiverModel: 'Student' },
      { isRead: true },
      { new: true }
    );
    if (!message) return res.status(404).json({ message: 'Message not found.' });
    res.json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
