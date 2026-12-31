const mongoose = require('mongoose');
const { MAX_PROFILE_DATA_URL_LENGTH, isValidImageValue } = require('../utils/imageValidation');

const StudentSchema = new mongoose.Schema({
  studentId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  class: { type: String, default: 'Unassigned' }, // e.g., "S1A"
  dateOfBirth: { type: Date, default: null },
  studentPhone: { type: String, trim: true, match: [/^(?:\d{10})?$/, 'Enter a phone number with exactly 10 digits.'] },
  gender: { type: String, enum: ['Female', 'Male', 'Other', ''], default: '' },
  address: { type: String, trim: true, maxlength: 500, default: '' },
  parentGuardianName: { type: String, trim: true, maxlength: 120, default: '' },
  parentGuardianPhone: { type: String, trim: true, maxlength: 10, match: [/^(?:\d{10})?$/, 'Enter a phone number with exactly 10 digits.'], default: '' },
  parentGuardianEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  academicYear: { type: String, trim: true, maxlength: 20, default: '' },
  province: { type: String, trim: true, maxlength: 120, default: '' },
  district: { type: String, trim: true, maxlength: 120, default: '' },
  sector: { type: String, trim: true, maxlength: 120, default: '' },
  cell: { type: String, trim: true, maxlength: 120, default: '' },
  village: { type: String, trim: true, maxlength: 120, default: '' },
  registrationSource: { type: String, enum: ['school', 'teacher_code'], default: 'school' },
  admissionNumber: { type: String, unique: true, sparse: true, default: undefined },
  admissionStatus: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Approved' },
  isActive: { type: Boolean, default: true },
  registeredAt: { type: Date, default: Date.now },
  stream: { type: String }, // e.g., "Mathematics"
  phone: { type: String },
  profilePic: {
    type: String,
    default: '',
    maxlength: MAX_PROFILE_DATA_URL_LENGTH,
    validate: {
      validator(value) {
        return isValidImageValue(value, { label: 'Profile picture' });
      },
      message: 'Profile picture must be a valid image URL or a PNG, JPEG, or WebP image up to 400 KB.'
    }
  },
  themePreference: { type: String, enum: ['light', 'dark', 'system'], default: 'light' },
  themePreferenceUpdatedAt: { type: Date, default: null },
  behaviorStatus: { type: String, default: 'Excellent' },
  position: { type: Number, default: 1 }
}, { timestamps: true });

StudentSchema.statics.createWithGeneratedStudentId = async function (details) {
  const prefix = `STU${new Date().getFullYear()}`;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const students = await this.find({ studentId: new RegExp(`^${prefix}\\d+$`) })
      .select('studentId')
      .lean();
    const highestSequence = students.reduce((highest, student) => {
      const sequence = Number(student.studentId.slice(prefix.length));
      return Number.isSafeInteger(sequence) ? Math.max(highest, sequence) : highest;
    }, 0);
    const studentId = `${prefix}${String(highestSequence + 1).padStart(3, '0')}`;

    try {
      return await this.create({ ...details, studentId });
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.studentId || attempt === 4) throw error;
    }
  }
};

module.exports = mongoose.model('Student', StudentSchema);
