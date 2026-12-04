const mongoose = require('mongoose');

const LearnerReportApprovalSchema = new mongoose.Schema({
  className: { type: String, required: true, trim: true, maxlength: 100, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
  studentName: { type: String, trim: true, maxlength: 160, default: '' },
  term: { type: String, enum: ['Term 1', 'Term 2', 'Term 3', 'Annual'], required: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  requestedAt: { type: Date, default: Date.now },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending', index: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null }
}, { timestamps: true });

LearnerReportApprovalSchema.index({ className: 1, student: 1, term: 1, status: 1 });

module.exports = mongoose.model('LearnerReportApproval', LearnerReportApprovalSchema);
