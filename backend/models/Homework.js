const mongoose = require('mongoose');
const { MAX_ATTACHMENT_SIZE } = require('../utils/homework');

const AttachmentSchema = new mongoose.Schema({
  originalName: { type: String, required: true, trim: true, maxlength: 255 },
  storedName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 128,
    validate: {
      validator(value) {
        return typeof value === 'string'
          && value.length > 0
          && value !== '.'
          && value !== '..'
          && !/[\\/\u0000-\u001f\u007f]/.test(value);
      },
      message: 'Stored attachment name must be a safe filename.'
    }
  },
  mimeType: { type: String, required: true, trim: true, maxlength: 100 },
  size: { type: Number, required: true, min: 1, max: MAX_ATTACHMENT_SIZE }
}, { _id: false });

const HomeworkSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
  module: { type: mongoose.Schema.Types.ObjectId, ref: 'Module', required: true },
  className: { type: String, required: true, trim: true, minlength: 1, maxlength: 50 },
  targetType: { type: String, enum: ['class', 'student'], required: true },
  targetStudent: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    default: null,
    validate: [
      {
        validator(value) {
          return this.targetType !== 'student' || Boolean(value);
        },
        message: 'Select a student for an individual assignment.'
      },
      {
        validator(value) {
          return this.targetType !== 'class' || !value;
        },
        message: 'A whole-class assignment cannot target one student.'
      }
    ]
  },
  assignedStudents: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }],
    default: []
  },
  instructions: {
    type: String,
    trim: true,
    default: '',
    maxlength: 5000,
    validate: {
      validator(value) {
        return typeof value === 'string'
          && (value.trim().length > 0 || Boolean(this.attachment));
      },
      message: 'Provide instructions or attach a file.'
    }
  },
  attachment: { type: AttachmentSchema },
  grading: {
    enabled: { type: Boolean, default: false },
    assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', default: null }
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

HomeworkSchema.path('grading.enabled').validate(function validateGrading() {
  const grading = this.get('grading') || {};
  if (grading.enabled) return Boolean(grading.assessment);
  return !grading.assessment;
}, 'Select an assessment for AI grading, or disable grading.');

HomeworkSchema.index({ createdBy: 1, createdAt: -1 });
HomeworkSchema.index({ assignedStudents: 1, createdAt: -1 });

module.exports = mongoose.model('Homework', HomeworkSchema);
