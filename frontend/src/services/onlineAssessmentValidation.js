export const ASSESSMENT_TYPES = ['CAT', 'COCA'];
export const ASSESSMENT_CATEGORIES = [
  'Formative Assessment',
  'Integrated Assessment',
  'Comprehensive Assessment',
  'Re-assessment'
];
export const ASSESSMENT_TERMS = ['Term 1', 'Term 2', 'Term 3'];
export const ASSESSMENT_NUMBERS = Array.from({ length: 10 }, (_, index) => `Assessment ${index + 1}`);
export const QUESTION_TYPES = [
  { value: 'multiple_choice', label: 'Multiple choice' },
  { value: 'true_false', label: 'True / false' },
  { value: 'short_answer', label: 'Short answer' },
  { value: 'essay', label: 'Essay' },
  { value: 'mathematics', label: 'Mathematics' },
  { value: 'programming', label: 'Programming' },
  { value: 'diagram', label: 'Diagram' },
  { value: 'file', label: 'File upload' }
];
export const QUESTION_TYPE_VALUES = QUESTION_TYPES.map((type) => type.value);
export const CODE_LANGUAGES = ['JavaScript', 'Python', 'Java', 'C', 'C++', 'C#', 'HTML', 'CSS', 'SQL', 'Kotlin'];

export const isNumericInput = (value) => (
  (typeof value === 'number' || typeof value === 'string')
  && (typeof value === 'number' || value.trim() !== '')
  && Number.isFinite(Number(value))
);

export const hasAtMostTwoDecimalPlaces = (value) => {
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    && Math.abs(numericValue * 100 - Math.round(numericValue * 100)) < 0.000001;
};

export const roundMark = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const htmlToPlainText = (value) => {
  const text = typeof value === 'string' ? value : '';
  if (typeof document === 'undefined') {
    return text.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
  }
  const container = document.createElement('div');
  container.innerHTML = text;
  return (container.textContent || '').replace(/\s+/g, ' ').trim();
};

export const getTrueFalseStatements = (value) => {
  const text = htmlToPlainText(value);
  const markers = [...text.matchAll(/(\d{1,2})[.)]\s+/g)];
  if (markers.length < 2 || markers[0][1] !== '1') return null;
  if (!markers.every((marker, index) => Number(marker[1]) === index + 1)) return null;
  const statements = markers.map((marker, index) => ({
    id: String(index),
    text: text.slice(marker.index + marker[0].length, markers[index + 1]?.index ?? text.length).trim()
  }));
  if (statements.some((statement) => !statement.text)) return null;
  return { introduction: text.slice(0, markers[0].index).trim(), statements };
};

