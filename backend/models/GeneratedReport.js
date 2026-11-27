const mongoose = require('mongoose');

const REPORT_CATEGORIES = [
  'attendance',
  'periodic',
  'termly',
  'assessment',
  'nesa',
  'reb',
  'rtb',
  'annual'
];

const REPORT_TYPES = [
  'student-attendance-reports',
  'attendance-records',
  'attendance-overview',
  'periodic-reports',
  'student-periodic-report',
  'termly-reports',
  'student-termly-report',
  'assessment-performance-report',
  'detailed-assessment-report',
  'nesa-comprehensive-assessment-report',
  'detailed-nesa-report',
  'summarized-nesa-report',
  'reb-annual-reports',
  'reb-annual-report-card',
  'rtb-reports',
  'rtb-report-card',
  'annual-class-discipline-marks-report',
  'annual-class-proclamation'
];

const summaryEntrySchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true, maxlength: 120 },
  value: { type: mongoose.Schema.Types.Mixed, required: true }
}, { _id: false });

const GeneratedReportSchema = new mongoose.Schema({
  category: { type: String, enum: REPORT_CATEGORIES, required: true },
  reportType: { type: String, enum: REPORT_TYPES, required: true },
  reportTypeLabel: { type: String, required: true, trim: true, maxlength: 120 },
  format: { type: String, enum: ['PDF', 'Excel', 'SMS', 'JSON'], required: true },
  publishable: { type: String, enum: ['Yes', 'No'], required: true },
  targetType: { type: String, enum: ['Student', 'Class', 'School'], required: true },
  status: { type: String, enum: ['Pending', 'Processing', 'Successful', 'Failed'], required: true },
  requestedStatus: {
    type: String,
    enum: ['Pending', 'Processing', 'Successful', 'Failed'],
    required: true
  },
  reportingDate: {
    type: String,
    required: true,
    match: [/^\d{4}-\d{2}-\d{2}$/, 'Reporting date must use YYYY-MM-DD.']
  },
  academicYear: {
    type: String,
    required: true,
    match: [/^\d{4}-\d{4}$/, 'Academic year must use YYYY-YYYY.']
  },
  term: { type: String, enum: ['Term 1', 'Term 2', 'Term 3'], required: true },
  className: { type: String, trim: true, maxlength: 100, default: '' },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
  generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  generatedAt: { type: Date, default: Date.now },
  publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  publishedAt: { type: Date, default: null },
  summary: { type: [summaryEntrySchema], default: [] },
  payload: { type: mongoose.Schema.Types.Mixed, default: null },
  error: { type: String, trim: true, maxlength: 2000, default: '' },
  deliveryNote: { type: String, trim: true, maxlength: 500, default: '' }
}, { timestamps: true });

GeneratedReportSchema.index({ generatedAt: -1 });
GeneratedReportSchema.index({ publishedAt: -1 });
GeneratedReportSchema.index({ category: 1, reportType: 1, generatedAt: -1 });
GeneratedReportSchema.index({ student: 1, generatedAt: -1 });
GeneratedReportSchema.index({ status: 1, generatedAt: -1 });

module.exports = mongoose.model('GeneratedReport', GeneratedReportSchema);
