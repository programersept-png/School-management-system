import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  FaArrowLeft, FaCheckDouble, FaEdit, FaEnvelope, FaPaperPlane,
  FaRedo, FaReply, FaSearch, FaSmile, FaTimes
} from 'react-icons/fa';
import api from '../services/api';
import MessageCategoryBadge from './MessageCategoryBadge';
import styles from './PortalMessages.module.css';

const roleLabels = {
  teacher: 'Teacher',
  headmaster: 'Headmaster',
  dean_of_studies: 'Dean of Studies',
  dean_of_discipline: 'Dean of Discipline',
  student: 'Student'
};

const asText = (value) => String(value ?? '');
const getTimestamp = (value) => {
  const timestamp = new Date(value || 0).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
};

const getInitials = (name) => {
  const parts = asText(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length === 1 ? parts[0].slice(0, 2) : `${parts[0][0]}${parts[parts.length - 1][0]}`).toUpperCase();
};

const getAvatarTone = (value) => {
  const text = asText(value);
  let total = 0;
  for (let index = 0; index < text.length; index += 1) total += text.charCodeAt(index);
  return total % 5;
};

const formatRole = (person) => {
  if (!person) return 'School account';
  if (person.model === 'Student') return person.class ? `Student · ${person.class}` : 'Student';
  return roleLabels[person.role] || 'School staff';
};

const formatListTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const formatMessageTime = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const formatDateLabel = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
};

const getDirection = (message, account) => {
  if (message.direction) return message.direction;
  if (!account) return 'inbox';
  return asText(message.sender) === asText(account.id) && message.senderModel === account.model ? 'sent' : 'inbox';
};

const getConversationKey = (person) => `${person.model}:${asText(person.id)}`;

const buildConversations = (messages, account) => {
  const conversations = new Map();
  messages.forEach((message) => {
    const sent = getDirection(message, account) === 'sent';
    const person = {
      id: sent ? message.receiver : message.sender,
      model: sent ? message.receiverModel : message.senderModel,
      name: sent ? message.receiverName : message.senderName
    };
    const key = getConversationKey(person);
    const current = conversations.get(key) || {
      key,
      person,
      messages: [],
      unreadCount: 0
    };
    current.messages.push(message);
    if (!sent && !message.isRead) current.unreadCount += 1;
    conversations.set(key, current);
  });

  return [...conversations.values()].map((conversation) => {
    const thread = [...conversation.messages].sort((left, right) => getTimestamp(left.createdAt) - getTimestamp(right.createdAt));
    return { ...conversation, thread, latest: thread[thread.length - 1] };
  }).sort((left, right) => getTimestamp(right.latest?.createdAt) - getTimestamp(left.latest?.createdAt));
};

const groupByDate = (messages) => {
  const groups = [];
  messages.forEach((message) => {
    const date = new Date(message.createdAt);
    const label = Number.isNaN(date.getTime()) ? '' : date.toDateString();
    const current = groups[groups.length - 1];
    if (!current || current.label !== label) groups.push({ label, messages: [message] });
    else current.messages.push(message);
  });
  return groups;
};

const FieldError = ({ id, message }) => (
  message ? <span id={id} className={styles.fieldError} role="alert">{message}</span> : null
);

