const roundMark = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const sumPoints = (entries) => (entries || []).reduce(
  (total, entry) => total + (entry.reversedAt ? 0 : (Number(entry.points) || 0)),
  0
);

const sumAdjustments = (entries) => (entries || []).reduce(
  (total, entry) => total + (Number(entry.delta) || 0),
  0
);

const getDeductionTotal = (mark) => roundMark(sumPoints(mark?.disciplineDeductions));

const getAdjustmentTotal = (mark) => roundMark(sumAdjustments(mark?.markAdjustments));

const getOriginalMarks = (mark) => {
  if (mark?.originalMarks !== undefined && mark?.originalMarks !== null && mark?.originalMarks !== ''
    && Number.isFinite(Number(mark.originalMarks))) return roundMark(mark.originalMarks);
  return roundMark(Number(mark?.marks || 0) + getDeductionTotal(mark) - getAdjustmentTotal(mark));
};

const getAdjustedMarks = (mark) => roundMark(getOriginalMarks(mark) + getAdjustmentTotal(mark));

const getFinalMarks = (mark) => {
  const maximumMarks = Number(mark?.totalMarks ?? 100);
  return roundMark(Math.max(0, Math.min(maximumMarks, getAdjustedMarks(mark) - getDeductionTotal(mark))));
};

const getMarkBreakdown = (mark) => ({
  originalMarks: getOriginalMarks(mark),
  adjustmentTotal: getAdjustmentTotal(mark),
  deductionTotal: getDeductionTotal(mark),
  finalMarks: getFinalMarks(mark)
});

module.exports = {
  getAdjustmentTotal,
  getAdjustedMarks,
  getDeductionTotal,
  getFinalMarks,
  getMarkBreakdown,
  getOriginalMarks,
  roundMark
};
