const sanitizeHtml = require('sanitize-html');

const QUESTION_TYPES = [
  'multiple_choice', 'true_false', 'short_answer', 'essay',
  'mathematics', 'programming', 'diagram', 'file'
];
const ASSESSMENT_TYPES = ['CAT', 'COCA'];
const ASSESSMENT_CATEGORIES = ['Formative Assessment', 'Integrated Assessment', 'Comprehensive Assessment', 'Re-assessment'];
const TERMS = ['Term 1', 'Term 2', 'Term 3'];
const ASSESSMENT_NUMBERS = Array.from({ length: 10 }, (_, index) => `Assessment ${index + 1}`);
const RICH_TEXT_OPTIONS = {
  allowedTags: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ol', 'ul', 'li',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'span', 'sup',
    'sub', 'div', 'code', 'pre', 'blockquote'
  ],
  allowedAttributes: {
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan']
  },
  allowedSchemes: [],
  disallowedTagsMode: 'discard',
  nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed']
};

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isValidObjectId = (value) => typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value);
const roundMark = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const hasAtMostTwoDecimalPlaces = (value) => (
  Number.isFinite(Number(value)) && Math.abs(Number(value) * 100 - Math.round(Number(value) * 100)) < 0.000001
);
const isNumericInput = (value) => (
  (typeof value === 'number' || typeof value === 'string')
  && (typeof value === 'number' || value.trim() !== '')
  && Number.isFinite(Number(value))
);

const sanitizeRichText = (value) => {
  if (typeof value !== 'string') return '';
  return sanitizeHtml(value.replace(/\r\n?/g, '\n'), RICH_TEXT_OPTIONS).trim();
};

const htmlToPlainText = (value) => sanitizeRichText(value)
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<\/(p|div|li|tr|td|th|blockquote)>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;/gi, "'")
  .replace(/\s+/g, ' ')
  .trim();

const getTrueFalseStatements = (value) => {
  const text = htmlToPlainText(value);
  const markers = [...text.matchAll(/(\d{1,2})[.)]\s+/g)];
  if (markers.length < 2 || markers[0][1] !== '1') return null;
  if (!markers.every((marker, index) => Number(marker[1]) === index + 1)) return null;
  const statements = markers.map((marker, index) => ({
    id: String(index),
    text: text.slice(marker.index + marker[0].length, markers[index + 1]?.index ?? text.length).trim()
  }));
  return statements.some((statement) => !statement.text)
    ? null
    : { introduction: text.slice(0, markers[0].index).trim(), statements };
};

const parseTrueFalseMap = (value) => {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const normalizeForComparison = (value) => htmlToPlainText(value)
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const sanitizeQuestion = (question, index) => {
  const fields = {};
  const prefix = `questions.${index}`;
  if (!isRecord(question)) return { fields: { [prefix]: 'Enter a valid question.' }, value: null };
  const id = typeof question.id === 'string' ? question.id.trim() : '';
  const type = question.type;
  const prompt = sanitizeRichText(question.prompt);
  const rubric = sanitizeRichText(question.rubric);
  const correctAnswer = sanitizeRichText(question.correctAnswer);
  const marks = Number(question.marks);
  const codeLanguage = typeof question.codeLanguage === 'string' ? question.codeLanguage.trim() : '';

  if (!id || id.length > 80) fields[`${prefix}.id`] = 'Each question needs an identifier of 80 characters or fewer.';
  if (!QUESTION_TYPES.includes(type)) fields[`${prefix}.type`] = 'Select a valid question type.';
  if (!prompt || htmlToPlainText(prompt).length > 5000) fields[`${prefix}.prompt`] = 'Enter a question of 5,000 characters or fewer.';
  if (!isNumericInput(question.marks) || marks <= 0 || !hasAtMostTwoDecimalPlaces(marks)) {
    fields[`${prefix}.marks`] = 'Enter question marks greater than zero with no more than two decimal places.';
  }
  if (rubric && htmlToPlainText(rubric).length > 5000) fields[`${prefix}.rubric`] = 'Rubrics must be 5,000 characters or fewer.';
  if (codeLanguage.length > 40) fields[`${prefix}.codeLanguage`] = 'Use a language name of 40 characters or fewer.';

  const options = [];
  if (type === 'multiple_choice') {
    if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 6) {
      fields[`${prefix}.options`] = 'Multiple-choice questions need between 2 and 6 options.';
    } else {
      const optionIds = new Set();
      question.options.forEach((option, optionIndex) => {
        const optionId = typeof option?.id === 'string' ? option.id.trim() : '';
        const text = typeof option?.text === 'string' ? option.text.trim() : '';
        if (!optionId || optionId.length > 80 || optionIds.has(optionId)) {
          fields[`${prefix}.options.${optionIndex}.id`] = 'Each option needs a unique identifier.';
        }
        if (!text || text.length > 500) fields[`${prefix}.options.${optionIndex}.text`] = 'Enter option text of 500 characters or fewer.';
        optionIds.add(optionId);
        options.push({ id: optionId, text });
      });
      if (!options.some((option) => option.id === correctAnswer)) {
        fields[`${prefix}.correctAnswer`] = 'Select the correct option.';
      }
    }
  } else if (type === 'true_false') {
    const promptStatements = getTrueFalseStatements(prompt);
    const answerMap = parseTrueFalseMap(correctAnswer);
    if (promptStatements) {
      if (!answerMap || promptStatements.statements.some(({ id }) => !['true', 'false'].includes(answerMap[id]))) {
        fields[`${prefix}.correctAnswer`] = 'Choose the correct answer for every statement.';
      }
    } else if (!['true', 'false', 'both'].includes(correctAnswer)) {
      fields[`${prefix}.correctAnswer`] = 'Select True, False, or Both true/false.';
    }
  }

  if (Object.keys(fields).length) return { fields, value: null };
  return {
    fields,
    value: {
      id,
      type,
      prompt,
      marks: roundMark(marks),
      options,
      correctAnswer,
      rubric,
      codeLanguage
    }
  };
};

