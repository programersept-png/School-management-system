const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { handleHomeworkUploadError } = require('./middleware/homeworkUpload');
const ensureAttendanceSubjectIndex = require('./utils/ensureAttendanceSubjectIndex');
require('dotenv').config();

const PORT = Number(process.env.PORT || 5001);
const MONGO_URI = process.env.MONGO_URI?.trim();
const JWT_SECRET = process.env.JWT_SECRET?.trim();

const app = express();

// Middleware
app.use(cors());
// Parent SMS broadcasts can carry individualized messages for up to 1,500 recipients.
app.use(express.json({ limit: '10mb' }));

// Mount Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/teacher', require('./routes/teacher'));
app.use('/api/dean-studies', require('./routes/deanStudies'));
app.use('/api/headmaster', require('./routes/headmaster'));
app.use('/api/admission', require('./routes/admission'));
app.use('/api/student-directory', require('./routes/studentDirectory'));
app.use('/api/super-admin', require('./routes/superAdmin'));
app.use('/api/dean-discipline', require('./routes/deanDiscipline'));
app.use('/api/student', require('./routes/student'));
app.use('/api/online-assessments', require('./routes/onlineAssessments'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/parent-sms', require('./routes/parentSms'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/ml', require('./routes/ml'));
app.use('/api/chatbot', require('./routes/chatbot'));

// Health Check
app.get('/', (req, res) => res.send('Mubuga SMS API is running...'));

app.use(handleHomeworkUploadError);
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : 500;
  res.status(status).json({ message: status === 500 ? 'Internal server error' : error.message });
});

// Database Connection & Server Start
const startServer = async () => {
  const missingConfig = [];
  if (!MONGO_URI) missingConfig.push('MONGO_URI');
  if (!JWT_SECRET) missingConfig.push('JWT_SECRET');
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    missingConfig.push('PORT (must be a number between 1 and 65535)');
  }

  if (missingConfig.length) {
    throw new Error(`Backend configuration error: set ${missingConfig.join(', ')} in backend/.env.`);
  }

  await mongoose.connect(MONGO_URI);
  await ensureAttendanceSubjectIndex();
  console.log('MongoDB connected successfully');
  return app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`Backend startup failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { app, startServer };
