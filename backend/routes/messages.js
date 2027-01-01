const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const Message = require('../models/Message');
const categorizeMessage = require('../utils/messageCategory');
const recordActivity = require('../utils/recordActivity');
const { addClient, publishToAccount } = require('../utils/messageRealtime');
const { protect } = require('../middleware/authMiddleware');
const {
  STAFF_MESSAGING_ROLES,
  getAccountIdentity,
  getMessageDirection,
  getUnreadCount,
  canBroadcastMessages,
  validateMessageDraft
} = require('../utils/messageWorkspace');

const router = express.Router();

router.use(protect);

router.get('/stream', (req, res) => {
  const identity = getAccountIdentity(req.user);
  if (!identity) return res.status(403).json({ message: 'This account cannot use messaging.' });
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders?.();
  res.write('retry: 2000\n\n');
  const removeClient = addClient(identity, res);
  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(': keep-alive\n\n');
  }, 20000);
  res.on('close', () => {
    clearInterval(heartbeat);
    removeClient();
  });
});

const loadAccount = async (identity) => {
  const Account = identity.model === 'Student' ? Student : User;
  return Account.findById(identity.id).select('name email role class').lean();
};

const hydrateMessages = (messages, identity, account) => {
  const userIds = new Set();
  const studentIds = new Set();
  messages.forEach((message) => {
    if (message.senderModel === 'User') userIds.add(String(message.sender));
    if (message.receiverModel === 'User') userIds.add(String(message.receiver));
    if (message.senderModel === 'Student') studentIds.add(String(message.sender));
    if (message.receiverModel === 'Student') studentIds.add(String(message.receiver));
  });

  return Promise.all([
    userIds.size ? User.find({ _id: { $in: [...userIds] } }).select('name').lean() : [],
    studentIds.size ? Student.find({ _id: { $in: [...studentIds] } }).select('name').lean() : []
  ]).then(([users, students]) => {
    const userNames = new Map(users.map((user) => [String(user._id), user.name]));
    const studentNames = new Map(students.map((student) => [String(student._id), student.name]));
    const getName = (id, model) => (
      model === 'Student' ? studentNames.get(String(id)) : userNames.get(String(id))
    );

    return messages.map((message) => {
      const direction = getMessageDirection(message, identity);
      return {
        ...message,
        senderName: direction === 'sent'
          ? account.name
          : (getName(message.sender, message.senderModel) || 'School account'),
        receiverName: direction === 'sent'
          ? (getName(message.receiver, message.receiverModel) || 'School account')
          : account.name,
        direction
      };
    });
  });
};

router.get('/workspace', async (req, res) => {
  const identity = getAccountIdentity(req.user);
  if (!identity) return res.status(403).json({ message: 'This account cannot use messaging.' });

  try {
    const account = await loadAccount(identity);
    if (!account) return res.status(404).json({ message: 'Account not found.' });

    const [messages, staff, students] = await Promise.all([
      Message.find({
        $or: [
          { sender: identity.id, senderModel: identity.model },
          { receiver: identity.id, receiverModel: identity.model }
        ]
      }).sort({ createdAt: -1 }).lean(),
      User.find({
        role: { $in: STAFF_MESSAGING_ROLES },
        approvalStatus: { $in: ['Approved', null] },
        isActive: { $ne: false },
        ...(identity.model === 'User' ? { _id: { $ne: identity.id } } : {})
      })
        .select('name email role')
        .sort({ name: 1 })
        .lean(),
      Student.find(identity.model === 'Student' ? { _id: { $ne: identity.id } } : {})
        .select('name email class')
        .sort({ name: 1 })
        .lean()
    ]);

    const recipients = [
      ...staff.map((person) => ({
        id: person._id,
        name: person.name,
        email: person.email,
        role: person.role,
        model: 'User'
      })),
      ...students.map((person) => ({
        id: person._id,
        name: person.name,
        email: person.email,
        class: person.class,
        role: 'student',
        model: 'Student'
      }))
    ];

    const normalizedMessages = await hydrateMessages(messages, identity, account);
    res.json({
      account: { id: account._id, name: account.name, role: identity.role, model: identity.model },
      recipients,
      messages: normalizedMessages,
      unreadCount: getUnreadCount(normalizedMessages, identity),
      permissions: { canBroadcast: canBroadcastMessages(identity) }
    });
  } catch (error) {
    res.status(500).json({ message: 'Unable to load messages.' });
  }
});

