const mongoose = require('mongoose');
const ConductMark = require('../models/ConductMark');
const Mark = require('../models/Mark');
const Student = require('../models/Student');
const Module = require('../models/Module');
const ModuleAssignment = require('../models/ModuleAssignment');
const Trade = require('../models/Trade');
const ReportSettings = require('../models/ReportSettings');
const LearnerReportComment = require('../models/LearnerReportComment');
const StudentAcademicPosition = require('../models/StudentAcademicPosition');
const CompetencyCategory = require('../models/CompetencyCategory');
const { getVisibleStudentMarkFilter } = require('./assessmentVisibility');
const { selectApprovedComment, serializeApprovedComment } = require('./reportComments');
const { getActiveCompetencyCategoriesForClass } = require('./competencyCategories');

const REPORT_TERMS = ['Term 1', 'Term 2', 'Term 3'];
const REPORT_MODES = [...REPORT_TERMS, 'Annual'];
const COMPETENCY_SECTIONS = [
  'Elective Competencies',
  'Complementary Competencies',
  'Specific Competencies',
  'General Competencies'
];
const MODULE_WEIGHT = 10;
const PASS_PERCENTAGE = 50;
const SCHOOL_DETAILS = {
  name: 'Mubuga Technical Secondary School',
  sector: 'ICT AND MULTIMEDIA',
  trade: 'SOFTWARE DEVELOPMENT',
  qualificationTitle: 'TVET CERTIFICATE IV IN SOFTWARE DEVELOPMENT',
  rqfLevel: 'Level 4'
};

const getSchoolDetails = async () => {
  const settings = await ReportSettings.getSingleton();
  return {
    ...SCHOOL_DETAILS,
    name: settings.schoolName || SCHOOL_DETAILS.name,
    address: settings.address || '',
    phone: settings.phone || '',
    email: settings.email || '',
    motto: settings.motto || '',
    logoUrl: settings.logoUrl || '',
    headteacherName: settings.headteacherName || '',
    classTeacherRemarks: settings.classTeacherRemarks || '',
    sector: settings.sector || SCHOOL_DETAILS.sector,
    trade: settings.trade || SCHOOL_DETAILS.trade,
    qualificationTitle: settings.qualificationTitle || SCHOOL_DETAILS.qualificationTitle,
    rqfLevel: settings.rqfLevel || SCHOOL_DETAILS.rqfLevel
  };
};

const getClassReportSchool = (school, className, trades) => {
  const configuredLevels = [...new Set(trades.flatMap((trade) => trade.levels || []))];
  const departments = [...new Set(trades.map((trade) => String(trade.department || '').trim()).filter(Boolean))];
  const classLevel = className.match(/^L\d+/i)?.[0];
  const matchingLevels = classLevel
    ? configuredLevels.filter((level) => level.toLowerCase() === classLevel.toLowerCase())
    : [];
  const levels = matchingLevels.length ? matchingLevels : configuredLevels;
  const rqfLevel = levels.map((level) => {
    const match = level.match(/^L(\d+)$/i);
    return match ? `Level ${match[1]}` : level;
  });
  return {
    ...school,
    sector: departments.length ? departments.join(', ') : school.sector,
    trade: trades.length ? [...new Set(trades.map((trade) => trade.name))].join(', ') : school.trade,
    rqfLevel: rqfLevel.length ? [...new Set(rqfLevel)].join(', ') : school.rqfLevel
  };
};

const normalizeKey = (value) => String(value || '').trim().toLowerCase();
const roundValue = (value) => Math.round(value * 10) / 10;
const average = (values) => values.length
  ? values.reduce((total, value) => total + value, 0) / values.length
  : null;
const getCompetencySection = (name, code, sections = COMPETENCY_SECTIONS) => {
  const preferred = /\bCOCA\b/i.test(`${name || ''} ${code || ''}`)
    ? 'Complementary Competencies'
    : 'Specific Competencies';
  return sections.includes(preferred) ? preferred : sections[0] || preferred;
};

