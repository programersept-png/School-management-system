const mongoose = require('mongoose');

const TradeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  nameKey: { type: String, required: true, unique: true, select: false },
  department: { type: String, required: true, trim: true, maxlength: 120 },
  levels: [{ type: String, trim: true, maxlength: 50 }],
  classes: [{ type: String, trim: true, maxlength: 100 }],
  modules: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Module' }],
  competencyCategories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'CompetencyCategory' }],
  academicYears: [{ type: String, trim: true, match: [/^\d{4}-\d{4}$/, 'Academic year must use YYYY-YYYY.'] }],
  active: { type: Boolean, default: true }
}, { timestamps: true });

TradeSchema.index({ active: 1, name: 1 });

module.exports = mongoose.model('Trade', TradeSchema);
