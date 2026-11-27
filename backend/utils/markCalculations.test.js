const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getAdjustedMarks,
  getDeductionTotal,
  getFinalMarks,
  getMarkBreakdown,
  getOriginalMarks
} = require('./markCalculations');

test('composes teacher adjustments and Dean deductions without losing the original mark', () => {
  const mark = {
    originalMarks: 65,
    marks: 60,
    totalMarks: 100,
    markAdjustments: [{ delta: 5 }],
    disciplineDeductions: [{ points: 10 }]
  };
  assert.equal(getOriginalMarks(mark), 65);
  assert.equal(getAdjustedMarks(mark), 70);
  assert.equal(getDeductionTotal(mark), 10);
  assert.equal(getFinalMarks(mark), 60);
  assert.deepEqual(getMarkBreakdown(mark), {
    originalMarks: 65,
    adjustmentTotal: 5,
    deductionTotal: 10,
    finalMarks: 60
  });
});

test('excludes reversed attendance deductions while retaining their history', () => {
  const mark = {
    originalMarks: 80,
    marks: 65,
    totalMarks: 100,
    disciplineDeductions: [
      { points: 10, source: 'manual' },
      { points: 5, source: 'attendance', reversedAt: new Date('2026-11-27T10:00:00.000Z') }
    ]
  };
  assert.equal(getDeductionTotal(mark), 10);
  assert.equal(getFinalMarks(mark), 70);
  assert.equal(getOriginalMarks(mark), 80);
});

test('reconstructs legacy originals and clamps final marks to the allowed range', () => {
  const legacy = {
    marks: 55,
    totalMarks: 100,
    markAdjustments: [{ delta: 5 }],
    disciplineDeductions: [{ points: 5 }]
  };
  assert.equal(getOriginalMarks(legacy), 55);
  assert.equal(getFinalMarks(legacy), 55);
  assert.equal(getFinalMarks({ originalMarks: 5, totalMarks: 100, markAdjustments: [{ delta: -10 }] }), 0);
  assert.equal(getFinalMarks({ originalMarks: 95, totalMarks: 100, markAdjustments: [{ delta: 10 }] }), 100);
  assert.equal(getOriginalMarks({ originalMarks: null, marks: 20, totalMarks: 100 }), 20);
});
