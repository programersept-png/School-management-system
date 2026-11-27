const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  ATTACHMENT_MIME_TYPES,
  HOMEWORK_UPLOAD_DIRECTORY,
  MAX_ATTACHMENT_SIZE,
  deleteHomeworkAttachment,
  generateStoredName,
  getHomeworkAttachmentPath,
  readHomeworkAttachment,
  sanitizeOriginalFilename,
  serializeHomework,
  validateAttachmentFile,
  validateHomeworkInput,
  writeHomeworkAttachment
} = require('./homework');

const moduleId = '507f1f77bcf86cd799439011';
const teacherId = '507f1f77bcf86cd799439012';
const studentId = '507f1f77bcf86cd799439013';
const homeworkId = '507f1f77bcf86cd799439014';
const generatedId = '550e8400-e29b-41d4-a716-446655440000';
const storedName = `${generatedId}.pdf`;
const validBody = {
  title: 'Fractions practice',
  moduleId,
  className: 'S1A',
  targetType: 'class',
  studentId: '',
  instructions: 'Complete questions 1 to 10.'
};
const validFile = (overrides = {}) => ({
  originalname: 'worksheet.pdf',
  mimetype: 'application/pdf',
  size: 4,
  buffer: Buffer.from('%PDF'),
  ...overrides
});

test('validates text-only, file-only, and combined homework input', () => {
  const textOnly = validateHomeworkInput(validBody);
  const fileOnly = validateHomeworkInput({ ...validBody, instructions: '' }, true);
  const combined = validateHomeworkInput(validBody, true);

  for (const result of [textOnly, fileOnly, combined]) {
    assert.deepEqual(result.fields, {});
    assert.equal(result.value.title, 'Fractions practice');
    assert.equal(result.value.targetStudent, null);
  }
  assert.equal(fileOnly.value.instructions, '');
});

test('requires a valid assessment only when AI grading is enabled', () => {
  const assessmentId = '507f1f77bcf86cd799439015';
  const enabled = validateHomeworkInput({ ...validBody, gradingEnabled: 'true', assessmentId });
  const missing = validateHomeworkInput({ ...validBody, gradingEnabled: 'true' });
  const disabled = validateHomeworkInput({ ...validBody, gradingEnabled: 'false' });

  assert.deepEqual(enabled.fields, {});
  assert.deepEqual(enabled.value.grading, { enabled: true, assessment: assessmentId });
  assert.match(missing.fields.assessmentId, /Select an assessment/);
  assert.deepEqual(disabled.value.grading, { enabled: false, assessment: null });
});

test('serializes the linked assessment without exposing recipient IDs', () => {
  const assessmentId = '507f1f77bcf86cd799439015';
  const serialized = serializeHomework({
    _id: homeworkId,
    title: 'Fractions practice',
    module: moduleId,
    className: 'S1A',
    targetType: 'class',
    assignedStudents: [studentId],
    instructions: 'Complete the assessment.',
    attachment: null,
    grading: {
      enabled: true,
      assessment: {
        _id: assessmentId,
        module: 'Mathematics',
        className: 'S1A',
        assessmentType: 'CAT',
        term: 'Term 1',
        maximumMarks: 20,
        assessmentNumber: 'Assessment 1',
        description: 'Show your working.'
      }
    },
    createdBy: teacherId
  });

  assert.deepEqual(serialized.grading, {
    enabled: true,
    assessment: {
      _id: assessmentId,
      module: 'Mathematics',
      className: 'S1A',
      assessmentType: 'CAT',
      term: 'Term 1',
      maximumMarks: 20,
      assessmentNumber: 'Assessment 1',
      description: 'Show your working.'
    }
  });
  assert.equal(Object.hasOwn(serialized, 'assignedStudents'), false);
});

test('requires instructions or a file and reports invalid fields', () => {
  const missingContent = validateHomeworkInput({ ...validBody, instructions: '   ' });
  const invalid = validateHomeworkInput({
    title: '',
    moduleId: 'invalid',
    className: '',
    targetType: 'school',
    instructions: 42
  });

  assert.ok(missingContent.fields.instructions);
  assert.equal(missingContent.value, null);
  ['title', 'moduleId', 'className', 'targetType', 'instructions'].forEach((field) => {
    assert.ok(invalid.fields[field], `Expected ${field} to be invalid`);
  });
});

