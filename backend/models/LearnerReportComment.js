const mongoose = require('mongoose');

const COMMENT_LIMITS = {
  strengths: 600,
  improvements: 800,
  practicalWork: 600,
  conduct: 600,
  classTeacherRemarks: 1200
};

const LearnerReportCommentSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  className: { type: String, required: true, trim: true, maxlength: 100 },
  academicYear: { type: String, required: true, match: [/^\d{4}-\d{4}$/] },
  term: { type: String, required: true, enum: ['Term 1', 'Term 2', 'Term 3'] },
  strengths: { type: String, default: '', trim: true, maxlength: COMMENT_LIMITS.strengths },
  improvements: { type: String, default: '', trim: true, maxlength: COMMENT_LIMITS.improvements },
  practicalWork: { type: String, default: '', trim: true, maxlength: COMMENT_LIMITS.practicalWork },
  conduct: { type: String, default: '', trim: true, maxlength: COMMENT_LIMITS.conduct },
  classTeacherRemarks: { type: String, default: '', trim: true, maxlength: COMMENT_LIMITS.classTeacherRemarks },
  source: { type: String, enum: ['teacher-approved'], default: 'teacher-approved' },
  revision: { type: Number, default: 1, min: 1 },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  approvedAt: { type: Date, required: true, default: Date.now }
}, { timestamps: true });

LearnerReportCommentSchema.index(
  { student: 1, academicYear: 1, term: 1, approvedBy: 1 },
  { unique: true }
);

module.exports = mongoose.model('LearnerReportComment', LearnerReportCommentSchema);
module.exports.COMMENT_LIMITS = COMMENT_LIMITS;
