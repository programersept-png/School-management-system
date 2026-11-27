const test = require('node:test');
const assert = require('node:assert/strict');
const Assessment = require('../models/Assessment');
const { getVisibleStudentMarkFilter } = require('./assessmentVisibility');

test('keeps legacy marks visible when there are no unpublished online assessments', async (t) => {
  t.mock.method(Assessment, 'find', () => ({ distinct: async () => [] }));
  assert.deepEqual(await getVisibleStudentMarkFilter(), {});
});

test('excludes only unpublished online assessment marks for students', async (t) => {
  const id = '507f1f77bcf86cd799439099';
  t.mock.method(Assessment, 'find', () => ({ distinct: async () => [id] }));
  const filter = await getVisibleStudentMarkFilter();
  assert.deepEqual(filter.$or[0], { assessment: { $exists: false } });
  assert.deepEqual(filter.$or[1], { assessment: null });
  assert.deepEqual(filter.$or[2], { assessment: { $nin: [id] } });
});