router.get('/sent', async (req, res) => {
  const identity = getAccountIdentity(req.user);
  if (!identity) return res.status(403).json({ message: 'This account cannot use messaging.' });
  try {
    const groups = await Message.aggregate([
      { $match: { sender: new mongoose.Types.ObjectId(identity.id), senderModel: identity.model } },
      { $sort: { createdAt: -1 } },
      { $group: {
        _id: { $ifNull: ['$trackingId', { $toString: '$_id' }] },
        subject: { $first: '$subject' },
        body: { $first: '$body' },
        replyTo: { $first: '$replyTo' },
        category: { $first: '$category' },
        sentAt: { $first: '$createdAt' },
        recipientCount: { $sum: 1 },
        readCount: { $sum: { $cond: ['$isRead', 1, 0] } }
      } },
      { $sort: { sentAt: -1 } }
    ]);
    res.json(groups.map((group) => ({
      trackingId: group._id,
      subject: group.subject,
      body: group.body,
      replyTo: group.replyTo || null,
      category: group.category,
      sentAt: group.sentAt,
      recipientCount: group.recipientCount,
      readCount: group.readCount,
      unreadCount: group.recipientCount - group.readCount
    })));
  } catch (error) {
    res.status(500).json({ message: 'Unable to load sent message history.' });
  }
});

router.get('/sent/:trackingId', async (req, res) => {
  const identity = getAccountIdentity(req.user);
  if (!identity) return res.status(403).json({ message: 'This account cannot use messaging.' });
  try {
    const messages = await Message.find({
      sender: identity.id,
      senderModel: identity.model,
      trackingId: req.params.trackingId
    }).sort({ createdAt: 1 }).lean();
    let sentMessages = messages;
    if (!sentMessages.length && mongoose.Types.ObjectId.isValid(req.params.trackingId)) {
      const legacyMessage = await Message.findOne({
        _id: req.params.trackingId,
        sender: identity.id,
        senderModel: identity.model
      }).lean();
      if (legacyMessage) sentMessages = [legacyMessage];
    }
    if (!sentMessages.length) return res.status(404).json({ message: 'Sent message not found.' });
    const userIds = [...new Set(sentMessages.filter((message) => message.receiverModel === 'User').map((message) => String(message.receiver)))];
    const studentIds = [...new Set(sentMessages.filter((message) => message.receiverModel === 'Student').map((message) => String(message.receiver)))];
    const [users, students] = await Promise.all([
      userIds.length ? User.find({ _id: { $in: userIds } }).select('name email role').lean() : [],
      studentIds.length ? Student.find({ _id: { $in: studentIds } }).select('name email class studentId').lean() : []
    ]);
    const people = new Map([
      ...users.map((person) => [`User:${person._id}`, person]),
      ...students.map((person) => [`Student:${person._id}`, person])
    ]);
    const first = sentMessages[0];
    const recipients = sentMessages.map((message) => {
      const person = people.get(`${message.receiverModel}:${message.receiver}`) || {};
      return {
        id: String(message.receiver),
        model: message.receiverModel,
        name: person.name || 'Former school account',
        email: person.email || '',
        role: person.role || (message.receiverModel === 'Student' ? 'student' : ''),
        className: person.class || '',
        deliveredAt: message.deliveredAt || message.createdAt,
        isRead: Boolean(message.isRead),
        readAt: message.readAt || null
      };
    });
    res.json({
      trackingId: first.trackingId || String(first._id),
      subject: first.subject,
      body: first.body,
      replyTo: first.replyTo || null,
      category: first.category,
      sentAt: first.createdAt,
      recipientCount: recipients.length,
      readCount: recipients.filter((recipient) => recipient.isRead).length,
      unreadCount: recipients.filter((recipient) => !recipient.isRead).length,
      recipients
    });
  } catch (error) {
    res.status(500).json({ message: 'Unable to load sent message details.' });
  }
});

