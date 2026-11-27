const mongoose = require('mongoose');

const RegistrationCodeSchema = new mongoose.Schema({
  className: { type: String, required: true, trim: true, maxlength: 50 },
  classNameKey: { type: String, required: true, unique: true, select: false },
  code: { type: String, required: true, maxlength: 20, select: false },
  codeHash: { type: String, required: true, unique: true, select: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

module.exports = mongoose.model('RegistrationCode', RegistrationCodeSchema);