const validateAssessmentInput = (body) => {
  if (!isRecord(body)) return { fields: { _form: 'Submit valid assessment details.' }, value: null };
  const fields = {};
  const module = typeof body.module === 'string' ? body.module.trim() : '';
  const className = typeof body.className === 'string' ? body.className.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  const description = sanitizeRichText(body.description);
  const assessmentType = body.assessmentType;
  const assessmentCategory = body.assessmentCategory || 'Formative Assessment';
  const term = body.term;
  const assessmentNumber = body.assessmentNumber;
  const maximumMarks = Number(body.maximumMarks);
  const durationMinutes = Number(body.durationMinutes);
  const latePolicy = body.latePolicy || 'reject';
  const openAt = body.openAt ? new Date(body.openAt) : null;
  const deadlineAt = body.deadlineAt ? new Date(body.deadlineAt) : null;

  if (!module || module.length > 80) fields.module = 'Enter a module name of 80 characters or fewer.';
  if (!className || className.length > 50) fields.className = 'Enter a class name of 50 characters or fewer.';
  if (!title || title.length > 120) fields.title = 'Enter a title of 120 characters or fewer.';
  if (topic.length > 120) fields.topic = 'Enter a topic of 120 characters or fewer.';
  if (!description || htmlToPlainText(description).length > 5000) fields.description = 'Enter instructions of 5,000 characters or fewer.';
  if (!ASSESSMENT_TYPES.includes(assessmentType)) fields.assessmentType = 'Select CAT or COCA.';
  if (!ASSESSMENT_CATEGORIES.includes(assessmentCategory)) fields.assessmentCategory = 'Select a valid assessment category.';
  if (!TERMS.includes(term)) fields.term = 'Select Term 1, Term 2, or Term 3.';
  if (!ASSESSMENT_NUMBERS.includes(assessmentNumber)) fields.assessmentNumber = 'Select an assessment number from 1 to 10.';
  if (!isNumericInput(body.maximumMarks) || maximumMarks <= 0 || !hasAtMostTwoDecimalPlaces(maximumMarks)) {
    fields.maximumMarks = 'Enter maximum marks greater than zero with no more than two decimal places.';
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) {
    fields.durationMinutes = 'Enter a duration from 1 to 600 minutes.';
  }
  if (!['reject', 'allow'].includes(latePolicy)) fields.latePolicy = 'Select a valid late-submission rule.';
  if (openAt && Number.isNaN(openAt.getTime())) fields.openAt = 'Enter a valid opening time.';
  if (!deadlineAt || Number.isNaN(deadlineAt.getTime())) fields.deadlineAt = 'Enter a valid deadline.';
  else if (openAt && !Number.isNaN(openAt?.getTime()) && deadlineAt <= openAt) fields.deadlineAt = 'The deadline must be after the opening time.';
  else if (deadlineAt <= new Date()) fields.deadlineAt = 'The deadline must be in the future.';

  const questions = [];
  if (!Array.isArray(body.questions) || body.questions.length < 1 || body.questions.length > 100) {
    fields.questions = 'Add between 1 and 100 questions.';
  } else {
    const ids = new Set();
    body.questions.forEach((question, index) => {
      const result = sanitizeQuestion(question, index);
      Object.assign(fields, result.fields);
      if (result.value) {
        if (ids.has(result.value.id)) fields[`questions.${index}.id`] = 'Question identifiers must be unique.';
        ids.add(result.value.id);
        questions.push(result.value);
      }
    });
    const questionTotal = roundMark(questions.reduce((total, question) => total + question.marks, 0));
    if (questions.length === body.questions.length && questionTotal !== roundMark(maximumMarks)) {
      fields.maximumMarks = `Question marks must add up to ${questionTotal}.`;
    }
  }

  if (Object.keys(fields).length) return { fields, value: null };
  return {
    fields,
    value: {
      module,
      className,
      title,
      topic,
      description,
      assessmentType,
      assessmentCategory,
      term,
      assessmentNumber,
      maximumMarks: roundMark(maximumMarks),
      durationMinutes,
      latePolicy,
      openAt,
      deadlineAt,
      questions
    }
  };
};