router.post('/', async (req, res) => {
  const identity = getAccountIdentity(req.user);
  if (!identity) return res.status(403).json({ message: 'This account cannot use messaging.' });

  const draft = validateMessageDraft(req.body, identity);
  if (Object.keys(draft.fields).length) {
    return res.status(400).json({ message: draft.message, fields: draft.fields });
  }

  try {
    const account = await loadAccount(identity);
    if (!account) return res.status(404).json({ message: 'Account not found.' });

    const category = await categorizeMessage(draft.subject, draft.body);
    const trackingId = new mongoose.Types.ObjectId().toString();
    const content = {
      sender: identity.id,
      senderModel: identity.model,
      trackingId,
      subject: draft.subject,
      body: draft.body,
      ...category
    };
    if (draft.replyToId) {
      if (draft.receiverModel === 'All') {
        return res.status(400).json({ message: 'Replies must be sent to one conversation recipient.' });
      }
      const parent = await Message.findOne({
        _id: draft.replyToId,
        $or: [
          { sender: identity.id, senderModel: identity.model, receiver: draft.receiverId, receiverModel: draft.receiverModel },
          { sender: draft.receiverId, senderModel: draft.receiverModel, receiver: identity.id, receiverModel: identity.model }
        ]
      }).select('_id sender senderModel body').lean();
      if (!parent) return res.status(404).json({ message: 'The message to reply to was not found in this conversation.' });
      content.replyTo = {
        messageId: parent._id,
        sender: parent.sender,
        senderModel: parent.senderModel,
        body: parent.body
      };
    }
    let recipientCount = 1;
    let receiverName = 'School account';

    if (draft.receiverModel === 'All') {
      const [staff, students] = await Promise.all([
        User.find({
          _id: { $ne: identity.id },
          role: { $in: STAFF_MESSAGING_ROLES },
          approvalStatus: { $in: ['Approved', null] },
          isActive: { $ne: false }
        }).select('_id name').lean(),
        Student.find().select('_id name').lean()
      ]);
      const targets = [
        ...staff.map((person) => ({ receiver: person._id, receiverModel: 'User', name: person.name })),
        ...students.map((person) => ({ receiver: person._id, receiverModel: 'Student', name: person.name }))
      ];
      if (!targets.length) {
        return res.status(404).json({ message: 'There are no school accounts to message.', fields: { receiverId: 'No recipients are available.' } });
      }
      await Message.insertMany(targets.map((target) => ({
        ...content,
        receiver: target.receiver,
        receiverModel: target.receiverModel
      })));
      targets.forEach((target) => publishToAccount({ id: target.receiver, model: target.receiverModel }, 'message:new', { trackingId }));
      recipientCount = targets.length;
      receiverName = 'All school accounts';
    } else {
      const Recipient = draft.receiverModel === 'Student' ? Student : User;
      const recipientQuery = draft.receiverModel === 'User'
        ? {
            _id: draft.receiverId,
            role: { $in: STAFF_MESSAGING_ROLES },
            approvalStatus: { $in: ['Approved', null] },
            isActive: { $ne: false }
          }
        : { _id: draft.receiverId };
      const recipient = await Recipient.findOne(recipientQuery).select('name').lean();
      if (!recipient) {
        return res.status(404).json({ message: 'Recipient not found.', fields: { receiverId: 'Choose an available recipient.' } });
      }
      const message = await Message.create({ ...content, receiver: recipient._id, receiverModel: draft.receiverModel });
      publishToAccount({ id: recipient._id, model: draft.receiverModel }, 'message:new', { trackingId });
      publishToAccount(identity, 'message:new', { trackingId });
      await recordActivity(req.user, {
        action: 'Message sent',
        details: `A message was sent to ${recipient.name}.`,
        targetId: message.id
      });
      return res.status(201).json({
        ...message.toObject(),
        senderName: account.name,
        receiverName: recipient.name,
        direction: 'sent',
        recipientCount
      });
    }

    await recordActivity(req.user, {
      action: 'Message sent',
      details: `A message was sent to all school accounts (${recipientCount}).`,
      targetId: ''
    });
    publishToAccount(identity, 'message:new', { trackingId });
    res.status(201).json({
      ...content,
      receiver: identity.id,
      receiverModel: identity.model,
      senderName: account.name,
      receiverName,
      direction: 'sent',
      recipientCount
    });
  } catch (error) {
    res.status(500).json({ message: 'Unable to send this message.' });
  }
});

router.patch('/read', async (req, res) => {
  const identity = getAccountIdentity(req.user);
  if (!identity) return res.status(403).json({ message: 'This account cannot use messaging.' });

  const messageIds = Array.isArray(req.body?.messageIds)
    ? [...new Set(req.body.messageIds.filter((id) => mongoose.Types.ObjectId.isValid(id)).map(String))]
    : [];
  if (!messageIds.length || messageIds.length > 250) {
    return res.status(400).json({ message: 'Choose valid messages to mark as read.' });
  }

  try {
    const readAt = new Date();
    const newlyReadMessages = await Message.find({
      _id: { $in: messageIds },
      receiver: identity.id,
      receiverModel: identity.model,
      isRead: { $ne: true }
    }).select('_id sender senderModel trackingId').lean();
    const result = await Message.updateMany(
      { _id: { $in: messageIds }, receiver: identity.id, receiverModel: identity.model, isRead: { $ne: true } },
      { $set: { isRead: true, readAt } }
    );
    newlyReadMessages.forEach((message) => publishToAccount(
      { id: message.sender, model: message.senderModel },
      'message:read',
      { messageId: String(message._id), trackingId: message.trackingId || String(message._id), recipientId: identity.id, recipientModel: identity.model, readAt }
    ));
    res.json({ updated: result.modifiedCount || 0 });
  } catch (error) {
    res.status(500).json({ message: 'Unable to update message status.' });
  }
});

module.exports = router;
