const test = require('node:test');
const assert = require('node:assert/strict');
const SupportPlan = require('./SupportPlan');

const validPlan = () => ({
  student: '507f1f77bcf86cd799439011',
  createdBy: '507f1f77bcf86cd799439012',
  assignedTo: '507f1f77bcf86cd799439013',
  title: 'Mathematics recovery plan',
  plan: 'Meet twice each week and review assessment feedback.',
  priority: 'High',
  status: 'Open',
  dueDate: new Date('2026-12-15T00:00:00.000Z')
});

test('accepts a complete academic support plan', async () => {
  const plan = new SupportPlan(validPlan());
  await plan.validate();

  assert.equal(plan.priority, 'High');
  assert.equal(plan.status, 'Open');
  assert.equal(plan.resolvedAt, null);
});

test('requires a learner, owner, teacher, title, plan, and due date', async () => {
  const plan = new SupportPlan({});
  await assert.rejects(plan.validate(), (error) => {
    ['student', 'createdBy', 'assignedTo', 'title', 'plan', 'dueDate'].forEach((field) => {
      assert.ok(error.errors[field], `Expected ${field} to be required`);
    });
    return true;
  });
});

test('rejects unsupported priorities and statuses', async () => {
  const plan = new SupportPlan({ ...validPlan(), priority: 'Urgent', status: 'Archived' });
  await assert.rejects(plan.validate(), (error) => {
    assert.ok(error.errors.priority);
    assert.ok(error.errors.status);
    return true;
  });
});
