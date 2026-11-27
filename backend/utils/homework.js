const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;
const MAX_ORIGINAL_NAME_LENGTH = 255;
const HOMEWORK_UPLOAD_DIRECTORY = path.join(__dirname, '..', 'uploads', 'homework');
const ATTACHMENT_MIME_TYPES = Object.freeze({
  pdf: Object.freeze(['application/pdf']),
  doc: Object.freeze(['application/msword']),
  docx: Object.freeze(['application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ppt: Object.freeze(['application/vnd.ms-powerpoint']),
  pptx: Object.freeze(['application/vnd.openxmlformats-officedocument.presentationml.presentation']),
  xls: Object.freeze(['application/vnd.ms-excel']),
  xlsx: Object.freeze(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']),
  txt: Object.freeze(['text/plain']),
  csv: Object.freeze(['text/csv', 'application/csv']),
  png: Object.freeze(['image/png']),
  jpg: Object.freeze(['image/jpeg']),
  jpeg: Object.freeze(['image/jpeg']),
  webp: Object.freeze(['image/webp'])
});
const ALLOWED_ATTACHMENT_EXTENSIONS = Object.freeze(Object.keys(ATTACHMENT_MIME_TYPES));
const SAFE_STORED_NAME_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:pdf|doc|docx|ppt|pptx|xls|xlsx|txt|csv|png|jpg|jpeg|webp)$/;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isValidObjectId = (value) => typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value);
const normalizeMimeType = (value) => (
  typeof value === 'string' ? value.split(';', 1)[0].trim().toLowerCase() : ''
);

const sanitizeOriginalFilename = (filename) => {
  if (typeof filename !== 'string') return 'attachment';
  const basename = filename.replace(/\\/g, '/').split('/').pop();
  const sanitized = basename
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .trim();

  if (!sanitized) return 'attachment';
  if (sanitized.length <= MAX_ORIGINAL_NAME_LENGTH) return sanitized;

  const extension = path.extname(sanitized);
  const stem = extension ? sanitized.slice(0, -extension.length) : sanitized;
  const availableLength = Math.max(0, MAX_ORIGINAL_NAME_LENGTH - extension.length);
  return `${stem.slice(0, availableLength)}${extension}`.slice(0, MAX_ORIGINAL_NAME_LENGTH);
};

const getAttachmentTypeError = (originalName, mimeType) => {
  if (typeof originalName !== 'string' || !originalName.trim()) {
    return 'Attachment must have a filename.';
  }

  const extension = path.extname(sanitizeOriginalFilename(originalName)).slice(1).toLowerCase();
  if (!Object.hasOwn(ATTACHMENT_MIME_TYPES, extension)) {
    return 'Unsupported attachment type. Allowed files are PDF, Word, PowerPoint, Excel, text, CSV, PNG, JPEG, and WebP.';
  }

  if (!ATTACHMENT_MIME_TYPES[extension].includes(normalizeMimeType(mimeType))) {
    return 'The attachment extension and declared MIME type must match an allowed file type.';
  }

  return null;
};

const validateAttachmentFile = (file) => {
  if (!isRecord(file)) return 'Attach a valid file.';

  const typeError = getAttachmentTypeError(file.originalname, file.mimetype);
  if (typeError) return typeError;
  if (!Number.isSafeInteger(file.size) || file.size <= 0) return 'Attachment must not be empty.';
  if (file.size > MAX_ATTACHMENT_SIZE) return 'Attachment must be 10 MB or smaller.';
  return null;
};

const validateHomeworkInput = (body, hasAttachment = false) => {
  const fields = {};
  const input = isRecord(body) ? body : {};
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const className = typeof input.className === 'string' ? input.className.trim() : '';
  const moduleId = typeof input.moduleId === 'string' ? input.moduleId.trim() : '';
  const instructions = typeof input.instructions === 'string' ? input.instructions.trim() : '';
  const targetType = input.targetType;
  const studentId = typeof input.studentId === 'string' ? input.studentId.trim() : '';
  const gradingEnabled = input.gradingEnabled === true
    || input.gradingEnabled === 'true'
    || input.gradingEnabled === 'on'
    || input.gradingEnabled === '1';
  const assessmentId = typeof input.assessmentId === 'string' ? input.assessmentId.trim() : '';

  if (!title || title.length > 120) fields.title = 'Enter a title of 120 characters or fewer.';
  if (!isValidObjectId(moduleId)) fields.moduleId = 'Select a valid module.';
  if (!className || className.length > 50) fields.className = 'Enter a class name of 50 characters or fewer.';
  if (!['class', 'student'].includes(targetType)) fields.targetType = 'Select a valid assignment audience.';
  if (input.instructions !== undefined && typeof input.instructions !== 'string') {
    fields.instructions = 'Instructions must be text.';
  } else if (instructions.length > 5000) {
    fields.instructions = 'Instructions must be 5,000 characters or fewer.';
  }
  const hasStudentIdInput = input.studentId !== undefined
    && input.studentId !== null
    && !(typeof input.studentId === 'string' && input.studentId.trim() === '');
  if (targetType === 'student' && !isValidObjectId(studentId)) {
    fields.studentId = 'Select a student for an individual assignment.';
  } else if (targetType !== 'student' && hasStudentIdInput && !isValidObjectId(studentId)) {
    fields.studentId = 'Select a valid student or leave this field empty.';
  }
  if (!instructions && !hasAttachment) {
    fields.instructions = 'Provide instructions or attach a file.';
  }
  if (gradingEnabled && !isValidObjectId(assessmentId)) {
    fields.assessmentId = 'Select an assessment for AI grading.';
  }

  if (Object.keys(fields).length) return { fields, value: null };

  return {
    fields,
    value: {
      title,
      moduleId,
      className,
      targetType,
      targetStudent: targetType === 'student' ? studentId : null,
      instructions,
      grading: {
        enabled: gradingEnabled,
        assessment: gradingEnabled ? assessmentId : null
      }
    }
  };
};

const generateStoredName = (originalName, generateId = crypto.randomUUID) => {
  const extension = path.extname(sanitizeOriginalFilename(originalName)).slice(1).toLowerCase();
  if (!Object.hasOwn(ATTACHMENT_MIME_TYPES, extension)) {
    throw new Error('Unsupported attachment type.');
  }
  const id = generateId();
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    throw new Error('Unable to generate a safe attachment name.');
  }
  return `${id}.${extension}`;
};

