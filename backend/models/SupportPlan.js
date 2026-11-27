const mongoose = require('mongoose');

const SupportPlanSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  plan: { type: String, required: true, trim: true, maxlength: 4000 },
  priority: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Medium' },
  status: { type: String, enum: ['Open', 'In progress', 'Completed'], default: 'Open' },
  dueDate: { type: Date, required: true },
  resolvedAt: { type: Date, default: null }
}, { timestamps: true });

SupportPlanSchema.index({ student: 1, status: 1, createdAt: -1 });
SupportPlanSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });

module.exports = mongoose.model('SupportPlan', SupportPlanSchema);
