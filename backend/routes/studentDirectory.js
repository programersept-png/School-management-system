const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Admission = require('../models/Admission');
const Assessment = require('../models/Assessment');
const AssessmentSubmission = require('../models/AssessmentSubmission');
const Attendance = require('../models/Attendance');
const AuditLog = require('../models/AuditLog');
const ConductMark = require('../models/ConductMark');
const GeneratedReport = require('../models/GeneratedReport');
const Homework = require('../models/Homework');
const HomeworkSubmission = require('../models/HomeworkSubmission');
const Incident = require('../models/Incident');
const LearnerReportApproval = require('../models/LearnerReportApproval');
const LearnerReportCardHistory = require('../models/LearnerReportCardHistory');
const LearnerReportComment = require('../models/LearnerReportComment');
const Mark = require('../models/Mark');
const Message = require('../models/Message');
const ModuleAssignment = require('../models/ModuleAssignment');
const Student = require('../models/Student');
const StudentAcademicPosition = require('../models/StudentAcademicPosition');
const SupportPlan = require('../models/SupportPlan');
const { protect, authorize } = require('../middleware/authMiddleware');
const { deleteHomeworkAttachment } = require('../utils/homework');
const { refreshRankingsForMarks } = require('../utils/learnerAssessmentReport');

router.use(protect);

const normalizeName = (value) => typeof value === 'string'
  ? value.trim().toLowerCase().replace(/\s+/g, ' ')
  : '';

router.get('/parent-contacts', authorize('headmaster', 'dean_of_discipline'), async (req, res) => {
  try {
    const [students, admissions] = await Promise.all([
      Student.find({ isActive: { $ne: false } })
        .select('_id studentId admissionNumber name class')
        .sort({ class: 1, name: 1 })
        .lean(),
      Admission.find({ admissionStatus: 'Approved' })
        .select('admissionNumber name parentGuardianName parentGuardianPhone')
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean()
    ]);
    const admissionsByNumber = new Map();
    const admissionsByName = new Map();
    admissions.forEach((admission) => {
      if (admission.admissionNumber) admissionsByNumber.set(admission.admissionNumber, admission);
      const key = normalizeName(admission.name);
      if (key) {
        const matches = admissionsByName.get(key) || [];
        matches.push(admission);
        admissionsByName.set(key, matches);
      }
    });
    res.set('Cache-Control', 'no-store').json(students.map((student) => {
      const nameMatches = admissionsByName.get(normalizeName(student.name)) || [];
      const admission = admissionsByNumber.get(student.admissionNumber)
        || (nameMatches.length === 1 ? nameMatches[0] : null);
      return {
        _id: String(student._id),
        studentId: student.studentId || '',
        studentName: student.name,
        className: student.class || '',
        parentGuardianName: admission?.parentGuardianName || '',
        parentGuardianPhone: admission?.parentGuardianPhone || ''
      };
    }));
  } catch (error) {
    res.status(500).json({ message: 'Unable to load parent contact details.' });
  }
});

router.get('/records', async (req, res) => {
  try {
    const assignedClasses = req.user.role === 'teacher'
      ? (await ModuleAssignment.find({ teacher: req.user.id }).distinct('className'))
      : null;
    if (assignedClasses && !assignedClasses.length) return res.json([]);
    const studentQuery = assignedClasses ? { class: { $in: assignedClasses } } : {};
    const [students, admissions] = await Promise.all([
      Student.find(studentQuery).select('_id studentId name email class stream registeredAt isActive dateOfBirth studentPhone province district sector cell village').lean(),
      Admission.find(assignedClasses ? { class: { $in: assignedClasses } } : {})
        .select('admissionNumber name dateOfBirth gender studentPhone address province district sector cell village parentGuardianName parentGuardianPhone parentGuardianEmail class academicYear admissionStatus academicRecords')
        .lean()
    ]);

    const admissionsByName = new Map();
    admissions.forEach((admission) => {
      const key = normalizeName(admission.name);
      if (key && !admissionsByName.has(key)) admissionsByName.set(key, admission);
    });

    const records = [];
    const seenNames = new Set();

    students.forEach((student) => {
      const key = normalizeName(student.name);
      const admission = admissionsByName.get(key);
      seenNames.add(key);
      records.push({
        _id: student._id,
        studentId: student.studentId,
        name: student.name,
        email: student.email,
        class: student.class,
        stream: student.stream,
        registeredAt: student.registeredAt,
        isActive: student.isActive !== false,
        dateOfBirth: student.dateOfBirth || admission?.dateOfBirth || null,
        studentPhone: student.studentPhone || admission?.studentPhone || '',
        province: student.province || admission?.province || '',
        district: student.district || admission?.district || '',
        sector: student.sector || admission?.sector || '',
        cell: student.cell || admission?.cell || '',
        village: student.village || admission?.village || '',
        admissionNumber: admission?.admissionNumber || '',
        gender: admission?.gender || '',
        address: admission?.address || '',
        parentGuardianName: admission?.parentGuardianName || '',
        parentGuardianPhone: admission?.parentGuardianPhone || '',
        parentGuardianEmail: admission?.parentGuardianEmail || '',
        academicYear: admission?.academicYear || '',
        admissionStatus: admission?.admissionStatus || '',
        source: 'Student account'
      });
    });

    admissions.forEach((admission) => {
      const key = normalizeName(admission.name);
      if (seenNames.has(key)) return;
      seenNames.add(key);
      records.push({
        _id: admission._id,
        studentId: '',
        name: admission.name,
        email: '',
        class: admission.class,
        stream: '',
        registeredAt: admission.createdAt || null,
        dateOfBirth: admission.dateOfBirth,
        studentPhone: admission.studentPhone || '',
        province: admission.province || '',
        district: admission.district || '',
        sector: admission.sector || '',
        cell: admission.cell || '',
        village: admission.village || '',
        admissionNumber: admission.admissionNumber,
        gender: admission.gender,
        address: admission.address,
        parentGuardianName: admission.parentGuardianName,
        parentGuardianPhone: admission.parentGuardianPhone,
        parentGuardianEmail: admission.parentGuardianEmail,
        academicYear: admission.academicYear,
        admissionStatus: admission.admissionStatus,
        source: 'Admission record'
      });
    });

    records.sort((left, right) => left.name.localeCompare(right.name));
    res.json(records);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/records/:studentId/status', authorize('headmaster'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.studentId)) {
    return res.status(400).json({ message: 'Student ID is invalid.' });
  }
  if (typeof req.body?.isActive !== 'boolean') {
    return res.status(400).json({ message: 'Choose whether the student account should be active.' });
  }
  try {
    const student = await Student.findByIdAndUpdate(
      req.params.studentId,
      { $set: { isActive: req.body.isActive } },
      { new: true, runValidators: true }
    ).select('_id name studentId class isActive');
    if (!student) return res.status(404).json({ message: 'Student account not found.' });
    await AuditLog.create({
      actor: req.user.id,
      actorName: req.user.name || 'School user',
      actorRole: req.user.role,
      action: req.body.isActive ? 'Student account activated' : 'Student account deactivated',
      details: `${student.name} (${student.studentId}) from ${student.class || 'Unassigned'} was ${req.body.isActive ? 'activated' : 'deactivated'} by the headmaster.`,
      targetId: String(student._id)
    });
    res.json({ message: `${student.name}'s account is now ${student.isActive ? 'active' : 'inactive'}.`, student: { _id: student._id, isActive: student.isActive } });
  } catch (error) {
    res.status(500).json({ message: 'Unable to update the student account status.' });
  }
});

