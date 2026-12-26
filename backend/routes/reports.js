const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const GeneratedReport = require('../models/GeneratedReport');
const LearnerReportCardHistory = require('../models/LearnerReportCardHistory');
const ReportSettings = require('../models/ReportSettings');
const Student = require('../models/Student');
const { protect, authorize } = require('../middleware/authMiddleware');
const { MAX_LOGO_IMAGE_BYTES, normalizeImageValue } = require('../utils/imageValidation');
const recordActivity = require('../utils/recordActivity');
const {
  findReportDefinition,
  generateReportPayload,
  getDeliveryNote,
  getReportOptions,
  isObjectId,
  loadReportClasses,
  normalizeKey,
  serializeGeneratedReport,
  serializeReportSettings,
  validateGenerateRequest,
  validatePublishRequest,
  validateSettings
} = require('../utils/reportsModule');

router.get('/branding', async (req, res) => {
  try {
    const settings = await ReportSettings.getSingleton();
    res.set('Cache-Control', 'no-store');
    res.json({
      schoolName: settings.schoolName,
      motto: settings.motto || '',
      logoUrl: settings.logoUrl || ''
    });
  } catch (error) {
    sendServerError(res, error);
  }
});

router.use(protect, authorize('dean_of_studies', 'headmaster'));

const listPopulation = [
  { path: 'student', select: 'name studentId' },
  { path: 'generatedBy', select: 'name' }
];

const sendValidationError = (res, validation) => res.status(400).json({
  message: validation.error,
  fields: validation.fields
});

const sendServerError = (res, error) => {
  console.error('Reports module error:', error);
  return res.status(500).json({ message: error.message });
};

// @route GET /api/reports/options
router.get('/options', async (req, res) => {
  try {
    res.json(await getReportOptions(req.user.role));
  } catch (error) {
    sendServerError(res, error);
  }
});

// @route GET /api/reports
router.get('/', async (req, res) => {
  try {
    const [statusCounts, generated, published] = await Promise.all([
      GeneratedReport.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      GeneratedReport.find()
        .select('-payload')
        .populate(listPopulation)
        .sort({ generatedAt: -1, createdAt: -1 })
        .limit(100)
        .lean(),
      GeneratedReport.find({ publishedAt: { $ne: null } })
        .select('-payload')
        .populate(listPopulation)
        .sort({ publishedAt: -1 })
        .limit(100)
        .lean()
    ]);
    const countFor = (status) => statusCounts.find((item) => item._id === status)?.count || 0;
    res.json({
      stats: {
        generated: statusCounts.reduce((total, item) => total + item.count, 0),
        successful: countFor('Successful'),
        processing: countFor('Processing'),
        failed: countFor('Failed')
      },
      generated: generated.map(serializeGeneratedReport),
      published: published.map(serializeGeneratedReport)
    });
  } catch (error) {
    sendServerError(res, error);
  }
});

// @route GET /api/reports/learner-cards
// Saved learner report card snapshots shared by the headmaster and Dean of Studies.
router.get('/learner-cards', async (req, res) => {
  try {
    const history = await LearnerReportCardHistory.find()
      .select('-payload -columns')
      .populate('generatedBy', 'name')
      .sort({ generatedAt: -1 })
      .limit(200)
      .lean();
    res.set('Cache-Control', 'no-store');
    res.json({ history: history.map((item) => ({
      _id: item._id,
      studentName: item.studentName,
      studentId: item.studentId,
      className: item.className,
      term: item.term,
      generatedAt: item.generatedAt,
      generatedBy: item.generatedBy?.name || ''
    })) });
  } catch (error) {
    sendServerError(res, error);
  }
});

