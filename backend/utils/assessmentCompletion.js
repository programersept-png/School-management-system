const asId = (value) => String(value?._id || value || '');
const asFiniteNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const roundValue = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const serializeStudent = (student) => ({
  _id: asId(student._id),
  studentId: student.studentId || '',
  name: student.name || '',
  class: student.class || '',
  stream: student.stream || ''
});

const serializeMark = (mark, maximumMarks) => {
  const originalMarks = asFiniteNumber(mark.originalMarks);
  const storedMarks = asFiniteNumber(mark.marks);
  const marks = originalMarks ?? storedMarks;
  const markMaximum = asFiniteNumber(mark.totalMarks);
  const totalMarks = markMaximum !== null && markMaximum > 0 ? markMaximum : maximumMarks;
  if (marks === null || totalMarks === null || totalMarks <= 0) return null;
  return {
    _id: asId(mark._id),
    marks,
    totalMarks,
    percentage: roundValue((marks / totalMarks) * 100),
    recordedAt: mark.createdAt || null,
    enteredBy: mark.enteredBy?.name
      ? { _id: asId(mark.enteredBy._id), name: mark.enteredBy.name }
      : null
  };
};

const compareMarks = (left, right) => {
  const leftDate = new Date(left.updatedAt || left.createdAt || 0).getTime();
  const rightDate = new Date(right.updatedAt || right.createdAt || 0).getTime();
  return rightDate - leftDate || asId(right._id).localeCompare(asId(left._id));
};

const groupLatestMarks = (marks) => {
  const grouped = new Map();
  marks.forEach((mark) => {
    const key = asId(mark.assessment);
    const entries = grouped.get(key) || [];
    entries.push(mark);
    grouped.set(key, entries);
  });
  grouped.forEach((entries, assessmentId) => {
    grouped.set(assessmentId, entries.sort(compareMarks));
  });
  return grouped;
};

const getRoster = (assessment, studentsById, studentsByClass) => {
  const assignedStudents = Array.isArray(assessment.assignedStudents)
    ? assessment.assignedStudents
    : [];
  if (assignedStudents.length > 0) {
    const roster = assignedStudents
      .map((student) => studentsById.get(asId(student)))
      .filter(Boolean);
    return {
      source: 'assigned_students',
      students: [...new Map(roster.map((student) => [asId(student._id), student])).values()]
    };
  }
  return {
    source: 'current_class',
    students: studentsByClass.get(String(assessment.className || '').toLowerCase()) || []
  };
};

const buildAssessmentCompletion = (assessments = [], students = [], marks = []) => {
  const studentsById = new Map(students.map((student) => [asId(student._id), student]));
  const studentsByClass = new Map();
  students.forEach((student) => {
    const key = String(student.class || '').toLowerCase();
    const entries = studentsByClass.get(key) || [];
    entries.push(student);
    studentsByClass.set(key, entries);
  });
  studentsByClass.forEach((entries) => entries.sort((left, right) => (
    String(left.name).localeCompare(String(right.name))
    || String(left.studentId).localeCompare(String(right.studentId))
  )));

  const marksByAssessment = groupLatestMarks(marks);
  return assessments.map((assessment) => {
    const assessmentId = asId(assessment._id);
    const roster = getRoster(assessment, studentsById, studentsByClass);
    const markEntries = marksByAssessment.get(assessmentId) || [];
    const validMarksByStudent = new Map();
    const validMarkCounts = new Map();
    markEntries.forEach((mark) => {
      const serialized = serializeMark(mark, assessment.maximumMarks);
      if (!serialized) return;
      const studentId = asId(mark.student);
      validMarkCounts.set(studentId, (validMarkCounts.get(studentId) || 0) + 1);
      if (!validMarksByStudent.has(studentId)) {
        validMarksByStudent.set(studentId, serialized);
      }
    });

    const learnerRows = [];
    const seen = new Set();
    roster.students.forEach((student) => {
      const studentId = asId(student._id);
      if (seen.has(studentId)) return;
      seen.add(studentId);
      const mark = validMarksByStudent.get(studentId);
      learnerRows.push({
        student: serializeStudent(student),
        status: mark ? 'submitted' : 'missing',
        mark: mark || null
      });
    });

    const expectedStudents = learnerRows.length;
    const submittedStudents = learnerRows.filter((row) => row.status === 'submitted').length;
    const missingStudents = expectedStudents - submittedStudents;
    const duplicateMarkRecords = learnerRows.reduce((total, row) => (
      total + Math.max(0, (validMarkCounts.get(asId(row.student._id)) || 0) - 1)
    ), 0);
    return {
      assessment: {
        _id: assessmentId,
        module: assessment.module || '',
        className: assessment.className || '',
        assessmentType: assessment.assessmentType || '',
        term: assessment.term || '',
        maximumMarks: assessment.maximumMarks,
        assessmentNumber: assessment.assessmentNumber || '',
        description: assessment.description || '',
        createdBy: assessment.createdBy?.name
          ? { _id: asId(assessment.createdBy._id), name: assessment.createdBy.name }
          : null,
        createdAt: assessment.createdAt || null,
        rosterSource: roster.source
      },
      expectedStudents,
      submittedStudents,
      missingStudents,
      completionPercentage: expectedStudents
        ? roundValue((submittedStudents / expectedStudents) * 100)
        : 0,
      duplicateMarkRecords,
      status: expectedStudents > 0 && missingStudents === 0
        ? 'complete'
        : submittedStudents === 0
          ? 'not_started'
          : 'in_progress',
      students: learnerRows
    };
  });
};

const summarizeCompletion = (items) => items.reduce((summary, item) => ({
  total: summary.total + 1,
  expectedStudents: summary.expectedStudents + item.expectedStudents,
  submittedStudents: summary.submittedStudents + item.submittedStudents,
  missingStudents: summary.missingStudents + item.missingStudents,
  duplicateMarkRecords: summary.duplicateMarkRecords + item.duplicateMarkRecords
}), {
  total: 0,
  expectedStudents: 0,
  submittedStudents: 0,
  missingStudents: 0,
  duplicateMarkRecords: 0
});

module.exports = {
  asId,
  buildAssessmentCompletion,
  serializeStudent,
  summarizeCompletion
};
