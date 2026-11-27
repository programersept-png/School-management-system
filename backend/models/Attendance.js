const mongoose = require('mongoose');

const AttendanceSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  date: { type: Date, required: true },
  status: { type: String, enum: ['Present', 'Absent', 'Late'], required: true },
  remarks: { type: String },
  markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  markedByRole: {
    type: String,
    enum: ['teacher', 'dean_of_studies', 'dean_of_discipline']
  },
  source: {
    type: String,
    enum: ['teacher', 'student_qr', 'dean_of_studies', 'dean_of_discipline']
  }
}, { timestamps: true });

AttendanceSchema.index({ student: 1, markedBy: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', AttendanceSchema);