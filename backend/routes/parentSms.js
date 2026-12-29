const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const { sendParentSmsBroadcast } = require('../utils/parentSmsGateway');
const recordActivity = require('../utils/recordActivity');

const router = express.Router();
router.use(protect, authorize('headmaster', 'dean_of_discipline'));

router.post('/broadcast', async (req, res) => {
  try {
    const result = await sendParentSmsBroadcast(req.body || {});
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
