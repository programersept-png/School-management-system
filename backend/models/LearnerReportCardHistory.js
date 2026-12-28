const mongoose = require('mongoose');

const LearnerReportCardHistorySchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null, index: true },
  studentName: { type: String, required: true, trim: true, maxlength: 160 },
  studentId: { type: String, trim: true, maxlength: 80, default: '' },
  className: { type: String, required: true, trim: true, maxlength: 100, index: true },
  term: { type: String, enum: ['Term 1', 'Term 2', 'Term 3', 'Annual'], required: true },
  generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  generatedAt: { type: Date, default: Date.now, index: true },
  shareTokens: {
    type: [{
      tokenHash: { type: String, required: true },
      expiresAt: { type: Date, required: true }
    }],
    default: [],
    select: false
  },
  columns: { type: [mongoose.Schema.Types.Mixed], default: [] },
  payload: { type: mongoose.Schema.Types.Mixed, required: true }
}, { timestamps: true });

LearnerReportCardHistorySchema.index({ generatedAt: -1, className: 1, term: 1 });
LearnerReportCardHistorySchema.index({ 'shareTokens.tokenHash': 1 }, { sparse: true });

module.exports = mongoose.model('LearnerReportCardHistory', LearnerReportCardHistorySchema);
