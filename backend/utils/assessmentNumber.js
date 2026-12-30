const getAssessmentIdentity = (assessment) => ({
  module: String(assessment.module || '').trim(),
  className: String(assessment.className || '').trim(),
  assessmentType: assessment.assessmentType,
  assessmentCategory: assessment.assessmentCategory || 'Formative Assessment',
  term: assessment.term,
  assessmentNumber: assessment.assessmentNumber
});

const hasAssessmentNumberConflict = async (Assessment, assessment, excludeId = null) => {
  const identity = getAssessmentIdentity(assessment);
  const query = {
    ...identity,
    deletedAt: null,
    ...(excludeId ? { _id: { $ne: excludeId } } : {})
  };
  return Boolean(await Assessment.exists(query));
};

const assessmentNumberConflictMessage = 'This number is already used for this module, class, category, and term. Choose another assessment number.';

module.exports = { hasAssessmentNumberConflict, assessmentNumberConflictMessage };
