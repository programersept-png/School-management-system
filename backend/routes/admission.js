const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Student = require('../models/Student');
const Admission = require('../models/Admission');
const SchoolClass = require('../models/SchoolClass');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');
const {
  syncApprovedAdmission,
  syncApprovedAdmissionsForClasses
} = require('../utils/syncApprovedAdmissions');

const router = express.Router();
const statuses = ['Pending', 'Approved', 'Rejected'];
const documentNames = ['Birth certificate', 'Previous school report', 'Transfer certificate'];
router.post('/headmaster-records', protect, authorize('headmaster'), createAdmissionRecord);
router.get('/headmaster-classes', protect, authorize('headmaster'), async (req, res) => {
  try {
    const classes = await SchoolClass.find().select('name').sort({ name: 1 }).lean();
    res.json(classes.map(({ name }) => name));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});
router.use(protect, authorize('admission_officer'));

const normalize = (value) => typeof value === 'string' ? value.trim() : '';
const isValidPersonName = (value) => (
  typeof value === 'string'
  && value.trim().length >= 2
  && value.trim().length <= 120
  && /^\p{L}[\p{L}\p{M} .'-]*$/u.test(value.trim())
  && (value.trim().match(/\p{L}/gu) || []).length >= 2
);
const isValidPhone = (value) => {
  return typeof value === 'string' && /^\d{10}$/.test(value);
};
const isValidAcademicYear = (value) => {
  const match = /^(\d{4})(?:-(\d{4}))?$/.exec(normalize(value));
  if (!match) return false;
  const startYear = Number(match[1]);
  const endYear = match[2] ? Number(match[2]) : null;
  return startYear >= 1900 && startYear <= 2100 && (endYear === null || endYear === startYear + 1);
};
const isValidPastDate = (value) => {
  if (typeof value !== 'string' || !value.trim()) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date < new Date();
};

const normalizeDocuments = (documents) => {
  if (!Array.isArray(documents)) return null;
  const supplied = new Map(documents.map((document) => [document?.name, document?.verified === true]));
  return documentNames.map((name) => ({ name, verified: supplied.get(name) || false }));
};

async function createAdmissionRecord(req, res) {
  const body = req.body || {};
  const name = normalize(body.name);
  const address = normalize(body.address);
  const parentGuardianName = normalize(body.parentGuardianName);
  const parentGuardianPhone = normalize(body.parentGuardianPhone);
  const placeDetails = Object.fromEntries(['province', 'district', 'sector', 'cell', 'village'].map((field) => [field, normalize(body[field])]));
  const parentGuardianEmail = normalize(body.parentGuardianEmail).toLowerCase();
  const academicYear = normalize(body.academicYear);
  const dateOfBirth = new Date(body.dateOfBirth);
  const documents = normalizeDocuments(body.documents);
  const fields = {};
  if (!isValidPersonName(name)) fields.name = 'Enter a valid student name.';
  if (!isValidPastDate(body.dateOfBirth)) fields.dateOfBirth = 'Enter a valid date of birth that is not in the future.';
  if (!['Female', 'Male', 'Other'].includes(body.gender)) fields.gender = 'Select a valid gender.';
  if (!isValidAcademicYear(academicYear)) fields.academicYear = 'Use YYYY or a consecutive range such as 2026-2027.';
  if (!isValidPersonName(parentGuardianName)) fields.parentGuardianName = 'Enter a valid parent or guardian name.';
  if (!isValidPhone(parentGuardianPhone)) fields.parentGuardianPhone = 'Enter a phone number with exactly 10 digits.';
  Object.entries(placeDetails).forEach(([field, value]) => {
    if (!value) fields[field] = `Enter the ${field}.`;
    else if (value.length > 120) fields[field] = 'Use 120 characters or fewer.';
  });
  if (address.length < 3 || address.length > 500) fields.address = 'Enter a home address between 3 and 500 characters.';
  if (typeof body.academicRecords !== 'undefined' && (typeof body.academicRecords !== 'string' || body.academicRecords.length > 4000)) {
    fields.academicRecords = 'Use at most 4,000 characters for academic records or notes.';
  }
  if (Object.keys(fields).length) {
    return res.status(400).json({ message: 'Correct the highlighted student admission details.', fields });
  }
  if (!documents) return res.status(400).json({ message: 'Student document verification details are invalid.' });
  try {
    let assignedClass = normalize(body.class);
    if (assignedClass) {
      const matchingClass = await SchoolClass.findOne({ nameKey: assignedClass.toLowerCase() }).select('name');
      if (!matchingClass) return res.status(400).json({ message: 'Select a class from the school class list.' });
      assignedClass = matchingClass.name;
    }
    const admission = await Admission.createWithGeneratedAdmissionNumber({
      name,
      dateOfBirth,
      gender: body.gender,
      address,
      ...placeDetails,
      parentGuardianName,
      parentGuardianPhone,
      parentGuardianEmail,
      academicYear,
      class: assignedClass,
      academicRecords: normalize(body.academicRecords),
      documents
    });
    await recordActivity(req.user, {
      action: 'Admission application registered',
      details: `An admission record was created for ${admission.name} (${admission.admissionNumber}).`,
      targetId: admission.id
    });
    res.status(201).json(admission);
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.admissionNumber) {
      return res.status(409).json({ message: 'Unable to generate a unique admission number. Please try again.' });
    }
    res.status(500).json({ message: error.message });
  }
}

router.get('/classes', async (req, res) => {
  try {
    const classes = await SchoolClass.find().select('name').sort({ name: 1 }).lean();
    res.json(classes.map(({ name }) => name));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/profile', async (req, res) => {
  try {
    const profile = await User.findById(req.user.id).select('name email role profilePic themePreference').lean();
    if (!profile) return res.status(404).json({ message: 'Admission Officer account not found.' });
    res.json(profile);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/profile', async (req, res) => {
  try {
    const { name, currentPassword, newPassword } = req.body || {};
    const profile = await User.findById(req.user.id);
    if (!profile || profile.role !== 'admission_officer') {
      return res.status(404).json({ message: 'Admission Officer account not found.' });
    }

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
        return res.status(400).json({ message: 'Name must be between 1 and 120 characters.' });
      }
      profile.name = name.trim();
    }

    const changingPassword = currentPassword !== undefined || newPassword !== undefined;
    if (changingPassword) {
      if (typeof currentPassword !== 'string' || !currentPassword
        || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
        return res.status(400).json({
          message: 'Enter your current password and a new password of 8 to 72 characters.'
        });
      }
      if (!(await bcrypt.compare(currentPassword, profile.password))) {
        return res.status(400).json({ message: 'Current password is incorrect.' });
      }
      profile.password = await bcrypt.hash(newPassword, 10);
    }

    await profile.save();
    await recordActivity(req.user, {
      action: 'Admission Officer profile updated',
      details: 'The Admission Officer updated account profile settings.',
      targetId: profile.id
    });
    res.json({
      _id: profile._id,
      name: profile.name,
      email: profile.email,
      role: profile.role,
      profilePic: profile.profilePic,
      themePreference: profile.themePreference
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/records', async (req, res) => {
  try {
    const records = await Admission.find().sort({ createdAt: -1 }).lean();
    // Reconcile previously approved admissions too. Earlier versions updated
    // admission records without creating the Student documents used by
    // teacher class rosters and assessment mark entry.
    const approvedAdmissions = records.filter((record) => (
      record.admissionStatus === 'Approved' && record.class
    ));
    await Promise.all(approvedAdmissions.map((admission) => syncApprovedAdmission(admission)));
    res.json(records);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/students', async (req, res) => {
  try {
    const classes = await SchoolClass.find().distinct('name');
    await syncApprovedAdmissionsForClasses(classes);
    const students = await Student.find()
      .select('studentId name email class stream registeredAt')
      .sort({ class: 1, name: 1 })
      .lean();
    res.json(students);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/records', createAdmissionRecord);

router.patch('/records/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Admission record ID is invalid.' });
  }

  const updates = {};
  const body = req.body || {};
  for (const field of ['name', 'address', 'province', 'district', 'sector', 'cell', 'village', 'studentPhone', 'parentGuardianName', 'parentGuardianPhone', 'parentGuardianEmail', 'academicYear', 'academicRecords']) {
    if (body[field] !== undefined) updates[field] = normalize(body[field]);
  }
  if (body.dateOfBirth !== undefined) {
    if (!isValidPastDate(body.dateOfBirth)) {
      return res.status(400).json({ message: 'Enter a valid date of birth that is not in the future.', fields: { dateOfBirth: 'Enter a valid date of birth that is not in the future.' } });
    }
    updates.dateOfBirth = new Date(body.dateOfBirth);
  }
  if (body.gender !== undefined) {
    if (!['Female', 'Male', 'Other'].includes(body.gender)) return res.status(400).json({ message: 'Select a valid gender.' });
    updates.gender = body.gender;
  }
  if (body.documents !== undefined) {
    updates.documents = normalizeDocuments(body.documents);
    if (!updates.documents) return res.status(400).json({ message: 'Student document verification details are invalid.' });
  }
  if (body.class !== undefined) {
    if (typeof body.class !== 'string') return res.status(400).json({ message: 'Select a valid class.', fields: { class: 'Select a class from the school class list.' } });
    updates.class = normalize(body.class);
  }
  const fields = {};
  if (updates.name !== undefined && !isValidPersonName(updates.name)) fields.name = 'Enter a valid student name.';
  if (updates.address !== undefined && (updates.address.length < 3 || updates.address.length > 500)) fields.address = 'Enter a home address between 3 and 500 characters.';
  for (const field of ['province', 'district', 'sector', 'cell', 'village']) {
    if (updates[field] !== undefined && updates[field].length > 120) fields[field] = 'Use 120 characters or fewer.';
  }
  if (updates.parentGuardianName !== undefined && !isValidPersonName(updates.parentGuardianName)) fields.parentGuardianName = 'Enter a valid parent or guardian name.';
  if (updates.parentGuardianPhone !== undefined && !isValidPhone(updates.parentGuardianPhone)) fields.parentGuardianPhone = 'Enter a phone number with exactly 10 digits.';
  if (updates.studentPhone !== undefined && updates.studentPhone && !isValidPhone(updates.studentPhone)) fields.studentPhone = 'Enter a student phone number with exactly 10 digits or leave it blank.';
  if (updates.academicYear !== undefined && !isValidAcademicYear(updates.academicYear)) fields.academicYear = 'Use YYYY or a consecutive range such as 2026-2027.';
  if (updates.academicRecords !== undefined && updates.academicRecords.length > 4000) fields.academicRecords = 'Use at most 4,000 characters for academic records or notes.';
  if (Object.keys(fields).length) return res.status(400).json({ message: 'Correct the highlighted student admission details.', fields });
  if (body.admissionStatus !== undefined) {
    if (!statuses.includes(body.admissionStatus)) return res.status(400).json({ message: 'Select a valid admission status.' });
    updates.admissionStatus = body.admissionStatus;
  }
  if (!Object.keys(updates).length) return res.status(400).json({ message: 'No valid admission record updates were provided.' });

  try {
    const previousAdmission = await Admission.findById(req.params.id).lean();
    if (!previousAdmission) return res.status(404).json({ message: 'Admission record not found.' });
    if (updates.class) {
      const matchingClass = await SchoolClass.findOne({ nameKey: updates.class.toLowerCase() }).select('name');
      if (!matchingClass) return res.status(400).json({ message: 'Select a class from the school class list.' });
      updates.class = matchingClass.name;
    }
    const admission = await Admission.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!admission) return res.status(404).json({ message: 'Admission record not found.' });
    // Keep the teacher-facing Student roster in sync when an admission is
    // approved or its class assignment changes. Without this, the admission
    // record can show a class while no Student record exists in that class.
    if (admission.admissionStatus === 'Approved') {
      const syncedStudent = await syncApprovedAdmission(admission, previousAdmission);
      if (!syncedStudent) {
        return res.status(409).json({
          message: 'The admission was updated, but a student account could not be created because its generated email is already in use.'
        });
      }
    }
    if (updates.admissionStatus) {
      await recordActivity(req.user, {
        action: 'Admission status updated',
        details: `${admission.admissionNumber} was marked ${admission.admissionStatus.toLowerCase()}.`,
        targetId: admission.id
      });
    } else {
      await recordActivity(req.user, {
        action: 'Admission record updated',
        details: `${admission.name} (${admission.admissionNumber}) student details were updated.`,
        targetId: admission.id
      });
    }
    res.json(admission);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/records/:id/transfers', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Admission record ID is invalid.' });
  }
  const direction = req.body?.direction;
  const schoolName = normalize(req.body?.schoolName);
  const transferDate = new Date(req.body?.transferDate);
  const details = normalize(req.body?.details);
  if (!['Inbound', 'Outbound'].includes(direction) || !schoolName
    || Number.isNaN(transferDate.getTime()) || transferDate > new Date()) {
    return res.status(400).json({ message: 'Enter a valid transfer direction, school, and date.' });
  }

  try {
    const admission = await Admission.findById(req.params.id);
    if (!admission) return res.status(404).json({ message: 'Admission record not found.' });
    admission.transfers.push({ direction, schoolName, transferDate, details });
    await admission.save();
    await recordActivity(req.user, {
      action: 'Student transfer recorded',
      details: `${admission.name} (${admission.admissionNumber}) transfer ${direction.toLowerCase()} ${schoolName}.`,
      targetId: admission.id
    });
    res.status(201).json(admission);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