// @route GET /api/reports/learner-cards/:id
router.get('/learner-cards/:id', async (req, res) => {
  if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid report card ID.' });
  try {
    const item = await LearnerReportCardHistory.findById(req.params.id).populate('generatedBy', 'name').lean();
    if (!item) return res.status(404).json({ message: 'Saved report card not found.' });
    res.set('Cache-Control', 'no-store');
    res.json({
      history: {
        _id: item._id,
        studentName: item.studentName,
        studentId: item.studentId,
        className: item.className,
        term: item.term,
        generatedAt: item.generatedAt,
        generatedBy: item.generatedBy?.name || ''
      },
      report: item.payload,
      columns: item.columns || []
    });
  } catch (error) {
    sendServerError(res, error);
  }
});

// @route DELETE /api/reports/learner-cards/:id
router.delete('/learner-cards/:id', async (req, res) => {
  if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid saved report card ID.' });
  try {
    const item = await LearnerReportCardHistory.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ message: 'Saved report card not found.' });
    await recordActivity(req.user, {
      action: 'Saved report card deleted',
      details: `${item.term} report card for ${item.studentName} (${item.className}) deleted from history.`,
      targetId: item.id
    });
    return res.json({ message: 'Saved report card deleted from history.' });
  } catch (error) {
    return sendServerError(res, error);
  }
});

// @route DELETE /api/reports/learner-cards
router.delete('/learner-cards', async (req, res) => {
  try {
    const result = await LearnerReportCardHistory.deleteMany({});
    await recordActivity(req.user, {
      action: 'All saved report cards deleted',
      details: `${result.deletedCount} saved learner report card${result.deletedCount === 1 ? '' : 's'} deleted from history.`
    });
    return res.json({
      deletedCount: result.deletedCount,
      message: `${result.deletedCount} saved report card${result.deletedCount === 1 ? '' : 's'} deleted from history.`
    });
  } catch (error) {
    return sendServerError(res, error);
  }
});

// @route POST /api/reports/learner-cards
router.post('/learner-cards', async (req, res) => {
  const report = req.body?.report;
  const student = report?.student;
  const className = typeof student?.class === 'string' ? student.class.trim() : '';
  const studentName = typeof student?.name === 'string' ? student.name.trim() : '';
  const term = report?.term;
  const validTerms = ['Term 1', 'Term 2', 'Term 3', 'Annual'];
  if (!report || typeof report !== 'object' || Array.isArray(report)
    || !studentName || studentName.length > 160 || !className || className.length > 100
    || !validTerms.includes(term) || !mongoose.Types.ObjectId.isValid(student?._id)
    || !Array.isArray(report.modules) || report.modules.length > 100) {
    return res.status(400).json({ message: 'A complete learner report card is required.' });
  }
  if (Buffer.byteLength(JSON.stringify(report), 'utf8') > 1_000_000) {
    return res.status(413).json({ message: 'This report card is too large to save in history.' });
  }

  const columns = Array.isArray(req.body?.columns)
    ? req.body.columns.filter((column) => column && typeof column.label === 'string' && typeof column.field === 'string')
      .slice(0, 20).map(({ label, field }) => ({ label: label.slice(0, 80), field: field.slice(0, 40) }))
    : [];
  try {
    const saved = await LearnerReportCardHistory.create({
      student: new mongoose.Types.ObjectId(student._id),
      studentName,
      studentId: typeof student.studentId === 'string' ? student.studentId.slice(0, 80) : '',
      className,
      term,
      generatedBy: new mongoose.Types.ObjectId(req.user.id),
      generatedAt: new Date(),
      columns,
      payload: report
    });
    await saved.populate('generatedBy', 'name');
    await recordActivity(req.user, {
      action: 'Learner report card saved',
      details: `${term} report card saved for ${studentName} (${className}).`,
      targetId: saved.id
    });
    res.status(201).json({
      history: {
        _id: saved.id,
        studentName: saved.studentName,
        studentId: saved.studentId,
        className: saved.className,
        term: saved.term,
        generatedAt: saved.generatedAt,
        generatedBy: saved.generatedBy?.name || ''
      },
      message: 'Report card added to history.'
    });
  } catch (error) {
    sendServerError(res, error);
  }
});

