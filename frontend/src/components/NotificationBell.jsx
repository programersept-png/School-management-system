import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FaBell } from 'react-icons/fa';
import api from '../services/api';
import styles from './NotificationBell.module.css';

const getErrorMessage = (error) => error.response?.data?.message || 'Unable to load notifications.';

const formatNotificationDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
};

export default function NotificationBell() {
  const rootRef = useRef(null);
  const pollingPausedRef = useRef(false);
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/notifications');
      setNotifications(Array.isArray(data) ? data : []);
    } catch (loadError) {
      pollingPausedRef.current = true;
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
    const intervalId = window.setInterval(() => {
      if (!pollingPausedRef.current) loadNotifications();
    }, 30000);
    return () => window.clearInterval(intervalId);
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsidePointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const unreadCount = notifications.filter((notification) => !notification.isRead).length;

  const markRead = async (notification) => {
    if (notification.isRead || savingId) return;
    setSavingId(notification._id);
    setError('');
    try {
      const { data } = await api.patch(`/notifications/${notification.source}/${notification.sourceId}/read`);
      setNotifications((current) => current.map((item) => item._id === notification._id ? data : item));
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSavingId('');
    }
  };

  const markAllRead = async () => {
    if (!unreadCount || savingId) return;
    setSavingId('all');
    setError('');
    try {
      await api.patch('/notifications/read-all');
      setNotifications((current) => current.map((notification) => ({ ...notification, isRead: true })));
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className={styles.wrap} ref={rootRef}>
      <button
        type="button"
        className={styles.trigger}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => {
          const nextOpen = !open;
          setOpen(nextOpen);
          if (nextOpen) {
            pollingPausedRef.current = false;
            loadNotifications();
          }
        }}
      >
        <FaBell />
        {unreadCount > 0 && <span className={styles.badge}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && <section className={styles.panel} aria-label="Notifications">
        <div className={styles.panelHeader}>
          <strong>Notifications</strong>
          <button type="button" className={styles.markAll} disabled={!unreadCount || Boolean(savingId)} onClick={markAllRead}>
            {savingId === 'all' ? 'Saving…' : 'Mark all read'}
          </button>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {loading ? <p className={styles.empty} role="status">Loading notifications…</p>
          : notifications.length ? <div className={styles.list}>
            {notifications.map((notification) => <button
              key={notification._id}
              type="button"
              className={`${styles.item} ${notification.isRead ? '' : styles.unread}`}
              onClick={() => markRead(notification)}
              disabled={Boolean(savingId)}
            >
              <strong>{notification.title || 'Notification'}</strong>
              <span>{notification.message}</span>
              <small>{formatNotificationDate(notification.createdAt)}</small>
            </button>)}
          </div> : <p className={styles.empty}>You have no notifications.</p>}
      </section>}
    </div>
  );
}
