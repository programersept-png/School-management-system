const mongoose = require('mongoose');
const { MAX_LOGO_DATA_URL_LENGTH, MAX_LOGO_IMAGE_BYTES, isValidImageValue } = require('../utils/imageValidation');

const DEFAULT_SETTINGS = {
  schoolName: 'Mubuga Technical Secondary School',
  address: '',
  phone: '',
  email: '',
  motto: '',
  logoUrl: '',
  headteacherName: '',
  classTeacherRemarks: '',
  excelFormat: {
    title: 'School Report',
    headerColor: '#1d4ed8',
    headerTextColor: '#ffffff',
    fontSize: 11,
    includeSchoolName: true,
    includeReportDetails: true
  },
  sector: 'ICT AND MULTIMEDIA',
  trade: 'SOFTWARE DEVELOPMENT',
  qualificationTitle: 'TVET CERTIFICATE IV IN SOFTWARE DEVELOPMENT',
  rqfLevel: 'Level 4',
  gradingScale: [
    { min: 80, max: 100, grade: 'A', remark: 'Excellent' },
    { min: 70, max: 79.9, grade: 'B', remark: 'Very good' },
    { min: 60, max: 69.9, grade: 'C', remark: 'Good' },
    { min: 50, max: 59.9, grade: 'D', remark: 'Pass' },
    { min: 0, max: 49.9, grade: 'F', remark: 'Fail' }
  ]
};

const SETTINGS_TEXT_LIMITS = {
  schoolName: 150,
  address: 300,
  phone: 40,
  email: 254,
  motto: 300,
  logoUrl: MAX_LOGO_DATA_URL_LENGTH,
  headteacherName: 120,
  classTeacherRemarks: 5000
};

const gradingEntrySchema = new mongoose.Schema({
  min: { type: Number, required: true, min: 0, max: 100 },
  max: { type: Number, required: true, min: 0, max: 100 },
  grade: { type: String, required: true, trim: true, maxlength: 20 },
  remark: { type: String, required: true, trim: true, maxlength: 200 }
}, { _id: false });

const excelFormatSchema = new mongoose.Schema({
  title: { type: String, default: DEFAULT_SETTINGS.excelFormat.title, trim: true, maxlength: 100 },
  headerColor: { type: String, default: DEFAULT_SETTINGS.excelFormat.headerColor, match: /^#[0-9a-fA-F]{6}$/ },
  headerTextColor: { type: String, default: DEFAULT_SETTINGS.excelFormat.headerTextColor, match: /^#[0-9a-fA-F]{6}$/ },
  fontSize: { type: Number, default: DEFAULT_SETTINGS.excelFormat.fontSize, min: 9, max: 16 },
  includeSchoolName: { type: Boolean, default: DEFAULT_SETTINGS.excelFormat.includeSchoolName },
  includeReportDetails: { type: Boolean, default: DEFAULT_SETTINGS.excelFormat.includeReportDetails }
}, { _id: false });

const ReportSettingsSchema = new mongoose.Schema({
  singletonKey: {
    type: String,
    default: 'school',
    enum: ['school'],
    unique: true,
    immutable: true
  },
  ...Object.fromEntries(Object.entries(SETTINGS_TEXT_LIMITS).map(([field, limit]) => [
    field,
    {
      type: String,
      default: DEFAULT_SETTINGS[field],
      trim: true,
      maxlength: limit,
      validate: {
        validator(value) {
          if (field === 'logoUrl') return isValidImageValue(value, { label: 'School logo', maxBytes: MAX_LOGO_IMAGE_BYTES });
          if (field === 'email' && value) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
          return true;
        },
        message: field === 'logoUrl'
          ? 'School logo must be blank, a valid HTTP(S) URL, or a PNG, JPEG, or WebP image up to 700 KB.'
          : field === 'email'
            ? 'Enter a valid email address or leave it blank.'
            : `${field} exceeds its allowed length.`
      }
    }
  ])),
  sector: { type: String, default: DEFAULT_SETTINGS.sector, trim: true, maxlength: 120 },
  trade: { type: String, default: DEFAULT_SETTINGS.trade, trim: true, maxlength: 120 },
  qualificationTitle: {
    type: String,
    default: DEFAULT_SETTINGS.qualificationTitle,
    trim: true,
    maxlength: 200
  },
  rqfLevel: { type: String, default: DEFAULT_SETTINGS.rqfLevel, trim: true, maxlength: 40 },
  gradingScale: {
    type: [gradingEntrySchema],
    default: DEFAULT_SETTINGS.gradingScale,
    validate: {
      validator(entries) {
        if (!Array.isArray(entries) || entries.length < 3 || entries.length > 10) return false;
        const sorted = [...entries].sort((left, right) => right.min - left.min);
        return sorted.every((entry, index) => (
          entry.min <= entry.max
          && (index === 0 || sorted[index - 1].min > entry.max)
        ));
      },
      message: 'Grading scale needs 3-10 non-overlapping ranges with min no greater than max.'
    }
  },
  excelFormat: { type: excelFormatSchema, default: () => ({}) }
}, { timestamps: true });

ReportSettingsSchema.statics.getSingleton = async function getSingleton() {
  let settings = await this.findOne({ singletonKey: 'school' });
  if (!settings) {
    try {
      settings = await this.create({ singletonKey: 'school' });
    } catch (error) {
      if (error.code === 11000) {
        settings = await this.findOne({ singletonKey: 'school' });
      } else if (error.name === 'ValidationError') {
        // A pre-existing partial/invalid singleton should not prevent the
        // reports workspace from loading. Return its current values over the
        // schema defaults; the headmaster can save valid settings in the UI.
        settings = await this.findOne({ singletonKey: 'school' }).setOptions({ defaults: true });
      } else {
        throw error;
      }
    }
  }
  if (!settings) throw new Error('Report settings could not be initialized.');
  return settings;
};

const ReportSettings = mongoose.model('ReportSettings', ReportSettingsSchema);
ReportSettings.DEFAULT_SETTINGS = DEFAULT_SETTINGS;

module.exports = ReportSettings;