const getTrueFalseAnswerMap = (value) => {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const isValidDate = (value) => {
  if (!value) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
};

export const toLocalDateTimeInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

export const fromLocalDateTimeInput = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export const createQuestion = (type = 'short_answer', id) => {
  const questionId = id || `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id: questionId,
    type,
    prompt: '',
    marks: '1',
    options: type === 'multiple_choice'
      ? [
        { id: `${questionId}-a`, text: '' },
        { id: `${questionId}-b`, text: '' }
      ]
      : [],
    correctAnswer: '',
    rubric: '',
    codeLanguage: type === 'programming' ? 'JavaScript' : ''
  };
};

export const validateOnlineAssessment = (form, moduleAssignments = []) => {
  const errors = {};
  const module = typeof form.module === 'string' ? form.module.trim() : '';
  const className = typeof form.className === 'string' ? form.className.trim() : '';
  const title = typeof form.title === 'string' ? form.title.trim() : '';
  const description = typeof form.description === 'string' ? form.description.trim() : '';
  const openAt = form.openAt ? new Date(form.openAt) : null;
  const deadlineAt = form.deadlineAt ? new Date(form.deadlineAt) : null;

  if (!module) errors.module = 'Select a module.';
  else if (module.length > 80) errors.module = 'Module must be 80 characters or fewer.';
  else if (moduleAssignments.length && !moduleAssignments.some((assignment) => assignment.name === module)) {
    errors.module = 'Select a module assigned to you.';
  }

  if (!className) errors.className = 'Select a class.';
  else if (className.length > 50) errors.className = 'Class must be 50 characters or fewer.';
  else if (moduleAssignments.length && !moduleAssignments.some((assignment) => (
    assignment.name === module && assignment.className === className
  ))) {
    errors.className = 'Select a class assigned to this module.';
  }

  if (!title) errors.title = 'Enter an assessment title.';
  else if (title.length > 120) errors.title = 'Title must be 120 characters or fewer.';

  if (!description || !htmlToPlainText(description)) errors.description = 'Enter assessment instructions.';
  else if (htmlToPlainText(description).length > 5000) errors.description = 'Instructions must be 5,000 characters or fewer.';

  if (!ASSESSMENT_TYPES.includes(form.assessmentType)) errors.assessmentType = 'Select CAT or COCA.';
  if (!ASSESSMENT_CATEGORIES.includes(form.assessmentCategory || 'Formative Assessment')) errors.assessmentCategory = 'Select an assessment category.';
  if (!ASSESSMENT_TERMS.includes(form.term)) errors.term = 'Select Term 1, Term 2, or Term 3.';
  if (!ASSESSMENT_NUMBERS.includes(form.assessmentNumber)) errors.assessmentNumber = 'Select an assessment number from 1 to 10.';

  if (!isNumericInput(form.maximumMarks)) errors.maximumMarks = 'Enter valid maximum marks.';
  else if (Number(form.maximumMarks) <= 0) errors.maximumMarks = 'Maximum marks must be greater than zero.';
  else if (!hasAtMostTwoDecimalPlaces(form.maximumMarks)) errors.maximumMarks = 'Use no more than two decimal places.';

  if (!isNumericInput(form.durationMinutes) || !Number.isInteger(Number(form.durationMinutes))) {
    errors.durationMinutes = 'Enter a whole number of minutes.';
  } else if (Number(form.durationMinutes) < 1 || Number(form.durationMinutes) > 600) {
    errors.durationMinutes = 'Duration must be between 1 and 600 minutes.';
  }

  if (!['reject', 'allow'].includes(form.latePolicy)) errors.latePolicy = 'Select a valid late-submission rule.';
  if (form.openAt && !isValidDate(form.openAt)) errors.openAt = 'Enter a valid opening time.';
  if (!isValidDate(form.deadlineAt)) errors.deadlineAt = 'Enter a valid deadline.';
  else if (deadlineAt <= new Date()) errors.deadlineAt = 'The deadline must be in the future.';
  else if (openAt && isValidDate(form.openAt) && deadlineAt <= openAt) {
    errors.deadlineAt = 'The deadline must be after the opening time.';
  }

  const questions = Array.isArray(form.questions) ? form.questions : [];
  if (!questions.length) errors.questions = 'Add at least one question.';
  else if (questions.length > 100) errors.questions = 'An assessment can contain at most 100 questions.';

  const ids = new Set();
  let questionTotal = 0;
  let allMarksValid = true;
  questions.forEach((question, index) => {
    const prefix = `questions.${index}`;
    const id = typeof question.id === 'string' ? question.id.trim() : '';
    const prompt = htmlToPlainText(question.prompt);
    if (!id) errors[`${prefix}.id`] = 'Each question needs an identifier.';
    else if (id.length > 80) errors[`${prefix}.id`] = 'Question identifiers must be 80 characters or fewer.';
    else if (ids.has(id)) errors[`${prefix}.id`] = 'Question identifiers must be unique.';
    ids.add(id);

    if (!QUESTION_TYPE_VALUES.includes(question.type)) errors[`${prefix}.type`] = 'Select a valid question type.';
    if (!prompt) errors[`${prefix}.prompt`] = 'Enter the question prompt.';
    else if (prompt.length > 5000) errors[`${prefix}.prompt`] = 'Question prompts must be 5,000 characters or fewer.';

    if (!isNumericInput(question.marks) || Number(question.marks) <= 0 || !hasAtMostTwoDecimalPlaces(question.marks)) {
      errors[`${prefix}.marks`] = 'Enter marks greater than zero with no more than two decimal places.';
      allMarksValid = false;
    } else {
      questionTotal += Number(question.marks);
    }

    const options = Array.isArray(question.options) ? question.options : [];
    if (question.type === 'multiple_choice') {
      if (options.length < 2 || options.length > 6) {
        errors[`${prefix}.options`] = 'Multiple-choice questions need between 2 and 6 options.';
      }
      const optionIds = new Set();
      options.forEach((option, optionIndex) => {
        const optionId = typeof option.id === 'string' ? option.id.trim() : '';
        const text = typeof option.text === 'string' ? option.text.trim() : '';
        if (!optionId || optionIds.has(optionId)) errors[`${prefix}.options.${optionIndex}.id`] = 'Each option needs a unique identifier.';
        if (!text) errors[`${prefix}.options.${optionIndex}.text`] = 'Enter option text.';
        else if (text.length > 500) errors[`${prefix}.options.${optionIndex}.text`] = 'Option text must be 500 characters or fewer.';
        optionIds.add(optionId);
      });
      if (!options.some((option) => option.id === question.correctAnswer)) {
        errors[`${prefix}.correctAnswer`] = 'Select the correct option.';
      }
    } else if (question.type === 'true_false') {
      const promptStatements = getTrueFalseStatements(question.prompt);
      const answerMap = getTrueFalseAnswerMap(question.correctAnswer);
      if (promptStatements && (!answerMap || promptStatements.statements.some(({ id }) => !['true', 'false'].includes(answerMap[id])))) {
        errors[`${prefix}.correctAnswer`] = 'Choose the correct answer for every statement.';
      } else if (!promptStatements && !['true', 'false', 'both'].includes(question.correctAnswer)) {
        errors[`${prefix}.correctAnswer`] = 'Select True, False, or Both true/false.';
      }
    } else if (typeof question.correctAnswer === 'string' && htmlToPlainText(question.correctAnswer).length > 5000) {
      errors[`${prefix}.correctAnswer`] = 'The correct answer must be 5,000 characters or fewer.';
    }

    if (htmlToPlainText(question.rubric).length > 5000) errors[`${prefix}.rubric`] = 'Rubrics must be 5,000 characters or fewer.';
    if (typeof question.codeLanguage === 'string' && question.codeLanguage.trim().length > 40) {
      errors[`${prefix}.codeLanguage`] = 'Use a language name of 40 characters or fewer.';
    }
  });

  if (allMarksValid && questions.length && isNumericInput(form.maximumMarks)
    && roundMark(questionTotal) !== roundMark(form.maximumMarks)) {
    errors.maximumMarks = `Question marks must add up to ${roundMark(questionTotal)}.`;
  }

  return errors;
};

export const buildOnlineAssessmentPayload = (form) => ({
  module: form.module.trim(),
  className: form.className.trim(),
  title: form.title.trim(),
  description: form.description.trim(),
  assessmentType: form.assessmentType,
  assessmentCategory: form.assessmentCategory || 'Formative Assessment',
  term: form.term,
  assessmentNumber: form.assessmentNumber,
  maximumMarks: roundMark(form.maximumMarks),
  durationMinutes: Number(form.durationMinutes),
  latePolicy: form.latePolicy,
  openAt: form.openAt ? new Date(form.openAt).toISOString() : null,
  deadlineAt: new Date(form.deadlineAt).toISOString(),
  questions: form.questions.map((question) => ({
    id: question.id.trim(),
    type: question.type,
    prompt: question.prompt.trim(),
    marks: roundMark(question.marks),
    options: question.type === 'multiple_choice'
      ? question.options.map((option) => ({ id: option.id.trim(), text: option.text.trim() }))
      : [],
    correctAnswer: typeof question.correctAnswer === 'string' ? question.correctAnswer.trim() : '',
    rubric: typeof question.rubric === 'string' ? question.rubric.trim() : '',
    codeLanguage: typeof question.codeLanguage === 'string' ? question.codeLanguage.trim() : ''
  }))
});
