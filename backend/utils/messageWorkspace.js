const mongoose = require('mongoose');

const ACCOUNT_ROLES = new Set([
  'student',
  'teacher',
  'headmaster',
  'dean_of_studies',
  'dean_of_discipline'
]);
const STAFF_MESSAGING_ROLES = ['teacher', 'headmaster', 'dean_of_studies', 'dean_of_discipline'];
const BROADCAST_ROLES = new Set(STAFF_MESSAGING_ROLES);

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const getAccountIdentity = (user) => {
  if (!user || !ACCOUNT_ROLES.has(user.role) || !mongoose.Types.ObjectId.isValid(user.id)) return null;
  return {
    id: String(user.id),
    role: user.role,
    model: user.role === 'student' ? 'Student' : 'User'
  };
};

const participantKey = (model, id) => `${model}:${String(id)}`;

const isOwnParticipant = (participant, identity) => (
  participant?.model === identity.model && String(participant?.id) === identity.id
);

const getMessageDirection = (message, identity) => {
  if (isOwnParticipant({ model: message.senderModel, id: message.sender }, identity)) return 'sent';
  if (isOwnParticipant({ model: message.receiverModel, id: message.receiver }, identity)) return 'inbox';
  return '';
};

const getCounterpart = (message, identity) => {
  if (isOwnParticipant({ model: message.senderModel, id: message.sender }, identity)) {
    return { id: String(message.receiver), model: message.receiverModel };
  }
  if (isOwnParticipant({ model: message.receiverModel, id: message.receiver }, identity)) {
    return { id: String(message.sender), model: message.senderModel };
  }
  return null;
};

const getUnreadCount = (messages, identity) => messages.filter((message) => (
  getMessageDirection(message, identity) === 'inbox' && !message.isRead
)).length;

const canBroadcastMessages = (identity) => BROADCAST_ROLES.has(identity?.role);

const validateMessageDraft = (value, identity) => {
  if (!isRecord(value)) {
    return {
      fields: { receiverId: 'Choose a recipient.', subject: 'Enter a subject.', body: 'Enter a message.' },
      message: 'Message details are required.'
    };
  }

  const fields = {};
  const receiverModel = typeof value.receiverModel === 'string' ? value.receiverModel.trim() : '';
  const receiverId = typeof value.receiverId === 'string' ? value.receiverId.trim() : '';
  const replyToId = typeof value.replyToId === 'string' ? value.replyToId.trim() : '';
  const subject = typeof value.subject === 'string' ? value.subject.trim() : '';
  const body = typeof value.body === 'string' ? value.body.trim() : '';

  if (!['User', 'Student', 'All'].includes(receiverModel)) {
    fields.receiverId = 'Choose a valid recipient.';
  } else if (receiverModel === 'All') {
    if (!canBroadcastMessages(identity)) fields.receiverModel = 'Only school staff can broadcast messages.';
  } else if (!mongoose.Types.ObjectId.isValid(receiverId)) {
    fields.receiverId = 'Choose a valid recipient.';
  } else if (receiverModel === identity.model && receiverId === identity.id) {
    fields.receiverId = 'Choose a recipient other than your own account.';
  }
  if (replyToId && !mongoose.Types.ObjectId.isValid(replyToId)) fields.replyTo = 'Choose a valid message to reply to.';

  if (!subject) fields.subject = 'Enter a subject.';
  else if (subject.length > 120) fields.subject = 'Subject must be 120 characters or fewer.';
  if (!body) fields.body = 'Enter a message.';
  else if (body.length > 5000) fields.body = 'Message must be 5,000 characters or fewer.';

  if (Object.keys(fields).length) {
    return { fields, message: 'Please correct the highlighted message fields.' };
  }

  return { fields, receiverId, receiverModel, subject, body, replyToId };
};

module.exports = {
  ACCOUNT_ROLES,
  STAFF_MESSAGING_ROLES,
  getAccountIdentity,
  participantKey,
  isOwnParticipant,
  getMessageDirection,
  getCounterpart,
  getUnreadCount,
  canBroadcastMessages,
  validateMessageDraft
};
