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

const getActiveCompetencyCategoriesForClass = async (className) => {
  const [classTrades, allTrades, activeCategories] = await Promise.all([
    Trade.find({ classes: className, active: true }).select('competencyCategories').lean(),
    Trade.find().select('competencyCategories').lean(),
    CompetencyCategory.find({ active: true }).sort({ name: 1 }).lean()
  ]);
  const classCategoryIds = new Set(classTrades.flatMap((trade) => trade.competencyCategories || []).map(String));
  const tradeAssignedCategoryIds = new Set(allTrades.flatMap((trade) => trade.competencyCategories || []).map(String));
  return activeCategories.filter((category) => (
    classCategoryIds.has(String(category._id))
    || !tradeAssignedCategoryIds.has(String(category._id))
  ));
};

module.exports = { DEFAULT_COMPETENCY_CATEGORIES, ensureDefaultCompetencyCategories, getActiveCompetencyCategoriesForClass };
