const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const ParentSmsHistory = require('../models/ParentSmsHistory');
const { normalizeRwandanPhone, sendParentSmsBroadcast } = require('../utils/parentSmsGateway');
const recordActivity = require('../utils/recordActivity');

const router = express.Router();
router.use(protect, authorize('headmaster', 'dean_of_discipline'));

router.get('/history', async (req, res) => {
  try {
    const history = await ParentSmsHistory.find({ sentBy: req.user.id })
      .sort({ sentAt: -1 })
      .limit(500)
      .lean();
    res.set('Cache-Control', 'no-store').json({ history });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to load sent parent SMS history.' });
  }
});

router.post('/broadcast', async (req, res) => {
  try {
    const result = await sendParentSmsBroadcast(req.body || {});
    const acceptedPhones = new Set((result.acceptedPhones || []).map(normalizeRwandanPhone).filter(Boolean));
    const sourceRecipients = new Map();
    (req.body?.recipients || []).forEach((recipient) => {
      const phone = normalizeRwandanPhone(recipient?.phone);
      if (phone) sourceRecipients.set(phone, recipient);
    });
    const sentAt = new Date();
    const historyRecords = [...acceptedPhones]
      .map((phone) => ({ phone, recipient: sourceRecipients.get(phone) }))
      .filter(({ recipient }) => recipient)
      .map(({ phone, recipient }) => {
        const cleanList = (value, maxLength) => Array.isArray(value)
          ? [...new Set(value.map((item) => String(item || '').trim()).filter(Boolean))].slice(0, 100).map((item) => item.slice(0, maxLength))
          : [];
        const language = ['en', 'rw', 'fr'].includes(recipient.language) ? recipient.language : 'custom';
        const sourceType = ['behaviour', 'generated-report'].includes(recipient.sourceType) ? recipient.sourceType : 'broadcast';
        return {
          updateOne: {
            filter: { broadcastId: req.body.broadcastId, recipientPhone: phone },
            update: {
              $setOnInsert: {
                broadcastId: req.body.broadcastId,
                recipientPhone: phone,
                parentGuardianName: String(recipient.parentGuardianName || '').trim().slice(0, 120),
                studentIds: cleanList(recipient.studentIds, 80),
                studentNames: cleanList(recipient.studentNames, 160),
                className: String(recipient.className || '').trim().slice(0, 100),
                category: String(recipient.category || 'Parent message').trim().slice(0, 120),
                language,
                message: String(recipient.message || '').trim(),
                reportTerm: String(recipient.reportTerm || '').trim().slice(0, 40),
                sourceType,
                deliveryStatus: 'queued',
                gatewayStatus: result.status,
                sentBy: req.user.id,
                sentAt
              }
            },
            upsert: true
          }
        };
      });
    if (historyRecords.length) {
      try {
        await ParentSmsHistory.bulkWrite(historyRecords, { ordered: false });
      } catch (historyError) {
        const duplicateOnly = historyError.code === 11000
          || (historyError.writeErrors?.length && historyError.writeErrors.every((item) => item.code === 11000));
        if (!duplicateOnly) throw historyError;
      }
    }
    await recordActivity(req.user, {
      action: 'Parent SMS gateway broadcast',
      details: `SchoolHub Gateway accepted ${result.acceptedCount} of ${result.recipientCount} parent SMS messages (${result.status}).`
    });
    return res.json(result);
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    return res.status(status).json({
      code: error.code || 'gateway_error',
      message: error.message || 'Unable to send this parent SMS broadcast.'
    });
  }
});

module.exports = router;
