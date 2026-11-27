const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getAccountIdentity,
  getCounterpart,
  getMessageDirection,
  getUnreadCount,
  participantKey,
  validateMessageDraft
} = require('./messageWorkspace');

const staffId = '507f1f77bcf86cd799439011';
const studentId = '507f1f77bcf86cd799439012';
const otherId = '507f1f77bcf86cd799439013';

test('every school role resolves to the correct account model', () => {
  const cases = [
    ['student', 'Student'],
    ['teacher', 'User'],
    ['headmaster', 'User'],
    ['dean_of_studies', 'User'],
    ['dean_of_discipline', 'User']
  ];

  cases.forEach(([role, model]) => {
    const identity = getAccountIdentity({ id: staffId, role });
    assert.equal(identity.model, model);
    assert.equal(identity.id, staffId);
  });
  assert.equal(getAccountIdentity({ id: staffId, role: 'unknown' }), null);
  assert.equal(getAccountIdentity({ id: 'invalid', role: 'teacher' }), null);
});

test('participant keys distinguish staff and students', () => {
  assert.notEqual(participantKey('User', staffId), participantKey('Student', staffId));
});

test('message direction and counterpart work for staff and student accounts', () => {
  const staff = getAccountIdentity({ id: staffId, role: 'teacher' });
  const student = getAccountIdentity({ id: studentId, role: 'student' });
  const message = {
    sender: studentId,
    senderModel: 'Student',
    receiver: staffId,
    receiverModel: 'User',
    isRead: false
  };

  assert.equal(getMessageDirection(message, staff), 'inbox');
  assert.equal(getMessageDirection(message, student), 'sent');
  assert.deepEqual(getCounterpart(message, staff), { id: studentId, model: 'Student' });
  assert.deepEqual(getCounterpart(message, student), { id: staffId, model: 'User' });
  assert.equal(getUnreadCount([message], staff), 1);
  assert.equal(getUnreadCount([message], student), 0);
});

test('all account types can draft messages to staff or students', () => {
  const roles = ['student', 'teacher', 'headmaster', 'dean_of_studies', 'dean_of_discipline'];
  roles.forEach((role) => {
    const identity = getAccountIdentity({ id: staffId, role });
    const draft = validateMessageDraft({
      receiverId: otherId,
      receiverModel: 'Student',
      subject: '  Hello  ',
      body: '  How are you?  '
    }, identity);
    assert.deepEqual(draft.fields, {});
    assert.equal(draft.subject, 'Hello');
    assert.equal(draft.body, 'How are you?');
  });
});

test('draft validation enforces field limits and prevents self-messages', () => {
  const identity = getAccountIdentity({ id: staffId, role: 'teacher' });
  const draft = validateMessageDraft({
    receiverId: staffId,
    receiverModel: 'User',
    subject: 'x'.repeat(121),
    body: 'x'.repeat(5001)
  }, identity);

  assert.match(draft.fields.receiverId, /own account/);
  assert.match(draft.fields.subject, /120/);
  assert.match(draft.fields.body, /5,000/);
});

test('only the headmaster can broadcast', () => {
  const teacher = getAccountIdentity({ id: staffId, role: 'teacher' });
  const headmaster = getAccountIdentity({ id: staffId, role: 'headmaster' });
  const broadcast = { receiverId: '__all__', receiverModel: 'All', subject: 'Notice', body: 'School notice' };

  assert.match(validateMessageDraft(broadcast, teacher).fields.receiverModel, /headmaster/);
  assert.deepEqual(validateMessageDraft(broadcast, headmaster).fields, {});
});
