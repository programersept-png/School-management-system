const express = require('express');
const mongoose = require('mongoose');
const Admission = require('../models/Admission');
const SchoolClass = require('../models/SchoolClass');
const { protect, authorize } = require('../middleware/authMiddleware');
const recordActivity = require('../utils/recordActivity');

const router = express.Router();
const statuses = ['Pending', 'Approved', 'Rejected'];
const documentNames = ['Birth certificate', 'Previous school report', 'Transfer certificate'];
router.use(protect, authorize('admission_officer'));

const normalize = (value) => typeof value === 'string' ? value.trim() : '';
const normalizeDocuments = (documents) => {
  if (!Array.isArray(documents)) return null;
  const supplied = new Map(documents.map((document) => [document?.name, document?.verified === true]));
  return documentNames.map((name) => ({ name, verified: supplied.get(name) || false }));
};

router.get('/classes', async (req, res) => {
  try {
    const classes = await SchoolClass.find().select('name').sort({ name: 1 }).lean();
    res.json(classes.map(({ name }) => name));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/records', async (req, res) => {
  try {
    const records = await Admission.find().sort({ createdAt: -1 }).lean();
    res.json(records);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/records', async (req, res) => {
  const body = req.body || {};
  const name = normalize(body.name);
  const address = normalize(body.address);
  const parentGuardianName = normalize(body.parentGuardianName);
  const parentGuardianPhone = normalize(body.parentGuardianPhone);
  const parentGuardianEmail = normalize(body.parentGuardianEmail).toLowerCase();
  const academicYear = normalize(body.academicYear);
  const dateOfBirth = new Date(body.dateOfBirth);
  const documents = normalizeDocuments(body.documents);

  if (!name || !address || !parentGuardianName || !parentGuardianPhone || !academicYear
    || !body.dateOfBirth || Number.isNaN(dateOfBirth.getTime()) || dateOfBirth >= new Date()) {
    return res.status(400).json({ message: 'Enter the student, guardian, address, date of birth, and academic year details.' });
  }
  if (!['Female', 'Male', 'Other'].includes(body.gender)) {
    return res.status(400).json({ message: 'Select a valid gender.' });
  }
  if (!documents) return res.status(400).json({ message: 'Student document verification details are invalid.' });
  if (parentGuardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentGuardianEmail)) {
    return res.status(400).json({ message: 'Enter a valid parent or guardian email address.' });
  }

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
});

router.patch('/records/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Admission record ID is invalid.' });
  }

  const updates = {};
  const body = req.body || {};
  for (const field of ['name', 'address', 'parentGuardianName', 'parentGuardianPhone', 'parentGuardianEmail', 'academicYear', 'academicRecords']) {
    if (body[field] !== undefined) updates[field] = normalize(body[field]);
  }
  if (body.dateOfBirth !== undefined) {
    const dateOfBirth = new Date(body.dateOfBirth);
    if (Number.isNaN(dateOfBirth.getTime()) || dateOfBirth >= new Date()) {
      return res.status(400).json({ message: 'Enter a valid date of birth in the past.' });
    }
    updates.dateOfBirth = dateOfBirth;
  }
  if (body.gender !== undefined) {
    if (!['Female', 'Male', 'Other'].includes(body.gender)) return res.status(400).json({ message: 'Select a valid gender.' });
    updates.gender = body.gender;
  }
  if (body.documents !== undefined) {
    updates.documents = normalizeDocuments(body.documents);
    if (!updates.documents) return res.status(400).json({ message: 'Student document verification details are invalid.' });
  }
  if (body.class !== undefined) updates.class = normalize(body.class);
  if (updates.parentGuardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.parentGuardianEmail)) {
    return res.status(400).json({ message: 'Enter a valid parent or guardian email address.' });
  }
  if (body.admissionStatus !== undefined) {
    if (!statuses.includes(body.admissionStatus)) return res.status(400).json({ message: 'Select a valid admission status.' });
    updates.admissionStatus = body.admissionStatus;
  }
  if (!Object.keys(updates).length) return res.status(400).json({ message: 'No valid admission record updates were provided.' });

  try {
    if (updates.class) {
      const matchingClass = await SchoolClass.findOne({ nameKey: updates.class.toLowerCase() }).select('name');
      if (!matchingClass) return res.status(400).json({ message: 'Select a class from the school class list.' });
      updates.class = matchingClass.name;
    }
    const admission = await Admission.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!admission) return res.status(404).json({ message: 'Admission record not found.' });
    if (updates.admissionStatus) {
      await recordActivity(req.user, {
        action: 'Admission status updated',
        details: `${admission.admissionNumber} was marked ${admission.admissionStatus.toLowerCase()}.`,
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
