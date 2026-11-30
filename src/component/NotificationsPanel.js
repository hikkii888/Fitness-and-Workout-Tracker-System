import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import Icon from './Icon';

const hydrationIntervals = [1, 2, 3, 4, 6];

function getTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

function formatCreatedAt(value) {
  const timestamp = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function NotificationsPanel({ onClose, onUnreadCountChange }) {
  const [notifications, setNotifications] = useState([]);
  const [preferences, setPreferences] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const timeZone = getTimeZone();

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    apiRequest(`/notifications?timeZone=${encodeURIComponent(timeZone)}`)
      .then((response) => {
        if (!active) return;
        setNotifications(response.notifications);
        setPreferences(response.preferences);
        onUnreadCountChange(response.unreadCount);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [onUnreadCountChange, timeZone]);

  const unreadCount = notifications.filter((notification) => !notification.readAt).length;

  const updatePreference = (key, value) => {
    setPreferences((current) => ({ ...current, [key]: value }));
  };

  const savePreferences = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const saved = await apiRequest('/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({ ...preferences, timeZone }),
      });
      setPreferences(saved);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const markRead = async (notificationId) => {
    setError('');
    try {
      await apiRequest(`/notifications/${notificationId}/read`, { method: 'PATCH' });
      setNotifications((current) => current.map((notification) => (
        notification.id === notificationId
          ? { ...notification, readAt: new Date().toISOString() }
          : notification
      )));
      onUnreadCountChange(Math.max(0, unreadCount - 1));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const markAllRead = async () => {
    setError('');
    try {
      await apiRequest('/notifications/read-all', { method: 'POST' });
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((notification) => (
        notification.readAt ? notification : { ...notification, readAt }
      )));
      onUnreadCountChange(0);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section
        aria-labelledby="notifications-title"
        aria-modal="true"
        className="history-dialog notification-dialog"
        role="dialog"
      >
        <button aria-label="Close notifications" className="dialog-close" onClick={onClose} type="button">×</button>
        <span className="dialog-symbol notification-dialog-symbol"><Icon name="bell" /></span>
        <p className="eyebrow">YOUR ACTIVITY</p>
        <div className="notification-heading">
          <h2 id="notifications-title">Notifications</h2>
          {unreadCount > 0 && <button className="text-link" onClick={markAllRead} type="button">Mark all read</button>}
        </div>
        <p className="dialog-description">
          {unreadCount ? `${unreadCount} unread reminder${unreadCount === 1 ? '' : 's'}` : 'You’re all caught up.'}
        </p>

        {error && <p className="api-error" role="alert">{error}</p>}
        {loading ? (
          <p className="history-loading" role="status">Loading notifications…</p>
        ) : notifications.length ? (
          <div className="notification-list" aria-label="Recent notifications">
            {notifications.map((notification) => (
              <article
                className={`notification-item ${notification.readAt ? 'is-read' : 'is-unread'}`}
                key={notification.id}
              >
                <span className="notification-item-icon"><Icon name={notification.type === 'streak' ? 'flame' : notification.type === 'missed-workout' ? 'calendar' : 'bell'} /></span>
                <div className="notification-item-copy">
                  <strong>{notification.title}</strong>
                  <p>{notification.message}</p>
                  <time>{formatCreatedAt(notification.createdAt)}</time>
                </div>
                {!notification.readAt && (
                  <button
                    aria-label={`Mark ${notification.title} as read`}
                    className="notification-read-button"
                    onClick={() => markRead(notification.id)}
                    type="button"
                  >
                    <Icon name="check" />
                  </button>
                )}
              </article>
            ))}
          </div>
        ) : !loading && (
          <p className="notification-empty">Reminders and workout milestones will appear here.</p>
        )}

        {preferences && (
          <form className="notification-preferences" onSubmit={savePreferences}>
            <div className="notification-preferences-heading">
              <div><p className="eyebrow">REMINDER SETTINGS</p><h3>Choose your timing</h3></div>
              <Icon name="clock" />
            </div>
            <label className="notification-setting">
              Missed workout reminder
              <input
                aria-label="Missed workout reminder time"
                onChange={(event) => updatePreference('missedWorkoutTime', event.target.value)}
                type="time"
                value={preferences.missedWorkoutTime}
              />
            </label>
            <label className="notification-setting">
              Streak protection reminder
              <input
                aria-label="Streak protection reminder time"
                onChange={(event) => updatePreference('streakReminderTime', event.target.value)}
                type="time"
                value={preferences.streakReminderTime}
              />
            </label>
            <label className="notification-toggle">
              <input
                checked={preferences.hydrationEnabled}
                onChange={(event) => updatePreference('hydrationEnabled', event.target.checked)}
                type="checkbox"
              />
              <span>Enable hydration nudges</span>
            </label>
            <label className="notification-setting">
              Hydration interval
              <select
                aria-label="Hydration reminder interval"
                disabled={!preferences.hydrationEnabled}
                onChange={(event) => updatePreference('hydrationIntervalHours', Number(event.target.value))}
                value={preferences.hydrationIntervalHours}
              >
                {hydrationIntervals.map((hours) => <option key={hours} value={hours}>Every {hours} hour{hours === 1 ? '' : 's'}</option>)}
              </select>
            </label>
            <p className="notification-setting-help">Hydration nudges run from 8:00 AM to 8:00 PM in {timeZone}.</p>
            <button className="primary-button notification-save-button" disabled={saving} type="submit">
              {saving ? 'Saving…' : 'Save reminder settings'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export default NotificationsPanel;
