import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../services/api';
import {
  FaArrowRight, FaComments, FaLightbulb, FaPaperPlane, FaRedo,
  FaRobot, FaTimes
} from 'react-icons/fa';
import styles from './Chatbot.module.css';

export const CHATBOT_OPEN_EVENT = 'mubuga:open-school-assistant';

const dashboardPaths = ['/teacher', '/dean-studies', '/headmaster', '/dean-discipline', '/admission', '/student', '/super-admin'];

const roleLabels = {
  teacher: 'Teacher',
  dean_of_studies: 'Dean of Studies',
  dean_of_discipline: 'Dean of Discipline',
  admission_officer: 'Admission Officer',
  headmaster: 'Headmaster',
  super_admin: 'Super Admin',
  student: 'Student'
};

const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('userInfo') || 'null');
  } catch {
    localStorage.removeItem('userInfo');
    return null;
  }
};

const createMessage = (role, text) => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  role,
  text,
  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
});

const createWelcomeMessage = (user) => {
  const firstName = user?.name?.trim().split(/\s+/)
    .find((part) => !/^(mr|mrs|ms|miss|dr|prof)\.?$/i.test(part)) || 'there';
  const role = roleLabels[user?.role] || 'school user';
  return createMessage(
    'assistant',
    `Hi ${firstName}! I’m the Mubuga school assistant. I can help you find your way around the ${role} portal, including messages, records, reports, and account tools. What would you like help with?`
  );
};

const includesAny = (value, terms) => terms.some((term) => value.includes(term));

const getAssistantResponse = (input, user) => {
  const text = input.toLowerCase().trim();
  const role = user?.role;

  if (/^(hi|hello|hey|muraho|bonjour)\b/.test(text)) {
    return 'Hello! Tell me what you’re trying to do in the portal, and I’ll point you to the right section.';
  }

  if (includesAny(text, ['who are you', 'what are you', 'your name'])) {
    return 'I’m the Mubuga school assistant. I can explain portal tasks and retrieve only the school records you are authorized to view.';
  }

  if (includesAny(text, ['thank', 'thanks', 'murakoze', 'appreciate'])) {
    return 'You’re welcome! I’m here whenever you need help finding your way around the school portal.';
  }

  if (includesAny(text, ['assessment', 'assignment', 'quiz', 'exam', 'create test'])) {
    if (role === 'teacher') {
      return 'Open Assessments and choose Create Assessment. Select your assigned module and class, add the assessment type, maximum marks, number, term, and description, then submit. You can enter and save every student’s score from the same page.';
    }
    if (role === 'student') {
      return 'Open My Marks to review assessment results and averages. Open Reports if you want to download a copy of your academic results.';
    }
    if (role === 'headmaster' || role === 'dean_of_studies') {
      return 'Use Student Performance, Student Marks Report, or Academic Overview to review assessment results. Teachers create assessments and enter marks from their own portal.';
    }
    return 'Assessments are managed by teachers and academic leadership. Open Help & Support if you need guidance about a student’s academic record.';
  }

  if (includesAny(text, ['mark', 'score', 'grade', 'result', 'performance'])) {
    if (role === 'teacher') {
      return 'Open Manage Marks to review student performance, or Assessments to create an assessment and enter scores. Make sure a score is entered for every assigned student before saving.';
    }
    if (role === 'student') {
      return 'Open My Marks to see your scores, subject averages, teachers, and terms. Use Reports to download your results.';
    }
    return 'Open the performance or academic report sections to review marks. If a result looks incorrect, contact the teacher who entered it.';
  }

  if (includesAny(text, ['attendance', 'absent', 'present', 'late'])) {
    if (role === 'teacher') {
      return 'Open Take Attendance, choose the class and date, mark each student as present, absent, or late, add any remarks, and save the register.';
    }
    if (role === 'student') {
      return 'Open Attendance to review the entries recorded by school staff. Contact your class teacher if an entry needs to be corrected.';
    }
    return 'Use the academic or student record sections to review attendance information. For a correction, contact the class teacher or school administration.';
  }

  if (includesAny(text, ['message', 'inbox', 'contact', 'send a note', 'communicat'])) {
    if (role === 'headmaster') {
      return 'Open Messages to search conversations or select New message. Choose a staff member, student, or All staff and students, then add a subject and send.';
    }
    return 'Open Messages to search your conversations or select New message. Choose any staff member or student, add a subject and message, then send. Unread conversations are marked automatically when you open them.';
  }

  if (includesAny(text, ['report', 'download', 'export', 'csv'])) {
    if (role === 'student') {
      return 'Open Reports and choose Download CSV. The report includes your assessment subjects, terms, scores, percentages, and dates.';
    }
    if (role === 'teacher') {
      return 'Open Student Records to review the marks you entered, or Manage Marks for a student performance summary.';
    }
    return 'Open the reports section for your role, choose the class, term, or report type, and review the available export options.';
  }

  if (includesAny(text, ['module', 'subject', 'curriculum', 'assign teacher'])) {
    if (role === 'dean_of_studies') {
      return 'Open Curriculum & Subjects to create a module, assign it to a teacher, and choose a registered class. You can also review existing module assignments there.';
    }
    if (role === 'teacher') {
      return 'Open My Classes to review the classes and modules assigned to you. If an assignment is missing, contact the Dean of Studies.';
    }
    return 'Curriculum and module assignments are managed by the Dean of Studies. Contact them if a teacher or class assignment needs to be changed.';
  }

  if (includesAny(text, ['incident', 'behaviour', 'behavior', 'discipline', 'at risk'])) {
    if (role === 'dean_of_discipline') {
      return 'Open Discipline Records to add an incident, or Students at Risk to review students who may need follow-up. Behaviour Reports summarizes the recorded cases.';
    }
    if (role === 'student') {
      return 'Open Behaviour to review your current status and any recorded incidents. Contact the Dean of Discipline if you need clarification.';
    }
    return 'Open Behaviour Overview or Discipline Reports to review school behaviour records. The Dean of Discipline manages incident entries and follow-up actions.';
  }

  if (includesAny(text, ['profile', 'password', 'account', 'setting', 'login'])) {
    if (role === 'admission_officer') {
      return 'Open Profile & Preferences to change your display name, profile picture, theme, or password. Email and role are managed by school administration.';
    }
    return 'Open Settings to update your profile or password where available. Passwords must contain at least 8 characters. If you cannot sign in, contact school administration.';
  }

  if (includesAny(text, ['student record', 'class list', 'students', 'class'])) {
    if (role === 'teacher') {
      return 'Open My Classes to review your assigned classes and students, or Student Records to see the marks you entered.';
    }
    if (role === 'student') {
      return 'Open My Profile for your personal details, My Classes for class information, and My Marks for your academic record.';
    }
    return 'Open Student Records or Classes to review enrolment and individual student information. Changes should be made through the authorised school administration workflow.';
  }

  if (includesAny(text, ['staff', 'teacher account', 'new teacher', 'user account'])) {
    if (role === 'headmaster') {
      return 'Open Staff Management to register staff. New staff accounts remain pending until the Super Admin approves them. Use Settings for your own profile and password.';
    }
    if (role === 'super_admin') {
      return 'Open Staff Management to approve pending staff, activate or deactivate accounts, delete accounts, or create staff including a headmaster.';
    }
    return 'The headmaster registers staff accounts, and the Super Admin approves and manages staff access.';
  }

  if (includesAny(text, ['help', 'what can you', 'how do i', 'where can i', 'guide'])) {
    return 'I can guide you through assessments, marks, attendance, messages, reports, student records, behaviour, and account settings. Choose a suggested question or tell me the task you want to complete.';
  }

  if (includesAny(text, ['bye', 'goodbye', 'see you'])) {
    return 'Goodbye! Your school portal team is still available through the Help & Support section if you need more assistance.';
  }

  return 'I can help with assessments, marks, attendance, messages, reports, and account settings. Try one of the suggested questions, or contact school administration for a change to official records.';
};

