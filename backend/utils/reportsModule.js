const mongoose = require('mongoose');
const ReportSettings = require('../models/ReportSettings');
const Attendance = require('../models/Attendance');
const ConductMark = require('../models/ConductMark');
const Incident = require('../models/Incident');
const Mark = require('../models/Mark');
const Module = require('../models/Module');
const ModuleAssignment = require('../models/ModuleAssignment');
const Trade = require('../models/Trade');
const SchoolClass = require('../models/SchoolClass');
const Student = require('../models/Student');
const LearnerReportComment = require('../models/LearnerReportComment');
const { COMMENT_FIELDS, selectApprovedComment, serializeApprovedComment } = require('./reportComments');
const { MAX_LOGO_DATA_URL_LENGTH, MAX_LOGO_IMAGE_BYTES, normalizeImageValue } = require('./imageValidation');
const { selectAuthoritativeAttendance } = require('./attendanceRecords');

const REPORT_TERMS = ['Term 1', 'Term 2', 'Term 3'];
const REPORT_FORMATS = ['PDF', 'Excel', 'SMS', 'JSON'];
const PUBLISHABLE_OPTIONS = ['Yes', 'No'];
const TARGET_TYPES = ['Student', 'Class', 'School'];
const REPORT_STATUSES = ['Pending', 'Processing', 'Successful', 'Failed'];
const ANNUAL_REPORT_CATEGORIES = new Set(['annual', 'reb', 'rtb']);
const EXTERNAL_REPORT_CATEGORIES = new Set(['nesa', 'reb', 'rtb']);
const CLASS_SUMMARY_REPORTS = new Set([
  'periodic-reports',
  'termly-reports',
  'assessment-performance-report',
  'nesa-comprehensive-assessment-report',
  'summarized-nesa-report',
  'reb-annual-reports',
  'rtb-reports'
]);
const STUDENT_CARD_REPORTS = new Set([
  'student-periodic-report',
  'student-termly-report',
  'detailed-nesa-report',
  'reb-annual-report-card',
  'rtb-report-card'
]);
const MODULE_DETAIL_REPORTS = new Set([
  'assessment-performance-report',
  'detailed-assessment-report',
  'nesa-comprehensive-assessment-report',
  'annual-class-proclamation'
]);
const GENERATE_FIELDS = [
  'category',
  'reportType',
  'format',
  'publishable',
  'targetType',
  'status',
  'reportingDate',
  'academicYear',
  'term',
  'className',
  'studentId'
];
const SETTINGS_FIELDS = [
  'schoolName',
  'address',
  'phone',
  'email',
  'motto',
  'logoUrl',
  'headteacherName',
  'classTeacherRemarks',
  'gradingScale',
  'excelFormat'
];

const REPORT_CATEGORIES = [
  {
    value: 'attendance',
    label: 'Attendance',
    reports: [
      { value: 'student-attendance-reports', label: 'Student Attendance Reports', targetTypes: ['Student'] },
      { value: 'attendance-records', label: 'Attendance Records', targetTypes: ['Class'] },
      { value: 'attendance-overview', label: 'Attendance Overview', targetTypes: ['School', 'Class'] }
    ]
  },
  {
    value: 'periodic',
    label: 'Periodic',
    reports: [
      { value: 'periodic-reports', label: 'Periodic Reports', targetTypes: ['Class'] },
      { value: 'student-periodic-report', label: 'Student Periodic Report', targetTypes: ['Student', 'Class'] }
    ]
  },
  {
    value: 'termly',
    label: 'Termly',
    reports: [
      { value: 'termly-reports', label: 'Termly Reports', targetTypes: ['Class'] },
      { value: 'student-termly-report', label: 'Student Termly Report', targetTypes: ['Student', 'Class'] }
    ]
  },
  {
    value: 'assessment',
    label: 'Assessment',
    reports: [
      { value: 'assessment-performance-report', label: 'Assessment Performance Report', targetTypes: ['School', 'Class'] },
      { value: 'detailed-assessment-report', label: 'Detailed Assessment Report', targetTypes: ['Class'] }
    ]
  },
  {
    value: 'nesa',
    label: 'NESA',
    reports: [
      { value: 'nesa-comprehensive-assessment-report', label: 'NESA Comprehensive Assessment Report', targetTypes: ['Class'] },
      { value: 'detailed-nesa-report', label: 'Detailed NESA Report', targetTypes: ['Student', 'Class'] },
      { value: 'summarized-nesa-report', label: 'Summarized NESA Report', targetTypes: ['Class'] }
    ]
  },
  {
    value: 'reb',
    label: 'REB',
    reports: [
      { value: 'reb-annual-reports', label: 'REB Annual Reports', targetTypes: ['Class'] },
      { value: 'reb-annual-report-card', label: 'REB Annual Report Card', targetTypes: ['Student', 'Class'] }
    ]
  },
  {
    value: 'rtb',
    label: 'RTB',
    reports: [
      { value: 'rtb-reports', label: 'RTB Reports', targetTypes: ['Class'] },
      { value: 'rtb-report-card', label: 'RTB Report Card', targetTypes: ['Student', 'Class'] }
    ]
  },
  {
    value: 'annual',
    label: 'Annual',
    reports: [
      { value: 'annual-class-discipline-marks-report', label: 'Annual Class Discipline Marks Report', targetTypes: ['Class'] },
      { value: 'annual-class-proclamation', label: 'Annual Class Proclamation', targetTypes: ['Class'] }
    ]
  }
];

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const normalizeKey = (value) => String(value ?? '').trim().toLowerCase();
const roundValue = (value) => Number.isFinite(value) ? Math.round((value + Number.EPSILON) * 10) / 10 : null;
const referenceId = (value) => String(value?._id ?? value ?? '');
const dateKey = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const isObjectId = (value) => (
  typeof value === 'string'
  && /^[a-f\d]{24}$/i.test(value)
  && mongoose.Types.ObjectId.isValid(value)
);

const isValidDateOnly = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const isValidAcademicYear = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{4}$/.test(value)) return false;
  const [start, end] = value.split('-').map(Number);
  return end === start + 1;
};

const getAcademicYear = (date = new Date()) => {
  const value = date instanceof Date ? date : new Date(date);
  const year = value.getUTCFullYear();
  const startYear = value.getUTCMonth() + 1 >= 8 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
};

const getAcademicYears = (date = new Date()) => {
  const currentStart = Number(getAcademicYear(date).slice(0, 4));
  return Array.from({ length: 5 }, (_, index) => {
    const start = currentStart + index - 2;
    return `${start}-${start + 1}`;
  });
};

const getTermForDate = (date = new Date()) => {
  const value = date instanceof Date ? date : new Date(date);
  const month = value.getUTCMonth() + 1;
  if (month >= 8 || month === 12) return 'Term 1';
  if (month >= 1 && month <= 4) return 'Term 2';
  return 'Term 3';
};

const getAcademicDateRange = (academicYear, term, category) => {
  if (!isValidAcademicYear(academicYear)) throw new Error('Choose a valid academic year.');
  const startYear = Number(academicYear.slice(0, 4));
  const endYear = startYear + 1;
  const wholeYear = ANNUAL_REPORT_CATEGORIES.has(category);
  const ranges = {
    'Term 1': [`${startYear}-08-01`, `${endYear}-01-01`],
    'Term 2': [`${endYear}-01-01`, `${endYear}-05-01`],
    'Term 3': [`${endYear}-05-01`, `${endYear}-08-01`]
  };
  const [start, end] = wholeYear
    ? [`${startYear}-08-01`, `${endYear}-08-01`]
    : ranges[term];
  if (!start || !end) throw new Error('Choose Term 1, Term 2, or Term 3.');
  return {
    start: new Date(`${start}T00:00:00.000Z`),
    end: new Date(`${end}T00:00:00.000Z`)
  };
};

const findReportDefinition = (category, reportType) => {
  const categoryDefinition = REPORT_CATEGORIES.find((item) => item.value === category);
  const report = categoryDefinition?.reports.find((item) => item.value === reportType);
  return categoryDefinition && report ? { categoryDefinition, report } : null;
};

