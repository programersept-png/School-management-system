const Message = require('../models/Message');
const { classifyMessage } = require('./mlService');

const categorizeMessage = async (subject, body) => {
  const fallback = {
    category: 'General',
    categoryConfidence: 0,
    categorySource: 'fallback',
    categoryReviewed: false
  };

  try {
    const reviewed = await Message.find({ categoryReviewed: true, categorySource: 'manual' })
      .select('body category')
      .limit(300)
      .lean();
    const result = await classifyMessage(
      `${subject}\n${body}`.trim().slice(0, 5000),
      reviewed.map((message) => ({ text: message.body.slice(0, 2000), category: message.category }))
    );
    return {
      category: result.category,
      categoryConfidence: result.confidence,
      categorySource: 'ml',
      categoryReviewed: false
    };
  } catch {
    return fallback;
  }
};

module.exports = categorizeMessage;