const getAcademicYear = (date = new Date()) => {
  const value = date instanceof Date ? date : new Date(date);
  const validDate = Number.isNaN(value.getTime()) ? new Date() : value;
  const year = validDate.getUTCFullYear();
  const startYear = validDate.getUTCMonth() + 1 >= 8 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
};

const getRemark = (percentage) => {
  if (!Number.isFinite(percentage)) return 'N/A';
  if (percentage >= 80) return 'Excellent';
  if (percentage >= 70) return 'Very good';
  if (percentage >= 60) return 'Good';
  if (percentage >= PASS_PERCENTAGE) return 'Pass';
  return 'Fail';
};

const validateReportRequest = ({ className, studentId, term }) => {
  const normalizedClassName = typeof className === 'string' ? className.trim() : '';
  const normalizedStudentId = typeof studentId === 'string' ? studentId.trim() : '';
  if (!REPORT_MODES.includes(term)) {
    return { error: 'Choose Term 1, Term 2, Term 3, or Annual.' };
  }
  if (!normalizedClassName || normalizedClassName.length > 50) {
    return { error: 'Choose a valid class.' };
  }
  if (!mongoose.Types.ObjectId.isValid(normalizedStudentId)) {
    return { error: 'Choose a valid student.' };
  }
  return {
    value: {
      className: normalizedClassName,
      studentId: normalizedStudentId,
      term
    }
  };
};

const validateClassReportRequest = ({ className, term }) => {
  const normalizedClassName = typeof className === 'string' ? className.trim() : '';
  if (!REPORT_MODES.includes(term)) {
    return { error: 'Choose Term 1, Term 2, Term 3, or Annual.' };
  }
  if (!normalizedClassName || normalizedClassName.length > 50) {
    return { error: 'Choose a valid class.' };
  }
  return { value: { className: normalizedClassName, term } };
};

const getReportOptions = async () => {
  const [students, school] = await Promise.all([
    Student.find()
      .select('_id studentId name class stream')
      .sort({ class: 1, name: 1 })
      .lean(),
    getSchoolDetails()
  ]);
  const classesByName = new Map();

  students.forEach((student) => {
    const className = typeof student.class === 'string' ? student.class.trim() : '';
    if (!className) return;
    const key = normalizeKey(className);
    if (!classesByName.has(key)) {
      classesByName.set(key, { name: className, students: [] });
    }
    classesByName.get(key).students.push({
      _id: String(student._id),
      studentId: student.studentId || '',
      name: student.name,
      stream: student.stream || ''
    });
  });

  const categories = await CompetencyCategory.find({ active: true }).select('name').sort({ name: 1 }).lean();
  const competencySections = categories.length ? categories.map((category) => category.name) : COMPETENCY_SECTIONS;

  return {
    generatedAt: new Date(),
    academicYear: getAcademicYear(),
    terms: REPORT_MODES,
    competencySections,
    school,
    classes: [...classesByName.values()].sort((left, right) => left.name.localeCompare(right.name))
  };
};

const getMarkRecord = (mark) => {
  const marks = Number(mark.marks);
  const totalMarks = Number(mark.totalMarks ?? 100);
  if (!Number.isFinite(marks) || !Number.isFinite(totalMarks) || totalMarks <= 0 || marks < 0) {
    return null;
  }
  return { obtainedMarks: marks, maximumMarks: totalMarks };
};

const aggregateMarkRecords = (records = []) => {
  if (!records.length) return null;
  const obtainedMarks = records.reduce((total, record) => total + record.obtainedMarks, 0);
  const maximumMarks = records.reduce((total, record) => total + record.maximumMarks, 0);
  if (!Number.isFinite(obtainedMarks) || !Number.isFinite(maximumMarks) || maximumMarks <= 0) return null;
  return {
    obtainedMarks: roundValue(obtainedMarks),
    maximumMarks: roundValue(maximumMarks),
    percentage: roundValue((obtainedMarks / maximumMarks) * 100)
  };
};

