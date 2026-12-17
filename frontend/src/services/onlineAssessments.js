import api from './api';

const ROOT = '/online-assessments';

const unwrap = (response) => response.data;

export const onlineAssessmentApi = {
  teacherList: () => api.get(`${ROOT}/teacher/assessments`).then(unwrap),
  teacherCreate: (payload) => api.post(`${ROOT}/teacher/assessments`, payload).then(unwrap),
  teacherUpdate: (assessmentId, payload) => api.put(`${ROOT}/teacher/assessments/${encodeURIComponent(assessmentId)}`, payload).then(unwrap),
  teacherOpen: (assessmentId) => api.post(`${ROOT}/teacher/assessments/${encodeURIComponent(assessmentId)}/open`).then(unwrap),
  teacherSubmissions: (assessmentId) => api.get(`${ROOT}/teacher/assessments/${encodeURIComponent(assessmentId)}/submissions`).then(unwrap),
  teacherAiReview: (assessmentId, submissionId) => api.post(
    `${ROOT}/teacher/assessments/${encodeURIComponent(assessmentId)}/submissions/${encodeURIComponent(submissionId)}/ai-review`
  ).then(unwrap),
  teacherReview: (assessmentId, submissionId, payload) => api.patch(
    `${ROOT}/teacher/assessments/${encodeURIComponent(assessmentId)}/submissions/${encodeURIComponent(submissionId)}/review`,
    payload
  ).then(unwrap),
  teacherPublish: (assessmentId) => api.post(`${ROOT}/teacher/assessments/${encodeURIComponent(assessmentId)}/publish`).then(unwrap),
  teacherReopen: (assessmentId, payload) => api.post(`${ROOT}/teacher/assessments/${encodeURIComponent(assessmentId)}/reopen`, payload).then(unwrap),
  studentList: () => api.get(`${ROOT}/student/assessments`).then(unwrap),
  studentAttempt: (assessmentId) => api.get(`${ROOT}/student/assessments/${encodeURIComponent(assessmentId)}`).then(unwrap),
  studentSaveDraft: (assessmentId, payload) => api.put(`${ROOT}/student/assessments/${encodeURIComponent(assessmentId)}/draft`, payload).then(unwrap),
  studentUpload: (assessmentId, formData, onUploadProgress) => api.post(
    `${ROOT}/student/assessments/${encodeURIComponent(assessmentId)}/attachments`,
    formData,
    { onUploadProgress }
  ).then(unwrap),
  studentSubmit: (assessmentId, version) => api.post(
    `${ROOT}/student/assessments/${encodeURIComponent(assessmentId)}/submit`,
    { version }
  ).then(unwrap),
  studentResult: (assessmentId) => api.get(`${ROOT}/student/assessments/${encodeURIComponent(assessmentId)}/result`).then(unwrap),
  attachment: (downloadUrl, { inline = false, responseType = 'blob' } = {}) => {
    const separator = downloadUrl.includes('?') ? '&' : '?';
    const url = inline ? `${downloadUrl}${separator}inline=true` : downloadUrl;
    return api.get(url, { responseType });
  }
};

export const getOnlineAssessmentError = (error, fallback) => (
  error?.response?.data?.message || error?.message || fallback
);

export const formatAssessmentDate = (value, includeTime = false) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, includeTime
    ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { year: 'numeric', month: 'short', day: 'numeric' });
};

export const formatFileSize = (size) => {
  const bytes = Number(size);
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size unavailable';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / (1024 ** unitIndex);
  return `${value.toFixed(unitIndex === 0 ? 0 : 1).replace(/\.0$/, '')} ${units[unitIndex]}`;
};

export const formatDuration = (minutes) => {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return 'No time limit';
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const remainder = value % 60;
  return remainder ? `${hours} hr ${remainder} min` : `${hours} hr`;
};

export const formatCountdown = (totalSeconds) => {
  const seconds = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return [hours, minutes, remainingSeconds].map((part) => String(part).padStart(2, '0')).join(':');
};
