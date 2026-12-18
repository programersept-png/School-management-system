const mongoose = require('mongoose');
const ASSESSMENT_CATEGORIES = ['Formative Assessment', 'Integrated Assessment', 'Comprehensive Assessment', 'Re-assessment'];

const QuestionSchema = new mongoose.Schema({
  id: { type: String, required: true, trim: true, maxlength: 80 },
  type: {
    type: String,
    required: true,
    enum: ['multiple_choice', 'true_false', 'short_answer', 'essay', 'mathematics', 'programming', 'diagram', 'file']
  },
  prompt: { type: String, required: true, trim: true, maxlength: 5000 },
  marks: { type: Number, required: true, min: 0.01 },
  options: [{
    _id: false,
    id: { type: String, required: true, trim: true, maxlength: 80 },
    text: { type: String, required: true, trim: true, maxlength: 500 }
  }],
  correctAnswer: { type: String, default: '', maxlength: 5000 },
  rubric: { type: String, default: '', maxlength: 5000 },
  codeLanguage: { type: String, default: '', maxlength: 40 }
}, { _id: false });

const AssessmentSchema = new mongoose.Schema({
  module: { type: String, required: true, trim: true, maxlength: 80 },
  className: { type: String, required: true, trim: true, maxlength: 50 },
  assessmentType: {
    type: String,
    required: true,
    trim: true,
    maxlength: 50,
    validate: {
      validator(value) {
        return !this.isNew || ['CAT', 'COCA'].includes(value);
      },
      message: 'New assessments must use CAT or COCA.'
    }
  },
  assessmentCategory: { type: String, enum: ASSESSMENT_CATEGORIES, default: 'Formative Assessment', required: true },
  term: { type: String, required: true, enum: ['Term 1', 'Term 2', 'Term 3'], trim: true },
  maximumMarks: { type: Number, required: true, min: 0.01 },
  assessmentNumber: { type: String, required: true, trim: true, maxlength: 50 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  deliveryMode: { type: String, enum: ['marks', 'online'], default: 'marks' },
  title: { type: String, default: '', trim: true, maxlength: 120 },
  topic: { type: String, default: '', trim: true, maxlength: 120 },
  status: { type: String, enum: ['draft', 'open', 'closed', 'published'], default: 'draft' },
  questions: { type: [QuestionSchema], default: [] },
  questionsRevision: { type: Number, default: 1, min: 1 },
  durationMinutes: { type: Number, min: 1, max: 600 },
  openAt: { type: Date },
  deadlineAt: { type: Date },
  latePolicy: { type: String, enum: ['reject', 'allow'], default: 'reject' },
  resultsPublishedAt: { type: Date },
  publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  resultRevision: { type: Number, default: 0, min: 0 },
  reopenHistory: [{
    reason: { type: String, required: true, maxlength: 1000 },
    reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reopenedAt: { type: Date, default: Date.now },
    previousDeadlineAt: { type: Date },
    newDeadlineAt: { type: Date, required: true }
  }],
  assignedStudents: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  deletedAt: { type: Date, default: null },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

module.exports = mongoose.model('Assessment', AssessmentSchema);
module.exports.ASSESSMENT_CATEGORIES = ASSESSMENT_CATEGORIES;
