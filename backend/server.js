const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Mount Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/teacher', require('./routes/teacher'));
app.use('/api/dean-studies', require('./routes/deanStudies'));
app.use('/api/headmaster', require('./routes/headmaster'));
app.use('/api/dean-discipline', require('./routes/deanDiscipline'));
app.use('/api/student', require('./routes/student'));

// Health Check
app.get('/', (req, res) => res.send('Mubuga SMS API is running...'));

// Database Connection & Server Start
mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('✅ MongoDB Connected Successfully');
    app.listen(process.env.PORT, () => {
      console.log(`🚀 Server running on port ${process.env.PORT}`);
    });
  })
  .catch(err => console.error('❌ MongoDB Connection Error:', err));