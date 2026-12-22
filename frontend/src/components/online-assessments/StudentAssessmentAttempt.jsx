import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  FaArrowLeft, FaArrowRight, FaCheck, FaCheckCircle, FaClock, FaExclamationTriangle,
  FaFileUpload, FaLock, FaRedo, FaReceipt, FaSave, FaTrophy, FaWifi
} from 'react-icons/fa';
import {
  onlineAssessmentApi, formatAssessmentDate, formatDuration, formatCountdown,
  getOnlineAssessmentError
} from '../../services/onlineAssessments';
import { getTrueFalseStatements } from '../../services/onlineAssessmentValidation';
import { HtmlContent, StatusBadge, ConfirmDialog, AttachmentViewer } from './OnlineAssessmentShared';
import RichTextEditor from './RichTextEditor';
import AnswerCanvas from './AnswerCanvas';
import styles from './StudentAssessmentAttempt.module.css';

const createAnswer = (source) => ({
  text: source?.text || '',
  selectedOption: source?.selectedOption || '',
  attachment: source?.attachment || null
});

const answersFromSubmission = (submission, questions) => {
  const byQuestion = new Map((submission?.answers || []).map((answer) => [answer.questionId, answer]));
  return Object.fromEntries(questions.map((question) => [question.id, createAnswer(byQuestion.get(question.id))]));
};

