const mongoose = require('mongoose');

const conductAdjustmentSchema = new mongoose.Schema({
  delta: { type: Number, required: true },
  previousMarks: { type: Number, required: true, min: 0 },
  finalMarks: { type: Number, required: true, min: 0 },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  adjustedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  adjustedAt: { type: Date, default: Date.now },
  editedAt: { type: Date, default: null },
  editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  sourceMarkDeductionId: { type: mongoose.Schema.Types.ObjectId, default: null },
  sourceAssessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', default: null },
  sourceAssessmentName: { type: String, trim: true, maxlength: 130, default: '' },
  reversedAt: { type: Date, default: null },
  reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reversesAdjustmentId: { type: mongoose.Schema.Types.ObjectId, default: null }
});

const ConductMarkSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  className: { type: String, required: true, trim: true, maxlength: 50 },
  term: { type: String, required: true, enum: ['Term 1', 'Term 2', 'Term 3'], trim: true },
  academicYear: { type: String, required: true, match: [/^\d{4}-\d{4}$/] },
  originalMarks: { type: Number, required: true, min: 0 },
  maximumMarks: { type: Number, required: true, min: 0.01 },
  marks: { type: Number, required: true, min: 0 },
  conductRemark: { type: String, default: '', trim: true, maxlength: 1000 },
  teacherRemarks: { type: String, default: '', trim: true, maxlength: 2000 },
  initialReason: { type: String, required: true, trim: true, maxlength: 500 },
  adjustments: [conductAdjustmentSchema],
  enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

ConductMarkSchema.index({ student: 1, term: 1, academicYear: 1 }, { unique: true });
ConductMarkSchema.pre('validate', function validateConductBounds() {
  if (this.marks < 0 || this.marks > this.maximumMarks || this.originalMarks > this.maximumMarks) {
    throw new Error('Conduct marks must remain between zero and the maximum marks.');
  }
});

module.exports = mongoose.model('ConductMark', ConductMarkSchema);