const createModuleRows = (curriculumModules, marks, competencySections) => {
  const modules = curriculumModules.map((module) => ({
    _id: String(module._id),
    code: module.code || '—',
    name: module.name,
    section: competencySections.includes(module.section)
      ? module.section
      : getCompetencySection(module.name, module.code, competencySections),
    weight: Number.isFinite(Number(module.weight)) && Number(module.weight) > 0
      ? Number(module.weight)
      : MODULE_WEIGHT
  }));
  const moduleKeys = new Set();
  const modulesByKey = new Map();

  const registerModuleKey = (key, module) => {
    if (!key || moduleKeys.has(key)) return;
    moduleKeys.add(key);
    modulesByKey.set(key, module);
  };

  modules.forEach((module) => {
    registerModuleKey(normalizeKey(module.name), module);
    registerModuleKey(normalizeKey(module.code), module);
  });

  marks.forEach((mark) => {
    const subject = typeof mark.subject === 'string' ? mark.subject.trim() : '';
    const key = normalizeKey(subject);
    if (!subject || modulesByKey.has(key)) return;
    const module = {
      _id: `subject:${key}`,
      code: '—',
      name: subject,
      section: getCompetencySection(subject, '', competencySections),
      weight: MODULE_WEIGHT
    };
    modules.push(module);
    registerModuleKey(key, module);
  });

  return { modules, modulesByKey };
};

