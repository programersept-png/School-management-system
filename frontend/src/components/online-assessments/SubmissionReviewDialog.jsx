import React, { useState } from 'react';
import { FaCheckCircle, FaChevronLeft, FaChevronRight, FaExclamationTriangle, FaMagic, FaRedo, FaSave, FaSpinner } from 'react-icons/fa';
import { onlineAssessmentApi, getOnlineAssessmentError } from '../../services/onlineAssessments';
import { getTrueFalseStatements, hasAtMostTwoDecimalPlaces, isNumericInput } from '../../services/onlineAssessmentValidation';
import { AttachmentViewer, FieldError, HtmlContent, Modal, StatusBadge } from './OnlineAssessmentShared';
import styles from './TeacherOnlineAssessments.module.css';

const TeacherAnswer = ({ question, answer }) => {
  if (!answer || (!answer.text && !answer.selectedOption && !answer.attachment)) {
    return <p className={styles.noAnswer}>No answer was provided.</p>;
  }
  if (question.type === 'multiple_choice') {
    const option = question.options?.find((item) => item.id === answer.selectedOption);
    return <p className={styles.teacherAnswerText}>{option?.text || answer.selectedOption}</p>;
  }
  if (question.type === 'true_false') {
    const promptStatements = getTrueFalseStatements(question.prompt);
    if (promptStatements) {
      let selectedAnswers = {};
      try { selectedAnswers = JSON.parse(answer.selectedOption || '{}'); } catch { selectedAnswers = {}; }
      return (
        <ol className={styles.teacherSubanswerList}>
          {promptStatements.statements.map(({ id, text }) => (
            <li key={id}><span>{text}</span><strong>{selectedAnswers[id] === 'true' ? 'True' : selectedAnswers[id] === 'false' ? 'False' : 'Not answered'}</strong></li>
          ))}
        </ol>
      );
    }
    return <p className={styles.teacherAnswerText}>{answer.selectedOption === 'true' ? 'True' : answer.selectedOption === 'false' ? 'False' : answer.selectedOption === 'both' ? 'Both true/false' : 'No answer'}</p>;
  }
  if (['diagram', 'file'].includes(question.type)) {
    return answer.attachment
      ? <AttachmentViewer attachment={answer.attachment} label="student attachment" />
      : <p className={styles.noAnswer}>No attachment was provided.</p>;
  }
  return (
    <div className={question.type === 'programming' ? styles.teacherCodeAnswer : styles.teacherRichAnswer}>
      <HtmlContent html={answer.text} />
    </div>
  );
};

