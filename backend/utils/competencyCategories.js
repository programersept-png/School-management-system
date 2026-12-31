const CompetencyCategory = require('../models/CompetencyCategory');
const Trade = require('../models/Trade');

const DEFAULT_COMPETENCY_CATEGORIES = [
  'Elective Competencies',
  'Complementary Competencies',
  'Specific Competencies',
  'General Competencies'
];

const ensureDefaultCompetencyCategories = async () => {
  if (await CompetencyCategory.exists()) return;
  try {
    await CompetencyCategory.insertMany(DEFAULT_COMPETENCY_CATEGORIES.map((name) => ({
      name,
      nameKey: name.toLowerCase(),
      active: true
    })), { ordered: false });
  } catch (error) {
    if (error.code !== 11000 && !error.writeErrors?.every((item) => item.code === 11000)) throw error;
  }
};

const getActiveCompetencyCategoriesForClass = async (className, academicYear = '') => {
  const normalize = (value) => String(value ?? '').trim().toLowerCase();
  const normalizedClassName = normalize(className);
  const [trades, activeCategories] = await Promise.all([
    Trade.find().select('classes department competencyCategories academicYears active').lean(),
    CompetencyCategory.find({ active: true }).sort({ name: 1 }).lean()
  ]);
  const availableTrades = trades.filter((trade) => (
    trade.active && (!academicYear || !(trade.academicYears || []).length || trade.academicYears.includes(academicYear))
  ));
  const classTrades = availableTrades.filter((trade) => (trade.classes || []).some((name) => normalize(name) === normalizedClassName));
  const classCategoryIds = new Set(classTrades.flatMap((trade) => trade.competencyCategories || []).map(String));
  const tradeAssignedCategoryIds = new Set(availableTrades.flatMap((trade) => trade.competencyCategories || []).map(String));
  const classSectors = new Set(classTrades.map((trade) => normalize(trade.department)).filter(Boolean));
  return activeCategories.filter((category) => (
    classCategoryIds.has(String(category._id))
    || (category.sectors || []).some((sector) => classSectors.has(normalize(sector)))
    || (!(category.sectors || []).length && !tradeAssignedCategoryIds.has(String(category._id)))
  ));
};

module.exports = { DEFAULT_COMPETENCY_CATEGORIES, ensureDefaultCompetencyCategories, getActiveCompetencyCategoriesForClass };
