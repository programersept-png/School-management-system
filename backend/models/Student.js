const mongoose = require('mongoose');

const StudentSchema = new mongoose.Schema({
  studentId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  class: { type: String, required: true }, // e.g., "S1A"
  stream: { type: String }, // e.g., "Mathematics"
  phone: { type: String },
  profilePic: { type: String, default: '' },
  behaviorStatus: { type: String, default: 'Excellent' },
  position: { type: Number, default: 1 }
}, { timestamps: true });

module.exports = mongoose.model('Student', StudentSchema);