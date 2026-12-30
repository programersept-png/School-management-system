const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Student = require('../models/Student');
const RegistrationCode = require('../models/RegistrationCode');
const { protect } = require('../middleware/authMiddleware');
const { MAX_PROFILE_IMAGE_BYTES, normalizeImageValue } = require('../utils/imageValidation');
const {
  normalizeRegistrationCode,
  hashRegistrationCode
} = require('../utils/registrationCode');

const generateToken = (id, role, name) => jwt.sign({ id, role, name }, process.env.JWT_SECRET, { expiresIn: '30d' });
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalizedText = (value) => typeof value === 'string' ? value.trim() : '';

// @route POST /api/auth/validate-registration-code
router.post('/validate-registration-code', async (req, res) => {
  const normalizedRegistrationCode = normalizeRegistrationCode(req.body?.registrationCode);
  res.set('Cache-Control', 'no-store');

  if (!normalizedRegistrationCode) {
    return res.status(400).json({ message: 'Enter a valid registration code from your teacher.' });
  }

  try {
    const codeRecord = await RegistrationCode.findOne({
      codeHash: hashRegistrationCode(normalizedRegistrationCode),
      expiresAt: { $gt: new Date() }
    }).select('className').lean();

    if (!codeRecord) {
      return res.status(400).json({ message: 'This registration code is invalid or has expired. Ask your teacher for a new code.' });
    }

    return res.json({ valid: true, className: codeRecord.className });
  } catch {
    return res.status(503).json({ message: 'Unable to verify this code right now. Please try again.' });
  }
});

const accountResponse = (account) => ({
  _id: account.id,
  name: account.name,
  email: account.email,
  role: account.role || 'student',
  profilePic: account.profilePic || '',
  themePreference: account.themePreference,
  themePreferenceUpdatedAt: account.themePreferenceUpdatedAt || null,
  token: generateToken(account._id, account.role || 'student', account.name)
});