export default function PortalMessages({ allowBroadcast = false, onWorkspaceChange = () => {} }) {
  const [account, setAccount] = useState(null);
  const [recipients, setRecipients] = useState([]);
  const [messages, setMessages] = useState([]);
  const [sentMessages, setSentMessages] = useState([]);
  const [selectedSentId, setSelectedSentId] = useState('');
  const [selectedSentMessage, setSelectedSentMessage] = useState(null);
  const [sentLoading, setSentLoading] = useState(false);
  const [sentError, setSentError] = useState('');
  const [sentRevision, setSentRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedKey, setSelectedKey] = useState('');
  const [composing, setComposing] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [recipientKey, setRecipientKey] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [replyTarget, setReplyTarget] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const messagesRef = useRef([]);
  const accountRef = useRef(null);
  const onWorkspaceChangeRef = useRef(onWorkspaceChange);
  const requestRef = useRef(0);
  const workspaceRef = useRef(null);
  const historyRef = useRef(null);
  const historyPositionRef = useRef({ key: '' });
  const recipientRef = useRef(null);
  const subjectRef = useRef(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    onWorkspaceChangeRef.current = onWorkspaceChange;
  }, [onWorkspaceChange]);

  useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return undefined;
    const updateAvailableHeight = () => {
      const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
      const top = Math.max(0, workspace.getBoundingClientRect().top);
      const availableHeight = Math.min(760, Math.max(320, viewportHeight - top - 18));
      workspace.style.setProperty('--workspace-available-height', `${availableHeight}px`);
    };
    updateAvailableHeight();
    window.addEventListener('resize', updateAvailableHeight);
    document.addEventListener('scroll', updateAvailableHeight, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', updateAvailableHeight);
      document.removeEventListener('scroll', updateAvailableHeight, true);
    };
  }, []);

  const publishMessages = useCallback((nextMessages) => {
    const nextAccount = accountRef.current;
    const unreadCount = nextAccount
      ? nextMessages.filter((message) => getDirection(message, nextAccount) === 'inbox' && !message.isRead).length
      : 0;
    onWorkspaceChangeRef.current?.({ messages: nextMessages, unreadCount });
  }, []);

  const commitMessages = useCallback((nextMessages) => {
    messagesRef.current = nextMessages;
    setMessages(nextMessages);
    publishMessages(nextMessages);
  }, [publishMessages]);

  const loadWorkspace = useCallback(async () => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    setLoadError('');
    try {
      const [workspaceResponse, sentResponse] = await Promise.all([
        api.get('/messages/workspace'),
        api.get('/messages/sent')
      ]);
      if (requestId !== requestRef.current) return;
      const { data } = workspaceResponse;
      const nextMessages = Array.isArray(data.messages) ? data.messages : [];
      const nextRecipients = Array.isArray(data.recipients) ? data.recipients : [];
      accountRef.current = data.account || null;
      setAccount(data.account || null);
      setRecipients(nextRecipients);
      setSentMessages(Array.isArray(sentResponse.data) ? sentResponse.data : []);
      setSentRevision((revision) => revision + 1);
      commitMessages(nextMessages);
      setAllowBroadcastState(Boolean(data.permissions?.canBroadcast));
    } catch (requestError) {
      if (requestId !== requestRef.current) return;
      setLoadError(requestError.response?.data?.message || 'Unable to load messages.');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [commitMessages]);

  const [broadcastAllowed, setAllowBroadcastState] = useState(false);

  useEffect(() => {
    loadWorkspace();
    const refreshRecentMessages = () => {
      if (document.visibilityState === 'visible') loadWorkspace();
    };
    const intervalId = window.setInterval(refreshRecentMessages, 60000);
    window.addEventListener('focus', refreshRecentMessages);
    document.addEventListener('visibilitychange', refreshRecentMessages);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshRecentMessages);
      document.removeEventListener('visibilitychange', refreshRecentMessages);
      requestRef.current += 1;
    };
  }, [loadWorkspace]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'test' || typeof fetch !== 'function' || typeof TextDecoder === 'undefined') return undefined;
    let stopped = false;
    let controller;
    const connect = async () => {
      while (!stopped) {
        let token = '';
        try { token = JSON.parse(localStorage.getItem('userInfo') || '{}').token || ''; } catch { token = ''; }
        if (!token) break;
        controller = new AbortController();
        try {
          const response = await fetch(api.getUri({ url: '/messages/stream' }), {
            headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
            signal: controller.signal
          });
          if (!response.ok || !response.body) throw new Error('Message live connection unavailable.');
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (!stopped) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let boundary = buffer.indexOf('\n\n');
            while (boundary !== -1) {
              const frame = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              if (/^event: message:(new|read)$/m.test(frame)) loadWorkspace();
              boundary = buffer.indexOf('\n\n');
            }
          }
        } catch (streamError) {
          if (stopped || streamError.name === 'AbortError') break;
        }
        if (!stopped) await new Promise((resolve) => window.setTimeout(resolve, 2000));
      }
    };
    connect();
    return () => {
      stopped = true;
      controller?.abort();
    };
  }, [loadWorkspace]);

  const recipientMap = useMemo(() => new Map(recipients.map((person) => [getConversationKey(person), person])), [recipients]);
  const conversations = useMemo(() => buildConversations(messages, account).map((conversation) => ({
    ...conversation,
    person: { ...conversation.person, ...(recipientMap.get(conversation.key) || {}) }
  })), [messages, account, recipientMap]);
  const filteredConversations = useMemo(() => {
    if (filter === 'sent') return [];
    const search = query.trim().toLowerCase();
    return conversations.filter((conversation) => {
      if (filter === 'unread' && !conversation.unreadCount) return false;
      if (!search) return true;
      return `${conversation.person.name || ''} ${formatRole(conversation.person)} ${conversation.latest?.subject || ''} ${conversation.latest?.body || ''}`
        .toLowerCase()
        .includes(search);
    });
  }, [conversations, filter, query]);
  const filteredSentMessages = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return sentMessages;
    return sentMessages.filter((message) => `${message.subject || ''} ${message.body || ''}`.toLowerCase().includes(search));
  }, [sentMessages, query]);
  const selectedConversation = conversations.find((conversation) => conversation.key === selectedKey) || null;
  const selectedSentSummary = sentMessages.find((message) => message.trackingId === selectedSentId) || null;
  const selectedDraftRecipient = recipientKey === 'All:__all__'
    ? { id: '__all__', model: 'All', name: 'All school accounts' }
    : (recipients.find((person) => getConversationKey(person) === recipientKey) || null);
  const activeRecipient = composing ? selectedDraftRecipient : selectedConversation?.person;
  const canBroadcast = allowBroadcast || broadcastAllowed;
  const unreadCount = conversations.reduce((total, conversation) => total + conversation.unreadCount, 0);
  const quickContacts = useMemo(() => {
    const people = conversations.length
      ? conversations.slice(0, 6).map((conversation) => conversation.person)
      : recipients.slice(0, 6);
    return people.filter((person, index) => people.findIndex((item) => getConversationKey(item) === getConversationKey(person)) === index);
  }, [conversations, recipients]);

  useEffect(() => {
    if (filter !== 'sent' && !selectedKey && !composing && filteredConversations[0]) setSelectedKey(filteredConversations[0].key);
  }, [composing, filter, filteredConversations, selectedKey]);

  useEffect(() => {
    if (filter !== 'sent' || selectedSentId || !filteredSentMessages[0]) return;
    setSelectedSentId(filteredSentMessages[0].trackingId);
  }, [filter, filteredSentMessages, selectedSentId]);

  useEffect(() => {
    if (filter !== 'sent' || !selectedSentId) {
      setSelectedSentMessage(null);
      return undefined;
    }
    let active = true;
    setSentLoading(true);
    setSentError('');
    api.get(`/messages/sent/${encodeURIComponent(selectedSentId)}`)
      .then(({ data }) => { if (active) setSelectedSentMessage(data); })
      .catch((requestError) => {
        if (active) setSentError(requestError.response?.data?.message || 'Unable to load sent message details.');
      })
      .finally(() => { if (active) setSentLoading(false); });
    return () => { active = false; };
  }, [filter, selectedSentId, sentRevision]);

  const selectedUnreadIds = useMemo(() => selectedConversation
    ? selectedConversation.thread.filter((message) => getDirection(message, account) === 'inbox' && !message.isRead).map((message) => message._id)
    : [], [selectedConversation, account]);
  const selectedUnreadKey = selectedUnreadIds.join(',');

  const markRead = useCallback(async (messageIds) => {
    if (!messageIds.length) return;
    const previous = messagesRef.current;
    const ids = new Set(messageIds.map(asText));
    commitMessages(previous.map((message) => ids.has(asText(message._id)) ? { ...message, isRead: true } : message));
    try {
      for (let offset = 0; offset < messageIds.length; offset += 250) {
        await api.patch('/messages/read', { messageIds: messageIds.slice(offset, offset + 250) });
      }
    } catch (requestError) {
      commitMessages(previous);
      setError(requestError.response?.data?.message || 'Unable to mark this conversation as read.');
    }
  }, [commitMessages]);

  useEffect(() => {
    if (selectedUnreadKey) markRead(selectedUnreadKey.split(','));
  }, [markRead, selectedUnreadKey]);

  useEffect(() => {
    const history = historyRef.current;
    if (!history) return;
    const conversationChanged = historyPositionRef.current.key !== selectedKey;
    const nearBottom = history.scrollHeight - history.scrollTop - history.clientHeight < 100;
    if (conversationChanged || nearBottom) history.scrollTop = history.scrollHeight;
    historyPositionRef.current = { key: selectedKey };
  }, [mobileChatOpen, selectedKey, selectedConversation?.thread.length]);

  const selectConversation = (conversation) => {
    setSelectedKey(conversation.key);
    setComposing(false);
    setBody('');
    setSubject('');
    setReplyTarget(null);
    setFieldErrors({});
    setError('');
    setNotice('');
    setEmojiOpen(false);
    setMobileChatOpen(true);
  };

  const selectSentMessage = (message) => {
    setSelectedSentId(message.trackingId);
    setSelectedSentMessage(null);
    setSelectedKey('');
    setComposing(false);
    setMobileChatOpen(true);
  };

  const startCompose = (person = null) => {
    setComposing(true);
    setSelectedKey('');
    setRecipientKey(person ? getConversationKey(person) : '');
    setSubject('');
    setBody('');
    setReplyTarget(null);
    setFieldErrors({});
    setError('');
    setNotice('');
    setEmojiOpen(false);
    setMobileChatOpen(true);
    setTimeout(() => (person ? bodyRef.current : recipientRef.current)?.focus(), 0);
  };

  const validate = () => {
    const errors = {};
    const messageSubject = composing ? subject.trim() : (selectedConversation?.latest?.subject || 'Message');
    if (!activeRecipient) errors.receiverId = 'Choose a recipient.';
    if (!messageSubject) errors.subject = 'Enter a subject.';
    else if (messageSubject.length > 120) errors.subject = 'Subject must be 120 characters or fewer.';
    if (!body.trim()) errors.body = 'Enter a message.';
    else if (body.trim().length > 5000) errors.body = 'Message must be 5,000 characters or fewer.';
    setFieldErrors(errors);
    const firstInvalid = ['receiverId', 'subject', 'body'].find((field) => errors[field]);
    if (firstInvalid === 'receiverId') recipientRef.current?.focus();
    if (firstInvalid === 'subject') subjectRef.current?.focus();
    if (firstInvalid === 'body') bodyRef.current?.focus();
    return !firstInvalid;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (sending || !validate() || !activeRecipient) return;
    setSending(true);
    setError('');
    setNotice('');
    const messageSubject = composing ? subject.trim() : (selectedConversation?.latest?.subject || 'Message');
    try {
      const { data } = await api.post('/messages', {
        receiverId: activeRecipient.id,
        receiverModel: activeRecipient.model,
        subject: messageSubject,
        body: body.trim(),
        replyToId: replyTarget?._id || ''
      });
      setBody('');
      setSubject('');
      setReplyTarget(null);
      setEmojiOpen(false);
      setNotice(data.recipientCount > 1
        ? `Message sent to ${data.recipientCount} school accounts.`
        : 'Message sent.');
      if (data.recipientCount <= 1 && data._id) {
        commitMessages([data, ...messagesRef.current]);
        setSelectedKey(getConversationKey({ id: data.receiver, model: data.receiverModel }));
        setComposing(false);
      }
      await loadWorkspace();
    } catch (requestError) {
      const serverFields = requestError.response?.data?.fields;
      if (serverFields && typeof serverFields === 'object') setFieldErrors(serverFields);
      setError(requestError.response?.data?.message || 'Unable to send this message.');
    } finally {
      setSending(false);
    }
  };

  const renderAvatar = (person, small = false) => (
    <span
      className={`${styles.avatar} ${small ? styles.smallAvatar : ''} ${styles[`avatarTone${getAvatarTone(person?.name || person?.id)}`]}`}
      aria-hidden="true"
    >
      {getInitials(person?.name)}
    </span>
  );

  const renderComposer = () => <form id="portal-message-composer" className={styles.composer} onSubmit={submit} noValidate>
    {composing ? <>
      <div className={styles.composeHeading}><FaEdit /><strong>New message</strong></div>
      <div className={styles.details}>
        <label className={styles.field}>
          <span>To</span>
          <select
            ref={recipientRef}
            aria-label="To"
            value={recipientKey}
            onChange={(event) => { setRecipientKey(event.target.value); setFieldErrors((current) => ({ ...current, receiverId: '' })); }}
            aria-invalid={Boolean(fieldErrors.receiverId)}
            aria-describedby={fieldErrors.receiverId ? 'message-recipient-error' : undefined}
            required
          >
            <option value="">Choose a recipient</option>
            {canBroadcast && <option value="All:__all__">All staff and students ({recipients.length})</option>}
            {recipients.map((person) => <option key={getConversationKey(person)} value={getConversationKey(person)}>{person.name} · {formatRole(person)}</option>)}
          </select>
          <FieldError id="message-recipient-error" message={fieldErrors.receiverId} />
        </label>
        <label className={styles.field}>
          <span>Subject</span>
          <input
            ref={subjectRef}
            aria-label="Subject"
            value={subject}
            onChange={(event) => { setSubject(event.target.value); setFieldErrors((current) => ({ ...current, subject: '' })); }}
            maxLength="120"
            placeholder="Message subject"
            aria-invalid={Boolean(fieldErrors.subject)}
            aria-describedby={fieldErrors.subject ? 'message-subject-error' : undefined}
            required
          />
          <FieldError id="message-subject-error" message={fieldErrors.subject} />
        </label>
      </div>
    </> : <div className={styles.conversationSubject}><span>Subject</span><strong>{selectedConversation?.latest?.subject || 'School message'}</strong></div>}
    {!composing && replyTarget && <div className={styles.replyComposer}>
      <div><strong>Replying to {String(replyTarget.sender) === asText(account?.id) && replyTarget.senderModel === account?.model ? 'your message' : selectedConversation?.person.name || 'message'}</strong><span>{replyTarget.body}</span></div>
      <button type="button" aria-label="Cancel reply" onClick={() => setReplyTarget(null)}><FaTimes /></button>
    </div>}
    <div className={styles.bar}>
      <button type="button" className={styles.icon} aria-label="Add emoji" aria-expanded={emojiOpen} onClick={() => setEmojiOpen((open) => !open)}><FaSmile /></button>
      <textarea
        ref={bodyRef}
        rows="1"
        style={{ resize: 'none' }}
        aria-label="Message"
        placeholder={activeRecipient ? `Message ${activeRecipient.name}…` : 'Write a message…'}
        value={body}
        maxLength="5000"
        onChange={(event) => { setBody(event.target.value); setFieldErrors((current) => ({ ...current, body: '' })); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        aria-invalid={Boolean(fieldErrors.body)}
        aria-describedby={fieldErrors.body ? 'message-body-error' : undefined}
        required
      />
      <button type="submit" className={styles.send} aria-label="Send message" disabled={sending || !body.trim() || (composing && (!activeRecipient || !subject.trim()))}>
        <FaPaperPlane />
      </button>
    </div>
    <FieldError id="message-body-error" message={fieldErrors.body} />
    {emojiOpen && <div className={styles.emojis}>{['\u{1F60A}', '\u{1F44D}', '\u{2764}\u{FE0F}', '\u{1F389}', '\u{1F64F}', '\u{1F642}'].map((emoji) => <button type="button" key={emoji} aria-label={`Add ${emoji}`} onClick={() => { setBody((value) => `${value}${emoji}`); setEmojiOpen(false); bodyRef.current?.focus(); }}>{emoji}</button>)}</div>}
    <div className={styles.composerFooter}>
      <span>{body.length > 4500 ? `${body.length.toLocaleString()} / 5,000` : sending ? 'Sending…' : 'Ctrl + Enter to send'}</span>
      {(error || fieldErrors.receiverModel) && <p className={styles.error} role="alert">{error || fieldErrors.receiverModel}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
    </div>
  </form>;

  return <div ref={workspaceRef} className={`${styles.workspace} ${mobileChatOpen ? styles.mobileChatOpen : ''}`}>
    <aside className={styles.sidebar} aria-label="Message conversations">
      <div className={styles.heading}>
        <h2>Messages</h2>
        <div className={styles.headingActions}>
          <button type="button" className={styles.headingButton} aria-label="Refresh messages" onClick={loadWorkspace} disabled={loading}><FaRedo /></button>
          <button type="button" className={`${styles.headingButton} ${styles.newButton}`} aria-label="New message" onClick={() => startCompose()}><FaEdit /></button>
        </div>
      </div>
      <label className={styles.search}>
        <FaSearch />
        <span className={styles.srOnly}>Search messages</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search messages" />
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><FaTimes /></button>}
      </label>
      {quickContacts.length > 0 && <div className={styles.quickContacts} aria-label="Quick message recipients">
        {quickContacts.map((person) => <button type="button" key={getConversationKey(person)} onClick={() => startCompose(person)}>
          {renderAvatar(person)}
          <span>{person.name?.split(/\s+/)[0] || 'Account'}</span>
        </button>)}
      </div>}
      <div className={styles.folders} aria-label="Conversation filters">
        <button type="button" className={filter === 'all' ? styles.activeFolder : ''} onClick={() => setFilter('all')}>All</button>
        <button type="button" className={filter === 'unread' ? styles.activeFolder : ''} onClick={() => setFilter('unread')}>Unread{unreadCount > 0 && <span>{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>
        <button type="button" className={filter === 'sent' ? styles.activeFolder : ''} onClick={() => { setFilter('sent'); setSelectedSentId(''); setSelectedKey(''); setComposing(false); }}>Sent Messages</button>
      </div>
      <div className={styles.list}>
        {filter === 'sent' ? filteredSentMessages.map((message) => <button
          type="button"
          key={message.trackingId}
          onClick={() => selectSentMessage(message)}
          className={`${styles.row} ${selectedSentId === message.trackingId ? styles.activeRow : ''}`}
        >
          <span className={`${styles.avatar} ${styles.sentAvatar}`} aria-hidden="true"><FaPaperPlane /></span>
          <span className={styles.summary}>
            <strong>{message.subject || 'School message'}</strong>
            <small>{message.recipientCount} recipient{message.recipientCount === 1 ? '' : 's'} · {message.readCount} read</small>
            <span className={styles.preview}>{message.body || 'No message content'}</span>
          </span>
          <span className={styles.rowMeta}><time>{formatListTime(message.sentAt)}</time><small>{message.unreadCount} unread</small></span>
        </button>) : filteredConversations.map((conversation) => <button
          type="button"
          key={conversation.key}
          onClick={() => selectConversation(conversation)}
          className={`${styles.row} ${selectedKey === conversation.key ? styles.activeRow : ''} ${conversation.unreadCount ? styles.unreadRow : ''}`}
        >
          {renderAvatar(conversation.person)}
          <span className={styles.summary}>
            <strong>{conversation.person.name || 'School account'}</strong>
            <small>{conversation.latest?.subject || 'School message'}</small>
            <span className={styles.preview}>{conversation.latest?.body || 'No messages yet'}</span>
          </span>
          <span className={styles.rowMeta}>
            <time>{formatListTime(conversation.latest?.createdAt)}</time>
            {conversation.unreadCount > 0 && <span className={styles.unreadBadge}>{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</span>}
          </span>
        </button>)}
        {loading && <p className={styles.empty}>Loading conversations…</p>}
        {!loading && (filter === 'sent' ? !filteredSentMessages.length : !filteredConversations.length) && <p className={styles.empty}>{query || filter === 'unread' ? 'No messages match this view.' : filter === 'sent' ? 'No sent messages yet.' : 'No conversations yet. Start a new message.'}</p>}
        {loadError && <div className={styles.loadError} role="alert"><p>{loadError}</p><button type="button" onClick={loadWorkspace}>Try again</button></div>}
      </div>
    </aside>

    <section className={styles.chat} aria-label={filter === 'sent' ? 'Sent message details' : composing ? 'New message' : 'Selected conversation'}>
      {filter === 'sent' && selectedSentId ? (
        <>
          <header className={styles.chatHeader}>
            <button type="button" className={styles.backButton} aria-label="Back to sent messages" onClick={() => setMobileChatOpen(false)}><FaArrowLeft /></button>
            <span className={`${styles.avatar} ${styles.sentAvatar}`} aria-hidden="true"><FaPaperPlane /></span>
            <div className={styles.headerCopy}><strong>{selectedSentMessage?.subject || selectedSentSummary?.subject || 'Sent message'}</strong><small>Sent {selectedSentMessage?.sentAt ? new Date(selectedSentMessage.sentAt).toLocaleString() : selectedSentSummary?.sentAt ? new Date(selectedSentSummary.sentAt).toLocaleString() : ''}</small></div>
          </header>
          {sentLoading && !selectedSentMessage ? <div className={styles.blank}><p>Loading message tracking…</p></div> : selectedSentMessage ? (
            <div className={styles.sentDetails}>
              {sentError && <p className={styles.error} role="alert">{sentError}</p>}
              <section className={styles.sentOriginal}><span>Original message</span><h3>{selectedSentMessage.subject}</h3>{selectedSentMessage.replyTo && <div className={styles.replyQuote}><strong>Replying to {selectedSentMessage.replyTo.senderModel === account?.model && String(selectedSentMessage.replyTo.sender) === asText(account?.id) ? 'your message' : 'recipient message'}</strong><span>{selectedSentMessage.replyTo.body}</span></div>}<p>{selectedSentMessage.body}</p></section>
              <section className={styles.trackingSection}>
                <div className={styles.trackingHeading}><div><h3>Recipient tracking</h3><p>Delivery and read activity for each intended recipient.</p></div><button type="button" className={styles.headingButton} aria-label="Refresh recipient tracking" onClick={() => setSentRevision((revision) => revision + 1)}><FaRedo /></button></div>
                <div className={styles.trackingStats}>
                  <article><strong>{selectedSentMessage.recipientCount}</strong><span>Total</span></article>
                  <article><strong>{selectedSentMessage.readCount}</strong><span>Read</span></article>
                  <article><strong>{selectedSentMessage.unreadCount}</strong><span>Unread</span></article>
                </div>
                <div className={styles.recipientTableWrap}><table className={styles.recipientTable}>
                  <thead><tr><th>Recipient</th><th>Status</th><th>Delivered</th><th>Read at</th></tr></thead>
                  <tbody>{selectedSentMessage.recipients.map((recipient) => <tr key={`${recipient.model}:${recipient.id}`}>
                    <td><strong>{recipient.name}</strong><small>{recipient.role ? roleLabels[recipient.role] || recipient.role : recipient.model === 'Student' ? 'Student' : 'School account'}{recipient.className ? ` · ${recipient.className}` : ''}{recipient.email ? ` · ${recipient.email}` : ''}</small></td>
                    <td><span className={recipient.isRead ? styles.readStatus : styles.deliveredStatus}>{recipient.isRead ? '✓✓ Read' : '✓ Delivered'}</span></td>
                    <td>{recipient.deliveredAt ? new Date(recipient.deliveredAt).toLocaleString() : '—'}</td>
                    <td>{recipient.readAt ? new Date(recipient.readAt).toLocaleString() : '—'}</td>
                  </tr>)}</tbody>
                </table></div>
              </section>
            </div>
          ) : <div className={styles.blank}><p>{sentError || 'Sent message details are unavailable.'}</p></div>}
        </>
      ) : selectedConversation ? <>
        <header className={styles.chatHeader}>
          <button type="button" className={styles.backButton} aria-label="Back to conversations" onClick={() => setMobileChatOpen(false)}><FaArrowLeft /></button>
          {renderAvatar(selectedConversation.person)}
          <div className={styles.headerCopy}>
            <strong>{selectedConversation.person.name || 'School account'}</strong>
            <small>{formatRole(selectedConversation.person)}</small>
          </div>
          <MessageCategoryBadge category={selectedConversation.latest?.category} confidence={selectedConversation.latest?.categoryConfidence} />
        </header>
        <div className={styles.history} ref={historyRef} aria-live="polite">
          {groupByDate(selectedConversation.thread).map((group) => <div key={group.label || 'unknown-date'}>
            <time className={styles.date}>{formatDateLabel(group.messages[0]?.createdAt)}</time>
            {group.messages.map((message) => {
              const sent = getDirection(message, account) === 'sent';
              return <div className={`${styles.messageLine} ${sent ? styles.sentLine : ''}`} key={message._id}>
                <div className={`${styles.bubble} ${sent ? styles.sentBubble : ''}`}>
                  {message.replyTo && <div className={styles.replyQuote}><strong>{String(message.replyTo.sender) === asText(account?.id) && message.replyTo.senderModel === account?.model ? 'You' : selectedConversation.person.name}</strong><span>{message.replyTo.body}</span></div>}
                  {message.body}
                </div>
                <span className={styles.messageTime}>
                  {formatMessageTime(message.createdAt)}
                  {sent && <FaCheckDouble className={message.isRead ? styles.readReceipt : ''} aria-label={message.isRead ? 'Read' : 'Sent'} />}
                </span>
                <button type="button" className={styles.messageReplyButton} onClick={() => { setReplyTarget(message); bodyRef.current?.focus(); }} aria-label={`Reply to message from ${sent ? 'you' : selectedConversation.person.name}`}><FaReply /><span>Reply</span></button>
              </div>;
            })}
          </div>)}
        </div>
        {renderComposer()}
      </> : composing ? <>
        <header className={styles.chatHeader}>
          <button type="button" className={styles.backButton} aria-label="Back to conversations" onClick={() => setMobileChatOpen(false)}><FaArrowLeft /></button>
          <div className={styles.headerCopy}><strong>New message</strong><small>Choose a school account and write your message.</small></div>
        </header>
        <div className={styles.blank}>{renderComposer()}</div>
      </> : <div className={styles.blank}>
        <span className={styles.blankIcon}><FaEnvelope /></span>
        <h3>{loading ? 'Loading messages…' : 'Your conversations'}</h3>
        <p>{loading ? 'Please wait while we load your school messages.' : 'Choose a conversation or start a message to any school account.'}</p>
        {!loading && <button type="button" className={styles.blankButton} onClick={() => startCompose()}><FaEdit /> New message</button>}
      </div>}
    </section>
  </div>;
}
