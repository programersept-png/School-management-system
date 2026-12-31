const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');

const loadAttendanceSessionHistory = async ({ userId, role, limit = 200 }) => {
  const match = {};
  if (userId) match.markedBy = new mongoose.Types.ObjectId(userId);
  if (role) match.markedByRole = role;
  return Attendance.aggregate([
    { $match: match },
    { $lookup: { from: 'students', localField: 'student', foreignField: '_id', as: 'student' } },
    { $unwind: '$student' },
    { $group: {
      _id: { date: '$date', className: '$student.class', subject: { $ifNull: ['$subject', ''] } },
      total: { $sum: 1 },
      present: { $sum: { $cond: [{ $eq: ['$status', 'Present'] }, 1, 0] } },
      absent: { $sum: { $cond: [{ $eq: ['$status', 'Absent'] }, 1, 0] } },
      late: { $sum: { $cond: [{ $eq: ['$status', 'Late'] }, 1, 0] } }
    } },
    { $sort: { '_id.date': -1, '_id.className': 1, '_id.subject': 1 } },
    { $limit: limit },
    { $project: { _id: 0, date: '$_id.date', className: '$_id.className', subject: '$_id.subject', total: 1, present: 1, absent: 1, late: 1 } }
  ]);
};

module.exports = loadAttendanceSessionHistory;