const quickPromptsByRole = {
  teacher: ['Summarize my academic results', 'Which subjects need support?', 'How do I enter marks?'],
  student: ['Summarize my academic performance', 'Which subjects should I focus on?', 'What is my attendance?'],
  headmaster: ['Summarize school performance', 'Which subjects need support in S2?', 'Where can I review school reports?'],
  dean_of_studies: ['Summarize class performance in S2', 'Which subjects need support?', 'How do I manage student records?'],
  dean_of_discipline: ['How do I record an incident?', 'How do I message school staff?', 'Where can I see students at risk?'],
  admission_officer: ['How do I register a student?', 'How do I assign a class?', 'How do I record a transfer?']
};

export const openSchoolAssistant = () => {
  window.dispatchEvent(new Event(CHATBOT_OPEN_EVENT));
};

export const ChatbotInvite = ({
  title = 'Questions about school messaging?',
  description = 'Get instant guidance from the school assistant.',
  compact = false
}) => (
  <section className={`${styles.invite} ${compact ? styles.inviteCompact : ''}`} aria-label="School assistant">
    <div className={styles.inviteGlow} aria-hidden="true" />
    <div className={styles.inviteIcon} aria-hidden="true"><FaRobot /></div>
    <div className={styles.inviteCopy}>
      <span>School assistant</span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
    <button type="button" className={styles.inviteButton} onClick={openSchoolAssistant}>
      Chat now <FaArrowRight />
    </button>
  </section>
);

