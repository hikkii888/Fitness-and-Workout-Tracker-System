import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { ErrorAlert, Field, Modal, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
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
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const timeZone = getTimeZone();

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
    setSaved(false);
    setPreferences((current) => ({ ...current, [key]: value }));
  };

  const savePreferences = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const savedPreferences = await apiRequest('/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({ ...preferences, timeZone }),
      });
      setPreferences(savedPreferences);
      setSaved(true);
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
    <Modal
      description={unreadCount ? `${unreadCount} unread reminder${unreadCount === 1 ? '' : 's'}` : 'You’re all caught up.'}
      onClose={onClose}
      open
      size="lg"
      title="Notifications"
    >
      <ErrorAlert className="mb-3" message={error} />
      {unreadCount > 0 && (
        <div className="mb-2 flex justify-end"><button className="btn-ghost btn-sm" onClick={markAllRead} type="button"><Icon name="check" />Mark all read</button></div>
      )}
      {loading ? (
        <p className="flex items-center gap-2 py-4 text-sm text-muted" role="status"><Spinner />Loading notifications…</p>
      ) : notifications.length ? (
        <ul aria-label="Recent notifications" className="space-y-2">
          {notifications.map((notification) => (
            <li
              className={cx('flex items-start gap-3 rounded-xl border px-3 py-3', notification.readAt ? 'border-line opacity-70' : 'border-brand/30 bg-brand/5')}
              key={notification.id}
            >
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-brand">
                <Icon className="h-4 w-4" name={notification.type === 'streak' ? 'flame' : notification.type === 'missed-workout' ? 'calendar' : 'bell'} />
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{notification.title}</p>
                <p className="mt-0.5 text-muted">{notification.message}</p>
                <time className="mt-1 block text-xs text-muted">{formatCreatedAt(notification.createdAt)}</time>
              </div>
              {!notification.readAt && (
                <button aria-label={`Mark ${notification.title} as read`} className="btn-icon h-8 w-8" onClick={() => markRead(notification.id)} type="button">
                  <Icon name="check" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-4 text-sm text-muted">Reminders and workout milestones will appear here.</p>
      )}

      {preferences && (
        <form className="mt-5 space-y-3 rounded-xl bg-surface-2 p-4" onSubmit={savePreferences}>
          <p className="eyebrow">Reminder settings</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Missed workout reminder">
              <input className="input" onChange={(event) => updatePreference('missedWorkoutTime', event.target.value)} type="time" value={preferences.missedWorkoutTime} />
            </Field>
            <Field label="Streak protection reminder">
              <input className="input" onChange={(event) => updatePreference('streakReminderTime', event.target.value)} type="time" value={preferences.streakReminderTime} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input checked={preferences.hydrationEnabled} className="h-4 w-4 accent-brand" onChange={(event) => updatePreference('hydrationEnabled', event.target.checked)} type="checkbox" />
            Enable hydration nudges
          </label>
          <Field hint={`Hydration nudges run from 8:00 AM to 8:00 PM in ${timeZone}.`} label="Hydration interval">
            <select className="input" disabled={!preferences.hydrationEnabled} onChange={(event) => updatePreference('hydrationIntervalHours', Number(event.target.value))} value={preferences.hydrationIntervalHours}>
              {hydrationIntervals.map((hours) => <option key={hours} value={hours}>Every {hours} hour{hours === 1 ? '' : 's'}</option>)}
            </select>
          </Field>
          <div className="flex items-center gap-3">
            <button className="btn-primary btn-sm" disabled={saving} type="submit">{saving && <Spinner />}{saving ? 'Saving…' : 'Save reminder settings'}</button>
            {saved && <span className="text-sm text-success" role="status">Saved.</span>}
          </div>
        </form>
      )}
    </Modal>
  );
}

export default NotificationsPanel;
