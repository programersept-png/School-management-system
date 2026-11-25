const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Student = require('../models/Student');

const generateToken = (id, role, name) => jwt.sign({ id, role, name }, process.env.JWT_SECRET, { expiresIn: '30d' });

// @route POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password, role } = req.body;
  const allowedRoles = ['student', 'teacher', 'dean_of_studies', 'headmaster', 'dean_of_discipline'];
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  try {
    if (!normalizedEmail || typeof password !== 'string' || !allowedRoles.includes(role)) {
      return res.status(400).json({ message: 'Email, password, and a valid role are required' });
    }

    let user;
    if (role === 'student') {
      user = await Student.findOne({ email: normalizedEmail });
    } else {
      user = await User.findOne({ email: normalizedEmail, role });
    }

    if (user && (await bcrypt.compare(password, user.password))) {
      res.json({
        _id: user.id,
        name: user.name,
        email: user.email,
        role: user.role || 'student',
        token: generateToken(user._id, user.role || 'student', user.name)
      });
    } else {
      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;