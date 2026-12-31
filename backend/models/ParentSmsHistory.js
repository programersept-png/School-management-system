const mongoose = require('mongoose');

const ParentSmsHistorySchema = new mongoose.Schema({
  broadcastId: { type: String, required: true, trim: true, maxlength: 36 },
  recipientPhone: { type: String, required: true, trim: true, maxlength: 30 },
  parentGuardianName: { type: String, trim: true, maxlength: 120, default: '' },
  studentIds: [{ type: String, trim: true, maxlength: 80 }],
  studentNames: [{ type: String, trim: true, maxlength: 160 }],
  className: { type: String, trim: true, maxlength: 100, default: '' },
  category: { type: String, trim: true, maxlength: 120, default: 'Parent message' },
  language: { type: String, enum: ['en', 'rw', 'fr', 'custom'], default: 'custom' },
  message: { type: String, required: true, trim: true, maxlength: 1530 },
  reportTerm: { type: String, trim: true, maxlength: 40, default: '' },
  sourceType: { type: String, enum: ['broadcast', 'behaviour', 'generated-report'], default: 'broadcast' },
  deliveryStatus: { type: String, enum: ['queued'], default: 'queued' },
  gatewayStatus: { type: String, trim: true, maxlength: 40, default: '' },
  sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  sentAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

ParentSmsHistorySchema.index({ broadcastId: 1, recipientPhone: 1 }, { unique: true });
ParentSmsHistorySchema.index({ sentBy: 1, sentAt: -1 });

module.exports = mongoose.model('ParentSmsHistory', ParentSmsHistorySchema);
