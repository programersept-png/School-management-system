const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const Admission = require('../models/Admission');
const Student = require('../models/Student');
const User = require('../models/User');

const syncApprovedAdmission = async (admission) => {
  const escapedName = String(admission.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const clauses = [];
  if (admission.admissionNumber) clauses.push({ admissionNumber: admission.admissionNumber });
  if (escapedName) clauses.push({ name: new RegExp(`^${escapedName}$`, 'i') });
  if (admission.parentGuardianEmail) clauses.push({ email: admission.parentGuardianEmail });

  let student = clauses.length ? await Student.findOne({ $or: clauses }) : null;
  if (student) {
    student.class = admission.class;
    student.admissionNumber = admission.admissionNumber;
    student.admissionStatus = 'Approved';
    if (!student.phone && admission.parentGuardianPhone) student.phone = admission.parentGuardianPhone;
    await student.save();
    return student;
  }

  let email = admission.parentGuardianEmail;
  if (!email || await Student.exists({ email }) || await User.exists({ email })) {
    email = `student.${String(admission.admissionNumber).toLowerCase()}@mubuga.edu`;
  }
  if (await Student.exists({ email }) || await User.exists({ email })) {
    // A concurrent request may just have created this admission's student.
    student = await Student.findOne({ admissionNumber: admission.admissionNumber });
    if (!student) return null;
    student.class = admission.class;
    student.admissionStatus = 'Approved';
    await student.save();
    return student;
  }

  const temporaryPassword = crypto.randomBytes(9).toString('base64url');
  try {
    return await Student.createWithGeneratedStudentId({
      name: admission.name,
      email,
      password: await bcrypt.hash(temporaryPassword, 12),
      class: admission.class,
      phone: admission.parentGuardianPhone,
      registrationSource: 'school',
      registeredAt: new Date(),
      admissionNumber: admission.admissionNumber,
      admissionStatus: 'Approved'
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    student = await Student.findOne({ admissionNumber: admission.admissionNumber });
    if (!student) throw error;
    student.class = admission.class;
    student.admissionStatus = 'Approved';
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
