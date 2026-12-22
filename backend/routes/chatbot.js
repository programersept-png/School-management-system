const express = require('express');
const Attendance = require('../models/Attendance');
const Mark = require('../models/Mark');
const ModuleAssignment = require('../models/ModuleAssignment');
const Student = require('../models/Student');
const { getVisibleStudentMarkFilter } = require('../utils/assessmentVisibility');
const { protect } = require('../middleware/authMiddleware');
const { analyzeMarks, detectIntent } = require('../utils/mlService');
const { selectAuthoritativeAttendance } = require('../utils/attendanceRecords');

const router = express.Router();

router.use(protect);

const percentageFor = (mark) => {
  const totalMarks = mark.totalMarks ?? 100;
  return totalMarks > 0 ? Math.round((mark.marks / totalMarks) * 1000) / 10 : null;
};

const academicRecordsReply = async ({ user, text, slots = {} }) => {
  const query = {};
  if (user.role === 'student') {
    query.student = user.id;
    Object.assign(query, await getVisibleStudentMarkFilter());
  } else if (user.role === 'teacher') {
    // Teachers only see records they entered through this assistant.
    query.enteredBy = user.id;
  }

  const requestedStudentId = text.match(/\bSTU\d{4,}\b/i)?.[0];
  if (requestedStudentId && user.role !== 'student') {
    const student = await Student.findOne({ studentId: requestedStudentId.toUpperCase() }).select('_id name class').lean();
    if (!student) return `I could not find a student with ID ${requestedStudentId.toUpperCase()}.`;
    query.student = student._id;
  }
  if (slots.class && user.role !== 'student') {
    const studentsInClass = await Student.find({ class: new RegExp(`^${slots.class}$`, 'i') }).select('_id').lean();
    if (!studentsInClass.length) return `I could not find students in ${slots.class}.`;
    const classIds = studentsInClass.map(({ _id }) => _id);
    if (query.student && !classIds.some((id) => String(id) === String(query.student))) {
      return `That student is not in ${slots.class}.`;
    }
    if (!query.student) query.student = { $in: classIds };
  }
  if (slots.term) query.term = slots.term;

  const marks = await Mark.find(query)
    .populate('student', 'name studentId class')
    .select('student subject term marks totalMarks createdAt')
    .sort({ createdAt: 1, _id: 1 })
    .limit(5000)
    .lean();
  let records = marks.flatMap((mark) => {
    const percentage = percentageFor(mark);
    if (!mark.student || percentage === null || percentage < 0 || percentage > 100) return [];
    return [{
      student_id: mark.student.studentId || String(mark.student._id),
      student_name: mark.student.name,
      class_name: mark.student.class || '',
      subject: mark.subject,
      term: mark.term || '',
      percentage,
      assessed_at: mark.createdAt
    }];
  });
  const requestedSubject = marks.find((mark) => mark.subject && text.toLowerCase().includes(mark.subject.toLowerCase()))?.subject;
  if (requestedSubject) records = records.filter((record) => record.subject === requestedSubject);
  if (!records.length) {
    return slots.term ? `No academic marks are recorded for ${slots.term} yet.` : 'No academic marks are recorded for the selected records yet.';
  }

  let analysis;
  try {
    analysis = await analyzeMarks(records);
  } catch {
    analysis = null;
  }
  let students = analysis?.students || [];
  if (!students.length) {
    const grouped = new Map();
    records.forEach((record) => {
      if (!grouped.has(record.student_id)) grouped.set(record.student_id, {
        student_id: record.student_id,
        student_name: record.student_name,
        class_name: record.class_name,
        percentages: [],
        subjects: new Map()
      });
      const student = grouped.get(record.student_id);
      student.percentages.push(record.percentage);
      const subject = student.subjects.get(record.subject) || { values: [] };
      subject.values.push(record.percentage);
      student.subjects.set(record.subject, subject);
    });
    students = [...grouped.values()].map((student) => {
      const subjects = [...student.subjects.entries()].map(([subject, value]) => {
        const average = Math.round((value.values.reduce((sum, mark) => sum + mark, 0) / value.values.length) * 10) / 10;
        return { subject, average, trend: 'insufficient_data', risk: average < 40 ? 'high' : average < 55 ? 'moderate' : 'low', predicted_next: null };
      });
      return {
        ...student,
        average: Math.round((student.percentages.reduce((sum, mark) => sum + mark, 0) / student.percentages.length) * 10) / 10,
        subjects
      };
    });
  }
  const subjectTotals = new Map();
  students.forEach((student) => student.subjects.forEach((subject) => {
    const current = subjectTotals.get(subject.subject) || { sum: 0, count: 0, risk: 'low' };
    current.sum += subject.average;
    current.count += 1;
    if (subject.risk === 'high' || (subject.risk === 'moderate' && current.risk !== 'high')) current.risk = subject.risk;
    subjectTotals.set(subject.subject, current);
  }));
  const subjectSummary = [...subjectTotals.entries()]
    .map(([subject, value]) => ({ subject, average: Math.round((value.sum / value.count) * 10) / 10, risk: value.risk }))
    .sort((a, b) => a.average - b.average);
  const overall = Math.round((records.reduce((sum, record) => sum + record.percentage, 0) / records.length) * 10) / 10;
  const weakest = subjectSummary.filter((item) => item.risk === 'high' || item.risk === 'moderate' || item.average < 55).slice(0, 4);
  const topSubjects = subjectSummary.slice(-3).reverse();

  if (query.student && !Array.isArray(query.student)) {
    const student = students[0];
    if (!student) return 'No academic marks are recorded for that student yet.';
    const subjects = student.subjects.map((item) => `${item.subject}: ${item.average}% (${item.trend.replaceAll('_', ' ')})`).join('; ');
    const support = student.subjects.filter((item) => item.risk === 'high' || item.risk === 'moderate');
    const nextStep = support.length
      ? ` Subjects needing support: ${support.map((item) => `${item.subject} (${item.risk} risk)`).join(', ')}.`
      : ' No subject is currently flagged for extra support.';
    const predictions = student.subjects.filter((item) => item.predicted_next !== null)
      .map((item) => `${item.subject}: ${item.predicted_next}%`).join(', ');
    return `${student.student_name}'s recorded average is ${student.average}%. By subject: ${subjects}.${nextStep}${predictions ? ` Estimated next results based on recorded trends: ${predictions}.` : ' More assessment results are needed before the system can estimate subject trends.'}`;
  }

  const scope = slots.class ? ` in ${slots.class}` : user.role === 'teacher' ? ' across marks you entered' : ' across the selected school records';
  const supportText = weakest.length
    ? `Subjects to review: ${weakest.map((item) => `${item.subject} (${item.average}%, ${item.risk} risk)`).join('; ')}.`
    : 'No subject is currently flagged for extra support.';
  const strongText = topSubjects.length ? ` Strongest recorded subjects: ${topSubjects.map((item) => `${item.subject} (${item.average}%)`).join('; ')}.` : '';
  return `Academic summary${scope}: ${records.length} results across ${students.length} student(s), with an overall average of ${overall}%. ${supportText}${strongText} These results describe recorded marks and should be reviewed by school staff before making support decisions.`;
};