router.delete('/records/:studentId', authorize('headmaster', 'dean_of_studies', 'teacher'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.studentId)) {
    return res.status(400).json({ message: 'Student ID is invalid.' });
  }

  try {
    const student = await Student.findById(req.params.studentId).select('_id studentId name class').lean();
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    if (req.user.role === 'teacher') {
      const assigned = await ModuleAssignment.exists({
        teacher: req.user.id,
        className: student.class
      });
      if (!assigned) return res.status(403).json({ message: 'You can only delete students in your assigned classes.' });
    }

    const studentId = student._id;
    const studentIdString = String(studentId);
    const targetHomeworks = await Homework.find({ targetStudent: studentId }).select('_id attachment').lean();
    const targetHomeworkIds = targetHomeworks.map((homework) => homework._id);
    const deletedMarks = await Mark.find({ student: studentId })
      .select('student term createdAt updatedAt')
      .populate('student', 'class')
      .lean();

    await AuditLog.create({
      actor: req.user.id,
      actorName: req.user.name || 'School user',
      actorRole: req.user.role,
      action: 'Student and linked records deleted',
      details: `${student.name} (${student.studentId}) from ${student.class || 'Unassigned'} was permanently deleted with linked academic, attendance, conduct, homework, message, and report records.`,
      targetId: studentIdString
    });

    for (const homework of targetHomeworks) {
      if (homework.attachment?.storedName) {
        await deleteHomeworkAttachment(homework.attachment.storedName);
      }
    }

    await Promise.all([
      AssessmentSubmission.deleteMany({ student: studentId }),
      Attendance.deleteMany({ student: studentId }),
      ConductMark.deleteMany({ student: studentId }),
      GeneratedReport.deleteMany({ student: studentId }),
      HomeworkSubmission.deleteMany({ student: studentId }),
      Incident.deleteMany({ student: studentId }),
      LearnerReportApproval.deleteMany({ student: studentId }),
      LearnerReportCardHistory.deleteMany({ student: studentId }),
      LearnerReportComment.deleteMany({ student: studentId }),
      Mark.deleteMany({ student: studentId }),
      Message.deleteMany({
        $or: [
          { sender: studentId, senderModel: 'Student' },
          { receiver: studentId, receiverModel: 'Student' }
        ]
      }),
      StudentAcademicPosition.deleteMany({ student: studentId }),
      SupportPlan.deleteMany({ student: studentId }),
      Assessment.updateMany({ assignedStudents: studentId }, { $pull: { assignedStudents: studentId } }),
      Homework.updateMany({ assignedStudents: studentId }, { $pull: { assignedStudents: studentId } }),
      targetHomeworkIds.length
        ? HomeworkSubmission.deleteMany({ homework: { $in: targetHomeworkIds } })
        : Promise.resolve()
    ]);

    if (targetHomeworkIds.length) {
      await Homework.deleteMany({ _id: { $in: targetHomeworkIds } });
    }
    await Student.deleteOne({ _id: studentId });
    await refreshRankingsForMarks(deletedMarks);

    res.json({ message: `Student ${student.name} and linked records were permanently deleted.`, studentId: studentIdString });
  } catch (error) {
    console.error('Unable to delete student and linked records:', error);
    res.status(500).json({ message: 'Unable to complete student deletion. Review the system logs before retrying.' });
  }
});

module.exports = router;