const buildLearnerReport = ({
  students,
  curriculumModules,
  marks,
  studentId,
  term,
  academicYear,
  generatedAt = new Date(),
  school = SCHOOL_DETAILS,
  conductMarks = [],
  approvedComments = [],
  competencySections = COMPETENCY_SECTIONS,
  includeClassRankings = false,
  includeAllReports = false
}) => {
  const student = students.find((item) => String(item._id) === String(studentId));
  if (!student) return null;
  const classRoster = students.filter((item) => normalizeKey(item.class) === normalizeKey(student.class));

  const { modules, modulesByKey } = createModuleRows(curriculumModules, marks, competencySections);
  const recordsByStudentModuleTerm = new Map();
  const assessmentRecordsByStudentModuleTerm = new Map();
  const conductByStudentTerm = new Map();
  conductMarks.forEach((record) => {
    conductByStudentTerm.set(`${String(record.student)}|${record.term}`, record);
  });

  marks.forEach((mark) => {
    const markRecord = getMarkRecord(mark);
    const module = modulesByKey.get(normalizeKey(mark.subject));
    if (!markRecord || !module || !REPORT_TERMS.includes(mark.term)) return;
    const key = `${String(mark.student)}|${module._id}|${mark.term}`;
    if (!recordsByStudentModuleTerm.has(key)) {
      recordsByStudentModuleTerm.set(key, []);
    }
    recordsByStudentModuleTerm.get(key).push(markRecord);
    const assessmentType = mark.assessment?.assessmentType || mark.testName || '';
    const category = /^cat\b/i.test(assessmentType) ? 'CAT' : /^coca\b/i.test(assessmentType) ? 'COCA' : 'Other';
    const assessmentCategory = mark.assessment?.assessmentCategory || 'Other';
    if (!assessmentRecordsByStudentModuleTerm.has(key)) {
      assessmentRecordsByStudentModuleTerm.set(key, {
        CAT: [], COCA: [], Other: [],
        formative: [], integrated: [], comprehensive: [], reassessment: []
      });
    }
    const buckets = assessmentRecordsByStudentModuleTerm.get(key);
    buckets[category].push(markRecord);
    const categoryField = {
      'Formative Assessment': 'formative',
      'Integrated Assessment': 'integrated',
      'Comprehensive Assessment': 'comprehensive',
      'Re-assessment': 'reassessment'
    }[assessmentCategory];
    if (categoryField) buckets[categoryField].push(markRecord);
  });

  const buildStudentReport = (learner, selectedTerm = term) => {
    const moduleRows = modules.map((module) => {
      const termResults = {};
      REPORT_TERMS.forEach((reportTerm) => {
        const records = recordsByStudentModuleTerm.get(`${String(learner._id)}|${module._id}|${reportTerm}`) || [];
        const totals = aggregateMarkRecords(records);
        const percentage = totals?.percentage ?? null;
        const assessmentRecords = assessmentRecordsByStudentModuleTerm.get(`${String(learner._id)}|${module._id}|${reportTerm}`);
        const percentageFor = (category) => aggregateMarkRecords(assessmentRecords?.[category] || [])?.percentage ?? null;
        const catPercentage = percentageFor('CAT');
        const cocaPercentage = percentageFor('COCA');
        const otherPercentage = percentageFor('Other');
        const formativePercentage = percentageFor('formative');
        const integratedPercentage = percentageFor('integrated');
        const comprehensivePercentage = percentageFor('comprehensive');
        const reassessmentPercentage = percentageFor('reassessment');
        termResults[reportTerm] = Number.isFinite(percentage)
          ? {
            marks: roundValue(percentage),
            percentage: roundValue(percentage),
            assessmentMarks: totals.obtainedMarks,
            assessmentMaximumMarks: totals.maximumMarks,
            catPercentage: Number.isFinite(catPercentage) ? roundValue(catPercentage) : null,
            cocaPercentage: Number.isFinite(cocaPercentage) ? roundValue(cocaPercentage) : null,
            otherPercentage: Number.isFinite(otherPercentage) ? roundValue(otherPercentage) : null,
            formativePercentage: Number.isFinite(formativePercentage) ? roundValue(formativePercentage) : null,
            integratedPercentage: Number.isFinite(integratedPercentage) ? roundValue(integratedPercentage) : null,
            comprehensivePercentage: Number.isFinite(comprehensivePercentage) ? roundValue(comprehensivePercentage) : null,
            reassessmentPercentage: Number.isFinite(reassessmentPercentage) ? roundValue(reassessmentPercentage) : null,
            maximumMarks: 100,
            assessmentCount: records.length,
            remark: getRemark(percentage)
          }
          : null;
      });
      const assessedTerms = REPORT_TERMS
        .map((reportTerm) => termResults[reportTerm]?.percentage)
        .filter(Number.isFinite);
      const annualPercentage = average(assessedTerms);
      const annualCategoryPercentage = (category) => {
        const values = REPORT_TERMS
          .map((reportTerm) => termResults[reportTerm]?.[category])
          .filter(Number.isFinite);
        const value = average(values);
        return Number.isFinite(value) ? roundValue(value) : null;
      };
      const annual = Number.isFinite(annualPercentage)
        ? {
          marks: roundValue(annualPercentage),
          percentage: roundValue(annualPercentage),
          catPercentage: annualCategoryPercentage('catPercentage'),
          cocaPercentage: annualCategoryPercentage('cocaPercentage'),
          otherPercentage: annualCategoryPercentage('otherPercentage'),
          formativePercentage: annualCategoryPercentage('formativePercentage'),
          integratedPercentage: annualCategoryPercentage('integratedPercentage'),
          comprehensivePercentage: annualCategoryPercentage('comprehensivePercentage'),
          reassessmentPercentage: annualCategoryPercentage('reassessmentPercentage'),
          maximumMarks: 100,
          assessmentCount: assessedTerms.length,
          assessedTerms: REPORT_TERMS.filter((reportTerm) => termResults[reportTerm]),
          remark: getRemark(annualPercentage)
        }
        : null;
      return {
        ...module,
        terms: termResults,
        annual,
        selected: selectedTerm === 'Annual' ? annual : termResults[selectedTerm]
      };
    });

    const assessedModules = moduleRows.filter((module) => Number.isFinite(module.selected?.percentage));
    const totalWeights = assessedModules.reduce((sum, module) => sum + module.weight, 0);
    const totalPercentagePoints = assessedModules.reduce((sum, module) => sum + module.selected.percentage, 0);
    const total = assessedModules.reduce((sum, module) => (
      sum + ((module.selected.percentage / 100) * module.weight)
    ), 0);
    const percentage = totalWeights > 0 ? roundValue((total / totalWeights) * 100) : null;
    const selectedConductTerms = selectedTerm === 'Annual' ? REPORT_TERMS : [selectedTerm];
    const conductTerms = selectedConductTerms
      .map((conductTerm) => conductByStudentTerm.get(`${String(learner._id)}|${conductTerm}`))
      .filter(Boolean)
      .map((record) => ({
        term: record.term,
        maximumMarks: record.maximumMarks,
        obtainedMarks: record.marks,
        percentage: record.maximumMarks > 0 ? roundValue((record.marks / record.maximumMarks) * 100) : null,
        remark: record.conductRemark || '',
        teacherRemarks: record.teacherRemarks || '',
        adjustmentCount: (record.adjustments || []).length
      }));
    const conductMaximum = conductTerms.reduce((sum, record) => sum + Number(record.maximumMarks || 0), 0);
    const conductObtained = conductTerms.reduce((sum, record) => sum + Number(record.obtainedMarks || 0), 0);
    const latestConductRemark = [...conductTerms].reverse().find((record) => record.remark)?.remark || '';
    const latestTeacherRemarks = [...conductTerms].reverse().find((record) => record.teacherRemarks)?.teacherRemarks || '';
    const conduct = conductTerms.length ? {
      maximumMarks: roundValue(conductMaximum),
      obtainedMarks: roundValue(conductObtained),
      percentage: conductMaximum > 0 ? roundValue((conductObtained / conductMaximum) * 100) : null,
      remark: latestConductRemark,
      teacherRemarks: latestTeacherRemarks,
      adjustmentCount: conductTerms.reduce((sum, record) => sum + record.adjustmentCount, 0),
      terms: conductTerms
    } : {
      maximumMarks: 40,
      obtainedMarks: 40,
      percentage: 100,
      remark: '',
      teacherRemarks: '',
      adjustmentCount: 0,
      terms: [{ term: selectedTerm === 'Annual' ? 'Annual' : selectedTerm, maximumMarks: 40, obtainedMarks: 40, percentage: 100, remark: '', teacherRemarks: '', adjustmentCount: 0 }]
    };
    const conductByTerm = REPORT_TERMS.map((conductTerm) => {
      const record = conductByStudentTerm.get(`${String(learner._id)}|${conductTerm}`);
      return record ? {
        term: conductTerm,
        maximumMarks: record.maximumMarks,
        obtainedMarks: record.marks,
        percentage: record.maximumMarks > 0 ? roundValue((record.marks / record.maximumMarks) * 100) : null
      } : null;
    }).filter(Boolean);

    return {
      student: {
        _id: String(learner._id),
        studentId: learner.studentId || '',
        name: learner.name,
        class: learner.class || '',
        stream: learner.stream || ''
      },
      modules: moduleRows,
      conduct,
      conductByTerm,
      summary: {
        totalWeights: roundValue(totalWeights),
        total: assessedModules.length ? roundValue(totalPercentagePoints) : null,
        maximumMarks: assessedModules.length * 100,
        weightedTotal: assessedModules.length ? roundValue(total) : null,
        percentage,
        status: Number.isFinite(percentage) ? (percentage >= PASS_PERCENTAGE ? 'Pass' : 'Fail') : 'Not assessed',
        remark: getRemark(percentage),
        assessedModules: assessedModules.length,
        totalModules: moduleRows.length,
        complete: moduleRows.length > 0 && assessedModules.length === moduleRows.length
      }
    };
  };

  const rankingPeriods = [...REPORT_TERMS, 'Annual'];
  const termPositionsByStudent = new Map(classRoster.map((learner) => [String(learner._id), {}]));
  const classReportsByPeriod = new Map();
  rankingPeriods.forEach((period) => {
    const periodReports = classRoster.map((learner) => buildStudentReport(learner, period));
    const rankedReports = periodReports
      .filter((report) => Number.isFinite(report.summary.percentage))
      .sort((left, right) => (
        right.summary.percentage - left.summary.percentage
        || left.student.name.localeCompare(right.student.name)
      ));
    let previousPercentage = null;
    let previousPosition = 0;
    rankedReports.forEach((report, index) => {
      report.summary.position = report.summary.percentage === previousPercentage
        ? previousPosition
        : index + 1;
      previousPercentage = report.summary.percentage;
      previousPosition = report.summary.position;
    });
    periodReports.forEach((report) => {
      report.summary.position = report.summary.position ?? null;
      report.summary.classSize = classRoster.length;
      report.summary.rankedStudentCount = rankedReports.length;
      termPositionsByStudent.get(report.student._id)[period] = report.summary.position
        ? `${report.summary.position} / ${classRoster.length}`
        : 'N/A';
    });
    classReportsByPeriod.set(period, periodReports);
  });
  const classReports = classReportsByPeriod.get(term) || [];
  classReports.forEach((report) => {
    report.termPositions = termPositionsByStudent.get(report.student._id) || {};
  });

  const buildReportOutput = (learnerReport) => {
    const approvedComment = serializeApprovedComment(selectApprovedComment(approvedComments, learnerReport.student._id, term));
    learnerReport.classTeacherRemarks = approvedComment
      ? approvedComment.comments.classTeacherRemarks
      : school.classTeacherRemarks || '';
    learnerReport.approvedComments = approvedComment?.comments || null;
    learnerReport.approvedComment = approvedComment;
    return {
      generatedAt,
      academicYear,
      reportType: term === 'Annual' ? 'annual' : 'term',
      term,
      school,
      filters: { className: learnerReport.student.class || '', studentId: learnerReport.student._id, term },
      competencySections,
      policy: {
        moduleWeight: MODULE_WEIGHT,
        passingPercentage: PASS_PERCENTAGE,
        annualFormula: 'Average of the assessed Term 1, Term 2, and Term 3 module percentages.'
      },
      ...learnerReport
    };
  };
  const selectedReport = classReports.find((report) => report.student._id === String(studentId));
  const output = buildReportOutput(selectedReport);
  if (includeAllReports) output.reports = classReports.map(buildReportOutput);
  if (includeClassRankings) {
    const rankedStudentCount = classReports.filter((report) => Number.isFinite(report.summary.percentage)).length;
    output.classRankings = classReports.map((report) => ({
      student: report.student._id,
      average: Number.isFinite(report.summary.percentage) ? report.summary.percentage : null,
      position: report.summary.position,
      eligible: Number.isFinite(report.summary.percentage),
      classSize: rankedStudentCount
    }));
  }
  return output;
};