const isSafeStoredName = (storedName) => (
  typeof storedName === 'string'
  && storedName.length <= 128
  && SAFE_STORED_NAME_PATTERN.test(storedName)
);

const getHomeworkAttachmentPath = (storedName, uploadDirectory = HOMEWORK_UPLOAD_DIRECTORY) => {
  if (!isSafeStoredName(storedName)) {
    const error = new Error('Unsafe stored attachment name.');
    error.code = 'UNSAFE_STORED_NAME';
    throw error;
  }
  return path.join(uploadDirectory, storedName);
};

const writeHomeworkAttachment = async (file, storedName, uploadDirectory = HOMEWORK_UPLOAD_DIRECTORY) => {
  const validationError = validateAttachmentFile(file);
  if (validationError) throw new Error(validationError);
  if (!Buffer.isBuffer(file.buffer)) throw new Error('Attachment data is unavailable.');

  const attachmentPath = getHomeworkAttachmentPath(storedName, uploadDirectory);
  const expectedExtension = path.extname(sanitizeOriginalFilename(file.originalname)).slice(1).toLowerCase();
  if (path.extname(storedName).slice(1).toLowerCase() !== expectedExtension) {
    throw new Error('Stored attachment type does not match the uploaded file.');
  }

  await fs.mkdir(uploadDirectory, { recursive: true, mode: 0o700 });
  try {
    await fs.writeFile(attachmentPath, file.buffer, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') await fs.unlink(attachmentPath).catch(() => {});
    throw error;
  }

  return {
    originalName: sanitizeOriginalFilename(file.originalname),
    storedName,
    mimeType: normalizeMimeType(file.mimetype),
    size: file.size
  };
};

const readHomeworkAttachment = (storedName, uploadDirectory = HOMEWORK_UPLOAD_DIRECTORY) => (
  fs.readFile(getHomeworkAttachmentPath(storedName, uploadDirectory))
);

const deleteHomeworkAttachment = async (storedName, uploadDirectory = HOMEWORK_UPLOAD_DIRECTORY) => {
  try {
    await fs.unlink(getHomeworkAttachmentPath(storedName, uploadDirectory));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
};

const getId = (value) => {
  if (!value) return null;
  return value._id || value.id || value;
};

const serializeReference = (value, fields) => {
  if (!value) return null;
  return {
    _id: getId(value),
    ...Object.fromEntries(fields.map((field) => [field, value[field] || '']))
  };
};

const serializeAttachment = (attachment) => {
  if (!attachment) return null;
  return {
    originalName: attachment.originalName,
    mimeType: attachment.mimeType,
    size: attachment.size
  };
};

const serializeGrading = (grading) => {
  if (!grading?.enabled || !grading.assessment) return null;
  const assessment = grading.assessment;
  return {
    enabled: true,
    assessment: serializeReference(assessment, [
      'module', 'className', 'assessmentType', 'term', 'maximumMarks',
      'assessmentNumber', 'description'
    ])
  };
};

const serializeHomework = (homework, { includeAudience = false } = {}) => {
  const serialized = {
    _id: getId(homework),
    title: homework.title,
    module: serializeReference(homework.module, ['name', 'code']),
    className: homework.className,
    targetType: homework.targetType,
    recipientCount: Array.isArray(homework.assignedStudents) ? homework.assignedStudents.length : 0,
    instructions: homework.instructions || '',
    attachment: serializeAttachment(homework.attachment),
    grading: serializeGrading(homework.grading),
    createdBy: serializeReference(homework.createdBy, ['name']),
    createdAt: homework.createdAt
  };

  if (includeAudience) {
    serialized.audience = homework.targetType === 'class' ? 'Whole class' : 'Individual assignment';
    return serialized;
  }

  serialized.targetStudent = serializeReference(homework.targetStudent, ['name', 'studentId']);
  return serialized;
};

module.exports = {
  MAX_ATTACHMENT_SIZE,
  MAX_ORIGINAL_NAME_LENGTH,
  HOMEWORK_UPLOAD_DIRECTORY,
  ATTACHMENT_MIME_TYPES,
  ALLOWED_ATTACHMENT_EXTENSIONS,
  sanitizeOriginalFilename,
  getAttachmentTypeError,
  validateAttachmentFile,
  validateHomeworkInput,
  generateStoredName,
  isSafeStoredName,
  getHomeworkAttachmentPath,
  writeHomeworkAttachment,
  readHomeworkAttachment,
  deleteHomeworkAttachment,
  serializeHomework,
  isValidObjectId
};