const sanitizeAnswers = (input, questions, existingAnswers = []) => {
  const fields = {};
  if (!Array.isArray(input) || input.length > 100) {
    return { fields: { answers: 'Submit a valid answer list.' }, answers: [] };
  }
  const existingByQuestion = new Map(existingAnswers.map((answer) => [answer.questionId, answer]));
  const answers = questions.map((question) => {
    const supplied = input.find((answer) => isRecord(answer) && answer.questionId === question.id);
    const existing = existingByQuestion.get(question.id);
    if (supplied && typeof supplied.text !== 'string') fields[`answers.${question.id}.text`] = 'Answer text must be text.';
    const rawText = supplied?.text !== undefined ? supplied.text : (existing?.text || '');
    const text = ['multiple_choice', 'true_false'].includes(question.type) ? '' : sanitizeRichText(rawText);
    if (htmlToPlainText(text).length > 50000) fields[`answers.${question.id}.text`] = 'Answers must be 50,000 characters or fewer.';
    const selectedOption = ['multiple_choice', 'true_false'].includes(question.type)
      ? (typeof supplied?.selectedOption === 'string' ? supplied.selectedOption : (existing?.selectedOption || ''))
      : '';
    if (question.type === 'multiple_choice' && selectedOption && !question.options.some((option) => option.id === selectedOption)) {
      fields[`answers.${question.id}.selectedOption`] = 'Select a valid option.';
    }
    if (question.type === 'true_false' && selectedOption) {
      const promptStatements = getTrueFalseStatements(question.prompt);
      const answerMap = promptStatements ? parseTrueFalseMap(selectedOption) : null;
      const isValidStatementMap = promptStatements && answerMap
        && Object.entries(answerMap).every(([id, value]) => (
          promptStatements.statements.some((statement) => statement.id === id)
          && ['true', 'false'].includes(value)
        ));
      if (promptStatements ? !isValidStatementMap : !['true', 'false'].includes(selectedOption)) {
        fields[`answers.${question.id}.selectedOption`] = promptStatements
          ? 'Select a valid answer for each statement.'
          : 'Select True or False.';
      }
    }
    return {
      questionId: question.id,
      text,
      selectedOption,
      attachment: existing?.attachment?.storedName ? existing.attachment : undefined,
      updatedAt: new Date()
    };
  });
  return { fields, answers };
};

const isAnswerComplete = (question, answer) => {
  if (!answer) return false;
  if (question.type === 'multiple_choice') return Boolean(answer.selectedOption);
  if (question.type === 'true_false') {
    const promptStatements = getTrueFalseStatements(question.prompt);
    if (!promptStatements) return ['true', 'false'].includes(answer.selectedOption);
    const answerMap = parseTrueFalseMap(answer.selectedOption);
    return Boolean(answerMap && promptStatements.statements.every(({ id }) => ['true', 'false'].includes(answerMap[id])));
  }
  if (['diagram', 'file'].includes(question.type)) return Boolean(answer.attachment?.storedName);
  return Boolean(htmlToPlainText(answer.text));
};

const getUnansweredQuestionIds = (questions, answers) => {
  const answerByQuestion = new Map(answers.map((answer) => [answer.questionId, answer]));
  return questions.filter((question) => !isAnswerComplete(question, answerByQuestion.get(question.id))).map((question) => question.id);
};

