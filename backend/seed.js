const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();
const User = require('./models/User');
const Student = require('./models/Student');
const Module = require('./models/Module');
const ModuleAssignment = require('./models/ModuleAssignment');

mongoose.connect(process.env.MONGO_URI).then(async () => {
  const hashedPassword = await bcrypt.hash('password123', 10);

  const staffAccounts = [
    { name: 'Mr. Niyonsaba', email: 'teacher@mubuga.edu', password: hashedPassword, role: 'teacher' },
    { name: 'Dr. Kayitare Jean', email: 'dean.studies@mubuga.edu', password: hashedPassword, role: 'dean_of_studies' },
    { name: 'Mr. Kayitare Jean', email: 'headmaster@mubuga.edu', password: hashedPassword, role: 'headmaster' },
    { name: 'Mr. Hakizimana', email: 'dean.discipline@mubuga.edu', password: hashedPassword, role: 'dean_of_discipline' },
  ];

  await Promise.all(staffAccounts.map(({ email, ...account }) => User.updateOne(
    { email },
    { $setOnInsert: { email, ...account } },
    { upsert: true }
  )));

  await User.updateOne(
    { email: 'academicofficer@mubuga.edu' },
    { $set: {
      name: 'Academic Officer',
      password: hashedPassword,
      role: 'admission_officer'
    } },
    { upsert: true }
  );

  // Keep the local development Super Admin credentials in sync when the seed
  // script is rerun, including when an older account already exists.
  await User.updateOne(
    { email: 'superadmin@mubuga.edu' },
    { $set: {
      name: 'Mubuga Platform Admin',
      password: hashedPassword,
      role: 'super_admin'
    } },
    { upsert: true }
  );

  const [teacher, mathematics] = await Promise.all([
    User.findOne({ email: 'teacher@mubuga.edu' }).select('_id'),
    Module.findOneAndUpdate(
      { nameKey: 'mathematics' },
      {
        $setOnInsert: {
          name: 'Mathematics',
          nameKey: 'mathematics',
          code: 'MAT101',
          codeKey: 'mat101',
          description: 'Mathematics'
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).select('_id')
  ]);
  await ModuleAssignment.updateOne(
    { module: mathematics._id, teacher: teacher._id, className: 'S1A' },
    { $setOnInsert: { module: mathematics._id, teacher: teacher._id, className: 'S1A' } },
    { upsert: true }
  );

  await Student.updateOne(
    { studentId: 'STU2025001' },
    {
      $setOnInsert: {
        studentId: 'STU2025001',
        name: 'MANISHIMWE Adolphe',
        email: 'student@mubuga.edu',
        password: hashedPassword,
        class: 'S1A',
        stream: 'Mathematics',
        phone: '0788123456'
      }
    },
    { upsert: true }
  );

  console.log('Database seeded. Newly created accounts use password: password123');
  await mongoose.disconnect();
}).catch(async (error) => {
  console.error('Database seeding failed:', error.message);
  await mongoose.disconnect();
  process.exitCode = 1;
});
