const mongoose = require('mongoose');

const GradeSchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ['pending', 'processing', 'ready', 'failed', 'approved', 'rejected'],
    default: 'pending'
  },
  answerHash: { type: String, trim: true },
  suggestedMarks: { type: Number, min: 0, default: null },
  maximumMarks: { type: Number, min: 0.01, default: null },
  feedback: { type: String, default: '', maxlength: 2000 },
  confidence: { type: Number, min: 0, max: 1, default: null },
  modelVersion: { type: String, default: '', maxlength: 100 },
  generatedAt: { type: Date, default: null },
  provisionalNotifiedAt: { type: Date, default: null },
  studentReviewedAt: { type: Date, default: null },
  reviewedAt: { type: Date, default: null },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvedMarks: { type: Number, min: 0, default: null },
  approvedFeedback: { type: String, default: '', maxlength: 2000 },
  officialMark: { type: mongoose.Schema.Types.ObjectId, ref: 'Mark', default: null },
  finalNotifiedAt: { type: Date, default: null },
  error: { type: String, default: '', maxlength: 500 }
}, { _id: false });

const HomeworkSubmissionSchema = new mongoose.Schema({
  homework: { type: mongoose.Schema.Types.ObjectId, ref: 'Homework', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  answer: { type: String, required: true, trim: true, minlength: 1, maxlength: 5000 },
  answerHash: { type: String, trim: true },
  grade: { type: GradeSchema, default: () => ({}) }
}, { timestamps: true });

HomeworkSubmissionSchema.index({ homework: 1, student: 1 }, { unique: true });

module.exports = mongoose.model('HomeworkSubmission', HomeworkSubmissionSchema);
