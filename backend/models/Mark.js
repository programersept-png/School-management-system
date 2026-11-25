const mongoose = require('mongoose');

const MarkSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  subject: { type: String, required: true },
  term: { type: String, required: true }, // e.g., "Term 1", "Term 2"
  testName: { type: String }, // e.g., "Test 1", "Quiz 1"
  marks: { type: Number, required: true },
  totalMarks: { type: Number, default: 100 },
  enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Teacher
  assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment' }
}, { timestamps: true });

module.exports = mongoose.model('Mark', MarkSchema);