test('requires a valid student ID for individual homework only', () => {
  const missing = validateHomeworkInput({ ...validBody, targetType: 'student', studentId: '' });
  const individual = validateHomeworkInput({ ...validBody, targetType: 'student', studentId });
  const classWithEmptyId = validateHomeworkInput(validBody);
  const classWithInvalidId = validateHomeworkInput({ ...validBody, studentId: 'not-an-id' });

  assert.ok(missing.fields.studentId);
  assert.equal(individual.value.targetStudent, studentId);
  assert.deepEqual(classWithEmptyId.fields, {});
  assert.ok(classWithInvalidId.fields.studentId);
});

test('sanitizes filenames without retaining paths or control characters', () => {
  assert.equal(sanitizeOriginalFilename('../../Homework.PDF'), 'Homework.PDF');
  assert.equal(sanitizeOriginalFilename('C:\\fakepath\\notes\r\n.txt'), 'notes.txt');
  assert.equal(sanitizeOriginalFilename('bad:name?.pdf'), 'bad_name_.pdf');
  assert.equal(sanitizeOriginalFilename(''), 'attachment');
  assert.equal(sanitizeOriginalFilename(null), 'attachment');

  const longName = sanitizeOriginalFilename(`${'A'.repeat(300)}.pdf`);
  assert.equal(longName.length, 255);
  assert.ok(longName.endsWith('.pdf'));
});

test('accepts every allowed document extension and declared MIME type', () => {
  for (const [extension, mimeTypes] of Object.entries(ATTACHMENT_MIME_TYPES)) {
    for (const mimeType of mimeTypes) {
      const file = validFile({ originalname: `work.${extension}`, mimetype: mimeType });
      assert.equal(validateAttachmentFile(file), null, `${extension} with ${mimeType} should be allowed`);
    }
  }

  assert.equal(validateAttachmentFile(validFile({
    originalname: 'WORK.PDF',
    mimetype: 'Application/PDF; charset=binary'
  })), null);
});

test('rejects unsupported, mismatched, empty, and oversized attachments', () => {
  assert.match(validateAttachmentFile(validFile({ originalname: 'program.exe' })), /unsupported/i);
  assert.match(validateAttachmentFile(validFile({ mimetype: 'image/png' })), /mime type/i);
  assert.match(validateAttachmentFile(validFile({ originalname: 'pdf' })), /unsupported/i);
  assert.match(validateAttachmentFile(validFile({ size: 0 })), /empty/i);
  assert.match(validateAttachmentFile(validFile({ size: MAX_ATTACHMENT_SIZE + 1 })), /10 MB/i);
  assert.match(validateAttachmentFile(validFile({ size: 1.5 })), /empty/i);
  assert.equal(validateAttachmentFile(validFile({ size: MAX_ATTACHMENT_SIZE })), null);
});

test('generates UUID-based storage names without using the original path', (t) => {
  t.mock.method(crypto, 'randomUUID', () => generatedId);

  assert.equal(generateStoredName('../../Notes.PDF'), storedName);
  assert.throws(() => generateStoredName('notes.exe'), /unsupported/i);
});

test('resolves only generated storage names inside the private upload directory', () => {
  const attachmentPath = getHomeworkAttachmentPath(storedName);

  assert.equal(path.dirname(attachmentPath), HOMEWORK_UPLOAD_DIRECTORY);
  assert.equal(path.basename(attachmentPath), storedName);

  const unsafeNames = [
    '../outside.pdf',
    '..\\outside.pdf',
    '/tmp/outside.pdf',
    'C:\\tmp\\outside.pdf',
    `${generatedId}.exe`,
    `${generatedId}.pdf/../../outside`,
    `${generatedId}.PDF`,
    'worksheet.pdf'
  ];
  unsafeNames.forEach((name) => {
    assert.throws(() => getHomeworkAttachmentPath(name), { code: 'UNSAFE_STORED_NAME' });
  });
});

