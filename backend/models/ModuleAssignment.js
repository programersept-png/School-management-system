const mongoose = require('mongoose');

const COMPETENCY_SECTIONS = [
  'Elective Competencies',
  'Complementary Competencies',
  'Specific Competencies',
  'General Competencies'
];

const ModuleAssignmentSchema = new mongoose.Schema({
  module: { type: mongoose.Schema.Types.ObjectId, ref: 'Module', required: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  className: { type: String, required: true, trim: true, maxlength: 50 },
  competencySection: { type: String, enum: COMPETENCY_SECTIONS, default: 'Specific Competencies' }
}, { timestamps: true });

ModuleAssignmentSchema.index({ module: 1, teacher: 1, className: 1 }, { unique: true });

module.exports = mongoose.model('ModuleAssignment', ModuleAssignmentSchema);
