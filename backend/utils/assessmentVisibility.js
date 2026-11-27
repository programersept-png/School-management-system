const Assessment = require('../models/Assessment');

const getVisibleStudentMarkFilter = async () => {
  const unpublishedOnlineIds = await Assessment.find({
    deliveryMode: 'online',
    resultsPublishedAt: null
  }).distinct('_id');
  if (!unpublishedOnlineIds.length) return {};
  return {
    $or: [
      { assessment: { $exists: false } },
      { assessment: null },
      { assessment: { $nin: unpublishedOnlineIds } }
    ]
  };
};

module.exports = { getVisibleStudentMarkFilter };