test('writes, reads, and deletes private attachments without overwriting existing files', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'homework-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = validFile({ originalname: '../../Notes.PDF' });

  const metadata = await writeHomeworkAttachment(file, storedName, directory);
  assert.deepEqual(metadata, {
    originalName: 'Notes.PDF',
    storedName,
    mimeType: 'application/pdf',
    size: 4
  });
  assert.deepEqual(await readHomeworkAttachment(storedName, directory), file.buffer);

  await assert.rejects(writeHomeworkAttachment(file, storedName, directory), { code: 'EEXIST' });
  assert.deepEqual(await readHomeworkAttachment(storedName, directory), file.buffer);

  await deleteHomeworkAttachment(storedName, directory);
  await assert.rejects(readHomeworkAttachment(storedName, directory), { code: 'ENOENT' });
  await deleteHomeworkAttachment(storedName, directory);
  await assert.rejects(
    writeHomeworkAttachment(file, '../outside.pdf', directory),
    { code: 'UNSAFE_STORED_NAME' }
  );
});

test('serializes teacher homework without storage names, paths, or recipient IDs', () => {
  const createdAt = new Date('2026-11-20T10:00:00.000Z');
  const homework = {
    _id: homeworkId,
    title: 'Fractions practice',
    module: { _id: moduleId, name: 'Mathematics', code: 'MATH' },
    className: 'S1A',
    targetType: 'student',
    targetStudent: { _id: studentId, name: 'Ada Student', studentId: 'STU2026001' },
    assignedStudents: [studentId, '507f1f77bcf86cd799439099'],
    instructions: 'Complete questions 1 to 10.',
    attachment: {
      originalName: 'worksheet.pdf',
      storedName,
      mimeType: 'application/pdf',
      size: 1024,
      path: '/private/path'
    },
    createdBy: { _id: teacherId, name: 'Grace Teacher' },
    createdAt
  };

  const serialized = serializeHomework(homework);
  assert.deepEqual(serialized, {
    _id: homeworkId,
    title: 'Fractions practice',
    module: { _id: moduleId, name: 'Mathematics', code: 'MATH' },
    className: 'S1A',
    targetType: 'student',
    targetStudent: { _id: studentId, name: 'Ada Student', studentId: 'STU2026001' },
    recipientCount: 2,
    instructions: 'Complete questions 1 to 10.',
    attachment: { originalName: 'worksheet.pdf', mimeType: 'application/pdf', size: 1024 },
    grading: null,
    createdBy: { _id: teacherId, name: 'Grace Teacher' },
    createdAt
  });
  assert.equal(JSON.stringify(serialized).includes(storedName), false);
  assert.equal(JSON.stringify(serialized).includes('/private/path'), false);
  assert.equal(Object.hasOwn(serialized, 'assignedStudents'), false);
});

test('serializes student homework with an audience and no other student details', () => {
  const serialized = serializeHomework({
    _id: homeworkId,
    title: 'Fractions practice',
    module: { _id: moduleId, name: 'Mathematics', code: 'MATH' },
    className: 'S1A',
    targetType: 'class',
    targetStudent: { _id: studentId, name: 'Other Student' },
    assignedStudents: [studentId, '507f1f77bcf86cd799439099'],
    instructions: '',
    attachment: null,
    createdBy: { _id: teacherId, name: 'Grace Teacher' },
    createdAt: new Date('2026-11-20T10:00:00.000Z')
  }, { includeAudience: true });

  assert.equal(serialized.audience, 'Whole class');
  assert.equal(serialized.recipientCount, 2);
  assert.equal(Object.hasOwn(serialized, 'targetStudent'), false);
  assert.equal(Object.hasOwn(serialized, 'assignedStudents'), false);

  const individual = serializeHomework({
    module: moduleId,
    createdBy: teacherId,
    targetType: 'student',
    assignedStudents: [studentId]
  }, { includeAudience: true });
  assert.equal(individual.audience, 'Individual assignment');
  assert.deepEqual(individual.module, { _id: moduleId, name: '', code: '' });
  assert.deepEqual(individual.createdBy, { _id: teacherId, name: '' });
});
