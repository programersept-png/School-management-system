const mongoose = require('mongoose');

const StudentAcademicPositionSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  className: { type: String, required: true, trim: true, maxlength: 100 },
  academicYear: {
    type: String,
    required: true,
    match: [/^\d{4}-\d{4}$/, 'Academic year must use YYYY-YYYY.']
  },
  term: { type: String, enum: ['Term 1', 'Term 2', 'Term 3', 'Annual'], required: true },
  average: { type: Number, min: 0, max: 100, default: null },
  position: { type: Number, min: 1, default: null },
  eligible: { type: Boolean, default: false },
  classSize: { type: Number, min: 0, default: 0 },
  rankingDate: { type: Date, required: true }
}, { timestamps: true });

StudentAcademicPositionSchema.index(
  { student: 1, className: 1, academicYear: 1, term: 1 },
  { unique: true }
);
StudentAcademicPositionSchema.index({ className: 1, academicYear: 1, term: 1, position: 1 });

module.exports = mongoose.model('StudentAcademicPosition', StudentAcademicPositionSchema);
