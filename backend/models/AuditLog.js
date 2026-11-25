const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  actorName: { type: String, required: true },
  actorRole: { type: String, required: true },
  action: { type: String, required: true },
  details: { type: String, default: '' },
  targetId: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('AuditLog', AuditLogSchema);
