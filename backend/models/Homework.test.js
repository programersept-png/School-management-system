const test = require('node:test');
const assert = require('node:assert/strict');
const Homework = require('./Homework');
const { MAX_ATTACHMENT_SIZE } = require('../utils/homework');

const moduleId = '507f1f77bcf86cd799439011';
const teacherId = '507f1f77bcf86cd799439012';
const studentId = '507f1f77bcf86cd799439013';
const storedName = '550e8400-e29b-41d4-a716-446655440000.pdf';
const attachment = {
  originalName: 'worksheet.pdf',
  storedName,
  mimeType: 'application/pdf',
  size: 1024
};

const validHomework = (overrides = {}) => ({
  title: 'Fractions practice',
  module: moduleId,
  className: 'S1A',
  targetType: 'class',
  assignedStudents: [studentId],
  instructions: 'Complete questions 1 to 10.',
  createdBy: teacherId,
  ...overrides
});

test('accepts text-only, file-only, and combined homework', () => {
  const textOnly = new Homework(validHomework());
  const fileOnly = new Homework(validHomework({ instructions: '', attachment }));
  const combined = new Homework(validHomework({ attachment }));

  assert.equal(textOnly.validateSync(), undefined);
  assert.equal(fileOnly.validateSync(), undefined);
  assert.equal(combined.validateSync(), undefined);
  assert.equal(fileOnly.attachment.storedName, storedName);
  assert.equal(fileOnly.createdAt, undefined);
});

test('requires written instructions or an attachment', () => {
  const homework = new Homework(validHomework({ instructions: '   ' }));
  const error = homework.validateSync();

  assert.ok(error.errors.instructions);
  assert.match(error.errors.instructions.message, /instructions or attach a file/i);
});

test('requires a target student only for individual assignments', () => {
  const missingTarget = new Homework(validHomework({ targetType: 'student' }));
  const individual = new Homework(validHomework({ targetType: 'student', targetStudent: studentId }));
  const classWithTarget = new Homework(validHomework({ targetStudent: studentId }));

  assert.ok(missingTarget.validateSync().errors.targetStudent);
  assert.equal(individual.validateSync(), undefined);
  assert.ok(classWithTarget.validateSync().errors.targetStudent);
});

test('requires core homework fields and defaults the recipient snapshot', () => {
  const homework = new Homework({});

  assert.ok(homework.validateSync().errors.title);
  assert.ok(homework.validateSync().errors.module);
  assert.ok(homework.validateSync().errors.className);
  assert.ok(homework.validateSync().errors.targetType);
  assert.ok(homework.validateSync().errors.createdBy);
  assert.deepEqual(homework.assignedStudents, []);
  assert.equal(homework.instructions, '');
});

test('trims text and enforces field limits', () => {
  const homework = new Homework(validHomework({
    title: `  ${'T'.repeat(120)}  `,
    className: '  S1A  ',
    instructions: `  ${'I'.repeat(5000)}  `
  }));

  assert.equal(homework.validateSync(), undefined);
  assert.equal(homework.title.length, 120);
  assert.equal(homework.className, 'S1A');
  assert.equal(homework.instructions.length, 5000);

  const tooLong = new Homework(validHomework({
    title: 'T'.repeat(121),
    className: 'C'.repeat(51),
    instructions: 'I'.repeat(5001)
  })).validateSync();
  assert.ok(tooLong.errors.title);
  assert.ok(tooLong.errors.className);
  assert.ok(tooLong.errors.instructions);
});

test('enforces attachment metadata and size boundaries', () => {
  const maximum = new Homework(validHomework({
    instructions: '',
    attachment: { ...attachment, size: MAX_ATTACHMENT_SIZE }
  }));
  const invalid = new Homework(validHomework({
    instructions: '',
    attachment: { ...attachment, size: MAX_ATTACHMENT_SIZE + 1, originalName: 'A'.repeat(256) }
  })).validateSync();

  assert.equal(maximum.validateSync(), undefined);
  assert.ok(invalid.errors['attachment.size']);
  assert.ok(invalid.errors['attachment.originalName']);

  const empty = new Homework(validHomework({
    instructions: '',
    attachment: { ...attachment, size: 0 }
  })).validateSync();
  assert.ok(empty.errors['attachment.size']);
});

test('rejects null instructions and path-like stored names', () => {
  const nullInstructions = new Homework(validHomework({ instructions: null, attachment }));
  const unsafeName = new Homework(validHomework({
    instructions: '',
    attachment: { ...attachment, storedName: '../worksheet.pdf' }
  }));

  assert.ok(nullInstructions.validateSync().errors.instructions);
  assert.ok(unsafeName.validateSync().errors['attachment.storedName']);
});
