const test = require('node:test');
const assert = require('node:assert/strict');
const Admission = require('./Admission');

const mockAdmissionSearch = (t, admissionNumbers) => {
  t.mock.method(Admission, 'find', () => ({
    select: () => ({
      lean: async () => admissionNumbers.map((admissionNumber) => ({ admissionNumber }))
    })
  }));
};

test('generates the next admission number and defaults to pending document review', async (t) => {
  const prefix = `ADM${new Date().getFullYear()}`;
  mockAdmissionSearch(t, [`${prefix}001`, `${prefix}009`, 'ADM2025001']);
  t.mock.method(Admission, 'create', async (details) => {
    const admission = new Admission(details);
    await admission.validate();
    return admission;
  });

  const admission = await Admission.createWithGeneratedAdmissionNumber({
    name: 'Test Student',
    dateOfBirth: new Date('2010-01-01'),
    gender: 'Female',
    address: 'School Road',
    parentGuardianName: 'Test Guardian',
    parentGuardianPhone: '0781234567',
    academicYear: '2026'
  });

  assert.equal(admission.admissionNumber, `${prefix}010`);
  assert.equal(admission.admissionStatus, 'Pending');
  assert.deepEqual(admission.documents.map(({ name, verified }) => [name, verified]), [
    ['Birth certificate', false],
    ['Previous school report', false],
    ['Transfer certificate', false]
  ]);
});

test('retries with a new admission number after a concurrent create collision', async (t) => {
  const prefix = `ADM${new Date().getFullYear()}`;
  let attempts = 0;
  t.mock.method(Admission, 'find', () => ({
    select: () => ({
      lean: async () => attempts === 0
        ? [{ admissionNumber: `${prefix}001` }]
        : [{ admissionNumber: `${prefix}001` }, { admissionNumber: `${prefix}002` }]
    })
  }));
  t.mock.method(Admission, 'create', async (details) => {
    attempts += 1;
    if (attempts === 1) {
      throw Object.assign(new Error('Duplicate admission number'), {
        code: 11000,
        keyPattern: { admissionNumber: 1 }
      });
    }
    return details;
  });

  const admission = await Admission.createWithGeneratedAdmissionNumber({ name: 'Test Student' });

  assert.equal(admission.admissionNumber, `${prefix}003`);
  assert.equal(attempts, 2);
});

test('rejects invalid admission status and gender values', async () => {
  const admission = new Admission({
    admissionNumber: 'ADM2026001',
    name: 'Test Student',
    dateOfBirth: new Date('2010-01-01'),
    gender: 'Unknown',
    address: 'School Road',
    parentGuardianName: 'Test Guardian',
    parentGuardianPhone: '0781234567',
    academicYear: '2026',
    admissionStatus: 'Enrolled'
  });

  await assert.rejects(admission.validate(), (error) => {
    assert.ok(error.errors.gender);
    assert.ok(error.errors.admissionStatus);
    return true;
  });
});