const validateGenerateRequest = (body) => {
  if (!isRecord(body)) {
    return { error: 'Report details are required.', fields: { _form: 'Submit a valid report request.' } };
  }

  const fields = {};
  GENERATE_FIELDS.forEach((field) => {
    if (!Object.prototype.hasOwnProperty.call(body, field)) fields[field] = 'This field is required.';
  });
  const unknownFields = Object.keys(body).filter((field) => !GENERATE_FIELDS.includes(field));
  if (unknownFields.length) fields._form = `Unsupported field(s): ${unknownFields.join(', ')}.`;

  const definition = findReportDefinition(body.category, body.reportType);
  if (!REPORT_CATEGORIES.some((item) => item.value === body.category)) {
    fields.category = 'Choose a valid report category.';
  }
  if (typeof body.reportType !== 'string' || !REPORT_CATEGORIES.some((category) => (
    category.reports.some((report) => report.value === body.reportType)
  ))) {
    fields.reportType = 'Choose a valid report type.';
  } else if (!definition) {
    fields.reportType = 'The selected report type does not belong to the selected category.';
  }
  if (!REPORT_FORMATS.includes(body.format)) fields.format = 'Choose PDF, Excel, SMS, or JSON.';
  if (!PUBLISHABLE_OPTIONS.includes(body.publishable)) fields.publishable = 'Choose Yes or No.';
  if (!TARGET_TYPES.includes(body.targetType)) fields.targetType = 'Choose Student, Class, or School.';
  if (!REPORT_STATUSES.includes(body.status)) {
    fields.status = 'Choose Pending, Processing, Successful, or Failed as the requested status.';
  }
  if (!isValidDateOnly(body.reportingDate)) fields.reportingDate = 'Enter a real date in YYYY-MM-DD format.';
  else if (body.reportingDate > new Date().toISOString().slice(0, 10)) fields.reportingDate = 'Reporting date cannot be in the future.';
  if (!isValidAcademicYear(body.academicYear)) {
    fields.academicYear = 'Enter consecutive academic years in YYYY-YYYY format.';
  }
  if (!REPORT_TERMS.includes(body.term)) fields.term = 'Choose Term 1, Term 2, or Term 3.';

  const className = typeof body.className === 'string' ? body.className.trim() : '';
  const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
  if (typeof body.className !== 'string' || className.length > 100) {
    fields.className = 'Class name must be text of at most 100 characters.';
  }
  if (typeof body.studentId !== 'string' || (studentId && !isObjectId(studentId))) {
    fields.studentId = 'Student ID must be blank or a valid student ObjectId.';
  }
  if (definition && !definition.report.targetTypes.includes(body.targetType)) {
    fields.targetType = `${definition.report.label} does not support the ${body.targetType} target.`;
  }
  if (body.targetType === 'Student') {
    if (!className) fields.className = 'Choose the student’s class.';
    if (!studentId) fields.studentId = 'Choose a valid student.';
  }
  if (body.targetType === 'Class' && !className) fields.className = 'Choose a class.';

  if (Object.keys(fields).length) {
    return { error: Object.values(fields)[0], fields };
  }

  return {
    value: {
      category: body.category,
      reportType: body.reportType,
      format: body.format,
      publishable: body.publishable,
      targetType: body.targetType,
      requestedStatus: body.status,
      reportingDate: body.reportingDate,
      academicYear: body.academicYear,
      term: body.term,
      className: body.targetType === 'School' ? '' : className,
      studentId: body.targetType === 'Student' ? studentId : ''
    }
  };
};

