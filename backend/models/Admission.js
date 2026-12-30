const mongoose = require('mongoose');

const AdmissionSchema = new mongoose.Schema({
  admissionNumber: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  dateOfBirth: { type: Date, required: true },
  gender: { type: String, enum: ['Female', 'Male', 'Other'], required: true },
  studentPhone: { type: String, trim: true, maxlength: 10, default: '' },
  address: { type: String, required: true, trim: true, maxlength: 500 },
  province: { type: String, trim: true, maxlength: 120, default: '' },
  district: { type: String, trim: true, maxlength: 120, default: '' },
  sector: { type: String, trim: true, maxlength: 120, default: '' },
  cell: { type: String, trim: true, maxlength: 120, default: '' },
  village: { type: String, trim: true, maxlength: 120, default: '' },
  parentGuardianName: { type: String, required: true, trim: true, maxlength: 120 },
  parentGuardianPhone: { type: String, required: true, trim: true, minlength: 10, maxlength: 10, match: [/^\d{10}$/, 'Enter a phone number with exactly 10 digits.'] },
  parentGuardianEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
  class: { type: String, trim: true, default: '' },
  academicYear: { type: String, required: true, trim: true, maxlength: 20 },
  admissionStatus: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
  academicRecords: { type: String, trim: true, maxlength: 4000, default: '' },
  documents: {
    type: [{
      name: { type: String, required: true, enum: ['Birth certificate', 'Previous school report', 'Transfer certificate'] },
      verified: { type: Boolean, default: false }
    }],
    default: () => [
      { name: 'Birth certificate', verified: false },
      { name: 'Previous school report', verified: false },
      { name: 'Transfer certificate', verified: false }
    ]
  },
  transfers: {
    type: [{
      direction: { type: String, enum: ['Inbound', 'Outbound'], required: true },
      schoolName: { type: String, required: true, trim: true, maxlength: 160 },
      transferDate: { type: Date, required: true },
      details: { type: String, trim: true, maxlength: 1000, default: '' },
      recordedAt: { type: Date, default: Date.now }
    }],
    default: []
  }
}, { timestamps: true });

AdmissionSchema.statics.createWithGeneratedAdmissionNumber = async function (details) {
  const prefix = `ADM${new Date().getFullYear()}`;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const admissions = await this.find({ admissionNumber: new RegExp(`^${prefix}\\d+$`) })
      .select('admissionNumber')
      .lean();
    const highestSequence = admissions.reduce((highest, admission) => {
      const sequence = Number(admission.admissionNumber.slice(prefix.length));
      return Number.isSafeInteger(sequence) ? Math.max(highest, sequence) : highest;
    }, 0);
    const admissionNumber = `${prefix}${String(highestSequence + 1).padStart(3, '0')}`;

    try {
      return await this.create({ ...details, admissionNumber });
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.admissionNumber || attempt === 4) throw error;
    }
  }
};

module.exports = mongoose.model('Admission', AdmissionSchema);