const getAssessmentAvailabilityError = (assessment, submission, now = new Date()) => {
  if (assessment.status !== 'open') {
    return { status: 409, message: 'This assessment is not open for answers.' };
  }
  if (assessment.openAt && now < assessment.openAt) {
    return { status: 403, message: 'This assessment has not opened yet.' };
  }
  if (assessment.deadlineAt && now > assessment.deadlineAt && assessment.latePolicy === 'reject') {
    return { status: 410, message: 'The submission deadline has passed.' };
  }
  if (assessment.durationMinutes && submission?.startedAt) {
    const expiresAt = new Date(submission.startedAt.getTime() + assessment.durationMinutes * 60000);
    if (now > expiresAt) return { status: 410, message: 'Your assessment time has ended.' };
  }
  return null;
};

const serializeAttachment = (attachment, downloadUrl = '') => {
  if (!attachment?.storedName) return null;
  return {
    id: attachment.storedName,
    originalName: attachment.originalName,
    mimeType: attachment.mimeType,
    size: attachment.size,
    downloadUrl
  };
};

const serializeStudentQuestion = (question) => ({
  id: question.id,
  type: question.type,
  prompt: question.prompt,
  marks: question.marks,
  options: question.type === 'multiple_choice' ? question.options : [],
  codeLanguage: question.codeLanguage || ''
});

const serializeStudentAssessment = (assessment, submission = null) => ({
  _id: assessment._id,
  title: assessment.title,
  topic: assessment.topic || '',
  module: assessment.module,
  className: assessment.className,
  assessmentType: assessment.assessmentType,
  assessmentNumber: assessment.assessmentNumber,
  term: assessment.term,
  description: assessment.description,
  maximumMarks: assessment.maximumMarks,
  durationMinutes: assessment.durationMinutes,
  openAt: assessment.openAt,
  deadlineAt: assessment.deadlineAt,
  latePolicy: assessment.latePolicy,
  status: assessment.status,
  questionCount: assessment.questions.length,
  resultsPublishedAt: assessment.resultsPublishedAt || null,
  resultRevision: assessment.resultRevision,
  submission: submission ? {
    status: submission.status,
    submittedAt: submission.submittedAt || null,
    isLate: submission.isLate,
    reviewStatus: submission.review?.status || 'pending',
    score: assessment.resultsPublishedAt ? (submission.review?.score ?? null) : null,
    feedback: assessment.resultsPublishedAt ? (submission.review?.feedback || '') : ''
  } : null
});

const buildLocalSuggestion = (assessment, submission) => {
  const answerByQuestion = new Map(submission.answers.map((answer) => [answer.questionId, answer]));
  const criteria = assessment.questions.map((question) => {
    const answer = answerByQuestion.get(question.id);
    let score = null;
    let feedback = 'Manual teacher review is required for this response.';
    const promptStatements = question.type === 'true_false' ? getTrueFalseStatements(question.prompt) : null;
    if (promptStatements) {
      const answerMap = parseTrueFalseMap(answer?.selectedOption);
      const correctMap = parseTrueFalseMap(question.correctAnswer);
      if (answerMap && correctMap) {
        const correctCount = promptStatements.statements.filter(({ id }) => answerMap[id] === correctMap[id]).length;
        score = roundMark(question.marks * correctCount / promptStatements.statements.length);
        feedback = `${correctCount} of ${promptStatements.statements.length} statements match the marking scheme.`;
      }
    } else if (question.type === 'multiple_choice' || question.type === 'true_false') {
      const isCorrect = answer?.selectedOption && answer.selectedOption === question.correctAnswer;
      score = isCorrect ? question.marks : 0;
      feedback = isCorrect ? 'The selected answer matches the marking scheme.' : 'The selected answer does not match the marking scheme.';
    } else if (question.type === 'short_answer' && question.correctAnswer) {
      const expected = normalizeForComparison(question.correctAnswer);
      const actual = normalizeForComparison(answer?.text || '');
      if (!actual) {
        score = 0;
        feedback = 'No answer was provided.';
      } else if (actual === expected) {
        score = question.marks;
        feedback = 'The answer matches the expected response.';
      } else {
        const expectedWords = new Set(expected.split(' ').filter(Boolean));
        const actualWords = new Set(actual.split(' ').filter(Boolean));
        const overlap = [...expectedWords].filter((word) => actualWords.has(word)).length;
        const ratio = expectedWords.size ? overlap / expectedWords.size : 0;
        score = roundMark(question.marks * (ratio >= 0.6 ? 0.5 : 0));
        feedback = ratio >= 0.6
          ? 'The answer includes key expected terms; review the wording before accepting this suggestion.'
          : 'The answer differs from the expected response; review it against the rubric.';
      }
    } else if (['diagram', 'file'].includes(question.type)) {
      feedback = answer?.attachment?.storedName
        ? 'An attachment was received. Review the file or drawing manually before awarding marks.'
        : 'No attachment was received.';
    } else if (answer?.text) {
      feedback = question.rubric
        ? 'A response was received. Compare it with the rubric and assign marks manually.'
        : 'A response was received. Review its accuracy and completeness manually.';
    } else {
      score = 0;
      feedback = 'No answer was provided.';
    }
    return {
      questionId: question.id,
      score,
      maximumMarks: question.marks,
      feedback
    };
  });
  const complete = criteria.every((criterion) => Number.isFinite(criterion.score));
  const score = complete ? roundMark(criteria.reduce((total, criterion) => total + criterion.score, 0)) : null;
  return {
    score,
    feedback: complete
      ? 'Local objective-answer suggestions are ready. Review every criterion before accepting or adjusting the result.'
      : 'Suggestions are incomplete because at least one response requires manual review. Enter the final score and feedback.',
    criteria,
    source: 'local_assistance',
    model: 'objective-answer-rules-v1'
  };
};