const studentAttendanceReply = async (studentId) => {
  const records = selectAuthoritativeAttendance(await Attendance.find({ student: studentId })
    .select('date status source markedByRole updatedAt createdAt')
    .sort({ date: -1 })
    .limit(1000)
    .lean());
  if (!records.length) return 'No attendance entries have been recorded for you yet.';

  const byDate = new Map();
  records.forEach((record) => {
    const key = new Date(record.date).toISOString().slice(0, 10);
    if (!byDate.has(key)) byDate.set(key, record.status);
  });
  const counts = { Present: 0, Late: 0, Absent: 0 };
  byDate.forEach((status) => {
    if (status in counts) counts[status] += 1;
  });
  return `Your recent attendance shows ${counts.Present} present day(s), ${counts.Late} late day(s), and ${counts.Absent} absent day(s).`;
};

const studentPositionReply = async (studentId) => {
  const student = await Student.findById(studentId).select('position class').lean();
  if (!student) return 'Your student record could not be found.';
  return `Your recorded position in ${student.class || 'your class'} is ${student.position}.`;
};

const studentTimetableReply = async (studentId) => {
  const student = await Student.findById(studentId).select('class').lean();
  if (!student) return 'Your student record could not be found.';
  const assignments = await ModuleAssignment.find({ className: student.class })
    .populate('module', 'name code')
    .populate('teacher', 'name')
    .select('module teacher')
    .limit(20)
    .lean();
  if (!assignments.length) return 'No class module assignments have been published yet.';
  const modules = assignments.map((assignment) => (
    `${assignment.module?.name || 'Module'}${assignment.teacher?.name ? ` with ${assignment.teacher.name}` : ''}`
  )).join(', ');
  return `The portal does not store period times. Your class module assignments are: ${modules}.`;
};

