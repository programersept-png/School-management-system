const AuditLog = require('../models/AuditLog');
const Notification = require('../models/Notification');
const User = require('../models/User');

const recordActivity = async (actor, { action, details = '', targetId = '' }) => {
  try {
    await AuditLog.create({
      actor: actor.id,
      actorName: actor.name || 'School user',
      actorRole: actor.role,
      action,
      details,
      targetId: targetId ? String(targetId) : ''
    });

    if (actor.role === 'headmaster') return;

    const headmasters = await User.find({ role: 'headmaster', _id: { $ne: actor.id } })
      .select('_id')
      .lean();
    if (headmasters.length) {
      await Notification.insertMany(headmasters.map((headmaster) => ({
        recipient: headmaster._id,
        title: action,
        message: details || action,
        type: 'activity'
      })));
    }
  } catch (error) {
    console.error('Unable to record school activity:', error);
  }
};

module.exports = recordActivity;
