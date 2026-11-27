const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const Message = require('../models/Message');
const categorizeMessage = require('../utils/messageCategory');
const recordActivity = require('../utils/recordActivity');
const { protect } = require('../middleware/authMiddleware');
const {
  getAccountIdentity,
  getMessageDirection,
  getUnreadCount,
  validateMessageDraft
} = require('../utils/messageWorkspace');

const router = express.Router();

router.use(protect);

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
      }).sort({ createdAt: -1 }).limit(250).lean(),
      User.find(identity.model === 'User' ? { _id: { $ne: identity.id } } : {})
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
      permissions: { canBroadcast: identity.role === 'headmaster' }
    });
  } catch (error) {
    res.status(500).json({ message: 'Unable to load messages.' });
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
    const content = {
      sender: identity.id,
      senderModel: identity.model,
      subject: draft.subject,
      body: draft.body,
      ...category
    };
    let recipientCount = 1;
    let receiverName = 'School account';

    if (draft.receiverModel === 'All') {
      const [staff, students] = await Promise.all([
        User.find({ _id: { $ne: identity.id } }).select('_id name').lean(),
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
      recipientCount = targets.length;
      receiverName = 'All school accounts';
    } else {
      const Recipient = draft.receiverModel === 'Student' ? Student : User;
      const recipient = await Recipient.findById(draft.receiverId).select('name').lean();
      if (!recipient) {
        return res.status(404).json({ message: 'Recipient not found.', fields: { receiverId: 'Choose an available recipient.' } });
      }
      const message = await Message.create({ ...content, receiver: recipient._id, receiverModel: draft.receiverModel });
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
    const result = await Message.updateMany(
      { _id: { $in: messageIds }, receiver: identity.id, receiverModel: identity.model },
      { isRead: true }
    );
    res.json({ updated: result.modifiedCount || 0 });
  } catch (error) {
    res.status(500).json({ message: 'Unable to update message status.' });
  }
});

module.exports = router;