// @route GET /api/reports/:id
router.get('/:id', async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid report ID.', fields: { id: 'Choose a valid report ObjectId.' } });
  }
  try {
    const report = await GeneratedReport.findById(req.params.id)
      .populate(listPopulation)
      .lean();
    if (!report) return res.status(404).json({ message: 'Report not found.' });
    res.json({ record: serializeGeneratedReport(report), payload: report.payload || null });
  } catch (error) {
    sendServerError(res, error);
  }
});

// @route DELETE /api/reports/:id
router.delete('/:id', async (req, res) => {
  if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid report ID.' });
  try {
    const report = await GeneratedReport.findByIdAndDelete(req.params.id);
    if (!report) return res.status(404).json({ message: 'Report not found.' });
    await recordActivity(req.user, {
      action: 'Generated report deleted',
      details: `${report.reportTypeLabel} report for ${report.student ? 'a student' : report.className || 'the whole school'} deleted.`,
      targetId: report.id
    });
    return res.json({ message: 'Report deleted successfully.' });
  } catch (error) {
    return sendServerError(res, error);
  }
});

// @route POST /api/reports/generate
router.post('/generate', async (req, res) => {
  const validation = validateGenerateRequest(req.body);
  if (validation.error) return sendValidationError(res, validation);
  const request = validation.value;
  if (req.user.role === 'dean_of_studies') request.publishable = 'Yes';
  const definition = findReportDefinition(request.category, request.reportType);

  try {
    if (request.targetType === 'Class') {
      const classes = await loadReportClasses();
      const selectedClass = classes.find((item) => normalizeKey(item.name) === normalizeKey(request.className));
      if (!selectedClass) {
        return sendValidationError(res, {
          error: 'Choose a class registered with the school.',
          fields: { className: 'Choose a class from the report options.' }
        });
      }
      request.className = selectedClass.name;
    }

    if (request.targetType === 'Student') {
      const student = await Student.findById(request.studentId).select('_id class').lean();
      if (!student || normalizeKey(student.class) !== normalizeKey(request.className)) {
        return sendValidationError(res, {
          error: 'Choose a valid student and their matching class.',
          fields: {
            studentId: 'Choose an existing student.',
            className: 'Class must match the selected student.'
          }
        });
      }
      const classes = await loadReportClasses();
      request.className = classes.find((item) => normalizeKey(item.name) === normalizeKey(student.class))?.name
        || student.class;
    }

    const generatedAt = new Date();
    let report = await GeneratedReport.create({
      category: request.category,
      reportType: request.reportType,
      reportTypeLabel: definition.report.label,
      format: request.format,
      publishable: request.publishable,
      targetType: request.targetType,
      status: 'Processing',
      requestedStatus: request.requestedStatus,
      reportingDate: request.reportingDate,
      academicYear: request.academicYear,
      term: request.term,
      className: request.className,
      student: request.studentId ? new mongoose.Types.ObjectId(request.studentId) : null,
      generatedBy: new mongoose.Types.ObjectId(req.user.id),
      generatedAt,
      deliveryNote: getDeliveryNote(request.format)
    });

    try {
      const payload = await generateReportPayload(request, { generatedAt });
      report.payload = payload;
      report.summary = payload.summary;
      report.error = '';
      report.status = 'Successful';
      await report.save();
    } catch (error) {
      report.status = 'Failed';
      report.payload = null;
      report.summary = [];
      report.error = String(error?.message || error).slice(0, 2000);
      await report.save();
    }

    await report.populate(listPopulation);
    await recordActivity(req.user, {
      action: report.status === 'Successful' ? 'Report generated' : 'Report generation failed',
      details: `${report.reportTypeLabel} was generated for ${report.targetType.toLowerCase()} target${report.className ? ` (${report.className})` : ''}.`,
      targetId: report.id
    });
    return res.status(201).json({
      record: serializeGeneratedReport(report),
      payload: report.payload || null
    });
  } catch (error) {
    return sendServerError(res, error);
  }
});