// @route POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  const normalizedEmail = normalizedText(email).toLowerCase();

  try {
    if (!emailPattern.test(normalizedEmail) || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Enter a valid email address and password.' });
    }

    const [staffAccount, studentAccount] = await Promise.all([
      User.findOne({ email: normalizedEmail }),
      Student.findOne({ email: normalizedEmail })
    ]);
    const accounts = [staffAccount, studentAccount].filter(Boolean);
    const matchingAccounts = [];

    for (const account of accounts) {
      if (await bcrypt.compare(password, account.password)) matchingAccounts.push(account);
    }

    if (matchingAccounts.length > 1) {
      return res.status(409).json({ message: 'This email is linked to multiple accounts. Contact your school administrator.' });
    }
    if (matchingAccounts.length === 0) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const matchingAccount = matchingAccounts[0];
    if (matchingAccount.role && matchingAccount.approvalStatus === 'Pending') {
      const approver = matchingAccount.role === 'teacher' ? 'the Dean of Studies' : 'superadmin';
      return res.status(403).json({ message: `This staff account is awaiting ${approver} approval.` });
    }
    if (matchingAccount.role && matchingAccount.approvalStatus === 'Rejected') {
      const approver = matchingAccount.role === 'teacher' ? 'the Dean of Studies' : 'the superadmin';
      return res.status(403).json({ message: `This staff account was not approved. Contact ${approver}.` });
    }
    if (matchingAccount.isActive === false) {
      return res.status(403).json({ message: 'This account is inactive. Contact the school administration.' });
    }

    if (matchingAccount.themePreference === 'system' && !matchingAccount.themePreferenceUpdatedAt) {
      matchingAccount.themePreference = 'light';
      matchingAccount.themePreferenceUpdatedAt = new Date();
      await matchingAccount.save();
    }

    res.json(accountResponse(matchingAccount));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route POST /api/auth/register
router.post('/register', async (req, res) => {
  const { name, email, password, registrationCode } = req.body || {};
  const accountType = req.body?.accountType || 'student';
  const isTeacherSignup = accountType === 'teacher';
  const normalizedName = normalizedText(name);
  const normalizedEmail = normalizedText(email).toLowerCase();
  const normalizedRegistrationCode = normalizeRegistrationCode(registrationCode);

  try {
    if (!['student', 'teacher'].includes(accountType)) {
      return res.status(400).json({ message: 'Choose a valid account type.' });
    }
    if (!normalizedName || normalizedName.length > 120) {
      return res.status(400).json({ message: 'Enter your full name using 120 characters or fewer.' });
    }
    if (!isTeacherSignup && !normalizedRegistrationCode) {
      return res.status(400).json({
        message: 'Enter a valid registration code from your teacher.',
        fields: { registrationCode: 'Enter the registration code provided by your teacher.' }
      });
    }
    if (emailPattern.test(normalizedEmail) === false || normalizedEmail.length > 254) {
      return res.status(400).json({ message: 'Enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
      return res.status(400).json({ message: 'Use a password between 8 and 72 characters.' });
    }

    const codeRecord = isTeacherSignup ? null : await RegistrationCode.findOne({
      codeHash: hashRegistrationCode(normalizedRegistrationCode),
      expiresAt: { $gt: new Date() }
    }).select('className').lean();
    if (!isTeacherSignup && !codeRecord) {
      return res.status(400).json({
        message: 'This registration code is invalid or has expired. Ask your teacher for a new code.',
        fields: { registrationCode: 'Enter a valid, unexpired code from your teacher.' }
      });
    }

    const [existingStudent, existingStaff] = await Promise.all([
      Student.exists({ email: normalizedEmail }),
      User.exists({ email: normalizedEmail })
    ]);
    if (existingStudent || existingStaff) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    if (isTeacherSignup) {
      const teacher = await User.create({
        name: normalizedName,
        email: normalizedEmail,
        password: hashedPassword,
        role: 'teacher',
        approvalStatus: 'Pending',
        isActive: false
      });
      return res.status(201).json({
        _id: teacher.id,
        name: teacher.name,
        email: teacher.email,
        role: teacher.role,
        approvalStatus: teacher.approvalStatus,
        pendingApproval: true
      });
    }

    const student = await Student.createWithGeneratedStudentId({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
      class: codeRecord.className,
      registrationSource: 'teacher_code',
      registeredAt: new Date()
    });

    res.status(201).json(accountResponse(student));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: error.keyPattern?.studentId
          ? 'Unable to generate a unique student ID. Please try again.'
          : 'An account with this email already exists.'
      });
    }
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/auth/profile-picture
router.patch('/profile-picture', protect, async (req, res) => {
  const validation = normalizeImageValue(req.body?.profilePic, {
    label: 'Profile picture',
    maxBytes: MAX_PROFILE_IMAGE_BYTES
  });
  if (validation.error) {
    return res.status(400).json({ message: validation.error, fields: { profilePic: validation.error } });
  }

  try {
    const Account = req.user.role === 'student' ? Student : User;
    const account = await Account.findByIdAndUpdate(
      req.user.id,
      { profilePic: validation.value },
      { new: true, runValidators: true }
    ).select('name profilePic');
    if (!account) return res.status(404).json({ message: 'Account not found' });
    res.json({ profilePic: account.profilePic });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route PATCH /api/auth/preferences
router.patch('/preferences', protect, async (req, res) => {
  const { themePreference } = req.body || {};

  if (!['light', 'dark', 'system'].includes(themePreference)) {
    return res.status(400).json({ message: 'Theme preference must be light, dark, or system.' });
  }

  const Account = req.user.role === 'student' ? Student : User;

  try {
    const updatedAccount = await Account.findByIdAndUpdate(
      req.user.id,
      { themePreference, themePreferenceUpdatedAt: new Date() },
      { new: true, runValidators: true }
    );

    if (!updatedAccount) {
      return res.status(404).json({ message: 'Account not found' });
    }

    res.json({
      themePreference: updatedAccount.themePreference,
      themePreferenceUpdatedAt: updatedAccount.themePreferenceUpdatedAt
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
