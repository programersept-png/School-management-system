const mongoose = require('mongoose');

const SchoolClassSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  nameKey: { type: String, required: true, unique: true, select: false },
  classTeacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

module.exports = mongoose.model('SchoolClass', SchoolClassSchema);
