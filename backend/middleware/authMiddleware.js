const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Student = require('../models/Student');

const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded.role === 'student' || !decoded.role) {
        const student = await Student.findById(decoded.id).select('isActive').lean();
        if (!student) return res.status(401).json({ message: 'Student account not found.' });
        if (student.isActive === false) return res.status(401).json({ message: 'This student account is inactive. Contact the school administration.' });
      } else {
        const account = await User.findById(decoded.id).select('approvalStatus isActive').lean();
        if (!account) return res.status(401).json({ message: 'Staff account not found.' });
        if (account.approvalStatus && account.approvalStatus !== 'Approved') {
          return res.status(401).json({ message: 'This staff account is no longer approved.' });
        }
        if (account.isActive === false) {
          return res.status(401).json({ message: 'This staff account is inactive. Contact the superadmin.' });
        }
      }
      req.user = decoded;
      next();
    } catch (error) {
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
  }
  if (!token) res.status(401).json({ message: 'Not authorized, no token' });
};

const authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: `Role (${req.user.role}) is not allowed to access this resource` });
    }
    next();
  };
};

module.exports = { protect, authorize };
