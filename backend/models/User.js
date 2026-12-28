const mongoose = require('mongoose');
const { MAX_PROFILE_DATA_URL_LENGTH, isValidImageValue } = require('../utils/imageValidation');

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { 
    type: String, 
    enum: ['teacher', 'dean_of_studies', 'headmaster', 'dean_of_discipline', 'admission_officer', 'super_admin'],
    required: true 
  },
  approvalStatus: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Approved' },
  isActive: { type: Boolean, default: true },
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
  themePreferenceUpdatedAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('User', UserSchema);
