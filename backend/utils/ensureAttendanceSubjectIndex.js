const Attendance = require('../models/Attendance');

const ensureAttendanceSubjectIndex = async () => {
  await Attendance.updateMany({ subject: { $exists: false } }, { $set: { subject: '' } });
  const indexes = await Attendance.collection.indexes();
  const legacyIndex = indexes.find((index) => (
    index.unique
    && Object.keys(index.key || {}).join(',') === 'student,markedBy,date'
  ));
  if (legacyIndex) await Attendance.collection.dropIndex(legacyIndex.name);
  await Attendance.collection.createIndex(
    { student: 1, markedBy: 1, date: 1, subject: 1 },
    { unique: true, name: 'student_1_markedBy_1_date_1_subject_1' }
  );
};

module.exports = ensureAttendanceSubjectIndex;