const teacherTimetableReply = async (teacherId) => {
  const assignments = await ModuleAssignment.find({ teacher: teacherId })
    .populate('module', 'name code')
    .select('module className')
    .limit(20)
    .lean();
  if (!assignments.length) return 'No teaching assignments have been published for you yet.';
  const details = assignments.map((assignment) => (
    `${assignment.module?.name || 'Module'} for ${assignment.className}`
  )).join(', ');
  return `The portal does not store period times. Your teaching assignments are: ${details}.`;
};

const guidanceReply = (intent, role) => {
  if (intent === 'greeting') return 'Hello! Tell me what you need help with in the school portal.';
  if (intent === 'identity') return 'I’m the Mubuga school assistant. I can explain portal tasks and retrieve only the school records you are authorized to view.';
  if (intent === 'thanks') return 'You’re welcome! I’m here whenever you need help with the portal.';
  if (intent === 'goodbye') return 'Goodbye! Use Help & Support if you need further assistance.';
  if (intent === 'messages') return 'Open Messages, choose a recipient, write your message, and send it. Use the inbox to read replies.';
  if (intent === 'reports') return role === 'student'
    ? 'Open Reports and choose Download CSV to export your assessment results.'
    : `I see. Your system currently has four export formats:\n\n`
      + `PDF | Portable Document Format | Print or share student report cards.\n`
      + `Excel | Spreadsheet | View, calculate, edit and analyze marks.\n`
      + `SMS | Short Message Service | Send student results or summaries to parents by phone.\n`
      + `JSON | JavaScript Object Notation | Exchange student results between your web application, mobile app and API.\n\n`
      + `Open the reports section, generate the learner report card, and select the format you need.`;
  if (intent === 'assessments') return role === 'teacher'
    ? 'Open Assessments to create an assessment, then use Manage Marks to enter and save student scores.'
    : 'Assessments are created by teachers. Open the academic report sections to review results.';
  if (intent === 'behaviour') return role === 'student'
    ? 'Open Behaviour to review your status and recorded incidents.'
    : 'Open Behaviour Overview or Discipline Records to review behaviour information.';
  if (intent === 'profile') return role === 'admission_officer'
    ? 'Open Profile & Preferences to update your display name, profile picture, theme, or password.'
    : 'Open Settings to update your profile or password where available.';
  if (intent === 'classes') return role === 'admission_officer'
    ? 'Open Class Assignment to place students in a class and academic year.'
    : role === 'teacher'
    ? 'Open My Classes to review your assigned classes and modules.'
    : 'Open Classes or Student Records to review class information.';
  if (intent === 'staff') return role === 'headmaster'
    ? 'Open Staff Management to register staff. New accounts remain pending until the Super Admin approves them.'
    : role === 'super_admin'
      ? 'Open Staff Management to approve pending staff, manage account access, or create staff including a headmaster.'
      : 'The headmaster registers staff accounts, and the Super Admin approves and manages staff access.';
  if (intent === 'marks') return role === 'student'
    ? 'Open My Marks to review your assessment results and subject averages.'
    : role === 'teacher'
      ? 'Open Manage Marks to review the scores you entered.'
      : 'Open Student Marks Report or Marks Insights to review academic performance.';
  if (intent === 'attendance') return role === 'student'
    ? 'Open Attendance to review the entries recorded by school staff.'
    : 'Open the attendance section for your role to review or record attendance.';
  if (intent === 'position') return role === 'student'
    ? 'Open My Profile to review your recorded class position.'
    : 'Student positions are available in the student record sections for authorized staff.';
  if (intent === 'timetable') return role === 'teacher'
    ? 'Open My Classes to review your teaching assignments.'
    : 'Open My Classes to review your class module assignments.';
  if (intent === 'help') return 'I can help with marks, attendance, position, timetable, messages, reports, assessments, behaviour, and account settings.';
  return 'I can help with portal tasks and authorized school records. Try asking about marks, attendance, messages, reports, or settings.';
};

