const express = require('express');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const Message = require('../models/Message');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();
router.use(protect);

const recipientModelFor = (user) => user.role === 'student' ? 'Student' : 'User';

const serializeNotification = (notification, source) => ({
  _id: `${source}:${notification._id}`,
  source,
  sourceId: String(notification._id),
  title: source === 'message' ? notification.subject : notification.title,
  message: source === 'message' ? notification.body : notification.message,
  type: source === 'message' ? 'message' : notification.type,
  isRead: Boolean(notification.isRead),
  createdAt: notification.createdAt
});

router.get('/', async (req, res) => {
  const recipientModel = recipientModelFor(req.user);
  try {
    const [notifications, messages] = await Promise.all([
      recipientModel === 'User'
        ? Notification.find({ recipient: req.user.id }).sort({ createdAt: -1 }).limit(100).lean()
        : Promise.resolve([]),
      Message.find({ receiver: req.user.id, receiverModel: recipientModel })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
    ]);
    const feed = [
      ...notifications.map((notification) => serializeNotification(notification, 'notification')),
      ...messages.map((message) => serializeNotification(message, 'message'))
    ].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
    res.set('Cache-Control', 'no-store');
    res.json(feed.slice(0, 100));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/read-all', async (req, res) => {
  const recipientModel = recipientModelFor(req.user);
  try {
    const [notificationResult, messageResult] = await Promise.all([
      recipientModel === 'User'
        ? Notification.updateMany({ recipient: req.user.id, isRead: false }, { isRead: true })
        : Promise.resolve({ modifiedCount: 0 }),
      Message.updateMany(
        { receiver: req.user.id, receiverModel: recipientModel, isRead: false },
        { $set: { isRead: true, readAt: new Date() } }
      )
    ]);
    res.json({ updated: (notificationResult.modifiedCount || 0) + (messageResult.modifiedCount || 0) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/:source/:id/read', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id) || !['notification', 'message'].includes(req.params.source)) {
    return res.status(400).json({ message: 'Invalid notification.' });
  }
  const recipientModel = recipientModelFor(req.user);
  try {
    let item;
    if (req.params.source === 'notification' && recipientModel === 'User') {
      item = await Notification.findOneAndUpdate(
        { _id: req.params.id, recipient: req.user.id },
        { isRead: true },
        { new: true }
      ).lean();
    } else if (req.params.source === 'message') {
      item = await Message.findOneAndUpdate(
        { _id: req.params.id, receiver: req.user.id, receiverModel: recipientModel },
        { $set: { isRead: true, readAt: new Date() } },
        { new: true }
      ).lean();
    }
    if (!item) return res.status(404).json({ message: 'Notification not found.' });
    res.json(serializeNotification(item, req.params.source));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
