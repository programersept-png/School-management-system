const mongoose = require('mongoose');

const ParentSmsDraftSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null, index: true },
  studentName: { type: String, required: true, trim: true, maxlength: 160 },
  studentId: { type: String, trim: true, maxlength: 80, default: '' },
  className: { type: String, trim: true, maxlength: 100, default: '' },
  parentGuardianName: { type: String, trim: true, maxlength: 120, default: '' },
  parentGuardianPhone: { type: String, trim: true, maxlength: 30, default: '' },
  category: { type: String, trim: true, maxlength: 80, required: true },
  language: { type: String, enum: ['en', 'rw', 'fr'], default: 'en' },
  message: { type: String, trim: true, maxlength: 1200, required: true },
  reportTerm: { type: String, enum: ['Term 1', 'Term 2', 'Term 3', 'Annual'], default: null },
  reportSharePath: { type: String, trim: true, maxlength: 160, default: '' },
  reportSummary: {
    obtainedMarks: { type: Number, default: null },
    maximumMarks: { type: Number, default: null },
    percentage: { type: Number, default: null },
    position: { type: Number, default: null },
    classSize: { type: Number, default: null },
    behaviourObtainedMarks: { type: Number, default: null },
    behaviourMaximumMarks: { type: Number, default: null }
  },
  deductionDetails: {
    points: { type: Number, default: null },
    context: { type: String, trim: true, maxlength: 250, default: '' },
    contextRw: { type: String, trim: true, maxlength: 250, default: '' },
    reason: { type: String, trim: true, maxlength: 500, default: '' }
  },
  sourceType: { type: String, enum: ['assessment-mark-deduction', 'conduct-mark-deduction', 'generated-report'], required: true },
  sourceKey: { type: String, required: true, unique: true, maxlength: 100 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

ParentSmsDraftSchema.index({ className: 1, createdAt: -1 });

module.exports = mongoose.model('ParentSmsDraft', ParentSmsDraftSchema);
