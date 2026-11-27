const mongoose = require('mongoose');

const INCIDENT_CATEGORIES = [
  'Bullying', 'Disrespect', 'Fighting', 'Lateness', 'Truancy',
  'Uniform', 'Theft', 'Property damage', 'Other'
];
const CASE_STATUSES = ['Reported', 'Under Review', 'Resolved'];
const WARNING_LEVELS = ['None', 'Verbal', 'Written', 'Final'];

const IncidentSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  issue: { type: String, required: true }, // e.g., "Disrespect", "Late to class"
  category: { type: String, enum: INCIDENT_CATEGORIES, default: 'Other' },
  severity: { type: String, enum: ['Minor', 'Serious'], required: true },
  caseStatus: { type: String, enum: CASE_STATUSES, default: 'Reported' },
  warningLevel: { type: String, enum: WARNING_LEVELS, default: 'None' },
  investigationNotes: { type: String, default: '', maxlength: 2000 },
  date: { type: Date, default: Date.now },
  actionTaken: { type: String }, // e.g., "Warning", "Detention"
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

IncidentSchema.statics.CATEGORIES = INCIDENT_CATEGORIES;
IncidentSchema.statics.CASE_STATUSES = CASE_STATUSES;
IncidentSchema.statics.WARNING_LEVELS = WARNING_LEVELS;

module.exports = mongoose.model('Incident', IncidentSchema);