const validateSettings = (body) => {
  if (!isRecord(body)) {
    return { error: 'Report settings are required.', fields: { _form: 'Submit valid report settings.' } };
  }
  const fields = {};
  const unknownFields = Object.keys(body).filter((field) => !SETTINGS_FIELDS.includes(field));
  if (unknownFields.length) fields._form = `Unsupported field(s): ${unknownFields.join(', ')}.`;

  const limits = {
    schoolName: 150,
    address: 300,
    phone: 40,
    email: 254,
    motto: 300,
    logoUrl: MAX_LOGO_DATA_URL_LENGTH,
    headteacherName: 120,
    classTeacherRemarks: 5000
  };
  const value = {};
  SETTINGS_FIELDS.filter((field) => !['gradingScale', 'excelFormat'].includes(field)).forEach((field) => {
    const input = body[field] === undefined ? '' : body[field];
    if (typeof input !== 'string') {
      fields[field] = 'Enter text or leave this field blank.';
      return;
    }
    const text = input.trim();
    value[field] = text;
    if ((field === 'schoolName' || field === 'headteacherName') && !text) {
      fields[field] = `${field === 'schoolName' ? 'School name' : 'Headteacher name'} is required.`;
    } else if (text.length > limits[field]) {
      fields[field] = field === 'logoUrl'
        ? 'School logo image is too large. Use an image no larger than 700 KB.'
        : `Use at most ${limits[field]} characters.`;
    }
  });
  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) {
    fields.email = 'Enter a valid email address or leave it blank.';
  }
  if (value.logoUrl) {
    const logoValidation = normalizeImageValue(value.logoUrl, {
      label: 'School logo',
      maxBytes: MAX_LOGO_IMAGE_BYTES
    });
    if (logoValidation.error) fields.logoUrl = logoValidation.error;
  }

  const excelDefaults = ReportSettings.DEFAULT_SETTINGS.excelFormat;
  const excelFormat = body.excelFormat === undefined ? excelDefaults : body.excelFormat;
  if (!isRecord(excelFormat)) {
    fields.excelFormat = 'Provide valid Excel formatting options.';
  } else {
    const allowedExcelFields = Object.keys(excelDefaults);
    const unknownExcelFields = Object.keys(excelFormat).filter((field) => !allowedExcelFields.includes(field));
    if (unknownExcelFields.length) fields.excelFormat = 'Excel formatting includes unsupported options.';
    const title = typeof excelFormat.title === 'string' ? excelFormat.title.trim() : '';
    if (!title || title.length > 100) fields['excelFormat.title'] = 'Excel title is required and must be at most 100 characters.';
    const headerColor = typeof excelFormat.headerColor === 'string' ? excelFormat.headerColor : '';
    const headerTextColor = typeof excelFormat.headerTextColor === 'string' ? excelFormat.headerTextColor : '';
    if (!/^#[0-9a-fA-F]{6}$/.test(headerColor)) fields['excelFormat.headerColor'] = 'Choose a valid six-digit header color.';
    if (!/^#[0-9a-fA-F]{6}$/.test(headerTextColor)) fields['excelFormat.headerTextColor'] = 'Choose a valid six-digit header text color.';
    if (!Number.isInteger(excelFormat.fontSize) || excelFormat.fontSize < 9 || excelFormat.fontSize > 16) {
      fields['excelFormat.fontSize'] = 'Excel font size must be from 9 to 16.';
    }
    if (typeof excelFormat.includeSchoolName !== 'boolean' || typeof excelFormat.includeReportDetails !== 'boolean') {
      fields.excelFormat = 'Choose whether school name and report details appear in Excel exports.';
    }
    value.excelFormat = {
      title,
      headerColor,
      headerTextColor,
      fontSize: excelFormat.fontSize,
      includeSchoolName: excelFormat.includeSchoolName,
      includeReportDetails: excelFormat.includeReportDetails
    };
  }

  if (!Array.isArray(body.gradingScale) || body.gradingScale.length < 3 || body.gradingScale.length > 10) {
    fields.gradingScale = 'Provide between 3 and 10 grading ranges.';
  } else {
    const gradingScale = body.gradingScale.map((entry, index) => {
      if (!isRecord(entry)) {
        fields[`gradingScale.${index}`] = 'Each grading range must be an object.';
        return null;
      }
      const prefix = `gradingScale.${index}`;
      if (typeof entry.min !== 'number' || !Number.isFinite(entry.min) || entry.min < 0 || entry.min > 100) {
        fields[`${prefix}.min`] = 'Minimum must be a number from 0 to 100.';
      }
      if (typeof entry.max !== 'number' || !Number.isFinite(entry.max) || entry.max < 0 || entry.max > 100) {
        fields[`${prefix}.max`] = 'Maximum must be a number from 0 to 100.';
      }
      if (Number.isFinite(entry.min) && Number.isFinite(entry.max) && entry.min > entry.max) {
        fields[`${prefix}.min`] = 'Minimum cannot be greater than maximum.';
      }
      const grade = typeof entry.grade === 'string' ? entry.grade.trim() : '';
      const remark = typeof entry.remark === 'string' ? entry.remark.trim() : '';
      if (!grade || grade.length > 20) fields[`${prefix}.grade`] = 'Grade is required and must be at most 20 characters.';
      if (!remark || remark.length > 200) fields[`${prefix}.remark`] = 'Remark is required and must be at most 200 characters.';
      return { min: entry.min, max: entry.max, grade, remark };
    }).filter(Boolean);

    gradingScale.sort((left, right) => right.min - left.min);
    const hasOverlap = gradingScale.some((entry, index) => (
      index > 0 && gradingScale[index - 1].min <= entry.max
    ));
    if (hasOverlap) fields.gradingScale = 'Grading ranges cannot overlap.';
    value.gradingScale = gradingScale;
  }

  if (Object.keys(fields).length) return { error: Object.values(fields)[0], fields };
  return { value };
};

const validatePublishRequest = (body) => {
  if (!isRecord(body) || typeof body.published !== 'boolean' || Object.keys(body).length !== 1) {
    return { error: 'Published must be a boolean.', fields: { published: 'Submit exactly { published: boolean }.' } };
  }
  return { value: { published: body.published } };
};

const getGrade = (percentage, gradingScale = ReportSettings.DEFAULT_SETTINGS.gradingScale) => {
  if (!Number.isFinite(percentage)) return { grade: 'N/A', remark: 'N/A' };
  const rounded = roundValue(percentage);
  const entry = [...gradingScale]
    .sort((left, right) => right.min - left.min)
    .find((item) => rounded >= item.min && rounded <= item.max);
  return entry ? { grade: entry.grade, remark: entry.remark } : { grade: 'N/A', remark: 'N/A' };
};

const getValidMark = (mark) => {
  const obtained = typeof mark.marks === 'number' ? mark.marks : (
    typeof mark.marks === 'string' && mark.marks.trim() ? Number(mark.marks) : NaN
  );
  const maximum = typeof mark.totalMarks === 'number' ? mark.totalMarks : (
    typeof mark.totalMarks === 'string' && mark.totalMarks.trim() ? Number(mark.totalMarks) : NaN
  );
  if (!Number.isFinite(obtained) || !Number.isFinite(maximum) || maximum <= 0 || obtained < 0 || obtained > maximum) {
    return null;
  }
  return { obtained, maximum };
};

const getAssessmentType = (mark) => {
  const assessmentType = mark.assessment && typeof mark.assessment === 'object'
    ? mark.assessment.assessmentType
    : '';
  const value = normalizeKey(assessmentType || mark.testName || '');
  if (value === 'cat' || /^cat\b/.test(value)) return 'CAT';
  if (value === 'coca' || /^coca\b/.test(value)) return 'COCA';
  return 'Other';
};

const getAssessmentTypeLabel = (mark) => {
  const configuredType = mark.assessment && typeof mark.assessment === 'object'
    ? String(mark.assessment.assessmentType || '').trim()
    : '';
  if (configuredType) {
    if (/^cat$/i.test(configuredType)) return 'CAT';
    if (/^coca$/i.test(configuredType)) return 'COCA';
    return configuredType;
  }
  const legacyType = String(mark.testName || '').trim();
  if (/^cat\b/i.test(legacyType)) return 'CAT';
  if (/^coca\b/i.test(legacyType)) return 'COCA';
  return 'Other / legacy';
};

const getAssessmentCategory = (mark) => {
  const value = mark.assessment && typeof mark.assessment === 'object'
    ? mark.assessment.assessmentCategory
    : '';
  return ['Formative Assessment', 'Integrated Assessment', 'Comprehensive Assessment', 'Re-assessment'].includes(value)
    ? value
    : 'Other';
};

const isExaminationMark = (mark) => {
  const assessmentType = mark.assessment && typeof mark.assessment === 'object'
    ? mark.assessment.assessmentType
    : '';
  if (typeof assessmentType === 'string' && assessmentType.trim()) {
    return normalizeKey(assessmentType) === 'examination';
  }
  return /\b(?:examination|exam)\b/i.test(String(mark.testName || ''));
};

const serializeStudent = (student) => ({
  _id: referenceId(student._id),
  name: student.name || '',
  studentId: student.studentId || '',
  class: student.class || '',
  stream: student.stream || '',
  behaviorStatus: student.behaviorStatus || ''
});

const calculateStudentResults = (student, marks, options = {}) => {
  const gradingScale = options.gradingScale || ReportSettings.DEFAULT_SETTINGS.gradingScale;
  const includeExaminations = options.includeExaminations !== false;
  const modules = Array.isArray(options.modules) ? options.modules : [];
  const classModules = Array.isArray(options.classModules)
    ? options.classModules.filter((module) => normalizeKey(module.className) === normalizeKey(student.class))
    : [];
  const moduleByKey = new Map();
  modules.forEach((module) => {
    if (module.name) moduleByKey.set(normalizeKey(module.name), module);
    if (module.code) moduleByKey.set(normalizeKey(module.code), module);
  });
  const bySubject = new Map();

  marks.forEach((mark) => {
    if (mark.student && referenceId(mark.student) !== referenceId(student._id)) return;
    const subjectName = typeof mark.subject === 'string' ? mark.subject.trim() : '';
    if (!subjectName) return;
    if (!includeExaminations && isExaminationMark(mark)) return;
    const key = normalizeKey(subjectName);
    if (!bySubject.has(key)) {
      const module = moduleByKey.get(key);
      bySubject.set(key, {
        name: subjectName,
        code: module?.code || '',
        maximum: 0,
        obtained: 0,
        validCount: 0,
        catMaximum: 0,
        catObtained: 0,
        cocaMaximum: 0,
        cocaObtained: 0,
        otherMaximum: 0,
        otherObtained: 0,
        formativeMaximum: 0, formativeObtained: 0,
        integratedMaximum: 0, integratedObtained: 0,
        comprehensiveMaximum: 0, comprehensiveObtained: 0,
        reassessmentMaximum: 0, reassessmentObtained: 0,
        assessmentTypeTotals: new Map()
      });
    }
    const validMark = getValidMark(mark);
    if (!validMark) return;
    const subject = bySubject.get(key);
    subject.maximum += validMark.maximum;
    subject.obtained += validMark.obtained;
    subject.validCount += 1;
    const assessmentType = getAssessmentType(mark);
    const assessmentTypeLabel = getAssessmentTypeLabel(mark);
    const typeTotals = subject.assessmentTypeTotals.get(assessmentTypeLabel) || { maximum: 0, obtained: 0 };
    typeTotals.maximum += validMark.maximum;
    typeTotals.obtained += validMark.obtained;
    subject.assessmentTypeTotals.set(assessmentTypeLabel, typeTotals);
    if (assessmentType === 'CAT') {
      subject.catMaximum += validMark.maximum;
      subject.catObtained += validMark.obtained;
    } else if (assessmentType === 'COCA') {
      subject.cocaMaximum += validMark.maximum;
      subject.cocaObtained += validMark.obtained;
    } else {
      subject.otherMaximum += validMark.maximum;
      subject.otherObtained += validMark.obtained;
    }
    const categoryField = {
      'Formative Assessment': 'formative',
      'Integrated Assessment': 'integrated',
      'Comprehensive Assessment': 'comprehensive',
      'Re-assessment': 'reassessment'
    }[getAssessmentCategory(mark)];
    if (categoryField) {
      subject[`${categoryField}Maximum`] += validMark.maximum;
      subject[`${categoryField}Obtained`] += validMark.obtained;
    }
  });

  const subjects = [...bySubject.values()].map((subject) => {
    const percentage = subject.maximum > 0 ? (subject.obtained / subject.maximum) * 100 : null;
    const grade = getGrade(percentage, gradingScale);
    return {
      name: subject.name,
      code: subject.code,
      assessmentCount: subject.validCount,
      maximumMarks: subject.validCount ? roundValue(subject.maximum) : null,
      obtainedMarks: subject.validCount ? roundValue(subject.obtained) : null,
      catMaximumMarks: subject.catMaximum ? roundValue(subject.catMaximum) : null,
      catObtainedMarks: subject.catMaximum ? roundValue(subject.catObtained) : null,
      cocaMaximumMarks: subject.cocaMaximum ? roundValue(subject.cocaMaximum) : null,
      cocaObtainedMarks: subject.cocaMaximum ? roundValue(subject.cocaObtained) : null,
      otherMaximumMarks: subject.otherMaximum ? roundValue(subject.otherMaximum) : null,
      otherObtainedMarks: subject.otherMaximum ? roundValue(subject.otherObtained) : null,
      formativeMaximumMarks: subject.formativeMaximum ? roundValue(subject.formativeMaximum) : null,
      formativeObtainedMarks: subject.formativeMaximum ? roundValue(subject.formativeObtained) : null,
      integratedMaximumMarks: subject.integratedMaximum ? roundValue(subject.integratedMaximum) : null,
      integratedObtainedMarks: subject.integratedMaximum ? roundValue(subject.integratedObtained) : null,
      comprehensiveMaximumMarks: subject.comprehensiveMaximum ? roundValue(subject.comprehensiveMaximum) : null,
      comprehensiveObtainedMarks: subject.comprehensiveMaximum ? roundValue(subject.comprehensiveObtained) : null,
      reassessmentMaximumMarks: subject.reassessmentMaximum ? roundValue(subject.reassessmentMaximum) : null,
      reassessmentObtainedMarks: subject.reassessmentMaximum ? roundValue(subject.reassessmentObtained) : null,
      assessmentTypes: [...subject.assessmentTypeTotals.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([type, totals]) => ({
          type,
          maximumMarks: roundValue(totals.maximum),
          obtainedMarks: roundValue(totals.obtained)
        })),
      percentage: roundValue(percentage),
      grade: grade.grade,
      remark: grade.remark
    };
  });

  classModules.forEach((module) => {
    if (!module.name) return;
    const moduleNameKey = normalizeKey(module.name);
    const moduleCodeKey = normalizeKey(module.code);
    const hasExistingSubject = subjects.some((subject) => (
      normalizeKey(subject.name) === moduleNameKey
      || (moduleCodeKey && normalizeKey(subject.code) === moduleCodeKey)
    ));
    if (hasExistingSubject) return;
    subjects.push({
      name: module.name,
      code: module.code || '',
      assessmentCount: 0,
      maximumMarks: null,
      obtainedMarks: null,
      catMaximumMarks: null,
      catObtainedMarks: null,
      cocaMaximumMarks: null,
      cocaObtainedMarks: null,
      otherMaximumMarks: null,
      otherObtainedMarks: null,
      formativeMaximumMarks: null,
      formativeObtainedMarks: null,
      integratedMaximumMarks: null,
      integratedObtainedMarks: null,
      comprehensiveMaximumMarks: null,
      comprehensiveObtainedMarks: null,
      reassessmentMaximumMarks: null,
      reassessmentObtainedMarks: null,
      assessmentTypes: [],
      percentage: null,
      grade: '',
      remark: ''
    });
  });
  subjects.sort((left, right) => left.name.localeCompare(right.name));

  const totalMaximumMarks = [...bySubject.values()].reduce((total, subject) => total + subject.maximum, 0);
  const totalObtainedMarks = [...bySubject.values()].reduce((total, subject) => total + subject.obtained, 0);
  const assessedSubjects = subjects.filter((subject) => Number.isFinite(subject.percentage)).length;
  const percentage = totalMaximumMarks > 0 ? (totalObtainedMarks / totalMaximumMarks) * 100 : null;
  const grade = getGrade(percentage, gradingScale);

  return {
    student: serializeStudent(student),
    subjects,
    totalMaximumMarks: assessedSubjects ? roundValue(totalMaximumMarks) : null,
    totalObtainedMarks: assessedSubjects ? roundValue(totalObtainedMarks) : null,
    percentage: roundValue(percentage),
    grade: grade.grade,
    remark: grade.remark,
    assessedSubjects,
    assessmentCount: [...bySubject.values()].reduce((total, subject) => total + subject.validCount, 0)
  };
};

const applyClassRanking = (results) => {
  const output = results.map((result) => ({ ...result, position: null, classSize: 0 }));
  const assessed = output
    .map((result, index) => ({ result, index, rankingPercentage: roundValue(result.percentage) }))
    .filter(({ result }) => Number.isFinite(result.percentage))
    .sort((left, right) => (
      right.rankingPercentage - left.rankingPercentage
      || String(left.result.student.name).localeCompare(String(right.result.student.name))
    ));

  let previousPercentage = null;
  let previousPosition = 0;
  assessed.forEach(({ result, rankingPercentage }, index) => {
    result.position = rankingPercentage === previousPercentage ? previousPosition : index + 1;
    result.classSize = assessed.length;
    previousPercentage = rankingPercentage;
    previousPosition = result.position;
  });
  return output;
};

const buildClassSummaryRows = (students, marks, options = {}) => {
  const results = students.map((student) => calculateStudentResults(student, marks, options));
  const byClass = new Map();
  results.forEach((result) => {
    const key = normalizeKey(result.student.class);
    if (!byClass.has(key)) {
      byClass.set(key, {
        className: result.student.class,
        totalStudents: 0,
        assessedStudents: 0,
        totalObtainedMarks: 0,
        totalMaximumMarks: 0,
        passedStudents: 0
      });
    }
    const row = byClass.get(key);
    row.totalStudents += 1;
    if (!Number.isFinite(result.percentage)) return;
    row.assessedStudents += 1;
    row.totalObtainedMarks += result.totalObtainedMarks;
    row.totalMaximumMarks += result.totalMaximumMarks;
    if (result.percentage >= 50) row.passedStudents += 1;
  });

  return [...byClass.values()].map((row) => ({
    className: row.className,
    totalStudents: row.totalStudents,
    assessedStudents: row.assessedStudents,
    totalObtainedMarks: row.assessedStudents ? roundValue(row.totalObtainedMarks) : null,
    totalMaximumMarks: row.assessedStudents ? roundValue(row.totalMaximumMarks) : null,
    percentage: row.totalMaximumMarks > 0
      ? roundValue((row.totalObtainedMarks / row.totalMaximumMarks) * 100)
      : null,
    passRate: row.assessedStudents ? roundValue((row.passedStudents / row.assessedStudents) * 100) : null
  })).sort((left, right) => left.className.localeCompare(right.className));
};

const deduplicateAttendance = (records = []) => selectAuthoritativeAttendance(records);

const summarizeAttendance = (records = []) => {
  const uniqueRecords = deduplicateAttendance(records);
  const countStatus = (status) => uniqueRecords.filter((record) => record.status === status).length;
  const present = countStatus('Present');
  const absent = countStatus('Absent');
  const late = countStatus('Late');
  const total = present + absent + late;
  return {
    present,
    absent,
    late,
    total,
    percentage: total ? roundValue((present / total) * 100) : null
  };
};

const getDeliveryNote = (format) => {
  if (format === 'SMS') return 'SMS summary prepared; no SMS gateway is configured, so nothing was sent.';
  if (format === 'PDF') return 'PDF output is produced client-side using the browser print dialog.';
  if (format === 'Excel') return 'Excel output is prepared client-side from this report payload.';
  if (format === 'JSON') return 'JSON output is prepared client-side for API and application exchange.';
  return '';
};

const serializeReportSettings = (settings) => {
  const source = settings || ReportSettings.DEFAULT_SETTINGS;
  return {
    schoolName: source.schoolName || '',
    address: source.address || '',
    phone: source.phone || '',
    email: source.email || '',
    motto: source.motto || '',
    logoUrl: source.logoUrl || '',
    headteacherName: source.headteacherName || '',
    classTeacherRemarks: source.classTeacherRemarks || '',
    excelFormat: {
      ...ReportSettings.DEFAULT_SETTINGS.excelFormat,
      ...(source.excelFormat?.toObject ? source.excelFormat.toObject() : source.excelFormat || {})
    },
    gradingScale: (source.gradingScale || ReportSettings.DEFAULT_SETTINGS.gradingScale)
      .map((entry) => ({ min: entry.min, max: entry.max, grade: entry.grade, remark: entry.remark }))
      .sort((left, right) => right.min - left.min)
  };
};

const serializeGeneratedReport = (record) => {
  const student = record.student
    ? {
      _id: referenceId(record.student),
      name: record.student.name || '',
      studentId: record.student.studentId || ''
    }
    : null;
  const generatedBy = record.generatedBy
    ? { _id: referenceId(record.generatedBy), name: record.generatedBy.name || '' }
    : null;
  return {
    _id: referenceId(record._id),
    category: record.category,
    reportType: record.reportType,
    reportTypeLabel: record.reportTypeLabel,
    format: record.format,
    publishable: record.publishable,
    targetType: record.targetType,
    status: record.status,
    requestedStatus: record.requestedStatus,
    reportingDate: record.reportingDate,
    academicYear: record.academicYear,
    term: record.term,
    className: record.className || '',
    student,
    generatedBy,
    generatedAt: record.generatedAt,
    publishedAt: record.publishedAt || null,
    summary: Array.isArray(record.summary) ? record.summary : [],
    error: record.error || '',
    deliveryNote: record.deliveryNote || ''
  };
};

const loadReportClasses = async () => {
  const [schoolClasses, students] = await Promise.all([
    SchoolClass.find().select('name').sort({ name: 1 }).lean(),
    Student.find().select('_id studentId name class stream').sort({ class: 1, name: 1 }).lean()
  ]);
  const classesByName = new Map();
  const addClass = (name) => {
    const className = typeof name === 'string' ? name.trim() : '';
    if (!className) return null;
    const key = normalizeKey(className);
    if (!classesByName.has(key)) classesByName.set(key, { name: className, students: [] });
    return classesByName.get(key);
  };
  schoolClasses.forEach((schoolClass) => addClass(schoolClass.name));
  students.forEach((student) => {
    const schoolClass = addClass(student.class);
    if (!schoolClass) return;
    schoolClass.students.push({
      id: referenceId(student._id),
      displayId: student.studentId || referenceId(student._id),
      name: student.name,
      stream: student.stream || ''
    });
  });
  return [...classesByName.values()].sort((left, right) => left.name.localeCompare(right.name));
};

const getReportOptions = async (role) => {
  const [settings, classes] = await Promise.all([
    ReportSettings.getSingleton(),
    loadReportClasses()
  ]);
  return {
    categories: REPORT_CATEGORIES.map((category) => ({
      value: category.value,
      label: category.label,
      reports: category.reports.map((report) => ({
        value: report.value,
        label: report.label,
        targetTypes: [...report.targetTypes]
      }))
    })),
    formats: [...REPORT_FORMATS],
    publishableOptions: [...PUBLISHABLE_OPTIONS],
    targetTypes: [...TARGET_TYPES],
    statuses: [...REPORT_STATUSES],
    terms: [...REPORT_TERMS],
    academicYears: getAcademicYears(),
    classes,
    settings: serializeReportSettings(settings),
    permissions: {
      canPublish: role === 'headmaster',
      canManageSettings: role === 'headmaster',
      canManageExcelFormat: ['headmaster', 'dean_of_studies'].includes(role)
    }
  };
};

const displayValue = (value) => Number.isFinite(value) ? value : 'N/A';

const buildAttendancePayload = ({ base, request, students, attendanceRecords }) => {
  const studentIds = new Set(students.map((student) => referenceId(student._id)));
  const records = deduplicateAttendance(attendanceRecords)
    .filter((record) => studentIds.has(referenceId(record.student)))
    .sort((left, right) => dateKey(right.date).localeCompare(dateKey(left.date)));
  const studentById = new Map(students.map((student) => [referenceId(student._id), student]));
  const summary = summarizeAttendance(records);
  const markedStudents = new Set(records.map((record) => referenceId(record.student))).size;

  if (request.reportType === 'attendance-overview') {
    const byClass = new Map();
    students.forEach((student) => {
      const key = normalizeKey(student.class);
      if (!byClass.has(key)) {
        byClass.set(key, { className: student.class || 'Unassigned', students: new Set(), records: [] });
      }
      byClass.get(key).students.add(referenceId(student._id));
    });
    records.forEach((record) => {
      const student = studentById.get(referenceId(record.student));
      if (!student) return;
      const key = normalizeKey(student.class);
      if (byClass.has(key)) byClass.get(key).records.push(record);
    });
    const rows = [...byClass.values()].map((item) => {
      const counts = summarizeAttendance(item.records);
      return {
        className: item.className,
        totalStudents: item.students.size,
        markedStudents: new Set(item.records.map((record) => referenceId(record.student))).size,
        present: counts.present,
        absent: counts.absent,
        late: counts.late,
        attendancePercentage: counts.percentage
      };
    }).sort((left, right) => left.className.localeCompare(right.className));
    return {
      ...base,
      columns: [
        { key: 'className', label: 'Class' },
        { key: 'totalStudents', label: 'Students' },
        { key: 'markedStudents', label: 'Marked students' },
        { key: 'present', label: 'Present' },
        { key: 'absent', label: 'Absent' },
        { key: 'late', label: 'Late' },
        { key: 'attendancePercentage', label: 'Attendance %' }
      ],
      rows,
      summary: [
        { label: 'Students', value: students.length },
        { label: 'Marked students', value: markedStudents },
        { label: 'Present records', value: summary.present },
        { label: 'Absent records', value: summary.absent },
        { label: 'Late records', value: summary.late },
        { label: 'Attendance', value: summary.percentage === null ? 'N/A' : `${summary.percentage}%` }
      ]
    };
  }

  const studentReport = request.targetType === 'Student';
  const rows = records.map((record) => {
    const student = studentById.get(referenceId(record.student));
    return {
      date: dateKey(record.date),
      ...(studentReport ? {} : {
        studentId: student?.studentId || '',
        name: student?.name || '',
        className: student?.class || ''
      }),
      status: record.status,
      remarks: record.remarks || ''
    };
  });
  return {
    ...base,
    columns: [
      { key: 'date', label: 'Date' },
      ...(studentReport ? [] : [
        { key: 'studentId', label: 'Student ID' },
        { key: 'name', label: 'Student' },
        { key: 'className', label: 'Class' }
      ]),
      { key: 'status', label: 'Status' },
      { key: 'remarks', label: 'Remarks' }
    ],
    rows,
    summary: [
      { label: 'Students', value: students.length },
      { label: 'Marked students', value: markedStudents },
      { label: 'Present', value: summary.present },
      { label: 'Absent', value: summary.absent },
      { label: 'Late', value: summary.late },
      { label: 'Attendance', value: summary.percentage === null ? 'N/A' : `${summary.percentage}%` }
    ]
  };
};

const buildDisciplinePayload = ({ base, students, incidents, conductMarks = [] }) => {
  const incidentsByStudent = new Map();
  incidents.forEach((incident) => {
    const studentId = referenceId(incident.student);
    if (!incidentsByStudent.has(studentId)) incidentsByStudent.set(studentId, []);
    incidentsByStudent.get(studentId).push(incident);
  });
  const conductByStudent = new Map();
  conductMarks.forEach((record) => {
    const studentId = referenceId(record.student);
    if (!conductByStudent.has(studentId)) conductByStudent.set(studentId, []);
    conductByStudent.get(studentId).push(record);
  });
  const rows = students.map((student) => {
    const studentIncidents = incidentsByStudent.get(referenceId(student._id)) || [];
    const minorIncidents = studentIncidents.filter((incident) => incident.severity === 'Minor').length;
    const seriousIncidents = studentIncidents.filter((incident) => incident.severity === 'Serious').length;
    const conductTerms = conductByStudent.get(referenceId(student._id)) || [];
    const conductMaximum = conductTerms.reduce((total, record) => total + Number(record.maximumMarks || 0), 0);
    const conductObtained = conductTerms.reduce((total, record) => total + Number(record.marks || 0), 0);
    return {
      studentId: student.studentId || '',
      name: student.name,
      className: student.class || '',
      behaviorStatus: student.behaviorStatus || 'Not recorded',
      minorIncidents,
      seriousIncidents,
      totalIncidents: minorIncidents + seriousIncidents,
      disciplineMarks: conductTerms.length ? roundValue(conductObtained) : null,
      disciplineMaximumMarks: conductTerms.length ? roundValue(conductMaximum) : null,
      conductRemark: [...conductTerms].reverse().find((record) => record.conductRemark)?.conductRemark || ''
    };
  }).sort((left, right) => (
    (left.disciplineMarks ?? Number.MAX_SAFE_INTEGER) - (right.disciplineMarks ?? Number.MAX_SAFE_INTEGER)
    || left.name.localeCompare(right.name)
  ));
  const assessedRows = rows.filter((row) => Number.isFinite(row.disciplineMarks));
  const averageMarks = assessedRows.length
    ? roundValue(assessedRows.reduce((total, row) => total + row.disciplineMarks, 0) / assessedRows.length)
    : null;
  return {
    ...base,
    columns: [
      { key: 'studentId', label: 'Student ID' },
      { key: 'name', label: 'Student' },
      { key: 'className', label: 'Class' },
      { key: 'behaviorStatus', label: 'Behavior status' },
      { key: 'minorIncidents', label: 'Minor incidents' },
      { key: 'seriousIncidents', label: 'Serious incidents' },
      { key: 'totalIncidents', label: 'Total incidents' },
      { key: 'disciplineMarks', label: 'Conduct obtained' },
      { key: 'disciplineMaximumMarks', label: 'Conduct maximum' },
      { key: 'conductRemark', label: 'Conduct remark' }
    ],
    rows: rows.map((row) => ({
      ...row,
      disciplineMarks: displayValue(row.disciplineMarks),
      disciplineMaximumMarks: displayValue(row.disciplineMaximumMarks)
    })),
    summary: [
      { label: 'Students', value: students.length },
      { label: 'Minor incidents', value: rows.reduce((total, row) => total + row.minorIncidents, 0) },
      { label: 'Serious incidents', value: rows.reduce((total, row) => total + row.seriousIncidents, 0) },
      { label: 'Average conduct marks', value: displayValue(averageMarks) }
    ],
    notes: [
      ...base.notes,
      'Conduct marks come from recorded term conduct records; incidents are informational and do not automatically change marks.'
    ]
  };
};

const buildStudentCard = ({ student, result, attendanceRecords, conductRecords = [], approvedComment }) => {
  const attendance = summarizeAttendance(attendanceRecords.filter((record) => (
    referenceId(record.student) === referenceId(student._id)
  )));
  const conductMaximum = conductRecords.reduce((total, record) => total + Number(record.maximumMarks || 0), 0);
  const conductObtained = conductRecords.reduce((total, record) => total + Number(record.marks || 0), 0);
  const latestConductRecords = [...conductRecords].sort((left, right) => (
    REPORT_TERMS.indexOf(right.term) - REPORT_TERMS.indexOf(left.term)
  ));
  const conduct = conductRecords.length ? {
    maximumMarks: roundValue(conductMaximum),
    obtainedMarks: roundValue(conductObtained),
    percentage: conductMaximum > 0
      ? roundValue((conductObtained / conductMaximum) * 100)
      : null,
    remark: latestConductRecords.find((record) => String(record.conductRemark || '').trim())?.conductRemark || '',
    teacherRemarks: latestConductRecords.find((record) => String(record.teacherRemarks || '').trim())?.teacherRemarks || '',
    adjustmentCount: conductRecords.reduce((total, record) => total + (record.adjustments || []).length, 0)
  } : { maximumMarks: 40, obtainedMarks: 40, percentage: 100, remark: '', teacherRemarks: '', adjustmentCount: 0 };
  return {
    student: serializeStudent(student),
    approvedComment: approvedComment ? serializeApprovedComment(approvedComment, approvedComment.approvedByName) : null,
    columns: [
      { key: 'name', label: 'Subject' },
      { key: 'code', label: 'Code' },
      { key: 'catObtainedMarks', label: 'CAT marks' },
      { key: 'cocaObtainedMarks', label: 'COCA marks' },
      { key: 'otherObtainedMarks', label: 'Other / legacy marks' },
      { key: 'formativeAssessmentMarks', label: 'Formative Assessment' },
      { key: 'integratedAssessmentMarks', label: 'Integrated Assessment' },
      { key: 'comprehensiveAssessmentMarks', label: 'Comprehensive Assessment' },
      { key: 'reassessmentMarks', label: 'Re-assessment' },
      { key: 'maximumMarks', label: 'Maximum marks' },
      { key: 'obtainedMarks', label: 'Obtained marks' },
      { key: 'percentage', label: 'Percentage' },
      { key: 'grade', label: 'Grade' },
      { key: 'remark', label: 'Remark' }
    ],
    rows: result.subjects.map((subject) => ({
      ...subject,
      formativeAssessmentMarks: subject.formativeMaximumMarks === null ? 'N/A' : `${subject.formativeObtainedMarks} / ${subject.formativeMaximumMarks}`,
      integratedAssessmentMarks: subject.integratedMaximumMarks === null ? 'N/A' : `${subject.integratedObtainedMarks} / ${subject.integratedMaximumMarks}`,
      comprehensiveAssessmentMarks: subject.comprehensiveMaximumMarks === null ? 'N/A' : `${subject.comprehensiveObtainedMarks} / ${subject.comprehensiveMaximumMarks}`,
      reassessmentMarks: subject.reassessmentMaximumMarks === null ? 'N/A' : `${subject.reassessmentObtainedMarks} / ${subject.reassessmentMaximumMarks}`,
      maximumMarks: displayValue(subject.maximumMarks),
      obtainedMarks: displayValue(subject.obtainedMarks),
      percentage: displayValue(subject.percentage)
    })),
    summary: [
      { label: 'Total marks', value: result.totalMaximumMarks === null ? 'N/A' : `${result.totalObtainedMarks} / ${result.totalMaximumMarks}` },
      { label: 'Percentage', value: displayValue(result.percentage) },
      { label: 'Grade', value: result.grade },
      { label: 'Position', value: result.position === null ? 'N/A' : `${result.position} of ${result.classSize}` },
      { label: 'Attendance', value: attendance.percentage === null ? 'N/A' : `${attendance.percentage}%` },
      { label: 'Conduct marks', value: conduct ? `${conduct.obtainedMarks} / ${conduct.maximumMarks}` : 'N/A' }
    ],
    learner: {
      name: student.name,
      registrationNumber: student.studentId || '',
      class: student.class || '',
      stream: student.stream || '',
      subjects: result.subjects,
      assessmentCount: result.assessmentCount,
      totalMaximumMarks: result.totalMaximumMarks,
      totalObtainedMarks: result.totalObtainedMarks,
      percentage: result.percentage,
      position: result.position,
      classSize: result.classSize,
      attendance,
      conduct,
      behaviorStatus: student.behaviorStatus || '',
      grade: result.grade,
      remark: result.remark
    }
  };
};

const buildReportPayload = (input) => {
  const { request, settings, students = [], marks = [], attendanceRecords = [], incidents = [], modules = [], classModules = [], trades = [], conductMarks = [], approvedComments = [] } = input;
  const definition = findReportDefinition(request.category, request.reportType);
  if (!definition) throw new Error('The selected report is not registered.');
  const generatedAt = input.generatedAt instanceof Date ? input.generatedAt : new Date(input.generatedAt || Date.now());
  const student = request.targetType === 'Student'
    ? students.find((item) => referenceId(item._id) === request.studentId)
    : null;
  if (request.targetType === 'Student' && !student) throw new Error('Student not found in the selected class.');
  const classRoster = request.targetType === 'Student'
    ? students.filter((item) => normalizeKey(item.class) === normalizeKey(student.class))
    : students;
  const reportClassName = request.className || student?.class || '';
  const normalizedClassName = normalizeKey(reportClassName);
  const classTrades = trades.filter((trade) => (trade.classes || []).some((className) => normalizeKey(className) === normalizedClassName));
  const classLevelToken = String(reportClassName).match(/^L\s*(\d+)/i)?.[1];
  const normalizedLevel = (level) => String(level || '')
    .trim()
    .replace(/^level\s*/i, 'L')
    .replace(/\s+/g, '')
    .toLowerCase();
  const configuredClassLevels = [...new Set(classTrades.flatMap((trade) => trade.levels || []))];
  const classNameLevelMatches = classLevelToken
    ? configuredClassLevels.filter((level) => normalizedLevel(level) === `l${classLevelToken}`)
    : [];
  const assignedClassLevels = classNameLevelMatches.length
    ? classNameLevelMatches
    : configuredClassLevels;
  const includeExaminations = request.category !== 'periodic';
  const resultOptions = {
    gradingScale: settings.gradingScale,
    includeExaminations,
    modules,
    classModules
  };
  const externalTemplateNote = EXTERNAL_REPORT_CATEGORIES.has(request.category)
    ? `Internal ${request.category.toUpperCase()} summary only; official ${request.category.toUpperCase()} external templates are not configured, and this report does not claim official certification.`
    : 'Internal school report generated from stored records; signatures are completed on print.';
  const notes = [
    'Files are produced client-side; PDF means browser print.',
    'Signatures are completed on print.'
  ];
  if (request.category !== 'attendance' && request.reportType !== 'annual-class-discipline-marks-report') {
    notes.push('Marks are filtered by their recorded date within the selected Aug-Jul academic year and term.');
  }
  if (ANNUAL_REPORT_CATEGORIES.has(request.category) || request.category === 'annual') {
    notes.push('This annual report combines Terms 1-3.');
  }
  if (STUDENT_CARD_REPORTS.has(request.reportType)) {
    notes.push('Approved comments use the latest teacher approval for the selected term; annual cards use the most recently approved term comment.');
  }
  if (!includeExaminations) notes.push('Examination assessments are excluded from this periodic report.');
  if (request.category === 'attendance') {
    notes.push('Attendance is filtered by the Aug-Jul academic year and selected term; only the latest record per student and date is counted.');
  }
  if (EXTERNAL_REPORT_CATEGORIES.has(request.category)) notes.push(externalTemplateNote);

  const base = {
    kind: STUDENT_CARD_REPORTS.has(request.reportType) ? 'student-periodic' : 'table',
    title: `${definition.report.label}${request.className ? ` - ${request.className}` : student ? ` - ${student.name}` : ''}`,
    category: request.category,
    reportType: request.reportType,
    reportTypeLabel: definition.report.label,
    excelFormat: {
      ...ReportSettings.DEFAULT_SETTINGS.excelFormat,
      ...(settings.excelFormat?.toObject ? settings.excelFormat.toObject() : settings.excelFormat || {})
    },
    generatedAt: generatedAt.toISOString(),
    reportingDate: request.reportingDate,
    academicYear: request.academicYear,
    term: request.term,
    targetType: request.targetType,
    className: request.className || student?.class || '',
    student: student ? serializeStudent(student) : null,
    school: {
      name: settings.schoolName,
      address: settings.address || '',
      phone: settings.phone || '',
      email: settings.email || '',
      motto: settings.motto || '',
      logoUrl: settings.logoUrl || '',
      headteacherName: settings.headteacherName || '',
      sector: classTrades.length ? [...new Set(classTrades.map((trade) => trade.department).filter(Boolean))].join(', ') : settings.sector,
      trade: classTrades.length ? [...new Set(classTrades.map((trade) => trade.name).filter(Boolean))].join(', ') : settings.trade,
      qualificationTitle: settings.qualificationTitle,
      rqfLevel: classLevelToken
        ? `Level ${classLevelToken}`
        : assignedClassLevels.length
          ? [...new Set(assignedClassLevels.map((level) => {
          const match = String(level).match(/^L(\d+)$/i);
          return match ? `Level ${match[1]}` : level;
        }))].join(', ')
          : settings.rqfLevel
    },
    gradingScale: [...settings.gradingScale].sort((left, right) => right.min - left.min),
    classTeacherRemarks: settings.classTeacherRemarks || '',
    columns: [],
    rows: [],
    summary: [],
    notes,
    templateNote: externalTemplateNote
  };

  if (request.category === 'attendance') {
    return buildAttendancePayload({
      base,
      request,
      students: request.targetType === 'Student' ? [student] : students,
      attendanceRecords: request.targetType === 'Student'
        ? attendanceRecords.filter((record) => referenceId(record.student) === request.studentId)
        : attendanceRecords
    });
  }
  if (request.reportType === 'annual-class-discipline-marks-report') {
    return buildDisciplinePayload({ base, students, incidents, conductMarks });
  }

  const results = applyClassRanking(classRoster.map((learner) => (
    calculateStudentResults(learner, marks, resultOptions)
  )));
  const moduleRows = MODULE_DETAIL_REPORTS.has(request.reportType)
    ? [
      ...results.flatMap((result) => result.subjects.map((subject) => ({
        className: result.student.class,
        studentId: result.student.studentId,
        studentName: result.student.name,
        moduleCode: subject.code || 'N/A',
        moduleName: subject.name,
        maximumMarks: displayValue(subject.maximumMarks),
        obtainedMarks: displayValue(subject.obtainedMarks),
        percentage: Number.isFinite(subject.percentage) ? `${roundValue(subject.percentage)}%` : 'N/A',
        grade: subject.grade || 'N/A',
        status: Number.isFinite(subject.percentage) ? 'Assessed' : 'Not assessed'
      }))),
      ...(results.length ? [] : classModules.map((module) => ({
        className: module.className,
        studentId: 'N/A',
        studentName: 'No learners in class',
        moduleCode: module.code || 'N/A',
        moduleName: module.name,
        maximumMarks: 'N/A',
        obtainedMarks: 'N/A',
        percentage: 'N/A',
        grade: 'N/A',
        status: 'No learners'
      })))
    ]
    : null;
  const withModuleRows = (payload) => (moduleRows ? { ...payload, moduleRows } : payload);

  if (STUDENT_CARD_REPORTS.has(request.reportType)) {
    const conductByStudent = new Map();
    conductMarks.forEach((record) => {
      const studentId = referenceId(record.student);
      if (!conductByStudent.has(studentId)) conductByStudent.set(studentId, []);
      conductByStudent.get(studentId).push(record);
    });
    const annualConduct = ANNUAL_REPORT_CATEGORIES.has(request.category);
    const getConductRecords = (learner) => (
      (conductByStudent.get(referenceId(learner._id)) || [])
        .filter((record) => REPORT_TERMS.includes(record.term) && (annualConduct || record.term === request.term))
    );
    if (request.targetType === 'Student') {
      const result = results.find((item) => referenceId(item.student._id) === request.studentId);
      const commentTerm = ANNUAL_REPORT_CATEGORIES.has(request.category) ? 'Annual' : request.term;
      const approvedComment = selectApprovedComment(approvedComments, student._id, commentTerm);
      return {
        ...base,
        classTeacherRemarks: approvedComment ? approvedComment.classTeacherRemarks : base.classTeacherRemarks,
        approvedComment: approvedComment ? serializeApprovedComment(approvedComment) : null,
        ...buildStudentCard({
          student,
          result,
          attendanceRecords,
          conductRecords: getConductRecords(student),
          approvedComment
        })
      };
    }

    const resultsById = new Map(results.map((result) => [referenceId(result.student._id), result]));
    const cards = classRoster.map((learner) => {
      const commentTerm = ANNUAL_REPORT_CATEGORIES.has(request.category) ? 'Annual' : request.term;
      return buildStudentCard({
        student: learner,
        result: resultsById.get(referenceId(learner._id)),
        attendanceRecords,
        conductRecords: getConductRecords(learner),
        approvedComment: selectApprovedComment(approvedComments, learner._id, commentTerm)
      });
    });
    return withModuleRows({
      ...base,
      kind: 'class-report-cards',
      cards,
      summary: [
        { label: 'Report cards', value: cards.length },
        { label: 'Assessed students', value: results.filter((result) => Number.isFinite(result.percentage)).length }
      ]
    });
  }

  if (CLASS_SUMMARY_REPORTS.has(request.reportType)) {
    const rows = buildClassSummaryRows(classRoster, marks, resultOptions);
    const totalMaximum = rows.reduce((total, row) => total + (row.totalMaximumMarks || 0), 0);
    const totalObtained = rows.reduce((total, row) => total + (row.totalObtainedMarks || 0), 0);
    const assessedStudents = rows.reduce((total, row) => total + row.assessedStudents, 0);
    return withModuleRows({
      ...base,
      columns: [
        { key: 'className', label: 'Class' },
        { key: 'totalStudents', label: 'Students' },
        { key: 'assessedStudents', label: 'Assessed students' },
        { key: 'totalObtainedMarks', label: 'Obtained marks' },
        { key: 'totalMaximumMarks', label: 'Maximum marks' },
        { key: 'percentage', label: 'Percentage' },
        { key: 'passRate', label: 'Pass rate %' }
      ],
      rows: rows.map((row) => ({
        ...row,
        totalObtainedMarks: displayValue(row.totalObtainedMarks),
        totalMaximumMarks: displayValue(row.totalMaximumMarks),
        percentage: displayValue(row.percentage),
        passRate: displayValue(row.passRate)
      })),
      summary: [
        { label: 'Classes', value: rows.length },
        { label: 'Students', value: classRoster.length },
        { label: 'Assessed students', value: assessedStudents },
        { label: 'Weighted percentage', value: totalMaximum ? roundValue((totalObtained / totalMaximum) * 100) : 'N/A' }
      ]
    });
  }

  if (request.reportType === 'annual-class-proclamation') {
    const ranked = [...results].sort((left, right) => (
      (left.position ?? Number.MAX_SAFE_INTEGER) - (right.position ?? Number.MAX_SAFE_INTEGER)
      || String(left.student.name).localeCompare(String(right.student.name))
    ));
    const rows = ranked.map((result) => {
      const learner = classRoster.find((item) => referenceId(item._id) === referenceId(result.student._id));
      const attendance = summarizeAttendance(attendanceRecords.filter((record) => (
        referenceId(record.student) === referenceId(result.student._id)
      )));
      return {
        position: result.position ?? 'N/A',
        studentId: result.student.studentId,
        name: result.student.name,
        stream: result.student.stream,
        totalObtainedMarks: displayValue(result.totalObtainedMarks),
        totalMaximumMarks: displayValue(result.totalMaximumMarks),
        percentage: displayValue(result.percentage),
        grade: result.grade,
        behaviorStatus: learner?.behaviorStatus || '',
        attendancePercentage: attendance.percentage === null ? 'N/A' : attendance.percentage
      };
    });
    const totalMaximum = results.reduce((total, result) => total + (result.totalMaximumMarks || 0), 0);
    const totalObtained = results.reduce((total, result) => total + (result.totalObtainedMarks || 0), 0);
    return withModuleRows({
      ...base,
      columns: [
        { key: 'position', label: 'Position' },
        { key: 'studentId', label: 'Student ID' },
        { key: 'name', label: 'Student' },
        { key: 'stream', label: 'Stream' },
        { key: 'totalObtainedMarks', label: 'Obtained marks' },
        { key: 'totalMaximumMarks', label: 'Maximum marks' },
        { key: 'percentage', label: 'Percentage' },
        { key: 'grade', label: 'Grade' },
        { key: 'behaviorStatus', label: 'Behavior status' },
        { key: 'attendancePercentage', label: 'Attendance %' }
      ],
      rows,
      summary: [
        { label: 'Students', value: results.length },
        { label: 'Assessed students', value: results.filter((result) => Number.isFinite(result.percentage)).length },
        { label: 'Class percentage', value: totalMaximum ? roundValue((totalObtained / totalMaximum) * 100) : 'N/A' },
        { label: 'Top learner', value: ranked.find((result) => result.position !== null)?.student.name || 'N/A' }
      ],
      notes: [...base.notes, 'Class positions use rounded weighted percentages across Terms 1-3, including examinations.']
    });
  }

  const ranked = [...results].sort((left, right) => (
    (left.position ?? Number.MAX_SAFE_INTEGER) - (right.position ?? Number.MAX_SAFE_INTEGER)
    || String(left.student.name).localeCompare(String(right.student.name))
  ));
  const totalMaximum = results.reduce((total, result) => total + (result.totalMaximumMarks || 0), 0);
  const totalObtained = results.reduce((total, result) => total + (result.totalObtainedMarks || 0), 0);
  return withModuleRows({
    ...base,
    columns: [
      { key: 'position', label: 'Position' },
      { key: 'studentId', label: 'Student ID' },
      { key: 'name', label: 'Student' },
      { key: 'className', label: 'Class' },
      { key: 'stream', label: 'Stream' },
      { key: 'assessedSubjects', label: 'Subjects assessed' },
      { key: 'totalObtainedMarks', label: 'Obtained marks' },
      { key: 'totalMaximumMarks', label: 'Maximum marks' },
      { key: 'percentage', label: 'Percentage' },
      { key: 'grade', label: 'Grade' }
    ],
    rows: ranked.map((result) => ({
      position: result.position ?? 'N/A',
      studentId: result.student.studentId,
      name: result.student.name,
      className: result.student.class,
      stream: result.student.stream,
      assessedSubjects: result.assessedSubjects,
      totalObtainedMarks: displayValue(result.totalObtainedMarks),
      totalMaximumMarks: displayValue(result.totalMaximumMarks),
      percentage: displayValue(result.percentage),
      grade: result.grade
    })),
    summary: [
      { label: 'Students', value: results.length },
      { label: 'Assessed students', value: results.filter((result) => Number.isFinite(result.percentage)).length },
      { label: 'Obtained marks', value: totalMaximum ? roundValue(totalObtained) : 'N/A' },
      { label: 'Maximum marks', value: totalMaximum ? roundValue(totalMaximum) : 'N/A' },
      { label: 'Weighted percentage', value: totalMaximum ? roundValue((totalObtained / totalMaximum) * 100) : 'N/A' }
    ]
  });
};

const generateReportPayload = async (request, options = {}) => {
  const definition = findReportDefinition(request.category, request.reportType);
  if (!definition) throw new Error('The selected report is not registered.');
  const settings = await ReportSettings.getSingleton();
  let students;
  if (request.targetType === 'Student') {
    const selectedStudent = await Student.findById(request.studentId)
      .select('_id studentId name class stream behaviorStatus')
      .lean();
    if (!selectedStudent) throw new Error('Student not found.');
    students = await Student.find({ class: selectedStudent.class })
      .select('_id studentId name class stream behaviorStatus')
      .sort({ name: 1 })
      .lean();
  } else {
    students = await Student.find()
      .select('_id studentId name class stream behaviorStatus')
      .sort({ class: 1, name: 1 })
      .lean();
    if (request.targetType === 'Class') {
      students = students.filter((student) => normalizeKey(student.class) === normalizeKey(request.className));
    }
  }

  const studentIds = students.map((student) => student._id);
  const classNames = [...new Set([
    ...students.map((student) => student.class),
    ...(request.targetType === 'Class' ? [request.className] : [])
  ].filter(Boolean))];
  const needsMarks = request.category !== 'attendance' && request.reportType !== 'annual-class-discipline-marks-report';
  const needsAttendance = request.category === 'attendance'
    || STUDENT_CARD_REPORTS.has(request.reportType)
    || request.reportType === 'annual-class-proclamation';
  const needsIncidents = request.reportType === 'annual-class-discipline-marks-report';
  const needsConduct = STUDENT_CARD_REPORTS.has(request.reportType)
    || request.reportType === 'annual-class-discipline-marks-report';
  const needsApprovedComments = STUDENT_CARD_REPORTS.has(request.reportType);
  const { start, end } = getAcademicDateRange(request.academicYear, request.term, request.category);
  const terms = ANNUAL_REPORT_CATEGORIES.has(request.category) ? REPORT_TERMS : [request.term];

  const [marks, attendanceRecords, incidents, modules, moduleAssignments, trades, conductMarks, approvedComments] = await Promise.all([
    needsMarks && studentIds.length
      ? Mark.find({ student: { $in: studentIds }, term: { $in: terms }, createdAt: { $gte: start, $lt: end } })
        .select('student subject term testName marks totalMarks assessment createdAt')
        .populate('assessment', 'assessmentType assessmentCategory')
        .sort({ subject: 1, createdAt: 1 })
        .lean()
      : Promise.resolve([]),
    needsAttendance && studentIds.length
      ? Attendance.find({ student: { $in: studentIds }, date: { $gte: start, $lt: end } })
        .select('student date status remarks updatedAt createdAt')
        .sort({ updatedAt: 1, createdAt: 1, _id: 1 })
        .lean()
      : Promise.resolve([]),
    needsIncidents && studentIds.length
      ? Incident.find({ student: { $in: studentIds }, date: { $gte: start, $lt: end } })
        .select('student issue severity date')
        .sort({ date: 1 })
        .lean()
      : Promise.resolve([]),
    needsMarks ? Module.find().select('name code').sort({ name: 1 }).lean() : Promise.resolve([]),
    needsMarks && classNames.length
      ? ModuleAssignment.find({ className: { $in: classNames } })
        .select('module className weight')
        .populate('module', 'name code')
        .sort({ className: 1 })
        .lean()
      : Promise.resolve([]),
    needsMarks && classNames.length
      ? Trade.find({
        active: true,
        classes: { $in: classNames },
        $or: [
          { academicYears: request.academicYear },
          { academicYears: { $exists: false } },
          { academicYears: { $size: 0 } }
        ]
      }).select('name department levels classes modules').populate('modules', 'name code').sort({ name: 1 }).lean()
      : Promise.resolve([]),
    needsConduct && studentIds.length
      ? ConductMark.find({ student: { $in: studentIds }, term: { $in: terms }, academicYear: request.academicYear }).lean()
      : Promise.resolve([]),
    needsApprovedComments && studentIds.length
      ? LearnerReportComment.find({ student: { $in: studentIds }, academicYear: request.academicYear, term: { $in: terms } })
        .select([...COMMENT_FIELDS, 'student', 'term', 'revision', 'approvedAt', 'approvedBy'].join(' '))
        .populate({ path: 'approvedBy', select: 'name' })
        .sort({ approvedAt: -1 })
        .lean()
      : Promise.resolve([])
  ]);

  const assignedModules = new Map();
  moduleAssignments.forEach((assignment) => {
    if (!assignment.module?.name) return;
    const key = `${normalizeKey(assignment.className)}:${referenceId(assignment.module._id)}`;
    if (!assignedModules.has(key)) {
      assignedModules.set(key, {
        ...assignment.module,
        className: assignment.className,
        weight: assignment.weight
      });
    }
  });
  trades.forEach((trade) => {
    (trade.classes || []).forEach((className) => {
      if (!classNames.some((candidate) => normalizeKey(candidate) === normalizeKey(className))) return;
      (trade.modules || []).forEach((module) => {
        if (!module?.name) return;
        const key = `${normalizeKey(className)}:${referenceId(module._id)}`;
        if (!assignedModules.has(key)) assignedModules.set(key, { ...module, className });
      });
    });
  });

  return buildReportPayload({
    request,
    settings: settings.toObject ? settings.toObject() : settings,
    students,
    marks,
    attendanceRecords,
    incidents,
    modules,
    classModules: [...assignedModules.values()],
    trades,
    conductMarks,
    approvedComments,
    generatedAt: options.generatedAt || new Date()
  });
};

module.exports = {
  REPORT_CATEGORIES,
  REPORT_FORMATS,
  PUBLISHABLE_OPTIONS,
  TARGET_TYPES,
  REPORT_STATUSES,
  REPORT_TERMS,
  CLASS_SUMMARY_REPORTS,
  STUDENT_CARD_REPORTS,
  applyClassRanking,
  buildClassSummaryRows,
  buildReportPayload,
  calculateStudentResults,
  deduplicateAttendance,
  findReportDefinition,
  generateReportPayload,
  getAcademicDateRange,
  getAcademicYear,
  getAcademicYears,
  getDeliveryNote,
  getGrade,
  getReportOptions,
  getTermForDate,
  getValidMark,
  isExaminationMark,
  isObjectId,
  isValidAcademicYear,
  isValidDateOnly,
  loadReportClasses,
  normalizeKey,
  serializeGeneratedReport,
  serializeReportSettings,
  summarizeAttendance,
  validateGenerateRequest,
  validatePublishRequest,
  validateSettings
};
