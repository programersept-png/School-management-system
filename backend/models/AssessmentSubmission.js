const mongoose = require('mongoose');

const AnswerSchema = new mongoose.Schema({
  questionId: { type: String, required: true, trim: true, maxlength: 80 },
  text: { type: String, default: '', maxlength: 50000 },
  selectedOption: { type: String, default: '', maxlength: 5000 },
  attachment: {
    originalName: { type: String, default: '', maxlength: 255 },
    storedName: { type: String, default: '', maxlength: 128 },
    mimeType: { type: String, default: '', maxlength: 120 },
    size: { type: Number, min: 0 }
  },
  updatedAt: { type: Date, default: Date.now }
}, { _id: false });

const AssessmentSubmissionSchema = new mongoose.Schema({
  assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
  status: { type: String, enum: ['draft', 'submitted'], default: 'draft' },
  version: { type: Number, default: 0, min: 0 },
  answers: { type: [AnswerSchema], default: [] },
  startedAt: { type: Date, default: Date.now },
  lastAutosavedAt: { type: Date },
  submittedAt: { type: Date },
  isLate: { type: Boolean, default: false },
  attempts: [{
    attemptNumber: { type: Number, required: true, min: 1 },
    assessmentRevision: { type: Number, required: true, min: 1 },
    answers: { type: [AnswerSchema], default: [] },
    submittedAt: { type: Date, required: true },
    isLate: { type: Boolean, default: false }
  }],
  review: {
    status: { type: String, enum: ['pending', 'reviewed'], default: 'pending' },
    score: { type: Number, min: 0 },
    feedback: { type: String, default: '', maxlength: 10000 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    decision: { type: String, enum: ['accepted', 'adjusted', 'manual'], default: 'manual' }
  },
  aiSuggestion: {
    status: { type: String, enum: ['idle', 'processing', 'ready', 'error'], default: 'idle' },
    score: { type: Number, min: 0 },
    feedback: { type: String, default: '', maxlength: 10000 },
    criteria: [{
      questionId: { type: String, required: true },
      score: { type: Number, min: 0 },
      maximumMarks: { type: Number, required: true, min: 0 },
      feedback: { type: String, default: '', maxlength: 3000 }
    }],
    source: { type: String, default: '', maxlength: 80 },
    model: { type: String, default: '', maxlength: 120 },
    generatedAt: { type: Date },
    error: { type: String, default: '', maxlength: 500 }
  }
}, { timestamps: true });

AssessmentSubmissionSchema.index({ assessment: 1, student: 1 }, { unique: true });

module.exports = mongoose.model('AssessmentSubmission', AssessmentSubmissionSchema);
