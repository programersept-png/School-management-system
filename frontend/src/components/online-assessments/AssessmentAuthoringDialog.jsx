import React, { useMemo, useState } from 'react';
import {
  FaArrowDown, FaArrowUp, FaPlus, FaSave, FaTrash, FaExclamationTriangle
} from 'react-icons/fa';
import { onlineAssessmentApi, getOnlineAssessmentError } from '../../services/onlineAssessments';
import {
  ASSESSMENT_CATEGORIES, ASSESSMENT_TERMS, ASSESSMENT_NUMBERS, QUESTION_TYPES,
  CODE_LANGUAGES, createQuestion, validateOnlineAssessment, buildOnlineAssessmentPayload,
  toLocalDateTimeInput, roundMark, getTrueFalseStatements
} from '../../services/onlineAssessmentValidation';
import { FieldError, Modal } from './OnlineAssessmentShared';
import styles from './TeacherOnlineAssessments.module.css';

const defaultDeadline = () => {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(0, 0, 0);
  return toLocalDateTimeInput(date);
};

const getAnswerMap = (value) => {
  try {
    const answerMap = JSON.parse(value);
    return answerMap && typeof answerMap === 'object' && !Array.isArray(answerMap) ? answerMap : {};
  } catch {
    return {};
  }
};

const TrueFalseAnswerEditor = ({ question, onChange, error }) => {
  const promptInfo = getTrueFalseStatements(question.prompt);
  const answers = promptInfo ? getAnswerMap(question.correctAnswer) : null;
  const answerOptions = ['true', 'false', 'both'];
  const renderChoices = (selected, name, onSelect, options = answerOptions) => options.map((answer) => (
    <label key={answer} className={`${styles.trueFalseAnswerOption} ${selected === answer ? styles.trueFalseAnswerSelected : ''}`}>
      <input type="radio" name={name} value={answer} checked={selected === answer} onChange={() => onSelect(answer)} />
      <span>{answer === 'true' ? 'True' : answer === 'false' ? 'False' : 'Both true/false'}</span>
    </label>
  ));

  if (promptInfo) {
    return (
      <div className={`${styles.trueFalseAnswers} ${styles.fieldWide}`}>
        <span className={styles.fieldLabel}>Correct answer for each statement</span>
        {promptInfo.statements.map(({ id, text }, index) => (
          <fieldset className={styles.trueFalseStatementKey} key={id}>
            <legend>{index + 1}. {text}</legend>
            <div className={styles.trueFalseAnswerChoices}>
              {renderChoices(answers[id], `question-${question.id}-answer-${id}`, (answer) => onChange(JSON.stringify({ ...answers, [id]: answer })), ['true', 'false'])}
            </div>
          </fieldset>
        ))}
        <FieldError>{error}</FieldError>
      </div>
    );
  }

  return (
    <fieldset className={styles.trueFalseAnswers} aria-invalid={Boolean(error)}>
      <legend>Correct answer</legend>
      <div className={styles.trueFalseAnswerChoices}>
        {renderChoices(question.correctAnswer, `question-${question.id}-correct-answer`, onChange)}
      </div>
      <FieldError>{error}</FieldError>
    </fieldset>
  );
};

