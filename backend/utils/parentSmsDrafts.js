const Admission = require('../models/Admission');
const ParentSmsDraft = require('../models/ParentSmsDraft');

const normalizeName = (value) => typeof value === 'string'
  ? value.trim().toLowerCase().replace(/\s+/g, ' ')
  : '';

const findParentDetails = async (students) => {
  const admissions = await Admission.find({ admissionStatus: 'Approved' })
    .select('admissionNumber name parentGuardianName parentGuardianPhone')
    .sort({ updatedAt: -1, createdAt: -1 })
    .lean();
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
  return new Map(students.map((student) => {
    const nameMatches = admissionsByName.get(normalizeName(student.name)) || [];
    const admission = admissionsByNumber.get(student.admissionNumber)
      || (nameMatches.length === 1 ? nameMatches[0] : null);
    return [String(student._id), admission || null];
  }));
};

const createDeductionSmsDrafts = async ({ students, records, sourceType, category, context, contextRw, reason, language = 'en', createdBy }) => {
  if (!students.length || !records.length) return [];
  const parentsByStudent = await findParentDetails(students);
  const studentsById = new Map(students.map((student) => [String(student._id), student]));
  const drafts = records.map((record) => {
    const student = studentsById.get(String(record.studentId));
    if (!student) return null;
    const admission = parentsByStudent.get(String(student._id));
    const points = Number(record.points);
    const deductionLabel = `${points} behaviour ${points === 1 ? 'mark' : 'marks'}`;
    const frenchDeductionLabel = `${points} ${points === 1 ? 'point' : 'points'}`;
    const parentGreeting = admission?.parentGuardianName ? `Dear ${admission.parentGuardianName}` : 'Dear Parent/Guardian';
    const message = language === 'rw'
      ? `Mubuga TSS: Umwana wanyu ${student.name} yakuwemo amanota ${points} y'imyitwarire kubera ${reason}.`
      : language === 'fr'
        ? `Mubuga Technical Secondary School : ${frenchDeductionLabel} ont été déduits du résultat de ${student.name} (${context}). Motif : ${reason}. Veuillez contacter l'école pour plus d'informations.`
        : `${parentGreeting}, this is Mubuga Technical Secondary School. Your child ${student.name} had ${deductionLabel} deducted. Reason: ${reason}. Please contact the school if you need more information.`;
    return {
      student: student._id,
      studentName: student.name,
      studentId: student.studentId || '',
      className: student.class || '',
      parentGuardianName: admission?.parentGuardianName || '',
      parentGuardianPhone: admission?.parentGuardianPhone || '',
      category,
      language,
      message: message.slice(0, 1200),
      deductionDetails: { points, context, contextRw: contextRw || '', reason },
      sourceType,
      sourceKey: `${sourceType}:${record.sourceId}`,
      createdBy
    };
  }).filter(Boolean);

  await ParentSmsDraft.bulkWrite(drafts.map((draft) => ({
    updateOne: {
      filter: { sourceKey: draft.sourceKey },
      update: { $setOnInsert: draft },
      upsert: true
    }
  })), { ordered: true });
  return ParentSmsDraft.find({ sourceKey: { $in: drafts.map((draft) => draft.sourceKey) } })
    .sort({ createdAt: -1 })
    .lean();
};

module.exports = { createDeductionSmsDrafts, findParentDetails };
