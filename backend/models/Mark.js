const mongoose = require('mongoose');

const MarkSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  subject: { type: String, required: true },
  term: { type: String, required: true }, // e.g., "Term 1", "Term 2"
  testName: { type: String }, // e.g., "Test 1", "Quiz 1"
  marks: { type: Number, required: true },
  totalMarks: { type: Number, default: 100 },
  enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Teacher
  assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment' },
  originalMarks: { type: Number, min: 0 },
  disciplineDeductions: [{
    points: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, maxlength: 500 },
    deductedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deductedAt: { type: Date, default: Date.now },
    source: { type: String, enum: ['manual', 'attendance'], default: 'manual' },
    attendance: { type: mongoose.Schema.Types.ObjectId, ref: 'Attendance' },
    attendanceDate: { type: Date },
    attendanceStatus: { type: String, enum: ['Late', 'Absent'] },
    idempotencyKey: { type: String, maxlength: 160 },
    reversedAt: { type: Date },
    reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reversalReason: { type: String, maxlength: 500, default: '' }
  }],
  markAdjustments: [{
    delta: { type: Number, required: true },
    previousObtained: { type: Number, required: true, min: 0 },
    adjustedObtained: { type: Number, required: true, min: 0 },
    previousFinalMarks: { type: Number, required: true, min: 0 },
    finalMarks: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    adjustedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    adjustedAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

MarkSchema.index(
  { 'disciplineDeductions.idempotencyKey': 1 },
  { unique: true, sparse: true }
);

module.exports = mongoose.model('Mark', MarkSchema);