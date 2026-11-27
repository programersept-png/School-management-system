const test = require('node:test');
const assert = require('node:assert/strict');
const Student = require('./Student');

const mockStudentSearch = (t, studentIds) => {
  t.mock.method(Student, 'find', () => ({
    select: () => ({
      lean: async () => studentIds.map((studentId) => ({ studentId }))
    })
  }));
};

test('generates the next student ID and leaves class unassigned', async (t) => {
  const prefix = `STU${new Date().getFullYear()}`;
  mockStudentSearch(t, [`${prefix}001`, `${prefix}009`, 'STU2025001']);
  t.mock.method(Student, 'create', async (details) => {
    const student = new Student(details);
    await student.validate();
    return student;
  });

  const student = await Student.createWithGeneratedStudentId({
    name: 'Test Student',
    email: 'student@example.com',
    password: 'hashed-password'
  });

  assert.equal(student.studentId, `${prefix}010`);
  assert.equal(student.class, 'Unassigned');
});

test('retries with the next ID when a concurrent create collides', async (t) => {
  const prefix = `STU${new Date().getFullYear()}`;
  let attempts = 0;
  t.mock.method(Student, 'find', () => ({
    select: () => ({
      lean: async () => attempts === 0
        ? [{ studentId: `${prefix}001` }]
        : [{ studentId: `${prefix}001` }, { studentId: `${prefix}002` }]
    })
  }));
  t.mock.method(Student, 'create', async (details) => {
    attempts += 1;
    if (attempts === 1) {
      throw Object.assign(new Error('Duplicate student ID'), {
        code: 11000,
        keyPattern: { studentId: 1 }
      });
    }
    return details;
  });

  const student = await Student.createWithGeneratedStudentId({ name: 'Test Student' });

  assert.equal(student.studentId, `${prefix}003`);
  assert.equal(attempts, 2);
});