const getPreviousRankingPeriod = (academicYear, term) => {
  const [startYear, endYear] = academicYear.split('-').map(Number);
  if (term === 'Term 1') {
    return { academicYear: `${startYear - 1}-${endYear - 1}`, term: 'Term 3' };
  }
  if (term === 'Annual') {
    return { academicYear: `${startYear - 1}-${endYear - 1}`, term: 'Annual' };
  }
  return { academicYear, term: term === 'Term 2' ? 'Term 1' : 'Term 2' };
};

const getPositionChangeStatus = (change) => {
  if (!Number.isFinite(change)) return 'No previous result';
  if (change > 0) return 'Improved';
  if (change < 0) return 'Declined';
  return 'Unchanged';
};

const loadLearnerReport = async ({
  className,
  studentId,
  term,
  academicYear = getAcademicYear(),
  includeAllReports = false,
  refreshPreviousRanking = true,
  persistRankings = true,
  previousRankingStudentId = ''
}) => {
  const students = await Student.find({ class: className })
    .select('_id studentId name class stream')
    .sort({ name: 1 })
    .lean();
  const startYear = Number(academicYear.slice(0, 4));
  const start = new Date(`${startYear}-08-01T00:00:00.000Z`);
  const end = new Date(`${startYear + 1}-08-01T00:00:00.000Z`);
  const studentIds = students.map((student) => student._id);
  // Load term marks together so class rankings and previous-period comparisons
  // can be calculated while each term report uses only its selected period.
  const terms = REPORT_TERMS;
  const visibleMarkFilter = await getVisibleStudentMarkFilter();
  const [assignments, classTrades, curriculumModules, marks, conductMarks, approvedCommentRecords, school, tradeCategories] = await Promise.all([
    ModuleAssignment.find({ className }).select('module competencySection weight').lean(),
    Trade.find({
      classes: className,
      active: true,
      $or: [
        { academicYears: academicYear },
        { academicYears: { $exists: false } },
        { academicYears: { $size: 0 } }
      ]
    }).select('name department levels modules').sort({ name: 1 }).lean(),
    Module.find().select('_id name code').sort({ name: 1 }).lean(),
    studentIds.length
      ? Mark.find({
        student: { $in: studentIds },
        term: { $in: terms },
        createdAt: { $gte: start, $lt: end },
        ...visibleMarkFilter
      })
        .select('student subject term marks totalMarks testName assessment createdAt')
        .populate('assessment', 'assessmentType assessmentCategory')
        .sort({ createdAt: 1 })
        .lean()
      : Promise.resolve([]),
    studentIds.length
      ? ConductMark.find({ student: { $in: studentIds }, term: { $in: terms }, academicYear }).lean()
      : Promise.resolve([]),
    studentIds.length
      ? LearnerReportComment.find({ student: { $in: studentIds }, academicYear, term: { $in: terms } })
        .populate({ path: 'approvedBy', select: 'name' })
        .sort({ approvedAt: -1 })
        .lean()
      : Promise.resolve([]),
    getSchoolDetails(),
    getActiveCompetencyCategoriesForClass(className, academicYear)
  ]);
  const competencySections = [...new Set([
    ...tradeCategories.map((category) => category.name),
    ...assignments.map((assignment) => assignment.competencySection).filter(Boolean)
  ])];
  if (!competencySections.length) competencySections.push(...COMPETENCY_SECTIONS);
  const tradeModuleIds = new Set(classTrades.flatMap((trade) => trade.modules || []).map(String));
  const assignedSections = new Map();
  const assignedWeights = new Map();
  assignments.forEach((assignment) => {
    const moduleId = String(assignment.module);
    if (competencySections.includes(assignment.competencySection)) {
      assignedSections.set(moduleId, assignment.competencySection);
    } else if (!assignedSections.has(moduleId)) assignedSections.set(moduleId, null);
    const weight = Number(assignment.weight);
    if (Number.isFinite(weight) && weight > 0) assignedWeights.set(moduleId, weight);
  });
  tradeModuleIds.forEach((moduleId) => {
    if (!assignedSections.has(moduleId)) assignedSections.set(moduleId, null);
  });
  const classModules = curriculumModules
    .filter((module) => assignedSections.has(String(module._id)))
    .map((module) => ({
      ...module,
      section: assignedSections.get(String(module._id)) || undefined,
      weight: assignedWeights.get(String(module._id)) || MODULE_WEIGHT
    }));

  const report = buildLearnerReport({
    students,
    curriculumModules: classModules,
    marks,
    studentId,
    term,
    academicYear,
    school: getClassReportSchool(school, className, classTrades),
    conductMarks,
    approvedComments: approvedCommentRecords,
    competencySections,
    includeClassRankings: true,
    includeAllReports
  });
  if (!report) return null;

  if (persistRankings && report.classRankings.length) {
    const rankingDate = new Date();
    await StudentAcademicPosition.bulkWrite(report.classRankings.map((ranking) => ({
      updateOne: {
        filter: {
          student: ranking.student,
          className,
          academicYear,
          term
        },
        update: {
          $set: {
            average: ranking.average,
            position: ranking.position,
            eligible: ranking.eligible,
            classSize: ranking.classSize,
            rankingDate
          }
        },
        upsert: true
      }
    })), { ordered: true });
  }

  const previousPeriod = getPreviousRankingPeriod(academicYear, term);
  const previousStudentIds = previousRankingStudentId ? [previousRankingStudentId] : studentIds;
  const previousRankingQuery = {
    student: { $in: previousStudentIds },
    className,
    academicYear: previousPeriod.academicYear,
    term: previousPeriod.term
  };
  let previousRankings = await StudentAcademicPosition.find(previousRankingQuery).lean();
  if (refreshPreviousRanking && !previousRankings.length) {
    await refreshClassTermRankings({ className, ...previousPeriod });
    previousRankings = await StudentAcademicPosition.find(previousRankingQuery).lean();
  }
  const previousByStudent = new Map(previousRankings
    .filter((ranking) => ranking.eligible)
    .map((ranking) => [String(ranking.student), ranking]));
  const addPositionChange = (learnerReport) => {
    const previousRanking = previousByStudent.get(learnerReport.student._id);
    const currentPosition = learnerReport.summary.position;
    const positionChange = currentPosition && previousRanking?.position
      ? previousRanking.position - currentPosition
      : null;
    learnerReport.summary.previousTerm = previousPeriod.term;
    learnerReport.summary.previousPosition = previousRanking?.position ?? null;
    learnerReport.summary.previousPercentage = previousRanking?.average ?? null;
    learnerReport.summary.positionChange = positionChange;
    learnerReport.summary.positionChangeStatus = getPositionChangeStatus(positionChange);
  };
  addPositionChange(report);
  report.reports?.forEach(addPositionChange);
  delete report.classRankings;
  return report;
};

