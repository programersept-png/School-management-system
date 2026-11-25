const mongoose = require('mongoose');

const AssessmentSchema = new mongoose.Schema({
  module: { type: String, required: true, trim: true, maxlength: 80 },
  className: { type: String, required: true, trim: true, maxlength: 50 },
  assessmentType: { type: String, required: true, trim: true, maxlength: 50 },
  term: { type: String, required: true, enum: ['Term 1', 'Term 2', 'Term 3'], trim: true },
  maximumMarks: { type: Number, required: true, min: 0.01 },
  assessmentNumber: { type: String, required: true, trim: true, maxlength: 50 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  assignedStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

module.exports = mongoose.model('Assessment', AssessmentSchema);