const createInitialForm = (assessment, moduleAssignments) => {
  if (assessment) {
    return {
      module: assessment.module || '',
      className: assessment.className || '',
      title: assessment.title || '',
      description: assessment.description || '',
      assessmentType: assessment.assessmentType || 'CAT',
      assessmentCategory: assessment.assessmentCategory || 'Formative Assessment',
      term: assessment.term || 'Term 1',
      assessmentNumber: assessment.assessmentNumber || 'Assessment 1',
      maximumMarks: String(assessment.maximumMarks ?? '100'),
      durationMinutes: String(assessment.durationMinutes ?? '60'),
      latePolicy: assessment.latePolicy || 'reject',
      openAt: toLocalDateTimeInput(assessment.openAt),
      deadlineAt: toLocalDateTimeInput(assessment.deadlineAt),
      questions: (assessment.questions || []).map((question) => ({
        ...question,
        options: question.options ? question.options.map((option) => ({ ...option })) : []
      }))
    };
  }
  const firstModule = moduleAssignments[0]?.name || '';
  const firstClass = moduleAssignments.find((assignment) => assignment.name === firstModule)?.className || '';
  const question = createQuestion('short_answer');
  question.marks = '100';
  return {
    module: firstModule,
    className: firstClass,
    title: '',
    description: '',
    assessmentType: 'CAT',
    assessmentCategory: 'Formative Assessment',
    term: 'Term 1',
    assessmentNumber: 'Assessment 1',
    maximumMarks: '100',
    durationMinutes: '60',
    latePolicy: 'reject',
    openAt: '',
    deadlineAt: defaultDeadline(),
    questions: [question]
  };
};

