const mongoose = require('mongoose');

const ModuleAssignmentSchema = new mongoose.Schema({
  module: { type: mongoose.Schema.Types.ObjectId, ref: 'Module', required: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  className: { type: String, required: true, trim: true, maxlength: 50 },
  competencySection: { type: String, required: true, trim: true, maxlength: 100, default: 'Specific Competencies' },
  weight: { type: Number, required: true, min: 0.1, max: 10000, default: 10 }
}, { timestamps: true });

ModuleAssignmentSchema.index({ module: 1, teacher: 1, className: 1 }, { unique: true });

module.exports = mongoose.model('ModuleAssignment', ModuleAssignmentSchema);
