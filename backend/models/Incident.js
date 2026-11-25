const mongoose = require('mongoose');

const IncidentSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  issue: { type: String, required: true }, // e.g., "Disrespect", "Late to class"
  severity: { type: String, enum: ['Minor', 'Serious'], required: true },
  date: { type: Date, default: Date.now },
  actionTaken: { type: String }, // e.g., "Warning", "Detention"
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('Incident', IncidentSchema);