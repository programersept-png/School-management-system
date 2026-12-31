const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ISSUER = 'mubuga-sms';
const AUDIENCE = 'attendance-check-in';
const PURPOSE = 'attendance_qr';
const TOKEN_TTL_SECONDS = 120;

const getToday = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
};

const getSecret = () => process.env.ATTENDANCE_QR_SECRET || process.env.JWT_SECRET;

const createAttendanceQrToken = ({ teacherId, className, date, subject = '' }) => {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign({
    v: 1,
    purpose: PURPOSE,
    sub: String(teacherId),
    className,
    subject,
    date,
    jti: crypto.randomBytes(16).toString('hex')
  }, getSecret(), {
    algorithm: 'HS256',
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: TOKEN_TTL_SECONDS,
    notBefore: -30
  });
};

const verifyAttendanceQrToken = (token) => {
  const payload = jwt.verify(token, getSecret(), {
    algorithms: ['HS256'],
    issuer: ISSUER,
    audience: AUDIENCE,
    clockTolerance: 30
  });

  if (payload.v !== 1
    || payload.purpose !== PURPOSE
    || !payload.sub
    || typeof payload.className !== 'string'
    || !payload.className.trim()
    || payload.className.length > 50
    || (payload.subject !== undefined && (typeof payload.subject !== 'string' || payload.subject.length > 100))
    || payload.date !== getToday()
    || typeof payload.jti !== 'string'
    || !payload.jti) {
    throw new Error('Invalid attendance QR payload');
  }

  return payload;
};

module.exports = {
  TOKEN_TTL_SECONDS,
  createAttendanceQrToken,
  getToday,
  verifyAttendanceQrToken
};
