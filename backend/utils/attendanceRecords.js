const getRecordDateKey = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const getRecordTimestamp = (record) => {
  const timestamp = new Date(record.updatedAt || record.createdAt || record.date || 0).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
};

const isDeanOfStudiesRecord = (record) => (
  record.markedByRole === 'dean_of_studies' || record.source === 'dean_of_studies'
);

const selectAuthoritativeAttendance = (records = []) => {
  const byStudentAndDate = new Map();
  records.forEach((record) => {
    const studentId = String(record.student?._id || record.student || '');
    const dateKey = getRecordDateKey(record.date);
    if (!studentId || !dateKey) return;
    const key = `${studentId}|${dateKey}`;
    const current = byStudentAndDate.get(key);
    const recordAuthority = isDeanOfStudiesRecord(record) ? 1 : 0;
    const currentAuthority = current ? (isDeanOfStudiesRecord(current) ? 1 : 0) : -1;
    if (!current
      || recordAuthority > currentAuthority
      || (recordAuthority === currentAuthority && getRecordTimestamp(record) >= getRecordTimestamp(current))) {
      byStudentAndDate.set(key, record);
    }
  });
  return [...byStudentAndDate.values()];
};

module.exports = {
  getRecordDateKey,
  isDeanOfStudiesRecord,
  selectAuthoritativeAttendance
};
