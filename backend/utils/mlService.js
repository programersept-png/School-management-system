const SERVICE_URL = process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000';
const SERVICE_KEY = process.env.ML_SERVICE_KEY || 'mubuga-local-ml-service';
const SERVICE_TIMEOUT = Number(process.env.ML_SERVICE_TIMEOUT_MS || 4000);

const request = async (path, payload, timeoutMs = SERVICE_TIMEOUT) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${SERVICE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ML-Service-Key': SERVICE_KEY
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.detail || 'ML service request failed');
      error.status = response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('ML service request timed out');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const roundToOne = (value) => Math.round(value * 10) / 10;

const analyzeMarksLocally = (records) => {
  const subjectsByStudent = new Map();
  const studentsById = new Map();

  records.forEach((record) => {
    studentsById.set(record.student_id, {
      student_id: record.student_id,
      student_name: record.student_name,
      class_name: record.class_name || ''
    });
    if (!subjectsByStudent.has(record.student_id)) subjectsByStudent.set(record.student_id, new Map());
    const subjects = subjectsByStudent.get(record.student_id);
    if (!subjects.has(record.subject)) subjects.set(record.subject, []);
    subjects.get(record.subject).push(record.percentage);
  });

  const riskRank = { low: 0, moderate: 1, high: 2, insufficient_data: 3 };
  const students = [...studentsById.values()].map((student) => {
    const subjectInsights = [...subjectsByStudent.get(student.student_id).entries()]
      .map(([subject, percentages]) => {
        const dataPoints = percentages.length;
        const average = roundToOne(percentages.reduce((total, score) => total + score, 0) / dataPoints);
        const latest = roundToOne(percentages[dataPoints - 1]);
        let slope = 0;
        let predictedNext = null;
        let confidence = 0.2;
        let trend = 'insufficient_data';

        if (dataPoints >= 3) {
          const meanX = (dataPoints - 1) / 2;
          const meanY = percentages.reduce((total, score) => total + score, 0) / dataPoints;
          let covariance = 0;
          let variance = 0;
          percentages.forEach((score, index) => {
            covariance += (index - meanX) * (score - meanY);
            variance += (index - meanX) ** 2;
          });
          slope = variance ? covariance / variance : 0;
          predictedNext = roundToOne(Math.max(0, Math.min(100, latest + slope)));
          confidence = Math.round(Math.min(0.95, 0.45 + dataPoints * 0.1) * 100) / 100;
          trend = slope >= 1.5 ? 'improving' : slope <= -1.5 ? 'declining' : 'stable';
        }

        const risk = dataPoints < 3
          ? 'insufficient_data'
          : average < 40 || (slope <= -3 && latest < 50)
            ? 'high'
            : average < 55 || slope <= -1.5 ? 'moderate' : 'low';
        const recommendation = dataPoints < 3
          ? 'Collect more assessment results before making a prediction.'
          : risk === 'high'
            ? 'Schedule a progress review and provide targeted subject support.'
            : risk === 'moderate'
              ? 'Provide additional practice and monitor the next assessment.'
              : trend === 'improving'
                ? 'Continue the current study approach and reinforce good progress.'
                : 'Maintain the current study routine and review any difficult topics.';

        return { subject, average, latest, trend, risk, predicted_next: predictedNext, confidence, recommendation, data_points: dataPoints };
      })
      .sort((left, right) => left.subject.toLowerCase().localeCompare(right.subject.toLowerCase()));

    const studentRecords = records.filter((record) => record.student_id === student.student_id);
    const average = roundToOne(studentRecords.reduce((total, record) => total + record.percentage, 0) / studentRecords.length);
    const risk = subjectInsights.reduce((highest, insight) => (
      riskRank[insight.risk] > riskRank[highest] ? insight.risk : highest
    ), 'insufficient_data');
    return { ...student, average, risk, subjects: subjectInsights };
  }).sort((left, right) => left.class_name.localeCompare(right.class_name) || left.student_name.toLowerCase().localeCompare(right.student_name.toLowerCase()));

  return { model_version: 'marks-linear-regression-local-v1', records_analyzed: records.length, students };
};

const analyzeMarks = async (records) => {
  try {
    return await request('/analyze/marks', { records });
  } catch {
    // Keep the headmaster's insights available when the optional Python service is stopped.
    return analyzeMarksLocally(records);
  }
};
const classifyMessage = (text, examples = []) => request('/classify/message', { text, examples });
const detectIntent = (text) => request('/chatbot/intent', { text });
const suggestReportComments = (context) => request('/report-card/comments', { context });
const gradeAnswer = (payload) => request('/grade/answer', payload, 15000);

module.exports = { analyzeMarks, analyzeMarksLocally, classifyMessage, detectIntent, gradeAnswer, suggestReportComments };
