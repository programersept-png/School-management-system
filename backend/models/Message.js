const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, required: true }, // Can be User or Student
  senderModel: { type: String, enum: ['User', 'Student'], required: true },
  receiver: { type: mongoose.Schema.Types.ObjectId, required: true }, 
  receiverModel: { type: String, enum: ['User', 'Student'], required: true },
  subject: { type: String, required: true },
  body: { type: String, required: true },
  isRead: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('Message', MessageSchema);