const fallbackIntent = (text) => {
  if (/^(hi|hello|hey|muraho|bonjour)\b/i.test(text)) return 'greeting';
  if (includesAny(text, ['who are you', 'your name'])) return 'identity';
  if (includesAny(text, ['thank', 'thanks'])) return 'thanks';
  if (includesAny(text, ['attendance', 'absent', 'present', 'late'])) return 'attendance';
  if (includesAny(text, ['position', 'rank'])) return 'position';
  if (includesAny(text, ['timetable', 'schedule'])) return 'timetable';
  if (includesAny(text, ['message', 'inbox', 'contact'])) return 'messages';
  if (includesAny(text, ['report', 'download', 'export', 'csv'])) return 'reports';
  if (includesAny(text, ['assessment', 'assignment', 'quiz', 'exam'])) return 'assessments';
  if (includesAny(text, ['behaviour', 'behavior', 'incident', 'discipline'])) return 'behaviour';
  if (includesAny(text, ['profile', 'password', 'account', 'setting'])) return 'profile';
  if (includesAny(text, ['class', 'student record'])) return 'classes';
  if (includesAny(text, ['staff', 'teacher account'])) return 'staff';
  if (includesAny(text, ['mark', 'score', 'grade', 'result', 'performance', 'support subject', 'need support', 'weak subject', 'struggling', 'academic summary', 'summar', 'predict'])) return 'marks';
  if (includesAny(text, ['help', 'how do i', 'what can you'])) return 'help';
  if (includesAny(text, ['bye', 'goodbye'])) return 'goodbye';
  return 'unknown';
};

const includesAny = (text, terms) => terms.some((term) => text.includes(term));

router.post('/message', async (req, res) => {
  const message = req.body?.message;
  if (typeof message !== 'string' || !message.trim() || message.trim().length > 500) {
    return res.status(400).json({ message: 'Enter a question of 500 characters or fewer' });
  }

  const text = message.trim();
  let intentResult;
  try {
    intentResult = await detectIntent(text);
  } catch {
    intentResult = { intent: fallbackIntent(text), confidence: 0, slots: {}, source: 'fallback' };
  }

  try {
    let reply;
    if (intentResult.intent === 'marks') {
      reply = await academicRecordsReply({ user: req.user, text, slots: intentResult.slots || {} });
    } else if (req.user.role === 'student' && intentResult.intent === 'attendance') {
      reply = await studentAttendanceReply(req.user.id);
    } else if (req.user.role === 'student' && intentResult.intent === 'position') {
      reply = await studentPositionReply(req.user.id);
    } else if (req.user.role === 'student' && intentResult.intent === 'timetable') {
      reply = await studentTimetableReply(req.user.id);
    } else if (req.user.role === 'teacher' && intentResult.intent === 'timetable') {
      reply = await teacherTimetableReply(req.user.id);
    } else {
      reply = guidanceReply(intentResult.intent, req.user.role);
    }

    res.json({ reply, intent: intentResult.intent, confidence: intentResult.confidence });
  } catch (error) {
    console.error('Unable to answer chatbot question:', error.message);
    res.status(500).json({ message: 'Unable to answer the question right now' });
  }
});

module.exports = router;
