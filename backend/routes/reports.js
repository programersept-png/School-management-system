const express = require('express');
const mongoose = require('mongoose');
const crypto = require('node:crypto');
const router = express.Router();
const GeneratedReport = require('../models/GeneratedReport');
const LearnerReportCardHistory = require('../models/LearnerReportCardHistory');
const ParentSmsDraft = require('../models/ParentSmsDraft');
const ReportSettings = require('../models/ReportSettings');
const Student = require('../models/Student');
const { protect, authorize } = require('../middleware/authMiddleware');
const { MAX_LOGO_IMAGE_BYTES, normalizeImageValue } = require('../utils/imageValidation');
const recordActivity = require('../utils/recordActivity');
const { findParentDetails } = require('../utils/parentSmsDrafts');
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

const REPORT_SHARE_TOKEN_TTL_DAYS = 30;
const hashReportShareToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// @route GET /api/reports/public/learner-cards/:token
// Unauthenticated, read-only access granted by an unguessable expiring share token.
router.get('/public/learner-cards/:token', async (req, res) => {
  const { token } = req.params;
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(404).json({ message: 'This report link is invalid or has expired.' });
  try {
    const tokenHash = hashReportShareToken(token);
    const now = new Date();
    const item = await LearnerReportCardHistory.findOne({
      shareTokens: { $elemMatch: { tokenHash, expiresAt: { $gt: now } } }
    }).select('+shareTokens studentName studentId className term generatedAt payload columns').lean();
    if (!item) return res.status(404).json({ message: 'This report link is invalid or has expired.' });
    const shareToken = (item.shareTokens || []).find((entry) => entry.tokenHash === tokenHash && new Date(entry.expiresAt) > now);
    if (!shareToken) return res.status(404).json({ message: 'This report link is invalid or has expired.' });
    res.set({
      'Cache-Control': 'no-store, private',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow, noarchive'
    });
    return res.json({
      report: {
        _id: String(item._id),
        studentName: item.studentName,
        studentId: item.studentId,
        className: item.className,
        term: item.term,
        generatedAt: item.generatedAt,
        payload: item.payload,
        columns: item.columns || []
      },
      expiresAt: shareToken.expiresAt
    });
  } catch (error) {
    return sendServerError(res, error);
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

// @route POST /api/reports/learner-cards/share-links
// Issue short-lived read-only links for report cards generated by the Headmaster.
router.post('/learner-cards/share-links', authorize('headmaster'), async (req, res) => {
  const rawIds = req.body?.reportIds;
  if (!Array.isArray(rawIds) || rawIds.length < 1 || rawIds.length > 150
    || rawIds.some((id) => !isObjectId(id))) {
    return res.status(400).json({ message: 'Provide between 1 and 150 valid saved report card IDs.' });
  }
  const reportIds = [...new Set(rawIds.map((id) => String(id)))];
  if (reportIds.length !== rawIds.length) {
    return res.status(400).json({ message: 'Saved report card IDs must be unique.' });
  }

  try {
    const items = await LearnerReportCardHistory.find({
      _id: { $in: reportIds },
      generatedBy: req.user.id
    }).select('student studentName studentId className term generatedAt payload.summary.weightedTotal payload.summary.total payload.summary.totalWeights payload.summary.maximumMarks payload.summary.percentage payload.summary.position payload.summary.classSize payload.conduct.obtainedMarks payload.conduct.maximumMarks').lean();
    if (items.length !== reportIds.length) {
      return res.status(404).json({ message: 'One or more report cards are unavailable for sharing.' });
    }

    const expiresAt = new Date(Date.now() + REPORT_SHARE_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
    const studentIds = [...new Set(items.map((item) => item.student).filter(Boolean).map(String))];
    const students = await Student.find({ _id: { $in: studentIds } }).select('_id name studentId admissionNumber').lean();
    const parentsByStudent = await findParentDetails(students);
    const shareLinks = await Promise.all(items.map(async (item) => {
      const token = crypto.randomBytes(32).toString('hex');
      const sharePath = `/shared-report/${token}`;
      await LearnerReportCardHistory.updateOne(
        { _id: item._id, generatedBy: req.user.id },
        { $push: { shareTokens: { $each: [{ tokenHash: hashReportShareToken(token), expiresAt }], $slice: -100 } } }
      );
      return {
        reportHistoryId: String(item._id),
        studentDbId: item.student ? String(item.student) : '',
        studentName: item.studentName,
        studentId: item.studentId,
        className: item.className,
        term: item.term,
        reportSummary: {
          obtainedMarks: Number.isFinite(item.payload?.summary?.weightedTotal)
            ? item.payload.summary.weightedTotal
            : Number.isFinite(item.payload?.summary?.total) ? item.payload.summary.total : null,
          maximumMarks: Number.isFinite(item.payload?.summary?.totalWeights)
            ? item.payload.summary.totalWeights
            : Number.isFinite(item.payload?.summary?.maximumMarks) ? item.payload.summary.maximumMarks : null,
          percentage: Number.isFinite(item.payload?.summary?.percentage) ? item.payload.summary.percentage : null,
          position: Number.isFinite(item.payload?.summary?.position) ? item.payload.summary.position : null,
          classSize: Number.isFinite(item.payload?.summary?.classSize) ? item.payload.summary.classSize : null,
          behaviourObtainedMarks: Number.isFinite(item.payload?.conduct?.obtainedMarks) ? item.payload.conduct.obtainedMarks : null,
          behaviourMaximumMarks: Number.isFinite(item.payload?.conduct?.maximumMarks) ? item.payload.conduct.maximumMarks : null
        },
        sharePath,
        expiresAt
      };
    }));
    const studentsById = new Map(students.map((student) => [String(student._id), student]));
    const pendingDrafts = await ParentSmsDraft.insertMany(shareLinks.map((link) => {
      const student = studentsById.get(link.studentDbId);
      const admission = student ? parentsByStudent.get(String(student._id)) : null;
      return {
        student: student?._id || null,
        studentName: link.studentName,
        studentId: link.studentId || '',
        className: link.className,
        parentGuardianName: admission?.parentGuardianName || '',
        parentGuardianPhone: admission?.parentGuardianPhone || '',
        category: `Report card: ${link.term}`,
        message: `Mubuga Technical Secondary School: ${link.term} report card for ${link.studentName} is ready. Open the secure link to view the full report. This link expires in 30 days.`,
        reportTerm: link.term,
        reportSharePath: link.sharePath,
        reportSummary: link.reportSummary,
        sourceType: 'generated-report',
        sourceKey: `report-card:${link.reportHistoryId}:${crypto.randomBytes(16).toString('hex')}`,
        createdBy: req.user.id
      };
    }));
    await recordActivity(req.user, {
      action: 'Secure report links created',
      details: `Secure report links and pending parent SMS messages created for ${shareLinks.length} learner report card${shareLinks.length === 1 ? '' : 's'}.`
    });
    res.set('Cache-Control', 'no-store').json({ shareLinks, pendingDrafts, expiresAt });
  } catch (error) {
    return sendServerError(res, error);
  }
});

// @route GET /api/reports/learner-cards/parent-sms/drafts
router.get('/learner-cards/parent-sms/drafts', authorize('headmaster'), async (req, res) => {
  const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
  try {
    const drafts = await ParentSmsDraft.find({
      sourceType: 'generated-report',
      createdBy: req.user.id,
      ...(className ? { className } : {})
    }).sort({ createdAt: -1 }).limit(500).lean();
    res.set('Cache-Control', 'no-store').json({ drafts });
  } catch (error) {
    return sendServerError(res, error);
  }
});

// @route DELETE /api/reports/learner-cards/parent-sms/drafts/:draftId
router.delete('/learner-cards/parent-sms/drafts/:draftId', authorize('headmaster'), async (req, res) => {
  if (!isObjectId(req.params.draftId)) {
    return res.status(400).json({ message: 'Choose a valid parent SMS draft.' });
  }
  try {
    const draft = await ParentSmsDraft.findOneAndDelete({
      _id: req.params.draftId,
      sourceType: 'generated-report',
      createdBy: req.user.id
    });
    if (!draft) return res.status(404).json({ message: 'Pending report SMS draft not found.' });
    await recordActivity(req.user, {
      action: 'Report SMS draft archived',
      details: `A pending ${draft.reportTerm || 'report'} SMS draft for ${draft.studentName} was archived.`,
      targetId: draft._id
    });
    return res.json({ message: 'Report message removed from pending parent messages.' });
  } catch (error) {
    return sendServerError(res, error);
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
