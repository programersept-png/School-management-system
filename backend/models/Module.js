const mongoose = require('mongoose');

const ModuleSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  nameKey: { type: String, required: true, unique: true, select: false },
  code: { type: String, required: true, trim: true, maxlength: 20 },
  codeKey: { type: String, required: true, unique: true, select: false },
  description: { type: String, trim: true, maxlength: 500, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('Module', ModuleSchema);