const buildAiSuggestion = async (assessment, submission) => {
  const local = buildLocalSuggestion(assessment, submission);
  const answerByQuestion = new Map(submission.answers.map((answer) => [answer.questionId, answer]));
  const reviewable = assessment.questions.filter((question) => {
    const criterion = local.criteria.find((item) => item.questionId === question.id);
    const answer = answerByQuestion.get(question.id);
    return !Number.isFinite(criterion?.score)
      && !['diagram', 'file'].includes(question.type)
      && Boolean(htmlToPlainText(answer?.text || ''));
  }).slice(0, 20);
  if (!reviewable.length) return local;

  const { gradeAnswer } = require('./mlService');
  const results = new Array(reviewable.length);
  for (let start = 0; start < reviewable.length; start += 4) {
    const batch = reviewable.slice(start, start + 4);
    const settled = await Promise.allSettled(batch.map((question) => {
      const answer = answerByQuestion.get(question.id);
      const questionContext = [
        htmlToPlainText(question.prompt),
        question.correctAnswer ? `Expected answer: ${htmlToPlainText(question.correctAnswer)}` : ''
      ].filter(Boolean).join('\n');
      return gradeAnswer({
        question: questionContext.slice(0, 5000),
        answer: htmlToPlainText(answer.text).slice(0, 5000),
        maximum_marks: question.marks,
        rubric: htmlToPlainText(question.rubric).slice(0, 5000)
      });
    }));
    settled.forEach((result, index) => { results[start + index] = result; });
  }

  let aiCount = 0;
  const models = new Set();
  results.forEach((result, index) => {
    if (result.status !== 'fulfilled' || !Number.isFinite(Number(result.value?.suggested_marks))) return;
    const question = reviewable[index];
    const criterion = local.criteria.find((item) => item.questionId === question.id);
    criterion.score = roundMark(Math.max(0, Math.min(question.marks, Number(result.value.suggested_marks))));
    criterion.feedback = String(result.value.feedback || 'AI suggestion ready for teacher review.').slice(0, 3000);
    if (result.value.model_version) models.add(String(result.value.model_version).slice(0, 120));
    aiCount += 1;
  });
  if (!aiCount) return local;

  const complete = local.criteria.every((criterion) => Number.isFinite(criterion.score));
  return {
    ...local,
    score: complete ? roundMark(local.criteria.reduce((total, criterion) => total + criterion.score, 0)) : null,
    feedback: complete
      ? 'AI-assisted suggestions are ready. Review every criterion before accepting or adjusting the result.'
      : 'AI-assisted suggestions are incomplete because some responses require manual review. Enter the final score and feedback.',
    source: 'ai_assisted',
    model: [...models].join(', ').slice(0, 120)
  };
};

module.exports = {
  ASSESSMENT_NUMBERS,
  ASSESSMENT_TYPES,
  QUESTION_TYPES,
  TERMS,
  buildAiSuggestion,
  buildLocalSuggestion,
  getAssessmentAvailabilityError,
  getUnansweredQuestionIds,
  hasAtMostTwoDecimalPlaces,
  htmlToPlainText,
  isAnswerComplete,
  isNumericInput,
  isRecord,
  isValidObjectId,
  roundMark,
  sanitizeAnswers,
  sanitizeRichText,
  serializeAttachment,
  serializeStudentAssessment,
  serializeStudentQuestion,
  validateAssessmentInput
};
