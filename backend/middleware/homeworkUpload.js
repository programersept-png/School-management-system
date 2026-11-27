const multer = require('multer');
const {
  MAX_ATTACHMENT_SIZE,
  getAttachmentTypeError,
  sanitizeOriginalFilename
} = require('../utils/homework');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_SIZE,
    files: 1,
    fields: 6,
    parts: 7,
    fieldSize: 32 * 1024,
    fieldNameSize: 100
  },
  fileFilter: (req, file, callback) => {
    const validationError = getAttachmentTypeError(file.originalname, file.mimetype);
    if (validationError) {
      const error = new Error(validationError);
      error.code = 'INVALID_ATTACHMENT_TYPE';
      return callback(error);
    }

    file.originalname = sanitizeOriginalFilename(file.originalname);
    return callback(null, true);
  }
});

const handleHomeworkUploadError = (error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        message: 'Attachment must be 10 MB or smaller.',
        fields: { attachment: 'Choose a file of 10 MB or smaller.' }
      });
    }
    if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        message: 'Only one attachment is allowed.',
        fields: { attachment: 'Attach only one file.' }
      });
    }
    return res.status(400).json({ message: 'Homework form data is invalid or too large.' });
  }

  if (error?.code === 'INVALID_ATTACHMENT_TYPE') {
    return res.status(400).json({
      message: error.message,
      fields: { attachment: error.message }
    });
  }

  return next(error);
};

module.exports = {
  uploadHomework: upload.single('attachment'),
  handleHomeworkUploadError
};
