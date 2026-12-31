import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FaClipboardList,
  FaExclamationTriangle,
  FaHistory,
  FaInfoCircle,
  FaMobileAlt,
  FaPaperPlane,
  FaSyncAlt,
  FaTrashAlt,
  FaUsers
} from 'react-icons/fa';
import api from '../services/api';
import { sendParentSmsBroadcast } from '../services/parentSmsGateway';
import styles from './ParentSmsComposer.module.css';

const normalizePhone = (value) => String(value || '').trim().replace(/[^\d+]/g, '');
const phoneKey = (value) => {
  const digits = normalizePhone(value).replace(/\D/g, '');
  return digits.startsWith('2507') ? '0' + digits.slice(3) : digits;
};
const compareNames = (left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
const formatSmsValue = (value) => (Number.isFinite(value) ? String(Number(value.toFixed(1))) : '—');

const buildReportSms = (draft, language) => {
  const summary = draft.reportSummary || {};
  const reportLink = draft.reportSharePath
    ? new URL(draft.reportSharePath, window.location.origin).toString()
    : '';
  const toPercent = (value, maximum, suppliedPercentage) => {
    const percentageValue = Number.isFinite(suppliedPercentage)
      ? suppliedPercentage
      : Number.isFinite(value) && Number.isFinite(maximum) && maximum > 0
        ? (value / maximum) * 100
        : null;
    return Number.isFinite(percentageValue) ? Math.round(percentageValue) + '%' : '';
  };
  const percentage = toPercent(summary.obtainedMarks, summary.maximumMarks, summary.percentage);
  const position = Number.isFinite(summary.position)
    ? formatSmsValue(summary.position) + (Number.isFinite(summary.classSize) && summary.classSize > 0 ? '/' + formatSmsValue(summary.classSize) : '')
    : '';
  const behaviourMarks = Number.isFinite(summary.behaviourObtainedMarks) && Number.isFinite(summary.behaviourMaximumMarks)
    ? formatSmsValue(summary.behaviourObtainedMarks) + '/' + formatSmsValue(summary.behaviourMaximumMarks)
    : '';
  const positionRank = position ? Number(position.split('/')[0]) : null;
  const positionText = position
    ? positionRank === 1 ? 'yabaye uwa mbere (' + position + ')' : 'umwanya wa ' + position
    : '';
  const studentName = draft.studentName || 'your child';
  const term = draft.reportTerm || 'report';
  const linkText = reportLink || 'Open the school portal to view the full report.';

  if (language === 'rw') {
    const details = [
      positionText,
      percentage ? 'amanota: ' + percentage : '',
      behaviourMarks ? 'imyitwarire (conduite): ' + behaviourMarks : ''
    ].filter(Boolean).join(', ');
    return 'Mubuga TSS: Umwana wanyu ' + studentName + (details ? ' ' + details : '')
      + '. Ukeneye andi makuru, fungura raporo yose hano: ' + linkText + ' (ihuza izarangira mu minsi 30).';
  }
  if (language === 'fr') {
    const details = [
      percentage ? 'résultat ' + percentage : '',
      position ? 'rang ' + position : '',
      behaviourMarks ? 'conduite ' + behaviourMarks : ''
    ].filter(Boolean).join(', ');
    return 'Mubuga Technical Secondary School : le bulletin de ' + studentName + ' pour ' + term + ' est prêt'
      + (details ? ' : ' + details : '') + '. Bulletin complet : ' + linkText + ' (lien valable 30 jours).';
  }
  const details = [
    percentage ? 'score ' + percentage : '',
    position ? 'class position ' + position : '',
    behaviourMarks ? 'behaviour marks ' + behaviourMarks : ''
  ].filter(Boolean).join('; ');
  return 'Mubuga Technical Secondary School: ' + studentName + '’s ' + term + ' report is ready'
    + (details ? ': ' + details : '') + '. Full report: ' + linkText + ' (link expires in 30 days).';
};

const getLegacyDeductionDetails = (draft) => {
  if (Number.isFinite(draft.deductionDetails?.points) && draft.deductionDetails.reason) return draft.deductionDetails;
  const source = String(draft.message || '');
  if (draft.language === 'rw') {
    const prefix = 'Mubuga Technical Secondary School: Twagabanyije amanota ya ' + draft.studentName + ' ho amanota ';
    if (source.startsWith(prefix)) {
      const remainder = source.slice(prefix.length);
      const contextMarker = ' kubera ';
      const contextStart = remainder.indexOf(contextMarker);
      const reasonMarker = '. Impamvu: ';
      const reasonStart = remainder.indexOf(reasonMarker, contextStart + contextMarker.length);
      if (contextStart >= 0 && reasonStart >= 0) {
        return {
          points: Number(remainder.slice(0, contextStart)),
          contextRw: remainder.slice(contextStart + contextMarker.length, reasonStart),
          context: '',
          reason: remainder.slice(reasonStart + reasonMarker.length).replace(/\. Mutwandikire cyangwa muduhamagare niba mukeneye ibisobanuro birambuye\.$/, '')
        };
      }
    }
  }
  const prefix = source.match(/^Mubuga Technical Secondary School:\s+([\d.]+)\s+marks?\s+(?:was|were) deducted from\s+/i);
  if (!prefix) return null;
  const remainder = source.slice(prefix[0].length);
  const studentContextSplit = remainder.indexOf("'s ");
  if (studentContextSplit < 0) return null;
  const contextStart = studentContextSplit + 3;
  const reasonMarker = '. Reason: ';
  const reasonStart = remainder.indexOf(reasonMarker, contextStart);
  if (reasonStart < 0) return null;
  const reason = remainder.slice(reasonStart + reasonMarker.length).replace(/\. Please contact the school if you need more information\.$/, '');
  return {
    points: Number(prefix[1]),
    context: remainder.slice(contextStart, reasonStart),
    contextRw: draft.deductionDetails?.contextRw || '',
    reason
  };
};

const buildDisciplineSms = (draft, language) => {
  const details = getLegacyDeductionDetails(draft);
  if (!details) return draft.message || '';
  const points = formatSmsValue(details.points);
  const pointLabel = points + (details.points === 1 ? ' mark' : ' marks');
  const behaviourPointLabel = points + (details.points === 1 ? ' behaviour mark' : ' behaviour marks');
  const context = language === 'rw' && details.contextRw ? details.contextRw : details.context;
  if (language === 'rw') {
    return 'Mubuga TSS: Umwana wanyu ' + draft.studentName + ' yakuwemo amanota ' + points
      + ' y\'imyitwarire kubera ' + details.reason + '.';
  }
  if (language === 'fr') {
    return 'Mubuga Technical Secondary School : ' + pointLabel + ' ont été déduits du résultat de '
      + draft.studentName + (context ? ' (' + context + ')' : '') + '. Motif : ' + details.reason
      + '. Veuillez contacter l’école pour plus d’informations.';
  }
  const parentGreeting = draft.parentGuardianName ? 'Dear ' + draft.parentGuardianName : 'Dear Parent/Guardian';
  return parentGreeting + ', this is Mubuga Technical Secondary School. Your child ' + draft.studentName
    + ' had ' + behaviourPointLabel + ' deducted. Reason: ' + details.reason
    + '. Please contact the school if you need more information.';
};

const buildManualDisciplineSms = ({ student, category, details, language }) => {
  const parentGreeting = student.parentGuardianName
    ? (language === 'fr' ? 'Bonjour ' + student.parentGuardianName : language === 'rw' ? 'Mubyeyi ' + student.parentGuardianName : 'Dear Parent/Guardian, ' + student.parentGuardianName)
    : (language === 'fr' ? 'Bonjour, parent ou tuteur' : language === 'rw' ? 'Mubyeyi cyangwa umurera' : 'Dear Parent/Guardian');
  const studentLabel = student.studentName + (student.className ? ' (' + student.className + ')' : '');
  if (language === 'rw') {
    return parentGreeting + ', ishuri rirakumenyesha ku bijyanye na ' + category.toLowerCase()
      + ' by’umunyeshuri ' + studentLabel + '. ' + details + ' Waduhamagara niba ukeneye ibisobanuro birambuye.';
  }
  if (language === 'fr') {
    return parentGreeting + ', le collège vous contacte au sujet d’une question de '
      + category.toLowerCase() + ' concernant ' + studentLabel + '. ' + details
      + ' Veuillez contacter l’école pour plus d’informations.';
  }
  return parentGreeting + ', Mubuga Technical Secondary School is contacting you regarding a '
    + category.toLowerCase() + ' matter involving ' + studentLabel + '. ' + details
    + ' Please contact the school if you need more information.';
};

const getSmsLanguageLabel = (language) => ({ en: 'English', rw: 'Kinyarwanda', fr: 'French', custom: 'Custom message' }[language] || 'Choose language');

const getParentRecipients = (students) => {
  const recipients = new Map();
  students.forEach((student) => {
    const phone = normalizePhone(student.parentGuardianPhone);
    if (!phone) return;
    const key = phone.replace(/\D/g, '');
    if (!key) return;
    const current = recipients.get(key) || {
      phone,
      name: student.parentGuardianName || 'Parent of ' + student.studentName,
      students: [],
      studentIds: [],
      classNames: []
    };
    current.students.push(student.studentName);
    current.studentIds.push(String(student._id));
    if (student.className && !current.classNames.includes(student.className)) current.classNames.push(student.className);
    recipients.set(key, current);
  });
  return [...recipients.values()].sort((left, right) => left.name.localeCompare(right.name));
};

const ParentSmsComposer = ({
  mode = 'headmaster',
  reportShareDraft = null,
  onReportDraftHandled = () => {},
  pendingRequest = null,
  onPendingRequestHandled = () => {}
}) => {
  const disciplineMode = mode === 'discipline';
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingError, setPendingError] = useState('');
  const [pendingNotice, setPendingNotice] = useState('');
  const [activeTab, setActiveTab] = useState('compose');
  const [className, setClassName] = useState('');
  const [pendingClassName, setPendingClassName] = useState('');
  const [focusedDraftIds, setFocusedDraftIds] = useState([]);
  const [pendingDrafts, setPendingDrafts] = useState([]);
  const [sentHistory, setSentHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [studentClassName, setStudentClassName] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentId, setStudentId] = useState('');
  const [category, setCategory] = useState('Behaviour');
  const [message, setMessage] = useState('');
  const [details, setDetails] = useState('');
  const [broadcastStatus, setBroadcastStatus] = useState(null);
  const [pendingSmsLanguage, setPendingSmsLanguage] = useState(() => (mode === 'discipline' ? '' : 'en'));
  const [pendingReasonOverrides, setPendingReasonOverrides] = useState({});
  const [pendingReasonEdits, setPendingReasonEdits] = useState({});
  const sendInProgress = useRef(false);

  const reportLinks = useMemo(() => (reportShareDraft?.shareLinks || []).map((item) => ({
    ...item,
    shareUrl: new URL(item.sharePath, window.location.origin).toString()
  })), [reportShareDraft]);

  useEffect(() => {
    if (disciplineMode || !reportShareDraft?.shareLinks?.length) return;
    setClassName(reportShareDraft.className || '');
    setPendingClassName(reportShareDraft.className || '');
    setFocusedDraftIds((reportShareDraft.pendingDrafts || []).map((draft) => String(draft._id)));
    setActiveTab('pending');
    onReportDraftHandled();
  }, [disciplineMode, onReportDraftHandled, reportShareDraft]);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/student-directory/parent-contacts');
      setStudents(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load parent contacts.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPendingDrafts = useCallback(async () => {
    setPendingLoading(true);
    setPendingError('');
    try {
      const endpoint = disciplineMode
        ? '/dean-discipline/parent-sms/drafts'
        : '/reports/learner-cards/parent-sms/drafts';
      const { data } = await api.get(endpoint);
      setPendingDrafts(Array.isArray(data?.drafts) ? data.drafts : Array.isArray(data) ? data : []);
    } catch (requestError) {
      setPendingError(requestError.response?.data?.message || 'Unable to load pending parent messages.');
    } finally {
      setPendingLoading(false);
    }
  }, [disciplineMode]);

  const loadSentHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const { data } = await api.get('/parent-sms/history');
      setSentHistory(Array.isArray(data?.history) ? data.history : []);
    } catch (requestError) {
      setHistoryError(requestError.response?.data?.message || 'Unable to load sent message history.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    if (disciplineMode || activeTab === 'pending') loadPendingDrafts();
  }, [activeTab, disciplineMode, loadPendingDrafts]);

  useEffect(() => {
    if (activeTab === 'history') loadSentHistory();
  }, [activeTab, loadSentHistory]);

  useEffect(() => {
    if (!disciplineMode || !pendingRequest?.requestKey) return;
    setActiveTab('pending');
    setPendingClassName(pendingRequest.className || '');
    setFocusedDraftIds((pendingRequest.draftIds || []).map(String));
    onPendingRequestHandled();
  }, [disciplineMode, pendingRequest, onPendingRequestHandled]);

  const classes = useMemo(() => [...new Set(students.map((student) => student.className).filter(Boolean))]
    .sort(compareNames), [students]);
  const classStudents = useMemo(() => students.filter((student) => !className || student.className === className), [className, students]);
  const recipients = useMemo(() => getParentRecipients(classStudents), [classStudents]);
  const reportShareActive = !disciplineMode && reportLinks.length > 0;
  const visibleRecipients = useMemo(() => reportShareActive
    ? recipients.filter((recipient) => recipient.studentIds.some((id) => reportLinks.some((link) => String(link.studentDbId) === id)))
    : recipients, [recipients, reportLinks, reportShareActive]);
  const selectedStudent = useMemo(() => students.find((student) => student._id === studentId), [studentId, students]);
  const studentsInSelectedClass = useMemo(() => students
    .filter((student) => student.className === studentClassName)
    .sort((left, right) => compareNames(left.studentName, right.studentName)), [studentClassName, students]);
  const filteredStudentsInSelectedClass = useMemo(() => {
    const query = studentSearch.trim().toLowerCase();
    if (!query) return studentsInSelectedClass;
    return studentsInSelectedClass.filter((student) => (
      `${student.studentName || ''} ${student.studentId || ''}`.toLowerCase().includes(query)
    ));
  }, [studentSearch, studentsInSelectedClass]);
  const selectedPhone = normalizePhone(selectedStudent?.parentGuardianPhone);
  const studentMessage = selectedStudent && details.trim() && pendingSmsLanguage
    ? buildManualDisciplineSms({ student: selectedStudent, category, details: details.trim(), language: pendingSmsLanguage })
    : '';

  const messageForRecipient = (recipient) => {
    const matchingLinks = reportLinks.filter((link) => recipient.studentIds.includes(String(link.studentDbId)));
    const linksText = matchingLinks.map((link) => link.studentName + ': ' + link.shareUrl).join('\n');
    return [message.trim(), linksText].filter(Boolean).join('\n');
  };

  const sendGatewayMessages = async ({ recipientsToSend, scope, reportTerm, pendingMessage }) => {
    if (sendInProgress.current) return;
    if (!recipientsToSend.length) {
      setBroadcastStatus({ type: 'error', message: 'Add a message and choose parents with valid phone numbers.' });
      return;
    }
    sendInProgress.current = true;
    setBroadcastStatus({
      type: 'pending',
      message: pendingMessage || `Sending SMS to ${recipientsToSend.length} parent phone number${recipientsToSend.length === 1 ? '' : 's'}…`
    });
    try {
      const result = await sendParentSmsBroadcast({ scope, recipients: recipientsToSend, reportTerm });
      setBroadcastStatus({ type: result.status, message: result.message, recipientCount: result.recipientCount });
      if (result.acceptedCount > 0) loadSentHistory();
      return result;
    } catch (requestError) {
      setBroadcastStatus({
        type: 'error',
        message: requestError.response?.data?.message || requestError.message || 'Unable to send this SMS broadcast.'
      });
      return null;
    } finally {
      sendInProgress.current = false;
    }
  };

  const handleBulkSend = async () => {
    const broadcastRecipients = visibleRecipients
      .map((recipient) => ({
        phone: recipient.phone,
        message: messageForRecipient(recipient),
        parentGuardianName: recipient.name,
        studentNames: recipient.students,
        studentIds: recipient.studentIds,
        className: className || recipient.classNames.join(', '),
        category: reportShareActive ? 'Report card' : 'School message',
        language: 'custom',
        sourceType: reportShareActive ? 'generated-report' : 'broadcast',
        reportTerm: reportShareActive ? reportShareDraft?.term : ''
      }))
      .filter((recipient) => recipient.phone && recipient.message);
    await sendGatewayMessages({
      scope: className ? { type: 'class', className } : { type: 'school' },
      recipientsToSend: broadcastRecipients,
      reportTerm: reportShareActive ? reportShareDraft?.term : undefined
    });
  };

  const getPendingReason = (draft) => {
    const savedDetails = getLegacyDeductionDetails(draft);
    return pendingReasonOverrides[String(draft._id)]?.[pendingSmsLanguage] ?? savedDetails?.reason ?? '';
  };

  const getPendingReasonEdit = (draft) => {
    return pendingReasonEdits[String(draft._id)]?.[pendingSmsLanguage] ?? getPendingReason(draft);
  };

  const hasUnappliedPendingReasonEdit = (draft) => getPendingReasonEdit(draft) !== getPendingReason(draft);

  const pendingReasonNeedsTranslation = (draft) => {
    const details = getLegacyDeductionDetails(draft);
    if (!disciplineMode || !pendingSmsLanguage || !details) return false;
    const sourceLanguage = draft.language || 'en';
    const translatedReason = pendingReasonOverrides[String(draft._id)]?.[pendingSmsLanguage];
    return sourceLanguage !== pendingSmsLanguage
      && (typeof translatedReason !== 'string'
        || !translatedReason.trim()
        || translatedReason.trim() === String(details.reason || '').trim());
  };

  const applyPendingReasonEdit = (draft) => {
    const draftId = String(draft._id);
    const reason = getPendingReasonEdit(draft);
    setPendingReasonOverrides((current) => ({
      ...current,
      [draftId]: { ...current[draftId], [pendingSmsLanguage]: reason }
    }));
  };

  const getPendingMessage = (draft) => {
    if (!pendingSmsLanguage) return '';
    if (draft.sourceType === 'generated-report' || draft.reportSharePath) {
      return buildReportSms(draft, pendingSmsLanguage);
    }
    const savedDetails = getLegacyDeductionDetails(draft);
    if (!savedDetails) return buildDisciplineSms(draft, pendingSmsLanguage);
    return buildDisciplineSms({
      ...draft,
      deductionDetails: { ...savedDetails, reason: getPendingReason(draft) }
    }, pendingSmsLanguage);
  };

  const handlePendingBroadcast = async (drafts, scope) => {
    if (!pendingSmsLanguage) {
      setBroadcastStatus({ type: 'error', message: 'Choose the SMS language before sending.' });
      return;
    }
    const recipientsByPhone = new Map();
    drafts.forEach((draft) => {
      const phone = normalizePhone(draft.parentGuardianPhone);
      const phoneKey = phone.replace(/\D/g, '');
      if (!phoneKey) return;
      const current = recipientsByPhone.get(phoneKey) || { phone, message: '' };
      current.message = [current.message, getPendingMessage(draft)].filter(Boolean).join('\n\n');
      current.parentGuardianName = current.parentGuardianName || draft.parentGuardianName || '';
      current.studentNames = [...new Set([...(current.studentNames || []), draft.studentName].filter(Boolean))];
      current.studentIds = [...new Set([...(current.studentIds || []), draft.studentId].filter(Boolean))];
      current.className = current.className || draft.className || '';
      current.category = [...new Set([...(current.category ? current.category.split(', ') : []), draft.category].filter(Boolean))].join(', ');
      current.language = pendingSmsLanguage;
      current.sourceType = drafts.every((item) => item.sourceType === 'generated-report') ? 'generated-report' : disciplineMode ? 'behaviour' : 'broadcast';
      current.reportTerm = current.reportTerm || draft.reportTerm || '';
      recipientsByPhone.set(phoneKey, current);
    });
    const recipientsToSend = [...recipientsByPhone.values()];
    if (!recipientsToSend.length) {
      setBroadcastStatus({ type: 'error', message: 'No parent phone numbers are recorded for these pending reports.' });
      return;
    }
    const result = await sendGatewayMessages({
      scope,
      recipientsToSend,
      reportTerm: drafts[0]?.reportTerm,
      pendingMessage: `Sending pending SMS messages to ${recipientsToSend.length} unique parent phone number${recipientsToSend.length === 1 ? '' : 's'}…`
    });
    const acceptedPhones = new Set((result?.acceptedPhones || []).map(phoneKey));
    const acceptedDrafts = drafts.filter((draft) => acceptedPhones.has(phoneKey(draft.parentGuardianPhone)));
    await Promise.all(acceptedDrafts.map((draft) => markDraftHandled(draft)));
  };

  const getUniquePhoneCount = (drafts) => new Set(drafts
    .map((draft) => normalizePhone(draft.parentGuardianPhone).replace(/\D/g, ''))
    .filter(Boolean)).size;

  const pendingClasses = useMemo(() => [...new Set([
    ...students.map((student) => student.className),
    ...pendingDrafts.map((draft) => draft.className)
  ].filter(Boolean))].sort(compareNames), [students, pendingDrafts]);
  const filteredDrafts = useMemo(() => pendingDrafts.filter((draft) => {
    if (pendingClassName && draft.className !== pendingClassName) return false;
    if (focusedDraftIds.length && !focusedDraftIds.includes(String(draft._id))) return false;
    return true;
  }), [focusedDraftIds, pendingClassName, pendingDrafts]);
  const pendingGroups = useMemo(() => {
    const groups = new Map();
    filteredDrafts.forEach((draft) => {
      const name = draft.className || 'Class not recorded';
      const group = groups.get(name) || [];
      group.push(draft);
      groups.set(name, group);
    });
    return [...groups.entries()]
      .sort(([left], [right]) => compareNames(left, right))
      .map(([name, drafts]) => [
        name,
        [...drafts].sort((left, right) => compareNames(left.studentName || '', right.studentName || ''))
      ]);
  }, [filteredDrafts]);

  const markDraftHandled = async (draft) => {
    setPendingError('');
    setPendingNotice('');
    try {
      const endpoint = disciplineMode
        ? '/dean-discipline/parent-sms/drafts/'
        : '/reports/learner-cards/parent-sms/drafts/';
      await api.delete(endpoint + draft._id);
      setPendingDrafts((current) => current.filter((item) => String(item._id) !== String(draft._id)));
      setFocusedDraftIds((current) => current.filter((id) => id !== String(draft._id)));
      setPendingNotice('Removed ' + draft.studentName + ' from Pending.');
    } catch (requestError) {
      setPendingError(requestError.response?.data?.message || 'Unable to remove this pending message.');
    }
  };

  return (
    <section className={`${styles.workspace} ${disciplineMode ? styles.disciplineWorkspace : ''}`} aria-labelledby="parent-sms-title">
      <header className={styles.header}>
        <span className={styles.headerIcon}><FaMobileAlt /></span>
        <div>
          <span className={styles.eyebrow}>{disciplineMode ? 'Parent communication' : 'School communication'}</span>
          <h2 id="parent-sms-title">{disciplineMode ? 'Behaviour and discipline SMS' : 'Send SMS to parents'}</h2>
          <p>{disciplineMode
            ? 'Send a private parent notice or review messages saved after mark deductions.'
            : 'Send a message to all parents or choose a class for a bulk broadcast.'}</p>
        </div>
        <button type="button" className={styles.refreshButton} onClick={() => { loadContacts(); loadPendingDrafts(); loadSentHistory(); }} disabled={loading || pendingLoading || historyLoading}>
          <FaSyncAlt className={loading || pendingLoading || historyLoading ? styles.spin : ''} /> Refresh
        </button>
      </header>

      <div className={styles.infoNote} role="note"><FaInfoCircle /><span>{disciplineMode
        ? 'Choose one student and an SMS language. Messages send only to that student’s parent; pending notices stay private to each student.'
        : 'Send message contacts only that card’s parent. Broadcast this class sends to each unique parent phone number. The pending list stays visible while unsent drafts remain.'}</span></div>
      {reportShareActive && <div className={styles.shareLinkNote} role="status"><FaInfoCircle /><span>Secure report links are included for the selected class and expire in 30 days. Each parent receives only the report links for their child or children. Anyone with a link can view that report, so ask parents to keep it private.</span></div>}
      {error && <p className={styles.error} role="alert"><FaExclamationTriangle /> {error}</p>}

      {!loading && (
        <div className={styles.disciplineTabs} role="tablist" aria-label="Parent SMS messages">
          <button type="button" role="tab" aria-selected={activeTab === 'compose'} className={activeTab === 'compose' ? styles.activeDisciplineTab : ''} onClick={() => setActiveTab('compose')}>
            <FaMobileAlt /> {disciplineMode ? 'Compose message' : 'Broadcast message'}
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'pending'} className={activeTab === 'pending' ? styles.activeDisciplineTab : ''} onClick={() => setActiveTab('pending')}>
            <FaClipboardList /> Pending {pendingDrafts.length > 0 && <span>{pendingDrafts.length}</span>}
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'history'} className={activeTab === 'history' ? styles.activeDisciplineTab : ''} onClick={() => setActiveTab('history')}>
            <FaHistory /> Sent history {sentHistory.length > 0 && <span>{sentHistory.length}</span>}
          </button>
        </div>
      )}

      {loading ? (
        <div className={styles.emptyState} role="status"><FaSyncAlt className={styles.spin} /> Loading parent contacts…</div>
      ) : activeTab === 'history' ? (
        <section className={styles.pendingPanel} aria-label="Sent parent SMS history">
          <div className={styles.pendingHeader}>
            <div className={styles.panelHeading}>
              <span><FaHistory /></span>
              <div><h3>Sent message history</h3><p>Messages accepted by the SchoolHub SMS gateway, newest first.</p></div>
            </div>
          </div>
          {historyError && <p className={styles.error} role="alert"><FaExclamationTriangle /> {historyError}</p>}
          {historyLoading ? <div className={styles.emptyState} role="status"><FaSyncAlt className={styles.spin} /> Loading sent message history…</div>
            : sentHistory.length ? <div className={styles.pendingList}>
              {sentHistory.map((item) => (
                <article className={styles.pendingDraft} key={item._id}>
                  <div className={styles.pendingDraftTop}>
                    <div>
                      <strong>{item.studentNames?.join(', ') || item.parentGuardianName || 'Parent message'}</strong>
                      <span>{[item.className, item.category, getSmsLanguageLabel(item.language)].filter(Boolean).join(' · ')}</span>
                    </div>
                    <time dateTime={item.sentAt}>{new Date(item.sentAt).toLocaleString()}</time>
                  </div>
                  <div className={styles.pendingGuardian}><span>Parent / guardian</span><strong>{item.parentGuardianName || 'Name not recorded'}</strong><span>{item.recipientPhone}</span></div>
                  <p className={styles.pendingMessage}>{item.message}</p>
                  <span className={styles.sentHistoryStatus}>Accepted and queued by SMS gateway</span>
                </article>
              ))}
            </div> : <div className={styles.emptyState}>No parent messages have been accepted by the SMS gateway yet.</div>}
        </section>
      ) : activeTab === 'pending' ? (
        <section className={styles.pendingPanel} aria-label="Pending parent messages">
          <div className={styles.pendingHeader}>
            <div className={styles.panelHeading}>
              <span><FaUsers /></span>
              <div><h3>Pending parent messages</h3><p>{disciplineMode ? 'Choose a language, review each saved message, then send it directly to that student’s parent.' : 'Generated report messages are grouped by class. Send reports to a class or an individual parent.'}</p></div>
            </div>
            <div className={styles.pendingControls}>
              <label className={styles.pendingLanguageFilter}>SMS language <span className={styles.requiredLanguage}>Required before sending</span>
                <select value={pendingSmsLanguage} onChange={(event) => { setPendingSmsLanguage(event.target.value); setBroadcastStatus(null); }}>
                  <option value="">Choose a language</option>
                  <option value="en">English</option>
                  <option value="rw">Kinyarwanda</option>
                  <option value="fr">French</option>
                </select>
              </label>
              <label className={styles.pendingClassFilter}>Class
                <select value={pendingClassName} onChange={(event) => { setPendingClassName(event.target.value); setFocusedDraftIds([]); }}>
                  <option value="">All classes</option>
                  {pendingClasses.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              {!disciplineMode && <button
                type="button"
                className={styles.primaryButton}
                disabled={!pendingSmsLanguage || !getUniquePhoneCount(filteredDrafts) || broadcastStatus?.type === 'pending'}
                onClick={() => handlePendingBroadcast(filteredDrafts, pendingClassName
                  ? { type: 'class', className: pendingClassName }
                  : { type: 'school' })}
              ><FaPaperPlane /> Send visible reports to {getUniquePhoneCount(filteredDrafts)} parents</button>}
            </div>
          </div>
          {focusedDraftIds.length > 0 && <div className={styles.focusedDraftNote}><FaInfoCircle /><span>{disciplineMode ? 'Showing messages from the latest mark deduction.' : 'Showing the report messages just generated.'}</span><button type="button" onClick={() => setFocusedDraftIds([])}>Show all pending</button></div>}
          {pendingNotice && <p className={styles.draftNotice} role="status">{pendingNotice}</p>}
          {pendingError && <p className={styles.error} role="alert"><FaExclamationTriangle /> {pendingError}</p>}
          {broadcastStatus && <p className={`${styles.broadcastStatus} ${broadcastStatus.type === 'error' ? styles.broadcastStatusError : ''}`} role={broadcastStatus.type === 'error' ? 'alert' : 'status'}><FaInfoCircle /> {broadcastStatus.message}</p>}
          {pendingLoading ? <div className={styles.emptyState} role="status"><FaSyncAlt className={styles.spin} /> Loading pending messages…</div>
            : pendingGroups.length ? <div className={styles.pendingGroups}>
              {pendingGroups.map(([groupName, drafts]) => (
                <section className={styles.pendingGroup} key={groupName}>
                  <header>
                    <span><FaUsers /> {groupName}</span>
                    <strong>{drafts.length} message{drafts.length === 1 ? '' : 's'}</strong>
                    {!disciplineMode && <button type="button" className={styles.primaryButton} disabled={!pendingSmsLanguage || !getUniquePhoneCount(drafts) || broadcastStatus?.type === 'pending'} onClick={() => handlePendingBroadcast(drafts, { type: 'class', className: groupName })}>
                      <FaPaperPlane /> Broadcast to {getUniquePhoneCount(drafts)} parent{getUniquePhoneCount(drafts) === 1 ? '' : 's'}
                    </button>}
                  </header>
                  <div className={styles.pendingList}>
                    {drafts.map((draft) => {
                      const phone = normalizePhone(draft.parentGuardianPhone);
                      const savedDetails = disciplineMode ? getLegacyDeductionDetails(draft) : null;
                      const reasonLanguage = pendingSmsLanguage === 'rw' ? 'Kinyarwanda' : pendingSmsLanguage === 'fr' ? 'French' : 'English';
                      const reasonNeedsTranslation = pendingReasonNeedsTranslation(draft);
                      const reasonEditNeedsApply = hasUnappliedPendingReasonEdit(draft);
                      return <article className={styles.pendingDraft} key={draft._id}>
                        <div className={styles.pendingDraftTop}><div><strong>{draft.studentName}</strong><span>{draft.studentId || 'Student ID not recorded'} · {draft.category} · {getSmsLanguageLabel(pendingSmsLanguage)}</span></div><time dateTime={draft.createdAt}>{new Date(draft.createdAt).toLocaleDateString()}</time></div>
                        <div className={styles.pendingGuardian}><span>Parent / guardian</span><strong>{draft.parentGuardianName || 'Name not recorded'}</strong><span>{draft.parentGuardianPhone || 'Phone number not recorded'}</span></div>
                        {savedDetails && pendingSmsLanguage && <div className={styles.pendingReasonEditor}>
                          <label htmlFor={`pending-reason-${draft._id}`}>Reason for parent ({reasonLanguage})</label>
                          <textarea
                            id={`pending-reason-${draft._id}`}
                            rows="3"
                            maxLength="500"
                            value={getPendingReasonEdit(draft)}
                            onChange={(event) => setPendingReasonEdits((current) => ({
                              ...current,
                              [String(draft._id)]: {
                                ...current[String(draft._id)],
                                [pendingSmsLanguage]: event.target.value
                              }
                            }))}
                            aria-label={`Parent-facing reason for ${draft.studentName} in ${reasonLanguage}`}
                          />
                          <button
                            type="button"
                            className={styles.reasonApplyButton}
                            disabled={!hasUnappliedPendingReasonEdit(draft)}
                            onClick={() => applyPendingReasonEdit(draft)}
                          >Apply edit to SMS</button>
                          <small>{reasonNeedsTranslation ? `Rewrite the reason in ${reasonLanguage} and apply it before sending. Only the outgoing SMS changes; the behaviour record stays the same.` : 'Apply this edit to the outgoing SMS only; the saved behaviour record stays the same.'}</small>
                        </div>}
                        <p className={styles.pendingMessage}>{getPendingMessage(draft) || 'Choose an SMS language to preview this message.'}</p>
                        {!phone && <p className={styles.pendingWarning}><FaExclamationTriangle /> Add a parent or guardian phone number before sending this message.</p>}
                        <div className={styles.pendingActions}>
                          {phone && (disciplineMode
                            ? <>
                              <button
                                type="button"
                                className={styles.primaryButton}
                                disabled={!pendingSmsLanguage || reasonNeedsTranslation || reasonEditNeedsApply || broadcastStatus?.type === 'pending'}
                                onClick={() => handlePendingBroadcast([draft], { type: 'student', studentId: String(draft.student || draft._id), className: draft.className })}
                              ><FaPaperPlane /> {!pendingSmsLanguage ? 'Choose language first' : reasonNeedsTranslation ? 'Translate reason first' : reasonEditNeedsApply ? 'Apply reason edit first' : 'Send message'}</button>
                            </>
                            : <button type="button" className={styles.primaryButton} disabled={!pendingSmsLanguage || broadcastStatus?.type === 'pending'} onClick={() => handlePendingBroadcast([draft], { type: 'student', studentId: String(draft.student || draft._id), className: draft.className })}><FaPaperPlane /> {!pendingSmsLanguage ? 'Choose language first' : 'Send message'}</button>)}
                          <button type="button" className={styles.secondaryButton} onClick={() => markDraftHandled(draft)}><FaTrashAlt /> Remove from Pending</button>
                        </div>
                      </article>;
                    })}
                  </div>
                </section>
              ))}
            </div> : <div className={styles.emptyState}>{focusedDraftIds.length
              ? 'Those messages are no longer pending. Refresh the list to check for newer messages.'
              : pendingClassName ? 'There are no pending messages for this class.' : 'There are no pending parent messages.'}</div>}
        </section>
      ) : disciplineMode ? (
        <div className={styles.contentGrid}>
          <form className={`${styles.composer} ${styles.disciplineComposer}`} onSubmit={(event) => event.preventDefault()}>
            <h3>Notification details</h3>
            <label className={styles.disciplineLanguageField}>SMS language <span>Choose before sending</span>
              <select value={pendingSmsLanguage} onChange={(event) => { setPendingSmsLanguage(event.target.value); setBroadcastStatus(null); }} required>
                <option value="">Choose a language</option>
                <option value="rw">Kinyarwanda</option>
                <option value="en">English</option>
                <option value="fr">French</option>
              </select>
              <small>The preview and outgoing message will use this language.</small>
            </label>
            <label>Class<select value={studentClassName} onChange={(event) => { setStudentClassName(event.target.value); setStudentSearch(''); setStudentId(''); }}>
              <option value="">Choose a class</option>
              {classes.map((name) => <option key={name} value={name}>{name}</option>)}
            </select></label>
            <div className={styles.studentSearchField}>
              <label htmlFor="parent-sms-student-search">Search student in this class</label>
              <input
                id="parent-sms-student-search"
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={Boolean(studentClassName && !studentId && studentSearch.trim())}
                aria-controls={studentClassName && !studentId && studentSearch.trim() ? 'parent-sms-student-results' : undefined}
                value={studentSearch}
                disabled={!studentClassName}
                onChange={(event) => { setStudentSearch(event.target.value); setStudentId(''); }}
                placeholder={studentClassName ? 'Enter student name or ID' : 'Choose a class first'}
              />
              {studentClassName && !studentId && studentSearch.trim() && (
                <div className={styles.studentSearchResults} id="parent-sms-student-results" role="listbox" aria-label="Matching students">
                  {filteredStudentsInSelectedClass.length ? filteredStudentsInSelectedClass.map((student) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected="false"
                      className={styles.studentSearchResult}
                      key={student._id}
                      onClick={() => { setStudentId(student._id); setStudentSearch(student.studentName); }}
                    >
                      <span><strong>{student.studentName}</strong><small>{student.studentId || 'No student ID'}</small></span>
                      <span>{student.parentGuardianPhone ? 'Parent phone available' : 'No parent phone'}</span>
                    </button>
                  )) : <p className={styles.studentSearchEmpty}>No students match this search in the selected class.</p>}
                </div>
              )}
              {studentClassName && !studentId && !studentSearch.trim() && <small className={styles.studentSearchHint}>Type a student name or ID to search.</small>}
            </div>
            <label>Notification type<select value={category} onChange={(event) => setCategory(event.target.value)}><option>Behaviour</option><option>Discipline</option></select></label>
            <label>Short message to the parent<textarea rows="6" maxLength="1200" required value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Briefly explain the behaviour or discipline matter and any follow-up needed." /></label>
            <small className={styles.languageNote}>{pendingSmsLanguage ? `Write the reason in ${getSmsLanguageLabel(pendingSmsLanguage)}. The message template will use the selected language.` : 'Choose a language first, then write the parent-facing reason in that language.'}</small>
            <small>{details.length} / 1,200 characters</small>
            {studentId && !selectedPhone && <p className={styles.error} role="status">No parent or guardian phone number is recorded for this student.</p>}
            {selectedStudent && details.trim() && selectedPhone && <div className={styles.pendingActions}>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={!pendingSmsLanguage || broadcastStatus?.type === 'pending'}
                onClick={() => sendGatewayMessages({
                  recipientsToSend: [{
                    phone: selectedPhone,
                    message: studentMessage,
                    parentGuardianName: selectedStudent.parentGuardianName || '',
                    studentNames: [selectedStudent.studentName],
                    studentIds: [String(selectedStudent._id)],
                    className: selectedStudent.className || '',
                    category,
                    language: pendingSmsLanguage,
                    sourceType: 'behaviour'
                  }],
                  scope: { type: 'student', studentId: String(selectedStudent._id), className: selectedStudent.className }
                })}
              ><FaPaperPlane /> {!pendingSmsLanguage ? 'Choose language first' : 'Send message'}</button>
            </div>}
            {broadcastStatus && <p className={`${styles.broadcastStatus} ${broadcastStatus.type === 'error' ? styles.broadcastStatusError : ''}`} role={broadcastStatus.type === 'error' ? 'alert' : 'status'}><FaInfoCircle /> {broadcastStatus.message}</p>}
          </form>
          <aside className={`${styles.preview} ${styles.disciplinePreview}`}>
            <h3>Message preview</h3>
            {studentMessage ? <p>{studentMessage}</p> : <p className={styles.muted}>{selectedStudent && details.trim() ? 'Select an SMS language to preview the message.' : 'Choose a student and enter a short notification to preview the SMS.'}</p>}
            {selectedStudent && <dl><div><dt>Student</dt><dd>{selectedStudent.studentName}</dd></div><div><dt>Parent / guardian</dt><dd>{selectedStudent.parentGuardianName || 'Not recorded'}</dd></div><div><dt>Phone</dt><dd>{selectedStudent.parentGuardianPhone || 'Not recorded'}</dd></div></dl>}
          </aside>
        </div>
      ) : (
        <>
          <div className={styles.broadcastControls}>
            <label className={styles.recipientField}>Recipients<select value={className} onChange={(event) => { setClassName(event.target.value); setBroadcastStatus(null); }}><option value="">All parents</option>{classes.map((name) => <option key={name} value={name}>Parents in {name}</option>)}</select></label>
            <p className={styles.recipientHint}>Choose all contacts or target parents in one class.</p>
            <div className={styles.broadcastActionWrap}>
              <span className={styles.gatewayLabel}>SchoolHub SMS Gateway</span>
              <button type="button" className={`${styles.primaryButton} ${styles.broadcastButton}`} onClick={handleBulkSend} disabled={!visibleRecipients.length || !message.trim() || broadcastStatus?.type === 'pending'}>
                <FaPaperPlane /> {reportShareActive ? 'Send report broadcast' : className ? 'Broadcast to class parents' : 'Broadcast to all parents'} <span className={styles.recipientCount}>{visibleRecipients.length}</span>
              </button>
            </div>
            <label className={styles.messageField}>Message<textarea rows="4" maxLength="1200" value={message} onChange={(event) => { setMessage(event.target.value); setBroadcastStatus(null); }} placeholder="Write the message for parents and guardians." /></label>
            <small>{message.length} / 1,200 characters</small>
          </div>
          <div className={styles.recipientHeading}>
            <div><h3>Parent contacts</h3><p>{visibleRecipients.length} unique phone number{visibleRecipients.length === 1 ? '' : 's'}{className ? ' for ' + className : ' across the school'}.</p></div>
          </div>
          {broadcastStatus && <p className={`${styles.broadcastStatus} ${broadcastStatus.type === 'error' ? styles.broadcastStatusError : ''}`} role={broadcastStatus.type === 'error' ? 'alert' : 'status'}><FaInfoCircle /> {broadcastStatus.message}</p>}
          {visibleRecipients.length ? <div className={styles.recipientList}>
            {visibleRecipients.map((recipient) => {
              const smsMessage = messageForRecipient(recipient);
              return <article className={styles.recipient} key={recipient.phone}>
                <div><strong>{recipient.name}</strong><span>{recipient.phone}</span><small>{recipient.students.join(', ')}</small></div>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={!smsMessage || broadcastStatus?.type === 'pending'}
                  onClick={() => sendGatewayMessages({
                    recipientsToSend: [{
                      phone: recipient.phone,
                      message: smsMessage,
                      parentGuardianName: recipient.name,
                      studentNames: recipient.students,
                      studentIds: recipient.studentIds,
                      className: className || recipient.classNames.join(', '),
                      category: reportShareActive ? 'Report card' : 'School message',
                      language: 'custom',
                      sourceType: reportShareActive ? 'generated-report' : 'broadcast',
                      reportTerm: reportShareActive ? reportShareDraft?.term : ''
                    }],
                    scope: { type: 'student', studentId: recipient.studentIds[0], className }
                  })}
                ><FaPaperPlane /> Send message</button>
              </article>;
            })}
          </div> : <div className={styles.emptyState}>{students.length
            ? reportShareActive ? 'No parent phone numbers are recorded for the generated report selection.' : 'No parent phone numbers are recorded for this selection.'
            : 'No active student contacts are available.'}</div>}
        </>
      )}
    </section>
  );
};

export default ParentSmsComposer;
