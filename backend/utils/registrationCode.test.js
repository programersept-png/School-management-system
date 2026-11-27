const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeRegistrationCode,
  generateRegistrationCode,
  hashRegistrationCode
} = require('./registrationCode');

test('normalizes teacher registration codes', () => {
  assert.equal(normalizeRegistrationCode(' mub-abcde-23456 '), 'MUB-ABCDE-23456');
  assert.equal(normalizeRegistrationCode('MUBABCDE23456'), 'MUB-ABCDE-23456');
  assert.equal(normalizeRegistrationCode('mub abcde 23456'), 'MUB-ABCDE-23456');
});

test('rejects malformed registration codes', () => {
  for (const value of ['', 'MUB-ABCDE-2345', 'MUB-ABCDE-234567', 'OTHER-ABCDE-23456', null]) {
    assert.equal(normalizeRegistrationCode(value), '');
  }
});

test('generates unique codes in the expected format', () => {
  const codes = Array.from({ length: 50 }, () => generateRegistrationCode());
  assert.equal(new Set(codes).size, codes.length);
  codes.forEach((code) => assert.equal(normalizeRegistrationCode(code), code));
});

test('hashes normalized codes consistently', () => {
  assert.equal(
    hashRegistrationCode('MUB-ABCDE-23456'),
    hashRegistrationCode(normalizeRegistrationCode('mubabcde23456'))
  );
});