// @route PATCH /api/reports/:id/publish
router.patch('/:id/publish', async (req, res) => {
  if (req.user.role !== 'headmaster') {
    return res.status(403).json({ message: 'Only the headmaster can approve, publish, or withdraw reports.' });
  }
  if (!isObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid report ID.', fields: { id: 'Choose a valid report ObjectId.' } });
  }
  const validation = validatePublishRequest(req.body);
  if (validation.error) return sendValidationError(res, validation);

  try {
    const report = await GeneratedReport.findById(req.params.id).populate(listPopulation);
    if (!report) return res.status(404).json({ message: 'Report not found.' });
    if (report.status !== 'Successful' || report.publishable !== 'Yes') {
      return res.status(400).json({ message: 'Only successful, publishable reports can be published.' });
    }
    report.publishedAt = validation.value.published ? new Date() : null;
    report.publishedBy = validation.value.published ? new mongoose.Types.ObjectId(req.user.id) : null;
    await report.save();
    await recordActivity(req.user, {
      action: validation.value.published ? 'Report published' : 'Report unpublished',
      details: `${report.reportTypeLabel} was ${validation.value.published ? 'published' : 'removed from published reports'}.`,
      targetId: report.id
    });
    res.json({ record: serializeGeneratedReport(report) });
  } catch (error) {
    sendServerError(res, error);
  }
});

// @route PATCH /api/reports/branding
router.patch('/branding', async (req, res) => {
  if (req.user.role !== 'headmaster') {
    return res.status(403).json({ message: 'Only the headmaster can change the school logo.' });
  }
  const validation = normalizeImageValue(req.body?.logoUrl, {
    label: 'School logo',
    maxBytes: MAX_LOGO_IMAGE_BYTES
  });
  if (validation.error) {
    return res.status(400).json({ message: validation.error, fields: { logoUrl: validation.error } });
  }

  try {
    const settings = await ReportSettings.getSingleton();
    settings.logoUrl = validation.value;
    await settings.save();
    await recordActivity(req.user, {
      action: 'School logo updated',
      details: validation.value ? 'The school logo was changed.' : 'The school logo was removed.',
      targetId: settings.id
    });
    res.json({ settings: serializeReportSettings(settings) });
  } catch (error) {
    sendServerError(res, error);
  }
});

// @route PUT /api/reports/settings
router.put('/settings', async (req, res) => {
  if (!['headmaster', 'dean_of_studies'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Only the headmaster or Dean of Studies can manage report settings.' });
  }
  try {
    const settings = await ReportSettings.getSingleton();
    const deanExcelOnly = req.user.role === 'dean_of_studies';
    if (deanExcelOnly && (!req.body || Object.keys(req.body).length !== 1 || !Object.prototype.hasOwnProperty.call(req.body, 'excelFormat'))) {
      return res.status(403).json({ message: 'The Dean of Studies can update Excel export formatting only.' });
    }
    const submittedSettings = deanExcelOnly
      ? { ...serializeReportSettings(settings), excelFormat: req.body.excelFormat }
      : req.body;
    const validation = validateSettings(submittedSettings);
    if (validation.error) return sendValidationError(res, validation);
    if (deanExcelOnly) settings.excelFormat = validation.value.excelFormat;
    else Object.assign(settings, validation.value);
    await settings.save();
    await recordActivity(req.user, {
      action: 'Report settings updated',
      details: deanExcelOnly ? 'Excel export formatting was updated.' : 'School details and report settings were updated.',
      targetId: settings.id
    });
    res.json({ settings: serializeReportSettings(settings) });
  } catch (error) {
    sendServerError(res, error);
  }
});

module.exports = router;
