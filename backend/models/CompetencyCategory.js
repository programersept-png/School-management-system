const mongoose = require('mongoose');

const CompetencyCategorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  nameKey: { type: String, required: true, unique: true, select: false },
  sectors: [{ type: String, trim: true, maxlength: 120 }],
  active: { type: Boolean, default: true }
}, { timestamps: true });

CompetencyCategorySchema.index({ active: 1, name: 1 });

module.exports = mongoose.model('CompetencyCategory', CompetencyCategorySchema);