const SubmissionReviewDialog = ({ assessment, row, onClose, onUpdated, onRequestReopen }) => {
  const [submission, setSubmission] = useState(row.submission);
  const [score, setScore] = useState(row.submission.review?.score ?? '');
  const [feedback, setFeedback] = useState(row.submission.review?.feedback || '');
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const answerByQuestion = new Map((submission.answers || []).map((answer) => [answer.questionId, answer]));
  const criteriaByQuestion = new Map((submission.aiSuggestion?.criteria || []).map((criterion) => [criterion.questionId, criterion]));
  const aiSuggestion = submission.aiSuggestion;
  const resultsPublished = Boolean(assessment.resultsPublishedAt);
  const hasSuggestionScore = aiSuggestion?.score !== null && aiSuggestion?.score !== undefined && aiSuggestion?.score !== ''
    && Number.isFinite(Number(aiSuggestion.score));
  const questions = assessment.questions || [];
  const currentQuestion = questions[currentQuestionIndex];
  const currentCriterion = currentQuestion ? criteriaByQuestion.get(currentQuestion.id) : null;

  const mergeSubmission = (nextSubmission) => {
    const merged = { ...nextSubmission, student: row.student };
    setSubmission(merged);
    onUpdated(row.student._id, merged);
    return merged;
  };

  const runAiReview = async () => {
    if (busy) return;
    setBusy('ai');
    setError('');
    try {
      const data = await onlineAssessmentApi.teacherAiReview(assessment._id, submission._id);
      mergeSubmission(data.submission);
    } catch (aiError) {
      setError(getOnlineAssessmentError(aiError, 'Unable to generate an AI suggestion.'));
    } finally {
      setBusy('');
    }
  };

  const acceptSuggestion = () => {
    if (!hasSuggestionScore) return;
    setScore(String(aiSuggestion.score));
    setFeedback(aiSuggestion.feedback || '');
    setErrors({});
  };

  const saveReview = async () => {
    const nextErrors = {};
    if (!isNumericInput(score)) nextErrors.score = 'Enter a final score.';
    else if (!hasAtMostTwoDecimalPlaces(score)) nextErrors.score = 'Use no more than two decimal places.';
    else if (Number(score) < 0 || Number(score) > Number(assessment.maximumMarks)) {
      nextErrors.score = `Score must be between 0 and ${assessment.maximumMarks}.`;
    }
    if (feedback.length > 10000) nextErrors.feedback = 'Feedback must be 10,000 characters or fewer.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      document.getElementById(nextErrors.score ? 'online-review-score' : 'online-review-feedback')?.focus();
      return;
    }
    setBusy('save');
    setError('');
    try {
      const data = await onlineAssessmentApi.teacherReview(assessment._id, submission._id, {
        score: Number(score),
        feedback: feedback.trim()
      });
      mergeSubmission(data.submission);
    } catch (saveError) {
      setError(getOnlineAssessmentError(saveError, 'Unable to save this review.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <Modal
      title={`Review ${row.student.name}`}
      description={`${row.student.studentId || 'No student ID'} · ${row.student.class || assessment.className} · Submitted ${submission.submittedAt ? new Date(submission.submittedAt).toLocaleString() : '—'}`}
      onClose={onClose}
      busy={Boolean(busy)}
      size="xlarge"
      footer={(
        <>
          <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={Boolean(busy)}>Close</button>
          <button type="button" className={styles.secondaryButton} onClick={runAiReview} disabled={Boolean(busy) || aiSuggestion?.status === 'processing' || resultsPublished}>
            {busy === 'ai' || aiSuggestion?.status === 'processing' ? <FaSpinner className={styles.spinner} /> : <FaMagic />}
            {aiSuggestion?.status === 'processing' ? 'AI processing…' : busy === 'ai' ? 'Generating…' : aiSuggestion?.status === 'error' ? 'Retry AI review' : aiSuggestion?.status === 'ready' ? 'Regenerate AI review' : 'Run AI review'}
          </button>
          <button type="button" className={styles.primaryButton} onClick={saveReview} disabled={Boolean(busy)}><FaSave /> {busy === 'save' ? 'Saving…' : 'Save teacher review'}</button>
        </>
      )}
    >
      <div className={styles.reviewDialog}>
        {resultsPublished && (
          <div className={styles.infoBanner} role="status">
            <FaExclamationTriangle />
            <span>Results are published. Reopen the assessment before generating new AI suggestions.</span>
            {onRequestReopen && <button type="button" className={styles.secondaryButton} onClick={onRequestReopen} disabled={Boolean(busy)}><FaRedo /> Reopen assessment</button>}
          </div>
        )}
        {error && (
          <div className={styles.formErrorBanner} role="alert">
            <span>{error}</span>
            {error.toLowerCase().includes('reopen the assessment before generating new suggestions') && onRequestReopen && (
              <button type="button" className={styles.secondaryButton} onClick={onRequestReopen} disabled={Boolean(busy)}>
                <FaRedo /> Reopen assessment
              </button>
            )}
          </div>
        )}
        <section className={styles.reviewSection} aria-labelledby="review-responses-title">
          <div className={styles.reviewSectionHeading}><h3 id="review-responses-title">Student responses</h3><StatusBadge tone={submission.review?.status === 'reviewed' ? 'green' : 'amber'}>{submission.review?.status === 'reviewed' ? 'Reviewed' : 'Awaiting review'}</StatusBadge></div>
          {currentQuestion ? (
            <div className={styles.reviewQuestionList}>
              <div className={styles.questionProgress}>
                <div><strong>Question {currentQuestionIndex + 1}</strong><span>of {questions.length}</span></div>
                <div className={styles.questionProgressTrack} role="progressbar" aria-label="Question review progress" aria-valuemin={1} aria-valuemax={questions.length} aria-valuenow={currentQuestionIndex + 1}><span style={{ width: `${((currentQuestionIndex + 1) / questions.length) * 100}%` }} /></div>
              </div>
              <article className={styles.reviewQuestion} key={currentQuestion.id}>
                <header className={styles.reviewQuestionHeader}><div><span className={styles.reviewQuestionType}>{currentQuestion.type.replace(/_/g, ' ')}</span><HtmlContent html={currentQuestion.prompt} className={styles.reviewPrompt} /></div><strong className={styles.reviewMarks}>{currentQuestion.marks} marks</strong></header>
                {currentQuestion.rubric && <div className={styles.reviewRubric}><span>Marking guide</span><HtmlContent html={currentQuestion.rubric} /></div>}
                <div className={styles.reviewAnswer}><span>Student answer</span><TeacherAnswer question={currentQuestion} answer={answerByQuestion.get(currentQuestion.id)} /></div>
                {busy === 'ai' && <div className={styles.aiAnalyzing} role="status" aria-live="polite"><FaSpinner className={styles.spinner} /><span><strong>AI is analyzing this submitted answer</strong><small>Checking it against the question and marking guide...</small></span></div>}
                {currentCriterion && <div className={styles.aiCriterion}><FaMagic /><span><strong>AI criterion: {currentCriterion.score === null || currentCriterion.score === undefined ? 'Manual review needed' : `${currentCriterion.score} / ${currentCriterion.maximumMarks}`}</strong>{currentCriterion.feedback}</span></div>}
              </article>
              <nav className={styles.questionNavigation} aria-label="Question navigation">
                <button type="button" className={styles.secondaryButton} onClick={() => setCurrentQuestionIndex((index) => Math.max(0, index - 1))} disabled={currentQuestionIndex === 0}><FaChevronLeft /> Previous</button>
                <span>Review each answer, then continue to the next question.</span>
                <button type="button" className={styles.primaryButton} onClick={() => setCurrentQuestionIndex((index) => Math.min(questions.length - 1, index + 1))} disabled={currentQuestionIndex >= questions.length - 1}>Next question <FaChevronRight /></button>
              </nav>
            </div>
          ) : <p className={styles.mutedText}>This assessment has no questions to review.</p>}
        </section>

        <aside className={styles.reviewSidebar} aria-label="AI suggestion and final review">
          <section className={styles.aiSuggestionCard}>
            <div className={styles.reviewSectionHeading}><h3><FaMagic /> AI suggestion</h3><StatusBadge tone={aiSuggestion?.status === 'ready' ? 'purple' : aiSuggestion?.status === 'processing' ? 'amber' : aiSuggestion?.status === 'error' ? 'red' : 'neutral'}>{aiSuggestion?.status || 'Not run'}</StatusBadge></div>
            {aiSuggestion?.status === 'ready' && (
              <>
                <div className={styles.aiScore}><span>Suggested score</span><strong>{hasSuggestionScore ? `${aiSuggestion.score} / ${assessment.maximumMarks}` : 'Manual scoring required'}</strong></div>
                <p className={styles.aiFeedback}>{aiSuggestion.feedback}</p>
                {aiSuggestion.source && <small className={styles.aiSource}>Source: {aiSuggestion.source}{aiSuggestion.model ? ` · ${aiSuggestion.model}` : ''}</small>}
                <button type="button" className={styles.acceptSuggestionButton} onClick={acceptSuggestion} disabled={!hasSuggestionScore}><FaCheckCircle /> Accept suggestion</button>
              </>
            )}
            {(busy === 'ai' || aiSuggestion?.status === 'processing') && <div className={styles.aiProcessing}><FaSpinner className={styles.spinner} /><div><strong>Analyzing submitted answers</strong><p>AI is reviewing each answer against its question and marking guide. This may take a moment.</p></div></div>}
            {aiSuggestion?.status === 'error' && <p className={styles.fieldError}>{aiSuggestion.error || 'AI review failed. You can still grade manually.'}</p>}
            {(!aiSuggestion || aiSuggestion.status === 'idle') && busy !== 'ai' && <p className={styles.mutedText}>AI review starts automatically after submission. The teacher must always review the suggestion and make the final decision.</p>}
          </section>

          <section className={styles.finalReviewCard}>
            <h3>Final teacher review</h3>
            <label className={styles.field}>Final score
              <input id="online-review-score" type="number" min="0" max={assessment.maximumMarks} step="0.01" value={score} onChange={(event) => { setScore(event.target.value); setErrors((current) => ({ ...current, score: '' })); }} aria-invalid={Boolean(errors.score)} aria-describedby={errors.score ? 'online-review-score-error' : undefined} />
              <FieldError id="online-review-score-error">{errors.score}</FieldError>
            </label>
            <label className={styles.field}>Feedback for student
              <textarea id="online-review-feedback" value={feedback} onChange={(event) => { setFeedback(event.target.value); setErrors((current) => ({ ...current, feedback: '' })); }} rows={7} maxLength={10000} aria-invalid={Boolean(errors.feedback)} aria-describedby={errors.feedback ? 'online-review-feedback-error' : undefined} placeholder="Explain the result and next steps…" />
              <FieldError id="online-review-feedback-error">{errors.feedback}</FieldError>
            </label>
            <p className={styles.reviewHelp}>Saving this review marks the submission as reviewed. Results remain hidden from students until you publish the assessment.</p>
          </section>
        </aside>
      </div>
    </Modal>
  );
};

export default SubmissionReviewDialog;