const refreshClassTermRankings = async ({ className, academicYear, term }) => {
  const student = await Student.findOne({ class: className }).select('_id').lean();
  if (!student) return null;
  return loadLearnerReport({
    className,
    academicYear,
    term,
    studentId: String(student._id),
    refreshPreviousRanking: false
  });
};

const loadLearnerReports = async ({ className, term, academicYear = getAcademicYear() }) => {
  const student = await Student.findOne({ class: className }).select('_id').sort({ name: 1 }).lean();
  if (!student) return [];
  const result = await loadLearnerReport({
    className,
    academicYear,
    term,
    studentId: String(student._id),
    includeAllReports: true
  });
  return result?.reports || [];
};

const refreshRankingsForMarks = async (marks) => {
  try {
    const affectedMarks = (marks || []).filter((mark) => REPORT_TERMS.includes(mark.term));
    if (!affectedMarks.length) return;
    const studentIds = [...new Set(affectedMarks.map((mark) => String(mark.student?._id || mark.student)))];
    const students = await Student.find({ _id: { $in: studentIds } }).select('_id class').lean();
    const classByStudent = new Map(students.map((student) => [String(student._id), student.class]));
    const scopes = new Map();
    affectedMarks.forEach((mark) => {
      const studentId = String(mark.student?._id || mark.student);
      const className = mark.student?.class || classByStudent.get(studentId);
      if (!className) return;
      const markDate = [mark.createdAt, mark.updatedAt]
        .filter((value) => value !== null && value !== undefined && value !== '')
        .map((value) => (value instanceof Date ? value : new Date(value)))
        .find((date) => Number.isFinite(date.getTime()));
      const academicYear = getAcademicYear(markDate || new Date());
      const key = `${className}|${academicYear}|${mark.term}`;
      if (!scopes.has(key)) scopes.set(key, { className, academicYear, term: mark.term });
    });

    for (const scope of scopes.values()) {
      await refreshClassTermRankings(scope);
      await refreshClassTermRankings({ ...scope, term: 'Annual' });
    }
  } catch (rankingError) {
    console.error('Unable to refresh academic positions after saving marks:', rankingError);
  }
};

module.exports = {
  REPORT_TERMS,
  REPORT_MODES,
  COMPETENCY_SECTIONS,
  buildLearnerReport,
  getAcademicYear,
  getReportOptions,
  loadLearnerReport,
  loadLearnerReports,
  refreshClassTermRankings,
  refreshRankingsForMarks,
  validateClassReportRequest,
  validateReportRequest
};
