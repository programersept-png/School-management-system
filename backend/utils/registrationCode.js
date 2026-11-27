const crypto = require('node:crypto');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_TTL_DAYS = 30;

const normalizeRegistrationCode = (value) => {
  if (typeof value !== 'string') return '';
  const compact = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^MUB[A-Z2-9]{10}$/.test(compact)) return '';
  return `MUB-${compact.slice(3, 8)}-${compact.slice(8)}`;
};

const generateRegistrationCode = () => {
  const block = () => Array.from({ length: 5 }, () => (
    CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]
  )).join('');
  return `MUB-${block()}-${block()}`;
};

const hashRegistrationCode = (code) => (
  crypto.createHash('sha256').update(code).digest('hex')
);

const getRegistrationCodeExpiry = () => (
  new Date(Date.now() + CODE_TTL_DAYS * 24 * 60 * 60 * 1000)
);

module.exports = {
  normalizeRegistrationCode,
  generateRegistrationCode,
  hashRegistrationCode,
  getRegistrationCodeExpiry
};
