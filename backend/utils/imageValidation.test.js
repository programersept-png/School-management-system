const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_LOGO_IMAGE_BYTES,
  MAX_PROFILE_IMAGE_BYTES,
  isValidImageValue,
  normalizeImageValue
} = require('./imageValidation');

const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6nK0AAAAASUVORK5CYII=';

test('accepts blank images, HTTP(S) URLs, and signature-valid image data', () => {
  assert.deepEqual(normalizeImageValue(''), { value: '', error: '' });
  assert.equal(normalizeImageValue(' https://example.com/logo.png ').value, 'https://example.com/logo.png');
  assert.equal(normalizeImageValue('http://example.com/photo.jpg').error, '');
  assert.equal(normalizeImageValue(pngDataUrl).error, '');
  assert.equal(isValidImageValue(pngDataUrl, { maxBytes: MAX_LOGO_IMAGE_BYTES }), true);
});

test('rejects unsafe schemes, SVG data, and mismatched file signatures', () => {
  assert.ok(normalizeImageValue('ftp://example.com/logo.png').error);
  assert.ok(normalizeImageValue('javascript:alert(1)').error);
  assert.ok(normalizeImageValue('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=').error);
  assert.ok(normalizeImageValue('data:image/png;base64,AAAA').error);
  assert.ok(normalizeImageValue('data:image/jpeg;base64,iVBORw0KGgo=').error);
});

test('enforces encoded and decoded image size limits', () => {
  const oversized = `data:image/png;base64,${'A'.repeat(600000)}`;
  assert.match(normalizeImageValue(oversized, { maxBytes: MAX_PROFILE_IMAGE_BYTES }).error, /400 KB/);
  assert.match(normalizeImageValue(oversized, { maxBytes: MAX_LOGO_IMAGE_BYTES }).error, /700 KB/);
  assert.equal(isValidImageValue(pngDataUrl, { maxBytes: 1 }), false);
});
