const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, required: true }, // Can be User or Student
  senderModel: { type: String, enum: ['User', 'Student'], required: true },
  receiver: { type: mongoose.Schema.Types.ObjectId, required: true }, 
  receiverModel: { type: String, enum: ['User', 'Student'], required: true },
  subject: { type: String, required: true },
  body: { type: String, required: true },
  category: {
    type: String,
    enum: ['Academic', 'Examination', 'Meeting', 'Attendance', 'General'],
    default: 'General'
  },
  categoryConfidence: { type: Number, min: 0, max: 1, default: 0 },
  categorySource: { type: String, enum: ['ml', 'manual', 'fallback'], default: 'fallback' },
  categoryReviewed: { type: Boolean, default: false },
  isRead: { type: Boolean, default: false },
  eventKey: { type: String, trim: true, maxlength: 180 }
}, { timestamps: true });

MessageSchema.index({ eventKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Message', MessageSchema);