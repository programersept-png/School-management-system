const test = require('node:test');
const assert = require('node:assert/strict');
const multer = require('multer');
const { handleHomeworkUploadError } = require('./homeworkUpload');

const mockResponse = () => ({
  statusCode: null,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  }
});

test('returns clean JSON with 413 for Multer file-size errors', (t) => {
  const response = mockResponse();
  const next = t.mock.fn();

  handleHomeworkUploadError(new multer.MulterError('LIMIT_FILE_SIZE'), {}, response, next);

  assert.equal(response.statusCode, 413);
  assert.match(response.body.message, /10 MB/);
  assert.ok(response.body.fields.attachment);
  assert.equal(next.mock.calls.length, 0);
});

test('returns clean JSON with 400 for extra attachment errors', (t) => {
  const response = mockResponse();
  const next = t.mock.fn();

  handleHomeworkUploadError(new multer.MulterError('LIMIT_UNEXPECTED_FILE'), {}, response, next);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /one attachment/i);
  assert.equal(next.mock.calls.length, 0);
});

test('returns clean JSON with 400 for rejected attachment types', (t) => {
  const response = mockResponse();
  const next = t.mock.fn();
  const error = Object.assign(new Error('Unsupported attachment type.'), {
    code: 'INVALID_ATTACHMENT_TYPE'
  });

  handleHomeworkUploadError(error, {}, response, next);

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.message, error.message);
  assert.equal(response.body.fields.attachment, error.message);
  assert.equal(next.mock.calls.length, 0);
});

test('passes unrelated errors to the next middleware', (t) => {
  const error = new Error('Database unavailable');
  const next = t.mock.fn();

  handleHomeworkUploadError(error, {}, mockResponse(), next);

  assert.equal(next.mock.calls.length, 1);
  assert.equal(next.mock.calls[0].arguments[0], error);
});
