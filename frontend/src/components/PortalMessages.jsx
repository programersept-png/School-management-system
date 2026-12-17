import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FaArrowLeft, FaCheckDouble, FaEdit, FaEnvelope, FaPaperPlane,
  FaRedo, FaSearch, FaSmile, FaTimes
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
  const [fieldErrors, setFieldErrors] = useState({});
  const messagesRef = useRef([]);
  const accountRef = useRef(null);
  const onWorkspaceChangeRef = useRef(onWorkspaceChange);
  const requestRef = useRef(0);
  const historyRef = useRef(null);
  const recipientRef = useRef(null);
  const subjectRef = useRef(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    onWorkspaceChangeRef.current = onWorkspaceChange;
  }, [onWorkspaceChange]);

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
      const { data } = await api.get('/messages/workspace');
      if (requestId !== requestRef.current) return;
      const nextMessages = Array.isArray(data.messages) ? data.messages : [];
      const nextRecipients = Array.isArray(data.recipients) ? data.recipients : [];
      accountRef.current = data.account || null;
      setAccount(data.account || null);
      setRecipients(nextRecipients);
      commitMessages(nextMessages);
      if (data.permissions?.canBroadcast) setAllowBroadcastState(true);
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
    const intervalId = window.setInterval(refreshRecentMessages, 15000);
    window.addEventListener('focus', refreshRecentMessages);
    document.addEventListener('visibilitychange', refreshRecentMessages);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshRecentMessages);
      document.removeEventListener('visibilitychange', refreshRecentMessages);
      requestRef.current += 1;
    };
  }, [loadWorkspace]);

  const recipientMap = useMemo(() => new Map(recipients.map((person) => [getConversationKey(person), person])), [recipients]);
  const conversations = useMemo(() => buildConversations(messages, account).map((conversation) => ({
    ...conversation,
    person: { ...conversation.person, ...(recipientMap.get(conversation.key) || {}) }
  })), [messages, account, recipientMap]);
  const filteredConversations = useMemo(() => {
    const search = query.trim().toLowerCase();
    return conversations.filter((conversation) => {
      if (filter === 'unread' && !conversation.unreadCount) return false;
      if (!search) return true;
      return `${conversation.person.name || ''} ${formatRole(conversation.person)} ${conversation.latest?.subject || ''} ${conversation.latest?.body || ''}`
        .toLowerCase()
        .includes(search);
    });
  }, [conversations, filter, query]);
  const selectedConversation = conversations.find((conversation) => conversation.key === selectedKey) || null;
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
    if (!selectedKey && !composing && filteredConversations[0]) setSelectedKey(filteredConversations[0].key);
  }, [composing, filteredConversations, selectedKey]);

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
      await api.patch('/messages/read', { messageIds });
    } catch (requestError) {
      commitMessages(previous);
      setError(requestError.response?.data?.message || 'Unable to mark this conversation as read.');
    }
  }, [commitMessages]);

  useEffect(() => {
    if (selectedUnreadKey) markRead(selectedUnreadKey.split(','));
  }, [markRead, selectedUnreadKey]);

  useEffect(() => {
    if (historyRef.current) historyRef.current.scrollTop = historyRef.current.scrollHeight;
  }, [mobileChatOpen, selectedKey, selectedConversation?.thread.length]);

  const selectConversation = (conversation) => {
    setSelectedKey(conversation.key);
    setComposing(false);
    setBody('');
    setSubject('');
    setFieldErrors({});
    setError('');
    setNotice('');
    setEmojiOpen(false);
    setMobileChatOpen(true);
  };

  const startCompose = (person = null) => {
    setComposing(true);
    setSelectedKey('');
    setRecipientKey(person ? getConversationKey(person) : '');
    setSubject('');
    setBody('');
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
        body: body.trim()
      });
      setBody('');
      setSubject('');
      setEmojiOpen(false);
      setNotice(data.recipientCount > 1
        ? `Message sent to ${data.recipientCount} school accounts.`
        : 'Message sent.');
      if (data.recipientCount > 1 || !data._id) {
        await loadWorkspace();
      } else {
        commitMessages([data, ...messagesRef.current]);
        setSelectedKey(getConversationKey({ id: data.receiver, model: data.receiverModel }));
        setComposing(false);
      }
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
    <div className={styles.bar}>
      <button type="button" className={styles.icon} aria-label="Add emoji" aria-expanded={emojiOpen} onClick={() => setEmojiOpen((open) => !open)}><FaSmile /></button>
      <textarea
        ref={bodyRef}
        rows="1"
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

  return <div className={`${styles.workspace} ${mobileChatOpen ? styles.mobileChatOpen : ''}`}>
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
      </div>
      <div className={styles.list}>
        {filteredConversations.map((conversation) => <button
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
        {!loading && !filteredConversations.length && <p className={styles.empty}>{query || filter === 'unread' ? 'No conversations match this view.' : 'No conversations yet. Start a new message.'}</p>}
        {loadError && <div className={styles.loadError} role="alert"><p>{loadError}</p><button type="button" onClick={loadWorkspace}>Try again</button></div>}
      </div>
    </aside>

    <section className={styles.chat} aria-label={composing ? 'New message' : 'Selected conversation'}>
      {selectedConversation ? <>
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
                <div className={`${styles.bubble} ${sent ? styles.sentBubble : ''}`}>{message.body}</div>
                <span className={styles.messageTime}>
                  {formatMessageTime(message.createdAt)}
                  {sent && <FaCheckDouble className={message.isRead ? styles.readReceipt : ''} aria-label={message.isRead ? 'Read' : 'Sent'} />}
                </span>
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