const parseTrueFalseAnswers = (value) => {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const getQuestionItemCount = (question) => (
  question.type === 'true_false' ? getTrueFalseStatements(question.prompt)?.statements.length || 1 : 1
);

const getAnsweredItemCount = (question, answer) => {
  const promptStatements = question.type === 'true_false' ? getTrueFalseStatements(question.prompt) : null;
  if (!promptStatements) return isAnswerComplete(question, answer) ? 1 : 0;
  const selectedAnswers = parseTrueFalseAnswers(answer?.selectedOption);
  return promptStatements.statements.filter(({ id }) => ['true', 'false'].includes(selectedAnswers[id])).length;
};

const isAnswerComplete = (question, answer) => {
  if (!answer) return false;
  if (question.type === 'multiple_choice') return Boolean(answer.selectedOption);
  if (question.type === 'true_false') {
    const promptStatements = getTrueFalseStatements(question.prompt);
    if (!promptStatements) return ['true', 'false'].includes(answer.selectedOption);
    const selectedAnswers = parseTrueFalseAnswers(answer.selectedOption);
    return promptStatements.statements.every(({ id }) => ['true', 'false'].includes(selectedAnswers[id]));
  }
  if (['diagram', 'file'].includes(question.type)) return Boolean(answer.attachment?.storedName || answer.attachment?.id);
  if (typeof answer.text === 'string') {
    const container = document.createElement('div');
    container.innerHTML = answer.text;
    return Boolean((container.textContent || '').trim());
  }
  return Boolean(answer.text);
};

const getSelectedOptionLabel = (question, selectedOption) => {
  if (question.type === 'true_false') {
    const promptStatements = getTrueFalseStatements(question.prompt);
    const labels = { true: 'True', false: 'False', both: 'Both true/false' };
    if (promptStatements) {
      const answers = parseTrueFalseAnswers(selectedOption);
      return promptStatements.statements.map(({ id, text }, index) => (
        `${index + 1}. ${text} — ${labels[answers[id]] || 'Not answered'}`
      )).join('\n');
    }
    return labels[selectedOption] || '';
  }
  return question.options?.find((option) => option.id === selectedOption)?.text || selectedOption || '';
};

const LockedAnswer = ({ question, answer }) => {
  if (!answer || (!answer.text && !answer.selectedOption && !answer.attachment)) {
    return <p className={styles.noAnswer}>No answer was recorded for this question.</p>;
  }
  if (question.type === 'multiple_choice' || question.type === 'true_false') {
    return <p className={styles.lockedAnswer}>{getSelectedOptionLabel(question, answer.selectedOption) || 'No option selected.'}</p>;
  }
  if (['diagram', 'file'].includes(question.type)) {
    return answer.attachment
      ? <AttachmentViewer attachment={answer.attachment} label="submitted attachment" />
      : <p className={styles.noAnswer}>No attachment was recorded.</p>;
  }
  return (
    <div className={question.type === 'programming' ? styles.lockedCode : styles.lockedRichAnswer}>
      <HtmlContent html={answer.text} />
    </div>
  );
};

const ReceiptView = ({ receipt, assessment, onBack, showResult, onShowResult }) => (
  <section className={styles.receiptCard} aria-labelledby="submission-receipt-title">
    <div className={styles.receiptIcon}><FaReceipt /></div>
    <div className={styles.receiptHeading}>
      <span>Submission received</span>
      <h2 id="submission-receipt-title">Your assessment has been submitted</h2>
      <p>{assessment.title} · {assessment.module} · {assessment.className}</p>
    </div>
    <dl className={styles.receiptGrid}>
      <div><dt>Receipt ID</dt><dd>{receipt.receiptId}</dd></div>
      <div><dt>Submitted</dt><dd>{formatAssessmentDate(receipt.submittedAt, true)}</dd></div>
      <div><dt>Attempt</dt><dd>{receipt.attemptNumber}</dd></div>
      <div><dt>Answers</dt><dd>{receipt.answerCount}</dd></div>
      <div><dt>Maximum marks</dt><dd>{receipt.maximumMarks}</dd></div>
      <div><dt>Status</dt><dd>{receipt.isLate ? 'Submitted late' : 'Submitted on time'}</dd></div>
    </dl>
    <div className={styles.receiptActions}>
      <button type="button" className={styles.secondaryButton} onClick={onBack}><FaArrowLeft /> Back to assessments</button>
      {showResult && <button type="button" className={styles.primaryButton} onClick={onShowResult}><FaTrophy /> View result</button>}
    </div>
  </section>
);

const PublishedResultView = ({ result, assessment, questions, resultRef }) => (
  <section className={styles.resultCard} aria-labelledby="published-result-title" ref={resultRef} tabIndex={-1}>
    <header className={styles.resultHeader}>
      <div className={styles.resultTrophy}><FaTrophy /></div>
      <div><span>Published result</span><h2 id="published-result-title">{assessment.title}</h2><p>Published {formatAssessmentDate(result.publishedAt, true)}</p></div>
      <div className={styles.resultScore}><strong>{result.score}</strong><span>out of {result.maximumMarks}</span></div>
    </header>
    <div className={styles.feedbackBox}><h3>Teacher feedback</h3><p>{result.feedback || 'No additional feedback was provided.'}</p></div>
    <div className={styles.resultQuestions}>
      {result.questions.map((questionResult, index) => {
        const question = questions.find((item) => item.id === questionResult.id);
        const trueFalseStatements = question?.type === 'true_false' ? getTrueFalseStatements(question.prompt) : null;
        let trueFalseAnswerMap = {};
        if (trueFalseStatements) {
          try { trueFalseAnswerMap = JSON.parse(questionResult.correctAnswer || '{}'); } catch { trueFalseAnswerMap = {}; }
        }
        const correctAnswerLabel = question?.type === 'multiple_choice'
          ? (question.options?.find((option) => option.id === questionResult.correctAnswer)?.text || questionResult.correctAnswer)
          : trueFalseStatements
            ? trueFalseStatements.statements.map(({ id, text }, statementIndex) => `${statementIndex + 1}. ${text} — ${trueFalseAnswerMap[id] === 'true' ? 'True' : 'False'}`).join('\n')
            : question?.type === 'true_false'
            ? (questionResult.correctAnswer === 'true' ? 'True' : questionResult.correctAnswer === 'false' ? 'False' : questionResult.correctAnswer === 'both' ? 'Both true/false' : questionResult.correctAnswer)
            : questionResult.correctAnswer;
        return (
          <article className={styles.resultQuestion} key={questionResult.id}>
            <div className={styles.resultQuestionHeading}><h3>Question {index + 1}</h3><span>{questionResult.marks} marks</span></div>
            <HtmlContent html={questionResult.prompt} className={styles.resultPrompt} />
            <div className={styles.resultAnswerGrid}>
              <div><h4>Your answer</h4>{questionResult.answer ? <LockedAnswer question={question || { type: 'short_answer' }} answer={questionResult.answer} /> : <p className={styles.noAnswer}>No answer recorded.</p>}</div>
              <div><h4>Correct answer</h4><HtmlContent html={correctAnswerLabel || 'No correct answer was provided.'} className={styles.correctAnswer} /></div>
            </div>
            {questionResult.rubric && <div className={styles.rubricBox}><h4>Rubric</h4><HtmlContent html={questionResult.rubric} /></div>}
          </article>
        );
      })}
    </div>
  </section>
);

const StudentAssessmentAttempt = () => {
  const { assessmentId } = useParams();
  const navigate = useNavigate();
  const requestedView = useMemo(() => new URLSearchParams(window.location.search).get('view'), []);
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [version, setVersion] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [saveState, setSaveState] = useState('saved');
  const [saveError, setSaveError] = useState('');
  const [lastAutosavedAt, setLastAutosavedAt] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  const [expired, setExpired] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [unansweredIds, setUnansweredIds] = useState([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [uploadingQuestionId, setUploadingQuestionId] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [conflict, setConflict] = useState(null);
  const [resultNotice, setResultNotice] = useState('');

  const answersRef = useRef({});
  const versionRef = useRef(0);
  const questionsRef = useRef([]);
  const dirtyRef = useRef(new Set());
  const saveInFlightRef = useRef(false);
  const saveAgainRef = useRef(false);
  const savePromiseRef = useRef(Promise.resolve(true));
  const persistDraftRef = useRef(null);
  const uploadingRef = useRef(false);
  const expiredRef = useRef(false);
  const submittedRef = useRef(false);
  const mountedRef = useRef(true);
  const serverOffsetRef = useRef(0);
  const questionHeadingRef = useRef(null);
  const resultRef = useRef(null);
  const backupKeyRef = useRef('');

  const submitted = Boolean(attempt?.submission?.status === 'submitted' || attempt?.receipt);
  const locked = submitted || expired;
  const questions = useMemo(() => attempt?.questions || [], [attempt?.questions]);
  const assessment = attempt?.assessment;
  const currentQuestion = questions[currentIndex];
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : null;
  const currentTrueFalseStatements = currentQuestion?.type === 'true_false'
    ? getTrueFalseStatements(currentQuestion.prompt)
    : null;

  const unansweredQuestions = useMemo(() => questions.filter((question) => (
    !isAnswerComplete(question, answers[question.id])
  )), [answers, questions]);
  const totalAnswerItems = questions.reduce((total, question) => total + getQuestionItemCount(question), 0);
  const answeredAnswerItems = questions.reduce((total, question) => total + getAnsweredItemCount(question, answers[question.id]), 0);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    let storedUser;
    try {
      storedUser = JSON.parse(localStorage.getItem('userInfo') || 'null');
    } catch {
      localStorage.removeItem('userInfo');
    }
    if (!storedUser?.token || storedUser.role !== 'student') {
      navigate('/', { replace: true });
      return;
    }
    backupKeyRef.current = `online-assessment-draft:${storedUser._id || storedUser.id || 'student'}:${assessmentId}`;
  }, [assessmentId, navigate]);

  const clearBackup = useCallback(() => {
    try {
      if (backupKeyRef.current) sessionStorage.removeItem(backupKeyRef.current);
    } catch {
      // Session storage is optional; server autosave remains authoritative.
    }
  }, []);

  const writeBackup = useCallback((nextAnswers) => {
    if (submittedRef.current || expiredRef.current) return;
    try {
      if (!backupKeyRef.current) return;
      sessionStorage.setItem(backupKeyRef.current, JSON.stringify({
        version: versionRef.current,
        answers: nextAnswers,
        updatedAt: new Date().toISOString()
      }));
    } catch {
      // Ignore storage quota and privacy-mode errors.
    }
  }, []);

  const applySubmissionResponse = useCallback((submission) => {
    if (!submission) return;
    versionRef.current = Number(submission.version) || 0;
    setVersion(versionRef.current);
    setAttempt((current) => current ? { ...current, submission } : current);
    setAnswers((current) => {
      const next = { ...current };
      (submission.answers || []).forEach((savedAnswer) => {
        if (next[savedAnswer.questionId]) {
          next[savedAnswer.questionId] = { ...next[savedAnswer.questionId], attachment: savedAnswer.attachment || null };
        }
      });
      answersRef.current = next;
      return next;
    });
    if (submission.status === 'submitted') {
      submittedRef.current = true;
      clearBackup();
    }
  }, [clearBackup]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    setConflict(null);
    dirtyRef.current.clear();
    onlineAssessmentApi.studentAttempt(assessmentId)
      .then(async (data) => {
        if (!active || !data?.assessment || !Array.isArray(data.questions) || !data.submission) {
          throw new Error('Assessment information came back in an unexpected format.');
        }
        const initialAnswers = answersFromSubmission(data.submission, data.questions);
        answersRef.current = initialAnswers;
        questionsRef.current = data.questions;
        versionRef.current = Number(data.submission.version) || 0;
        submittedRef.current = data.submission.status === 'submitted';
        expiredRef.current = false;
        serverOffsetRef.current = new Date(data.serverTime).getTime() - Date.now();
        setAttempt(data);
        setAnswers(initialAnswers);
        setVersion(versionRef.current);
        setLastAutosavedAt(data.submission.lastAutosavedAt || null);
        setSaveState('saved');
        setExpired(false);
        setCurrentIndex(0);

        if (data.expiresAt) {
          const seconds = Math.max(0, Math.ceil((new Date(data.expiresAt).getTime() - (Date.now() + serverOffsetRef.current)) / 1000));
          setRemainingSeconds(seconds);
          if (seconds <= 0 && data.submission.status !== 'submitted') {
            expiredRef.current = true;
            setExpired(true);
          }
        } else {
          setRemainingSeconds(null);
        }

        if (!submittedRef.current && backupKeyRef.current) {
          try {
            const backup = JSON.parse(sessionStorage.getItem(backupKeyRef.current) || 'null');
            if (backup && Number(backup.version) === versionRef.current && backup.answers && typeof backup.answers === 'object') {
              const restored = { ...initialAnswers };
              let changed = false;
              data.questions.forEach((question) => {
                const local = backup.answers[question.id];
                const server = initialAnswers[question.id];
                if (local && JSON.stringify({
                  text: local.text || '', selectedOption: local.selectedOption || ''
                }) !== JSON.stringify({
                  text: server.text || '', selectedOption: server.selectedOption || ''
                })) {
                  restored[question.id] = { ...server, text: local.text || '', selectedOption: local.selectedOption || '' };
                  dirtyRef.current.add(question.id);
                  changed = true;
                }
              });
              if (changed) {
                answersRef.current = restored;
                setAnswers(restored);
                setSaveState('unsaved');
              }
            } else if (backup) {
              sessionStorage.removeItem(backupKeyRef.current);
            }
          } catch {
            // Ignore malformed or unavailable local backups.
          }
        }

        if (requestedView === 'result' && !data.result && data.assessment.resultsPublishedAt) {
          try {
            const result = await onlineAssessmentApi.studentResult(assessmentId);
            if (active) {
              setAttempt((current) => ({ ...current, result }));
              setResultNotice('Your published result is ready.');
            }
          } catch (resultError) {
            if (active) setResultNotice(getOnlineAssessmentError(resultError, 'Your result is not available yet.'));
          }
        }
      })
      .catch((error) => {
        if (!active) return;
        if (error.response?.status === 410) {
          expiredRef.current = true;
          setExpired(true);
        }
        setLoadError(getOnlineAssessmentError(error, 'Unable to load this assessment.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [assessmentId, requestedView, retryKey]);

  useEffect(() => {
    questionsRef.current = questions;
    submittedRef.current = submitted;
  }, [questions, submitted]);

  useEffect(() => {
    expiredRef.current = expired;
  }, [expired]);

  useEffect(() => {
    if (!attempt?.expiresAt || submitted) return undefined;
    const updateTimer = () => {
      const serverNow = Date.now() + serverOffsetRef.current;
      const seconds = Math.max(0, Math.ceil((new Date(attempt.expiresAt).getTime() - serverNow) / 1000));
      setRemainingSeconds(seconds);
      if (seconds <= 0) {
        expiredRef.current = true;
        setExpired(true);
        setSaveState((current) => (current === 'saving' ? current : 'expired'));
      }
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [attempt?.expiresAt, submitted]);

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      setSaveState('offline');
    };
    const handleOnline = () => {
      setIsOnline(true);
      if (dirtyRef.current.size && !submittedRef.current && !expiredRef.current) persistDraftRef.current?.();
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    if (locked || expired || uploadingQuestionId || !dirtyRef.current.size) return undefined;
    const timer = window.setTimeout(() => persistDraftRef.current?.(), 900);
    return () => window.clearTimeout(timer);
  }, [answers, locked, expired, uploadingQuestionId]);

  useEffect(() => {
    const handleBeforeUnload = (event) => {
      if (submittedRef.current || (!dirtyRef.current.size && !saveInFlightRef.current)) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const persistDraft = useCallback(() => {
    if (submittedRef.current || expiredRef.current || uploadingRef.current || !assessmentId) {
      return Promise.resolve(!dirtyRef.current.size || submittedRef.current || expiredRef.current);
    }
    if (saveInFlightRef.current) {
      saveAgainRef.current = true;
      return savePromiseRef.current;
    }
    if (!dirtyRef.current.size) {
      setSaveState(isOnline ? 'saved' : 'offline');
      return Promise.resolve(true);
    }
    if (!isOnline) {
      setSaveState('offline');
      return Promise.resolve(false);
    }

    const snapshotQuestions = questionsRef.current.filter((question) => dirtyRef.current.has(question.id));
    const snapshotAnswers = Object.fromEntries(snapshotQuestions.map((question) => [question.id, {
      text: answersRef.current[question.id]?.text || '',
      selectedOption: answersRef.current[question.id]?.selectedOption || ''
    }]));
    const requestVersion = versionRef.current;
    const payload = {
      version: requestVersion,
      answers: questionsRef.current.map((question) => ({
        questionId: question.id,
        text: answersRef.current[question.id]?.text || '',
        selectedOption: answersRef.current[question.id]?.selectedOption || ''
      }))
    };

    saveInFlightRef.current = true;
    setSaveState('saving');
    setSaveError('');

    const request = onlineAssessmentApi.studentSaveDraft(assessmentId, payload)
      .then((data) => {
        if (!mountedRef.current) return false;
        serverOffsetRef.current = new Date(data.serverTime).getTime() - Date.now();
        applySubmissionResponse(data.submission);
        snapshotQuestions.forEach((question) => {
          const sent = snapshotAnswers[question.id];
          const latest = answersRef.current[question.id];
          if (latest && JSON.stringify({
            text: latest.text || '', selectedOption: latest.selectedOption || ''
          }) === JSON.stringify(sent)) {
            dirtyRef.current.delete(question.id);
          }
        });
        setLastAutosavedAt(data.submission.lastAutosavedAt || new Date());
        if (dirtyRef.current.size) {
          setSaveState('unsaved');
          writeBackup(answersRef.current);
        } else {
          setSaveState('saved');
          clearBackup();
        }
        return true;
      })
      .catch((error) => {
        if (!mountedRef.current) return false;
        if (error.response?.status === 409) {
          const latest = error.response.data?.submission;
          setConflict({ message: getOnlineAssessmentError(error, 'Your draft changed in another tab.'), submission: latest });
          setSaveError('A newer draft exists. Load it before continuing.');
          setSaveState('error');
        } else if (error.response?.status === 410) {
          expiredRef.current = true;
          setExpired(true);
          setSaveError('Your assessment time has ended. Saved answers have been retained.');
          setSaveState('expired');
        } else {
          setSaveError(getOnlineAssessmentError(error, 'Unable to autosave your answers.'));
          setSaveState(navigator.onLine ? 'error' : 'offline');
        }
        return false;
      })
      .finally(() => {
        saveInFlightRef.current = false;
        if (saveAgainRef.current) {
          saveAgainRef.current = false;
          if (dirtyRef.current.size && !submittedRef.current && !expiredRef.current) {
            window.setTimeout(() => persistDraftRef.current?.(), 0);
          }
        }
      });

    savePromiseRef.current = request;
    return request;
  }, [assessmentId, applySubmissionResponse, clearBackup, isOnline, writeBackup]);

  useEffect(() => {
    persistDraftRef.current = persistDraft;
  }, [persistDraft]);

  const updateAnswer = (questionId, patch) => {
    if (locked || uploadingRef.current) return;
    const next = {
      ...answersRef.current,
      [questionId]: { ...(answersRef.current[questionId] || createAnswer()), ...patch }
    };
    answersRef.current = next;
    dirtyRef.current.add(questionId);
    setAnswers(next);
    setSaveState(isOnline ? 'unsaved' : 'offline');
    setSaveError('');
    setSubmitError('');
    setUnansweredIds((current) => current.filter((id) => id !== questionId));
    writeBackup(next);
  };

  const flushDraft = async () => {
    if (saveInFlightRef.current) await savePromiseRef.current;
    if (dirtyRef.current.size && !submittedRef.current && !expiredRef.current) {
      return persistDraftRef.current?.();
    }
    return saveState !== 'error';
  };

  const leaveAssessment = async () => {
    if (!locked && !(await flushDraft())) {
      setSaveError('Your latest answers could not be saved. Retry autosave before leaving.');
      return;
    }
    navigate('/student?tab=online-assessments');
  };

  const goToQuestion = (index) => {
    const nextIndex = Math.max(0, Math.min(questions.length - 1, index));
    setCurrentIndex(nextIndex);
    window.requestAnimationFrame(() => questionHeadingRef.current?.focus());
  };

  const handleUpload = async (questionId, file) => {
    if (locked || !file || uploadingRef.current) return;
    if (saveInFlightRef.current) {
      setUploadError('Please wait for the current autosave to finish before uploading.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Attachment must be 10 MB or smaller.');
      return;
    }
    const formData = new FormData();
    formData.append('questionId', questionId);
    formData.append('version', String(versionRef.current));
    const questionType = questionsRef.current.find((question) => question.id === questionId)?.type;
    const fallbackName = questionType === 'diagram' ? 'diagram.png' : 'attachment';
    formData.append('attachment', file, file.name || fallbackName);
    uploadingRef.current = true;
    setUploadingQuestionId(questionId);
    setUploadProgress(0);
    setUploadError('');
    try {
      const data = await onlineAssessmentApi.studentUpload(assessmentId, formData, (event) => {
        const percent = event.total ? Math.round((event.loaded / event.total) * 100) : 0;
        setUploadProgress(percent);
      });
      applySubmissionResponse(data.submission);
      setLastAutosavedAt(data.submission.lastAutosavedAt || new Date());
      setUnansweredIds((current) => current.filter((id) => id !== questionId));
      if (!dirtyRef.current.size) setSaveState('saved');
    } catch (error) {
      if (error.response?.status === 409) {
        setConflict({ message: getOnlineAssessmentError(error, 'Your draft changed in another tab.'), submission: error.response.data?.submission });
        setUploadError('A newer draft exists. Load it before uploading again.');
      } else {
        setUploadError(getOnlineAssessmentError(error, 'Unable to upload this attachment.'));
      }
    } finally {
      uploadingRef.current = false;
      setUploadingQuestionId('');
      setUploadProgress(0);
    }
  };

  const handleSubmit = async () => {
    if (submitting || locked) return;
    setSubmitError('');
    if (unansweredQuestions.length) {
      setUnansweredIds(unansweredQuestions.map((question) => question.id));
      setSubmitError(`Answer every question before submitting. ${unansweredQuestions.length} question(s) still need an answer.`);
      setConfirmOpen(false);
      goToQuestion(questions.findIndex((question) => question.id === unansweredQuestions[0].id));
      return;
    }
    setSubmitting(true);
    try {
      const saved = await flushDraft();
      if (!saved) {
        setSubmitError('Your answers could not be saved. Retry autosave before submitting.');
        setConfirmOpen(false);
        return;
      }
      if (expiredRef.current) throw new Error('Your assessment time has ended.');
      const data = await onlineAssessmentApi.studentSubmit(assessmentId, versionRef.current);
      const receipt = data.receipt;
      submittedRef.current = true;
      clearBackup();
      setAttempt((current) => ({
        ...current,
        receipt,
        submission: {
          ...current.submission,
          status: 'submitted',
          submittedAt: receipt.submittedAt,
          isLate: receipt.isLate,
          version: versionRef.current + 1
        }
      }));
      setConfirmOpen(false);
      setSaveState('saved');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      if (error.response?.status === 400 && Array.isArray(error.response.data?.fields?.unanswered)) {
        const ids = error.response.data.fields.unanswered;
        setUnansweredIds(ids);
        setSubmitError(getOnlineAssessmentError(error, 'Answer every question before submitting.'));
        const firstIndex = questions.findIndex((question) => ids.includes(question.id));
        if (firstIndex >= 0) goToQuestion(firstIndex);
      } else if (error.response?.status === 409) {
        setConflict({ message: getOnlineAssessmentError(error, 'Your draft changed. Reload the latest version before submitting.'), submission: error.response.data?.submission });
        setSubmitError('Your draft changed. Load the latest version before submitting.');
      } else if (error.response?.status === 410) {
        expiredRef.current = true;
        setExpired(true);
        setSubmitError('Your assessment time has ended. If your submission was already received, reload this page to view its receipt.');
      } else {
        setSubmitError(getOnlineAssessmentError(error, 'Unable to submit your assessment. Please retry.'));
      }
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const loadLatestDraft = () => {
    clearBackup();
    setConflict(null);
    setSaveError('');
    setRetryKey((key) => key + 1);
  };

  const showPublishedResult = () => {
    if (!attempt?.result) return;
    window.requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      resultRef.current?.focus();
    });
  };

  const saveStatus = (() => {
    if (submitted) return { text: 'Submission locked', tone: 'locked', icon: <FaLock /> };
    if (expired) return { text: 'Time expired', tone: 'danger', icon: <FaClock /> };
    if (!isOnline || saveState === 'offline') return { text: 'Offline · answers kept on this device', tone: 'warning', icon: <FaWifi /> };
    if (saveState === 'saving') return { text: 'Saving answers…', tone: 'saving', icon: <FaSave /> };
    if (saveState === 'error') return { text: 'Autosave needs attention', tone: 'danger', icon: <FaExclamationTriangle /> };
    if (saveState === 'unsaved') return { text: 'Unsaved changes', tone: 'warning', icon: <FaClock /> };
    return {
      text: lastAutosavedAt ? `All answers saved · ${formatAssessmentDate(lastAutosavedAt, true)}` : 'All answers saved',
      tone: 'saved',
      icon: <FaCheckCircle />
    };
  })();

  const renderQuestionInput = (question, answer) => {
    const disabled = locked || Boolean(uploadingQuestionId);
    const invalid = unansweredIds.includes(question.id);
    if (question.type === 'multiple_choice') {
      return (
        <fieldset className={`${styles.optionsGroup} ${invalid ? styles.invalidGroup : ''}`} aria-describedby={invalid ? `unanswered-${question.id}` : undefined}>
          <legend className={styles.visuallyHidden}>Choose one answer</legend>
          {question.options.map((option, index) => (
            <label key={option.id} className={`${styles.optionRow} ${answer.selectedOption === option.id ? styles.optionSelected : ''}`}>
              <input
                type="radio"
                name={`question-${question.id}`}
                value={option.id}
                checked={answer.selectedOption === option.id}
                onChange={() => updateAnswer(question.id, { selectedOption: option.id })}
                disabled={disabled}
              />
              <span className={styles.optionLetter}>{String.fromCharCode(65 + index)}</span>
              <span>{option.text}</span>
            </label>
          ))}
        </fieldset>
      );
    }
    if (question.type === 'true_false') {
      const promptStatements = getTrueFalseStatements(question.prompt);
      if (promptStatements) {
        const selectedAnswers = parseTrueFalseAnswers(answer.selectedOption);
        return (
          <div className={`${styles.trueFalseStatements} ${invalid ? styles.invalidStatements : ''}`} aria-describedby={invalid ? `unanswered-${question.id}` : undefined}>
            {promptStatements.statements.map(({ id, text }, index) => (
              <fieldset className={styles.trueFalseStatementResponse} key={id}>
                <legend><span>{index + 1}.</span> {text}</legend>
                <div className={styles.trueFalseStatementChoices}>
                  {['true', 'false'].map((value) => (
                    <label key={value} className={styles.trueFalseStatementChoice}>
                      <input
                        type="radio"
                        name={`question-${question.id}-statement-${id}`}
                        value={value}
                        checked={selectedAnswers[id] === value}
                        onChange={() => updateAnswer(question.id, { selectedOption: JSON.stringify({ ...selectedAnswers, [id]: value }) })}
                        disabled={disabled}
                      />
                      <span>{value === 'true' ? 'True' : 'False'}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        );
      }
      return (
        <fieldset className={`${styles.optionsGroup} ${styles.trueFalseGroup} ${invalid ? styles.invalidGroup : ''}`} aria-describedby={invalid ? `unanswered-${question.id}` : undefined}>
          <legend className={styles.visuallyHidden}>Choose true or false</legend>
          {['true', 'false'].map((value) => (
            <label key={value} className={`${styles.optionRow} ${styles.trueFalseOption} ${answer.selectedOption === value ? styles.optionSelected : ''}`}>
              <input
                type="radio"
                name={`question-${question.id}`}
                value={value}
                checked={answer.selectedOption === value}
                onChange={() => updateAnswer(question.id, { selectedOption: value })}
                disabled={disabled}
              />
              <span>{value === 'true' ? 'True' : 'False'}</span>
            </label>
          ))}
        </fieldset>
      );
    }
    if (question.type === 'essay' || question.type === 'mathematics') {
      return (
        <RichTextEditor
          key={question.id}
          id={`answer-${question.id}`}
          label={`Answer for question ${currentIndex + 1}`}
          value={answer.text}
          onChange={(text) => updateAnswer(question.id, { text })}
          disabled={disabled}
          placeholder={question.type === 'mathematics' ? 'Write working, equations, or your final answer…' : 'Write your essay response…'}
        />
      );
    }
    if (question.type === 'programming') {
      return (
        <div className={styles.codeEditor}>
          <div className={styles.codeEditorHeader}><span>{question.codeLanguage || 'Code'}</span><span>{answer.text.length} characters</span></div>
          <textarea
            id={`answer-${question.id}`}
            aria-label={`Answer for question ${currentIndex + 1}`}
            value={answer.text}
            onChange={(event) => updateAnswer(question.id, { text: event.target.value })}
            disabled={disabled}
            spellCheck={false}
            maxLength={50000}
            className={styles.codeTextarea}
            placeholder="// Write your code here"
          />
        </div>
      );
    }
    if (question.type === 'diagram') {
      return (
        <>
          <AnswerCanvas
            onUpload={(file) => handleUpload(question.id, file)}
            disabled={disabled}
            uploading={uploadingQuestionId === question.id}
            uploadProgress={uploadProgress}
            hasExistingAttachment={Boolean(answer.attachment)}
          />
          {answer.attachment && <AttachmentViewer attachment={answer.attachment} label="saved drawing" />}
        </>
      );
    }
    if (question.type === 'file') {
      return (
        <div className={styles.fileField}>
          <label className={styles.fileDrop}>
            <FaFileUpload />
            <span><strong>Choose a file to upload</strong><small>PDF, Word, PowerPoint, Excel, text, CSV, PNG, JPEG, or WebP · up to 10 MB</small></span>
            <input
              id={`answer-${question.id}`}
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.png,.jpg,.jpeg,.webp"
              disabled={disabled}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) handleUpload(question.id, file);
              }}
            />
          </label>
          {uploadingQuestionId === question.id && (
            <div className={styles.fileProgress}>
              <div className={styles.progressTrack} role="progressbar" aria-label="File upload progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={uploadProgress}><span style={{ width: `${uploadProgress}%` }} /></div>
              <small>Uploading… {uploadProgress}%</small>
            </div>
          )}
          {answer.attachment && <AttachmentViewer attachment={answer.attachment} label="uploaded file" />}
        </div>
      );
    }
    return (
      <textarea
        id={`answer-${question.id}`}
        aria-label={`Answer for question ${currentIndex + 1}`}
        value={answer.text}
        onChange={(event) => updateAnswer(question.id, { text: event.target.value })}
        disabled={disabled}
        maxLength={50000}
        rows={6}
        className={styles.shortAnswer}
        placeholder="Write your answer…"
      />
    );
  };

  if (loading) {
    return (
      <div className={styles.attemptPage}>
        <div className={styles.loadingScreen} role="status"><FaClock className={styles.spinner} /> Loading your assessment…</div>
      </div>
    );
  }

  if (loadError || !attempt || !assessment) {
    return (
      <div className={styles.attemptPage}>
        <header className={styles.attemptHeader}><button type="button" className={styles.backButton} onClick={() => navigate('/student?tab=online-assessments')}><FaArrowLeft /> Online Assessments</button></header>
        <main className={styles.errorScreen}>
          <FaExclamationTriangle />
          <h1>Unable to open this assessment</h1>
          <p role="alert">{loadError || 'The assessment is unavailable.'}</p>
          <div><button type="button" className={styles.primaryButton} onClick={() => setRetryKey((key) => key + 1)}><FaRedo /> Retry</button><button type="button" className={styles.secondaryButton} onClick={() => navigate('/student?tab=online-assessments')}>Back to assessments</button></div>
        </main>
      </div>
    );
  }

  return (
    <div className={styles.attemptPage}>
      <header className={styles.attemptHeader}>
        <button type="button" className={styles.backButton} onClick={leaveAssessment}><FaArrowLeft /> Online Assessments</button>
        <div className={styles.headerBrand}><span>Mubuga Technical Secondary School</span><strong>Online Assessment</strong></div>
        <div className={`${styles.timer} ${remainingSeconds !== null && remainingSeconds <= 300 ? styles.timerWarning : ''} ${expired ? styles.timerExpired : ''}`} role="timer" aria-live="off" aria-label={remainingSeconds === null ? 'No individual time limit' : `${formatCountdown(remainingSeconds)} remaining`}>
          <FaClock /><span><small>{submitted ? 'Submitted' : expired ? 'Time is up' : 'Time remaining'}</small><strong>{submitted ? 'Locked' : expired ? '00:00:00' : remainingSeconds === null ? formatDuration(assessment.durationMinutes) : formatCountdown(remainingSeconds)}</strong></span>
        </div>
      </header>

      <main className={styles.attemptMain}>
        {(!isOnline || saveState === 'offline') && !submitted && (
          <div className={`${styles.banner} ${styles.warningBanner}`} role="status"><FaWifi /><span>You are offline. Answers are kept on this device and will retry when your connection returns.</span>{isOnline && <button type="button" onClick={() => persistDraftRef.current?.()}>Retry now</button>}</div>
        )}
        {saveError && !submitted && (
          <div className={`${styles.banner} ${styles.errorBanner}`} role="alert"><FaExclamationTriangle /><span>{saveError}</span><button type="button" onClick={() => persistDraftRef.current?.()} disabled={saveState === 'saving'}>Retry autosave</button></div>
        )}
        {uploadError && <div className={`${styles.banner} ${styles.errorBanner}`} role="alert"><FaExclamationTriangle /><span>{uploadError}</span></div>}
        {conflict && (
          <div className={`${styles.banner} ${styles.errorBanner}`} role="alert"><FaExclamationTriangle /><span>{conflict.message} Loading the latest draft will replace unsaved changes in this tab.</span><button type="button" onClick={loadLatestDraft}>Load latest draft</button></div>
        )}
        {expired && !submitted && (
          <div className={`${styles.banner} ${styles.errorBanner}`} role="alert"><FaClock /><span>Your assessment time has ended. Answers saved before expiry are retained, but no further changes can be made.</span><button type="button" onClick={leaveAssessment}>Back to assessments</button></div>
        )}
        {submitError && <div className={`${styles.banner} ${styles.errorBanner}`} role="alert"><FaExclamationTriangle /><span>{submitError}</span></div>}
        {resultNotice && <div className={`${styles.banner} ${styles.infoBanner}`} role="status">{resultNotice}</div>}

        <section className={styles.assessmentIntro}>
          <div>
            <div className={styles.intudioMeta}><StatusBadge tone={submitted ? 'blue' : expired ? 'red' : 'green'}>{submitted ? 'Submitted' : expired ? 'Expired' : assessment.status === 'open' ? 'In progress' : assessment.status}</StatusBadge><span>{assessment.assessmentType} · {assessment.assessmentNumber} · {assessment.term}</span></div>
            <h1>{assessment.title}</h1>
            <p className={styles.subjectLine}>{assessment.module} · {assessment.className}{assessment.topic ? ` · ${assessment.topic}` : ''}</p>
            <HtmlContent html={assessment.description} className={styles.assessmentDescription} />
          </div>
          <dl className={styles.assessmentFacts}><div><dt>Marks</dt><dd>{assessment.maximumMarks}</dd></div><div><dt>Questions / statements</dt><dd>{totalAnswerItems}</dd></div><div><dt>Duration</dt><dd>{formatDuration(assessment.durationMinutes)}</dd></div><div><dt>Deadline</dt><dd>{formatAssessmentDate(assessment.deadlineAt, true)}</dd></div></dl>
        </section>

        <div className={styles.saveStatusRow}>
          <div className={`${styles.saveStatus} ${styles[`save_${saveStatus.tone}`]}`} role="status" aria-live="polite">{saveStatus.icon}<span>{saveStatus.text}</span></div>
          {!submitted && !expired && <span className={styles.answerProgress}>{answeredAnswerItems}/{totalAnswerItems} answered · Draft v{version}</span>}
        </div>

        {attempt.receipt && <ReceiptView receipt={attempt.receipt} assessment={assessment} onBack={() => navigate('/student?tab=online-assessments')} showResult={Boolean(attempt.result)} onShowResult={showPublishedResult} />}
        {requestedView === 'result' && attempt.result && <PublishedResultView result={attempt.result} assessment={assessment} questions={questions} resultRef={resultRef} />}
        {submitted && !requestedView && attempt.result && (
          <div className={styles.resultAvailable}><FaTrophy /><span><strong>Your result is published.</strong> Review your score, correct answers, rubric, and teacher feedback.</span><button type="button" className={styles.primaryButton} onClick={() => navigate(`/student/assessments/${assessmentId}?view=result`)}>View result</button></div>
        )}

        <div className={styles.attemptLayout}>
          <section className={`${styles.questionCard} ${currentTrueFalseStatements ? styles.trueFalseAssessmentCard : ''}`} aria-labelledby="current-question-heading">
            {currentQuestion && (
              <>
                <header className={styles.questionHeader}>
                  <div><span>Question {currentIndex + 1} of {questions.length}{currentTrueFalseStatements ? ` · ${currentTrueFalseStatements.statements.length} statements` : ''}</span><h2 id="current-question-heading" ref={questionHeadingRef} tabIndex={-1}>{currentQuestion.type.replace(/_/g, ' ')}</h2></div>
                  <span className={styles.questionMarks}>{currentQuestion.marks} marks</span>
                </header>
                {currentTrueFalseStatements ? (
                  currentTrueFalseStatements.introduction && <p className={styles.trueFalseIntroduction}>{currentTrueFalseStatements.introduction}</p>
                ) : <HtmlContent html={currentQuestion.prompt} className={styles.questionPrompt} />}
                {currentQuestion.codeLanguage && currentQuestion.type === 'programming' && <p className={styles.languageHint}>Language: {currentQuestion.codeLanguage}</p>}
                <div className={styles.answerArea}>
                  {locked ? <LockedAnswer question={currentQuestion} answer={currentAnswer} /> : renderQuestionInput(currentQuestion, currentAnswer || createAnswer())}
                </div>
                {unansweredIds.includes(currentQuestion.id) && <p className={styles.unansweredError} id={`unanswered-${currentQuestion.id}`} role="alert">This question still needs an answer.</p>}
                {locked && <div className={styles.lockedNotice}><FaLock /> {submitted ? 'Submitted answers are locked and cannot be changed.' : 'Answers are locked because the assessment time has ended.'}</div>}
              </>
            )}
          </section>

          <aside className={styles.paletteCard} aria-label="Question navigation">
            <div className={styles.paletteHeader}><h2>Question palette</h2><span>{questions.length - unansweredQuestions.length}/{questions.length}</span></div>
            <div className={styles.paletteGrid}>
              {questions.map((question, index) => {
                const answered = isAnswerComplete(question, answers[question.id]);
                return (
                  <button
                    type="button"
                    key={question.id}
                    className={`${styles.paletteButton} ${answered ? styles.paletteAnswered : ''} ${index === currentIndex ? styles.paletteCurrent : ''} ${unansweredIds.includes(question.id) ? styles.paletteInvalid : ''}`}
                    aria-label={`Question ${index + 1}, ${answered ? 'answered' : 'unanswered'}${index === currentIndex ? ', current' : ''}`}
                    aria-current={index === currentIndex ? 'step' : undefined}
                    onClick={() => goToQuestion(index)}
                  >
                    {answered && <FaCheck />}{index + 1}
                  </button>
                );
              })}
            </div>
            <div className={styles.paletteLegend}><span><i className={styles.legendAnswered} /> Answered</span><span><i /> Unanswered</span></div>
            {!submitted && !expired && (
              <button type="button" className={styles.finalSubmitButton} onClick={() => setConfirmOpen(true)} disabled={submitting}><FaReceipt /> Final submit</button>
            )}
            {submitted && <p className={styles.paletteLocked}><FaLock /> Submission complete</p>}
          </aside>
        </div>

        {!submitted && !expired && (
          <footer className={styles.attemptFooter}>
            <button type="button" className={styles.secondaryButton} onClick={() => goToQuestion(currentIndex - 1)} disabled={currentIndex === 0}><FaArrowLeft /> Previous</button>
            <span>Question {currentIndex + 1} of {questions.length}</span>
            {currentIndex < questions.length - 1 ? (
              <button type="button" className={styles.primaryButton} onClick={() => goToQuestion(currentIndex + 1)}>Next <FaArrowRight /></button>
            ) : (
              <button type="button" className={styles.primaryButton} onClick={() => setConfirmOpen(true)} disabled={submitting}>Review & submit <FaArrowRight /></button>
            )}
          </footer>
        )}
      </main>

      {confirmOpen && (
        <ConfirmDialog
          title="Submit your assessment?"
          description="This is your final submission. Your answers will be locked and sent to your teacher."
          confirmLabel={submitting ? 'Submitting…' : 'Submit assessment'}
          cancelLabel="Keep working"
          onConfirm={handleSubmit}
          onClose={() => !submitting && setConfirmOpen(false)}
          busy={submitting}
        >
          <div className={styles.confirmSummary}>
            <p><FaCheckCircle /> {answeredAnswerItems} of {totalAnswerItems} answers completed</p>
            {unansweredQuestions.length > 0 && <p className={styles.confirmWarning}><FaExclamationTriangle /> {unansweredQuestions.length} unanswered question(s): {unansweredQuestions.map((question) => questions.indexOf(question) + 1).join(', ')}</p>}
            <p>Make sure your answers are complete. You cannot edit them after submitting.</p>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
};

export default StudentAssessmentAttempt;
