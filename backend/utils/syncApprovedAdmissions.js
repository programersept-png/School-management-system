const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const Admission = require('../models/Admission');
const Student = require('../models/Student');
const User = require('../models/User');

const applyAdmissionDetails = (student, admission) => {
  student.name = admission.name;
  student.class = admission.class || 'Unassigned';
  student.admissionNumber = admission.admissionNumber;
  student.admissionStatus = 'Approved';
  student.dateOfBirth = admission.dateOfBirth || null;
  student.studentPhone = admission.studentPhone || '';
  student.gender = admission.gender || '';
  student.address = admission.address || '';
  student.parentGuardianName = admission.parentGuardianName || '';
  student.parentGuardianPhone = admission.parentGuardianPhone || '';
  student.parentGuardianEmail = admission.parentGuardianEmail || '';
  student.academicYear = admission.academicYear || '';
  for (const field of ['province', 'district', 'sector', 'cell', 'village']) {
    student[field] = admission[field] || '';
  }
  student.phone = admission.parentGuardianPhone || '';
  return student;
};

const syncApprovedAdmission = async (admission, previousAdmission = null) => {
  const parentGuardianEmail = String(admission.parentGuardianEmail || '').trim().toLowerCase();
  const hasUsableParentEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentGuardianEmail);
  const escapedName = String(admission.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const clauses = [];
  if (admission.admissionNumber) clauses.push({ admissionNumber: admission.admissionNumber });
  if (escapedName) clauses.push({ name: new RegExp(`^${escapedName}$`, 'i') });
  if (hasUsableParentEmail) clauses.push({ email: parentGuardianEmail });
  const previousName = String(previousAdmission?.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (previousName && previousName.toLowerCase() !== String(admission.name || '').trim().toLowerCase()) {
    clauses.push({ name: new RegExp(`^${previousName}$`, 'i') });
  }
  const previousParentEmail = String(previousAdmission?.parentGuardianEmail || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(previousParentEmail) && previousParentEmail !== parentGuardianEmail) {
    clauses.push({ email: previousParentEmail });
  }

  let student = admission.admissionNumber
    ? await Student.findOne({ admissionNumber: admission.admissionNumber })
    : null;
  if (!student && clauses.length) student = await Student.findOne({ $or: clauses });
  if (student) {
    applyAdmissionDetails(student, admission);
    await student.save();
    return student;
  }

  let email = hasUsableParentEmail ? parentGuardianEmail : '';
  if (!email || await Student.exists({ email }) || await User.exists({ email })) {
    email = `student.${String(admission.admissionNumber).toLowerCase()}@mubuga.edu`;
  }
  if (await Student.exists({ email }) || await User.exists({ email })) {
    // A concurrent request may just have created this admission's student.
    student = await Student.findOne({ admissionNumber: admission.admissionNumber });
    if (!student) return null;
    applyAdmissionDetails(student, admission);
    await student.save();
    return student;
  }

  const temporaryPassword = crypto.randomBytes(9).toString('base64url');
  try {
    return await Student.createWithGeneratedStudentId({
      name: admission.name,
      email,
      password: await bcrypt.hash(temporaryPassword, 12),
      registrationSource: 'school',
      registeredAt: new Date(),
      ...applyAdmissionDetails({}, admission)
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    student = await Student.findOne({ admissionNumber: admission.admissionNumber });
    if (!student) throw error;
    applyAdmissionDetails(student, admission);
    await student.save();
    return student;
  }
};

const syncApprovedAdmissionsForClasses = async (classNames = []) => {
  const normalizedClasses = [...new Set(classNames.map((name) => String(name || '').trim()).filter(Boolean))];
  if (!normalizedClasses.length) return [];
  const admissions = await Admission.find({
    admissionStatus: 'Approved',
    class: { $in: normalizedClasses }
  }).lean();
  return Promise.all(admissions.map(syncApprovedAdmission));
};

module.exports = { syncApprovedAdmission, syncApprovedAdmissionsForClasses };