const SchoolChatbot = () => {
  const location = useLocation();
  const [user, setUser] = useState(readStoredUser);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [messages, setMessages] = useState(() => [createWelcomeMessage(readStoredUser())]);
  const inputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const requestIdRef = useRef(0);
  const isDashboard = dashboardPaths.includes(location.pathname);
  const roleLabel = roleLabels[user?.role] || 'School user';
  const quickPrompts = useMemo(
    () => quickPromptsByRole[user?.role] || quickPromptsByRole.student,
    [user?.role]
  );
  const userInitials = useMemo(() => (
    user?.name?.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'YOU'
  ), [user?.name]);

  useEffect(() => {
    const storedUser = readStoredUser();
    setUser(storedUser);
    setMessages([createWelcomeMessage(storedUser)]);
    setIsOpen(false);
    setDraft('');
    setIsTyping(false);
    requestIdRef.current += 1;
  }, [location.pathname]);

  useEffect(() => {
    if (!isDashboard || !user?.token) return undefined;
    const handleOpen = () => setIsOpen(true);
    window.addEventListener(CHATBOT_OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(CHATBOT_OPEN_EVENT, handleOpen);
  }, [isDashboard, user?.token]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [isTyping, messages]);

  useEffect(() => () => {
    requestIdRef.current += 1;
  }, []);

  const sendMessage = async (value = draft) => {
    const cleaned = value.trim();
    if (!cleaned || isTyping) return;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setMessages((current) => [...current, createMessage('user', cleaned)]);
    setDraft('');
    setIsTyping(true);

    try {
      const { data } = await api.post('/chatbot/message', { message: cleaned });
      if (requestIdRef.current !== requestId) return;
      setMessages((current) => [...current, createMessage('assistant', data.reply)]);
    } catch {
      if (requestIdRef.current !== requestId) return;
      setMessages((current) => [...current, createMessage('assistant', getAssistantResponse(cleaned, user))]);
    } finally {
      if (requestIdRef.current === requestId) setIsTyping(false);
    }
  };

  const resetConversation = () => {
    requestIdRef.current += 1;
    setIsTyping(false);
    setDraft('');
    setMessages([createWelcomeMessage(user)]);
    inputRef.current?.focus();
  };

  if (!isDashboard || !user?.token) return null;

  return (
    <>
      {isOpen && (
        <button
          type="button"
          className={styles.panelBackdrop}
          aria-label="Close school assistant"
          onClick={() => setIsOpen(false)}
        />
      )}

      <button
        type="button"
        className={`${styles.launcher} ${isOpen ? styles.launcherOpen : ''}`}
        onClick={() => setIsOpen((current) => !current)}
        aria-label={isOpen ? 'Close school assistant' : 'Open school assistant'}
        aria-expanded={isOpen}
        aria-controls="school-assistant-panel"
      >
        <span className={styles.launcherRing} aria-hidden="true" />
        {isOpen ? <FaTimes /> : <FaComments />}
        <span className={styles.launcherTooltip}>School assistant</span>
      </button>

      {isOpen && (
        <section
          id="school-assistant-panel"
          className={styles.panel}
          role="dialog"
          aria-labelledby="school-assistant-title"
        >
          <header className={styles.panelHeader}>
            <div className={styles.headerOrb} aria-hidden="true" />
            <div className={styles.botAvatar} aria-hidden="true">
              <FaRobot />
              <span />
            </div>
            <div className={styles.headerCopy}>
              <span>Mubuga AI academic assistant</span>
              <h2 id="school-assistant-title">How can I help?</h2>
              <p><i /> Online · {roleLabel}</p>
            </div>
            <div className={styles.headerActions}>
              <button type="button" onClick={resetConversation} aria-label="Start a new conversation" title="New conversation">
                <FaRedo />
              </button>
              <button type="button" onClick={() => setIsOpen(false)} aria-label="Close school assistant" title="Close">
                <FaTimes />
              </button>
            </div>
          </header>

          <div className={styles.messageList} role="log" aria-live="polite" aria-relevant="additions">
            {messages.map((message) => (
              <div key={message.id} className={`${styles.messageRow} ${styles[message.role]}`}>
                {message.role === 'assistant' && <span className={styles.messageAvatar} aria-hidden="true"><FaRobot /></span>}
                <div className={styles.messageContent}>
                  <div className={styles.messageBubble}>{message.text}</div>
                  <time>{message.time}</time>
                </div>
                {message.role === 'user' && <span className={styles.messageAvatar} aria-hidden="true">{userInitials}</span>}
              </div>
            ))}
            {isTyping && (
              <div className={`${styles.messageRow} ${styles.assistant}`}>
                <span className={styles.messageAvatar} aria-hidden="true"><FaRobot /></span>
                <div className={styles.typingBubble} aria-label="School assistant is typing">
                  <span /><span /><span />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className={styles.quickPrompts} aria-label="Suggested questions">
            <span><FaLightbulb /> Try asking</span>
            <div>
              {quickPrompts.map((prompt) => (
                <button key={prompt} type="button" onClick={() => sendMessage(prompt)} disabled={isTyping}>
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <form
            className={styles.composer}
            onSubmit={(event) => {
              event.preventDefault();
              sendMessage();
            }}
          >
            <label htmlFor="school-assistant-message">Message the school assistant</label>
            <div className={styles.composerField}>
              <textarea
                id="school-assistant-message"
                ref={inputRef}
                rows="1"
                maxLength="500"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Ask about the portal…"
              />
              <button type="submit" disabled={!draft.trim() || isTyping} aria-label="Send message">
                <FaPaperPlane />
              </button>
            </div>
            <p>Answers use only records you’re authorized to view.</p>
          </form>
        </section>
      )}
    </>
  );
};

export default SchoolChatbot;
