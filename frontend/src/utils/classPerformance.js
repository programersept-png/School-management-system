const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const getAverage = (student) => student.averagePercentage ?? student.average ?? null;
const getStudentId = (student) => student.studentId || student.schoolStudentId || '';
const getRecordCount = (student) => student.markRecords ?? student.assessments ?? 0;

const toRows = (students) => [
  ['Rank', 'Student', 'Student ID', 'Average (%)', 'Mark records'],
  ...students.map((student, index) => [
    index + 1,
    student.name,
    getStudentId(student),
    getAverage(student) ?? '',
    getRecordCount(student)
  ])
];

export const downloadClassPerformance = (className, students) => {
  const csv = toRows(students)
    .map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
  const blobUrl = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `${className.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-performance.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 0);
};

export const printClassPerformance = (className, students) => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;
  const bodyRows = students.map((student, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(student.name)}</td><td>${escapeHtml(getStudentId(student) || '—')}</td><td>${getAverage(student) ?? '—'}%</td><td>${getRecordCount(student)}</td></tr>`).join('');
  printWindow.document.open();
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(className)} class performance</title><style>body{font-family:Arial,sans-serif;color:#1e293b;margin:36px}h1{font-size:24px;margin:0 0 6px}p{color:#64748b;margin:0 0 22px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:10px;text-align:left;border:1px solid #cbd5e1}th{background:#f1f5f9}footer{margin-top:20px;color:#64748b;font-size:10px}@media print{body{margin:12mm}}</style></head><body><h1>${escapeHtml(className)} class performance</h1><p>Student averages ranked from highest to lowest · Generated ${new Date().toLocaleString()}</p><table><thead><tr><th>Rank</th><th>Student</th><th>Student ID</th><th>Average</th><th>Mark records</th></tr></thead><tbody>${bodyRows || '<tr><td colspan="5">No assessed students in this class.</td></tr>'}</tbody></table><footer>School performance report</footer></body></html>`);
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => printWindow.print(), 250);
};

export const printAllClassPerformance = (classes) => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;
  const summaryRows = classes.map((item) => `<tr><td>${escapeHtml(item.className)}</td><td>${item.averagePercentage == null ? '—' : `${item.averagePercentage}%`}</td><td>${item.passRate == null ? '—' : `${item.passRate}%`}</td><td>${item.studentsWithMarks || 0}</td><td>${escapeHtml(item.topStudent?.name || '—')}</td><td>${escapeHtml(item.lowestStudent?.name || '—')}</td></tr>`).join('');
  const rankingRows = classes.flatMap((item) => (item.students || []).map((student, index) => `<tr><td>${escapeHtml(item.className)}</td><td>${index + 1}</td><td>${escapeHtml(student.name)}</td><td>${escapeHtml(getStudentId(student) || '—')}</td><td>${getAverage(student) ?? '—'}%</td><td>${getRecordCount(student)}</td></tr>`)).join('');
  printWindow.document.open();
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>All classes performance report</title><style>body{font-family:Arial,sans-serif;color:#1e293b;margin:36px}h1{font-size:24px;margin:0 0 6px}h2{font-size:17px;margin:28px 0 10px}p{color:#64748b;margin:0 0 22px}table{width:100%;border-collapse:collapse;font-size:11px}th,td{padding:8px;text-align:left;border:1px solid #cbd5e1}th{background:#f1f5f9}footer{margin-top:20px;color:#64748b;font-size:10px}@media print{body{margin:12mm}h2{break-after:avoid}}</style></head><body><h1>All classes performance report</h1><p>Classes are listed in dashboard order · Generated ${new Date().toLocaleString()}</p><h2>Class overview</h2><table><thead><tr><th>Class</th><th>Average</th><th>Pass rate</th><th>Students with marks</th><th>Highest average</th><th>Lowest average</th></tr></thead><tbody>${summaryRows || '<tr><td colspan="6">No classes are available.</td></tr>'}</tbody></table><h2>Student rankings by class</h2><table><thead><tr><th>Class</th><th>Rank</th><th>Student</th><th>Student ID</th><th>Average</th><th>Mark records</th></tr></thead><tbody>${rankingRows || '<tr><td colspan="6">No assessed students are available.</td></tr>'}</tbody></table><footer>School performance report</footer></body></html>`);
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => printWindow.print(), 250);
};