const AssessmentAuthoringDialog = ({ assessment, moduleAssignments, onClose, onSaved }) => {
  const [form, setForm] = useState(() => createInitialForm(assessment, moduleAssignments));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState('');

  const modules = useMemo(() => [...new Set(moduleAssignments.map((assignment) => assignment.name).filter(Boolean))].sort(), [moduleAssignments]);
  const classes = useMemo(() => [...new Set(moduleAssignments
    .filter((assignment) => assignment.name === form.module)
    .map((assignment) => assignment.className)
    .filter(Boolean))].sort(), [form.module, moduleAssignments]);
  const questionTotal = form.questions.reduce((total, question) => total + (Number(question.marks) || 0), 0);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError('');
  };

  const updateQuestion = (index, patch) => {
    setForm((current) => ({
      ...current,
      questions: current.questions.map((question, questionIndex) => questionIndex === index ? { ...question, ...patch } : question)
    }));
    setErrors((current) => {
      const next = { ...current };
      Object.keys(next).forEach((key) => {
        if (key.startsWith(`questions.${index}.`)) delete next[key];
      });
      return next;
    });
  };

  const updateOption = (questionIndex, optionIndex, patch) => {
    const question = form.questions[questionIndex];
    const options = question.options.map((option, index) => index === optionIndex ? { ...option, ...patch } : option);
    updateQuestion(questionIndex, { options });
    setErrors((current) => {
      const next = { ...current };
      delete next[`questions.${questionIndex}.options.${optionIndex}.text`];
      return next;
    });
  };

  const changeQuestionType = (index, type) => {
    const question = form.questions[index];
    const nextQuestion = createQuestion(type, question.id);
    updateQuestion(index, {
      ...nextQuestion,
      prompt: question.prompt,
      marks: question.marks,
      rubric: question.rubric,
      correctAnswer: '',
      options: type === 'multiple_choice' ? nextQuestion.options : []
    });
  };

  const addQuestion = () => {
    setForm((current) => ({ ...current, questions: [...current.questions, createQuestion('short_answer')] }));
    setErrors((current) => {
      const next = { ...current };
      delete next.questions;
      return next;
    });
  };

  const removeQuestion = (index) => {
    setForm((current) => ({ ...current, questions: current.questions.filter((_, questionIndex) => questionIndex !== index) }));
    setErrors({});
  };

  const moveQuestion = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= form.questions.length) return;
    setForm((current) => {
      const questions = [...current.questions];
      [questions[index], questions[target]] = [questions[target], questions[index]];
      return { ...current, questions };
    });
    setErrors({});
  };

  const focusFirstError = (fieldErrors) => {
    const first = Object.keys(fieldErrors).find((key) => fieldErrors[key]);
    if (!first) return;
    const id = first === 'questions'
      ? 'online-assessment-questions'
      : first.startsWith('questions.')
        ? `online-question-${first.replace(/\./g, '-')}`
        : `online-assessment-${first}`;
    window.requestAnimationFrame(() => document.getElementById(id)?.focus());
  };

  const handleSave = async (openAfterSave) => {
    const fieldErrors = validateOnlineAssessment(form, moduleAssignments);
    setErrors(fieldErrors);
    setFormError('');
    if (Object.keys(fieldErrors).length) {
      setFormError('Correct the highlighted fields before saving this assessment.');
      focusFirstError(fieldErrors);
      return;
    }
    setBusy(openAfterSave ? 'open' : 'save');
    try {
      const payload = buildOnlineAssessmentPayload(form);
      const response = assessment
        ? await onlineAssessmentApi.teacherUpdate(assessment._id, payload)
        : await onlineAssessmentApi.teacherCreate(payload);
      let savedAssessment = response.assessment;
      let message = response.message || 'Online assessment draft saved.';
      if (openAfterSave) {
        const opened = await onlineAssessmentApi.teacherOpen(savedAssessment._id);
        savedAssessment = opened.assessment;
        message = opened.message || 'Assessment opened.';
      }
      onSaved(savedAssessment, { opened: openAfterSave, message });
    } catch (saveError) {
      const serverFields = saveError.response?.data?.fields;
      if (serverFields && typeof serverFields === 'object') setErrors(serverFields);
      setFormError(getOnlineAssessmentError(saveError, 'Unable to save this online assessment.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <Modal
      title={assessment ? 'Edit online assessment draft' : 'Create online assessment'}
      description="Author the assessment, assign marks to every question, then save a draft or open it to students."
      onClose={onClose}
      busy={Boolean(busy)}
      size="xlarge"
      footer={(
        <>
          <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={Boolean(busy)}>Cancel</button>
          <button type="button" className={styles.secondaryButton} onClick={() => handleSave(false)} disabled={Boolean(busy)}><FaSave /> {busy === 'save' ? 'Saving…' : 'Save draft'}</button>
          <button type="button" className={styles.primaryButton} onClick={() => handleSave(true)} disabled={Boolean(busy)}>{busy === 'open' ? 'Opening…' : 'Save & open assessment'}</button>
        </>
      )}
    >
      <form className={styles.authoringForm} onSubmit={(event) => { event.preventDefault(); handleSave(false); }}>
        {formError && <div className={styles.formErrorBanner} role="alert"><FaExclamationTriangle />{formError}</div>}
        {!moduleAssignments.length && <div className={styles.formErrorBanner} role="alert">No modules or classes are assigned to your account. Contact the Dean of Studies before creating an assessment.</div>}

        <section className={styles.formSection} aria-labelledby="online-assessment-details-title">
          <div className={styles.formSectionHeading}><span>1</span><div><h3 id="online-assessment-details-title">Assessment details</h3><p>Set the audience, schedule, and submission rules.</p></div></div>
          <div className={styles.formGrid}>
            <label className={styles.field}>Module
              <select id="online-assessment-module" value={form.module} onChange={(event) => {
                const module = event.target.value;
                const firstClass = moduleAssignments.find((assignment) => assignment.name === module)?.className || '';
                setForm((current) => ({ ...current, module, className: firstClass }));
                setErrors((current) => ({ ...current, module: '', className: '' }));
              }} aria-invalid={Boolean(errors.module)} aria-describedby={errors.module ? 'online-assessment-module-error' : undefined} required>
                <option value="">Select a module</option>
                {modules.map((module) => <option key={module} value={module}>{module}</option>)}
              </select>
              <FieldError id="online-assessment-module-error">{errors.module}</FieldError>
            </label>
            <label className={styles.field}>Class
              <select id="online-assessment-className" value={form.className} onChange={(event) => updateField('className', event.target.value)} aria-invalid={Boolean(errors.className)} aria-describedby={errors.className ? 'online-assessment-className-error' : undefined} required>
                <option value="">Select a class</option>
                {classes.map((className) => <option key={className} value={className}>{className}</option>)}
              </select>
              <FieldError id="online-assessment-className-error">{errors.className}</FieldError>
            </label>
            <label className={`${styles.field} ${styles.fieldWide}`}>Title
              <input id="online-assessment-title" type="text" value={form.title} onChange={(event) => updateField('title', event.target.value)} maxLength={120} aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'online-assessment-title-error' : undefined} required />
              <FieldError id="online-assessment-title-error">{errors.title}</FieldError>
            </label>
            <label className={`${styles.field} ${styles.fieldWide}`}>Description / instructions
              <textarea id="online-assessment-description" value={form.description} onChange={(event) => updateField('description', event.target.value)} rows={4} maxLength={5000} aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? 'online-assessment-description-error' : undefined} required />
              <FieldError id="online-assessment-description-error">{errors.description}</FieldError>
            </label>
            <label className={styles.field}>Assessment category
              <select id="online-assessment-assessmentCategory" value={form.assessmentCategory} onChange={(event) => updateField('assessmentCategory', event.target.value)} aria-invalid={Boolean(errors.assessmentCategory)}>
                {ASSESSMENT_CATEGORIES.map((category) => {
                  const reportColumn = category === 'Formative Assessment'
                    ? ' — Continuous Assessment / FA'
                    : category === 'Integrated Assessment'
                      ? ' — Midterm Test / Exam'
                      : '';
                  return <option key={category} value={category}>{category}{reportColumn}</option>;
                })}
              </select>
              <FieldError>{errors.assessmentCategory}</FieldError>
            </label>
            <label className={styles.field}>Term
              <select id="online-assessment-term" value={form.term} onChange={(event) => updateField('term', event.target.value)} aria-invalid={Boolean(errors.term)}>
                {ASSESSMENT_TERMS.map((term) => <option key={term}>{term}</option>)}
              </select>
              <FieldError>{errors.term}</FieldError>
            </label>
            <label className={styles.field}>Assessment number
              <select id="online-assessment-assessmentNumber" value={form.assessmentNumber} onChange={(event) => updateField('assessmentNumber', event.target.value)} aria-invalid={Boolean(errors.assessmentNumber)}>
                {ASSESSMENT_NUMBERS.map((number) => <option key={number}>{number}</option>)}
              </select>
              <FieldError>{errors.assessmentNumber}</FieldError>
            </label>
            <label className={styles.field}>Maximum marks
              <input id="online-assessment-maximumMarks" type="number" min="0.01" step="0.01" value={form.maximumMarks} onChange={(event) => updateField('maximumMarks', event.target.value)} aria-invalid={Boolean(errors.maximumMarks)} aria-describedby={errors.maximumMarks ? 'online-assessment-maximumMarks-error' : undefined} required />
              <FieldError id="online-assessment-maximumMarks-error">{errors.maximumMarks}</FieldError>
            </label>
            <label className={styles.field}>Duration (minutes)
              <input id="online-assessment-durationMinutes" type="number" min="1" max="600" step="1" value={form.durationMinutes} onChange={(event) => updateField('durationMinutes', event.target.value)} aria-invalid={Boolean(errors.durationMinutes)} aria-describedby={errors.durationMinutes ? 'online-assessment-durationMinutes-error' : undefined} required />
              <FieldError id="online-assessment-durationMinutes-error">{errors.durationMinutes}</FieldError>
            </label>
            <label className={styles.field}>Late submissions
              <select id="online-assessment-latePolicy" value={form.latePolicy} onChange={(event) => updateField('latePolicy', event.target.value)} aria-invalid={Boolean(errors.latePolicy)}>
                <option value="reject">Reject after deadline</option>
                <option value="allow">Allow, but mark as late</option>
              </select>
              <FieldError>{errors.latePolicy}</FieldError>
            </label>
            <label className={styles.field}>Opens at (optional)
              <input id="online-assessment-openAt" type="datetime-local" value={form.openAt} onChange={(event) => updateField('openAt', event.target.value)} aria-invalid={Boolean(errors.openAt)} aria-describedby={errors.openAt ? 'online-assessment-openAt-error' : undefined} />
              <FieldError id="online-assessment-openAt-error">{errors.openAt}</FieldError>
            </label>
            <label className={styles.field}>Deadline
              <input id="online-assessment-deadlineAt" type="datetime-local" value={form.deadlineAt} onChange={(event) => updateField('deadlineAt', event.target.value)} aria-invalid={Boolean(errors.deadlineAt)} aria-describedby={errors.deadlineAt ? 'online-assessment-deadlineAt-error' : undefined} required />
              <FieldError id="online-assessment-deadlineAt-error">{errors.deadlineAt}</FieldError>
            </label>
          </div>
        </section>

        <section className={styles.formSection} aria-labelledby="online-assessment-questions-title" id="online-assessment-questions" tabIndex={-1}>
          <div className={styles.formSectionHeading}>
            <span>2</span>
            <div><h3 id="online-assessment-questions-title">Questions</h3><p>Add all eight supported question types and allocate the maximum marks.</p></div>
            <div className={styles.marksTotal}><span>Question total</span><strong className={roundMark(questionTotal) === roundMark(form.maximumMarks) ? styles.marksMatch : styles.marksMismatch}>{roundMark(questionTotal)} / {form.maximumMarks || 0}</strong></div>
          </div>
          <FieldError>{errors.questions}</FieldError>
          <div className={styles.questionBuilderList}>
            {form.questions.map((question, questionIndex) => (
              <article className={styles.questionBuilder} key={question.id}>
                <header className={styles.questionBuilderHeader}>
                  <div><span>Question {questionIndex + 1}</span><strong>{QUESTION_TYPES.find((type) => type.value === question.type)?.label || 'Question'}</strong></div>
                  <div className={styles.questionBuilderActions}>
                    <button type="button" className={styles.iconButton} onClick={() => moveQuestion(questionIndex, -1)} disabled={questionIndex === 0} aria-label={`Move question ${questionIndex + 1} up`}><FaArrowUp /></button>
                    <button type="button" className={styles.iconButton} onClick={() => moveQuestion(questionIndex, 1)} disabled={questionIndex === form.questions.length - 1} aria-label={`Move question ${questionIndex + 1} down`}><FaArrowDown /></button>
                    <button type="button" className={`${styles.iconButton} ${styles.deleteIconButton}`} onClick={() => removeQuestion(questionIndex)} aria-label={`Remove question ${questionIndex + 1}`}><FaTrash /></button>
                  </div>
                </header>
                <div className={styles.questionBuilderGrid}>
                  <label className={styles.field}>Question type
                    <select id={`online-question-questions-${questionIndex}-type`} value={question.type} onChange={(event) => changeQuestionType(questionIndex, event.target.value)} aria-invalid={Boolean(errors[`questions.${questionIndex}.type`])}>
                      {QUESTION_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                    </select>
                    <FieldError>{errors[`questions.${questionIndex}.type`]}</FieldError>
                  </label>
                  <label className={styles.field}>Marks
                    <input id={`online-question-questions-${questionIndex}-marks`} type="number" min="0.01" step="0.01" value={question.marks} onChange={(event) => updateQuestion(questionIndex, { marks: event.target.value })} aria-invalid={Boolean(errors[`questions.${questionIndex}.marks`])} />
                    <FieldError>{errors[`questions.${questionIndex}.marks`]}</FieldError>
                  </label>
                  <label className={`${styles.field} ${styles.fieldWide}`}>Question prompt
                    <textarea id={`online-question-questions-${questionIndex}-prompt`} value={question.prompt} onChange={(event) => updateQuestion(questionIndex, { prompt: event.target.value })} rows={3} maxLength={5000} aria-invalid={Boolean(errors[`questions.${questionIndex}.prompt`])} />
                    <FieldError>{errors[`questions.${questionIndex}.prompt`]}</FieldError>
                  </label>

                  {question.type === 'multiple_choice' && (
                    <div className={`${styles.field} ${styles.fieldWide}`}>
                      <span className={styles.fieldLabel}>Options and correct answer</span>
                      <FieldError>{errors[`questions.${questionIndex}.options`]}</FieldError>
                      <div className={styles.optionEditorList}>
                        {question.options.map((option, optionIndex) => (
                          <div className={styles.optionEditorRow} key={option.id}>
                            <label className={styles.correctRadio} title="Mark as correct answer">
                              <input
                                type="radio"
                                name={`correct-${question.id}`}
                                checked={question.correctAnswer === option.id}
                                onChange={() => updateQuestion(questionIndex, { correctAnswer: option.id })}
                                aria-label={`Option ${optionIndex + 1} is correct`}
                              />
                              <span>Correct</span>
                            </label>
                            <input
                              id={`online-question-questions-${questionIndex}-options-${optionIndex}-text`}
                              type="text"
                              value={option.text}
                              onChange={(event) => updateOption(questionIndex, optionIndex, { text: event.target.value })}
                              placeholder={`Option ${optionIndex + 1}`}
                              maxLength={500}
                              aria-label={`Option ${optionIndex + 1} text`}
                              aria-invalid={Boolean(errors[`questions.${questionIndex}.options.${optionIndex}.text`])}
                            />
                            <button type="button" className={styles.iconButton} onClick={() => updateQuestion(questionIndex, { options: question.options.filter((_, index) => index !== optionIndex) })} disabled={question.options.length <= 2} aria-label={`Remove option ${optionIndex + 1}`}><FaTrash /></button>
                          </div>
                        ))}
                      </div>
                      <button type="button" className={styles.textButton} onClick={() => updateQuestion(questionIndex, { options: [...question.options, { id: `${question.id}-${Date.now().toString(36)}`, text: '' }] })} disabled={question.options.length >= 6}><FaPlus /> Add option</button>
                      <FieldError>{errors[`questions.${questionIndex}.correctAnswer`]}</FieldError>
                    </div>
                  )}

                  {question.type === 'true_false' && (
                    <TrueFalseAnswerEditor
                      question={question}
                      onChange={(correctAnswer) => updateQuestion(questionIndex, { correctAnswer })}
                      error={errors[`questions.${questionIndex}.correctAnswer`]}
                    />
                  )}

                  {!['multiple_choice', 'true_false', 'diagram', 'file'].includes(question.type) && (
                    <label className={`${styles.field} ${styles.fieldWide}`}>Correct answer / marking guide
                      <textarea id={`online-question-questions-${questionIndex}-correctAnswer`} value={question.correctAnswer} onChange={(event) => updateQuestion(questionIndex, { correctAnswer: event.target.value })} rows={2} maxLength={5000} aria-invalid={Boolean(errors[`questions.${questionIndex}.correctAnswer`])} />
                      <FieldError>{errors[`questions.${questionIndex}.correctAnswer`]}</FieldError>
                    </label>
                  )}

                  {question.type === 'programming' && (
                    <label className={styles.field}>Code language
                      <input id={`online-question-questions-${questionIndex}-codeLanguage`} list="online-code-languages" value={question.codeLanguage} onChange={(event) => updateQuestion(questionIndex, { codeLanguage: event.target.value })} maxLength={40} aria-invalid={Boolean(errors[`questions.${questionIndex}.codeLanguage`])} />
                      <datalist id="online-code-languages">{CODE_LANGUAGES.map((language) => <option key={language} value={language} />)}</datalist>
                      <FieldError>{errors[`questions.${questionIndex}.codeLanguage`]}</FieldError>
                    </label>
                  )}

                  <label className={`${styles.field} ${styles.fieldWide}`}>Rubric / teacher guidance
                    <textarea id={`online-question-questions-${questionIndex}-rubric`} value={question.rubric} onChange={(event) => updateQuestion(questionIndex, { rubric: event.target.value })} rows={2} maxLength={5000} aria-invalid={Boolean(errors[`questions.${questionIndex}.rubric`])} />
                    <FieldError>{errors[`questions.${questionIndex}.rubric`]}</FieldError>
                  </label>
                </div>
              </article>
            ))}
          </div>
          <button type="button" className={styles.addQuestionButton} onClick={addQuestion}><FaPlus /> Add question</button>
        </section>
      </form>
    </Modal>
  );
};

export default AssessmentAuthoringDialog;
