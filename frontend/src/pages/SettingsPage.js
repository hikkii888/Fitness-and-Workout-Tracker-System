import { useState } from 'react';
import { apiRequest, sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import Icon from '../components/Icon';
import { ErrorAlert, Field, Modal, PageHeader, Segmented, Spinner } from '../components/ui';
import { downloadFile, workoutsToCsv } from '../lib/exportCsv';
import { localDateKey } from '../lib/format';

function Section({ title, description, children }) {
  return (
    <section className="card grid gap-6 p-5 sm:p-6 lg:grid-cols-[240px_1fr]">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function SettingsPage() {
  const { user, setUser, units, workouts, notify, signOut, navigate } = useApp();
  const [saving, setSaving] = useState('');
  const [error, setError] = useState({});
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [passwordState, setPasswordState] = useState({ busy: false, error: '' });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteState, setDeleteState] = useState({ busy: false, error: '' });
  const [exportBusy, setExportBusy] = useState('');

  const save = async (key, body, message) => {
    setSaving(key);
    setError((current) => ({ ...current, [key]: '' }));
    try {
      const { user: saved } = await sendJson('/auth/profile', 'PATCH', body);
      setUser(saved);
      notify(message);
    } catch (requestError) {
      setError((current) => ({ ...current, [key]: requestError.message }));
    } finally {
      setSaving('');
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (password.newPassword.length < 8) return setPasswordState({ busy: false, error: 'New password must be at least 8 characters.' });
    if (password.newPassword !== password.confirm) return setPasswordState({ busy: false, error: 'New passwords don’t match.' });
    setPasswordState({ busy: true, error: '' });
    try {
      await sendJson('/auth/password', 'PATCH', { currentPassword: password.currentPassword, newPassword: password.newPassword });
      setPassword({ currentPassword: '', newPassword: '', confirm: '' });
      setPasswordState({ busy: false, error: '' });
      notify('Password changed. Other devices were signed out.');
    } catch (requestError) {
      setPasswordState({ busy: false, error: requestError.message });
    }
  };

  const exportJson = async () => {
    setExportBusy('json');
    try {
      const data = await apiRequest('/export');
      downloadFile(`form-export-${localDateKey()}.json`, JSON.stringify(data, null, 2), 'application/json');
      notify('Your data was downloaded.');
    } catch (requestError) {
      notify(requestError.message, 'error');
    } finally {
      setExportBusy('');
    }
  };

  const exportCsv = () => {
    downloadFile(`form-workouts-${localDateKey()}.csv`, workoutsToCsv(workouts, units), 'text/csv;charset=utf-8');
    notify('Workout sets downloaded as CSV.');
  };

  const deleteAccount = async () => {
    setDeleteState({ busy: true, error: '' });
    try {
      await sendJson('/auth/account', 'DELETE', { password: deletePassword });
      try { window.localStorage.removeItem(`form.activeWorkout.${user.id}`); } catch { /* ignore */ }
      window.location.assign('/login');
    } catch (requestError) {
      setDeleteState({ busy: false, error: requestError.message });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader actions={<button className="btn-secondary" onClick={() => navigate('/profile')} type="button">Open profile</button>} description="Customize the app and manage account security." eyebrow="Account" title="Settings" />

      <Section description="Choose how weights are shown and the look of the app." title="Preferences">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm font-semibold">Weight units</p><p className="text-xs text-muted">Stored safely in kg; shown in your choice.</p></div>
            <Segmented label="Weight units" onChange={(value) => save('units', { units: value }, `Units set to ${value}.`)} options={[{ value: 'kg', label: 'Kilograms' }, { value: 'lb', label: 'Pounds' }]} value={user.units} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm font-semibold">Theme</p><p className="text-xs text-muted">System follows your device setting.</p></div>
            <Segmented label="Theme" onChange={(value) => save('theme', { theme: value }, 'Theme updated.')} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} value={user.theme} />
          </div>
          <ErrorAlert message={error.units || error.theme} />
          {saving && <p className="text-xs text-muted">Saving…</p>}
        </div>
      </Section>

      <Section description="Changing your password signs out your other sessions." title="Security">
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={changePassword}>
          <Field label="Current password"><input autoComplete="current-password" className="input" onChange={(event) => setPassword({ ...password, currentPassword: event.target.value })} required type="password" value={password.currentPassword} /></Field>
          <Field label="New password"><input autoComplete="new-password" className="input" minLength={8} onChange={(event) => setPassword({ ...password, newPassword: event.target.value })} required type="password" value={password.newPassword} /></Field>
          <Field label="Confirm new password"><input autoComplete="new-password" className="input" onChange={(event) => setPassword({ ...password, confirm: event.target.value })} required type="password" value={password.confirm} /></Field>
          <div className="sm:col-span-3">
            <ErrorAlert className="mb-3" message={passwordState.error} />
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" disabled={passwordState.busy || !password.currentPassword || !password.newPassword} type="submit">{passwordState.busy && <Spinner />}Change password</button>
              <button className="btn-secondary" onClick={signOut} type="button"><Icon name="logout" />Sign out</button>
            </div>
          </div>
        </form>
      </Section>

      <Section description="Download a copy of everything saved to your account. Files stay on your computer." title="Your data">
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" disabled={exportBusy === 'json'} onClick={exportJson} type="button">{exportBusy === 'json' ? <Spinner /> : <Icon name="note" />}Download all data (JSON)</button>
          <button className="btn-secondary" disabled={!workouts.length} onClick={exportCsv} type="button"><Icon name="layers" />Download workout sets (CSV)</button>
        </div>
        <p className="mt-3 text-xs text-muted">
          JSON includes your profile, goal, plan, workouts, body weights, routines, custom exercises, and favorites.
          The CSV has one row per set and opens in Excel or Google Sheets{workouts.length ? '' : ' (log a workout first)'}.
        </p>
      </Section>

      <section className="rounded-2xl border border-danger/30 bg-danger/5 p-5 sm:p-6">
        <h2 className="font-semibold text-danger">Delete account</h2>
        <p className="mt-1 text-sm text-muted">Permanently removes your account, workouts, plan, body weights, and custom exercises. This can’t be undone.</p>
        <button className="btn-danger mt-4" onClick={() => { setDeleteOpen(true); setDeletePassword(''); setDeleteState({ busy: false, error: '' }); }} type="button">Delete my account</button>
      </section>

      <Modal
        footer={<><button className="btn-secondary" disabled={deleteState.busy} onClick={() => setDeleteOpen(false)} type="button">Cancel</button><button className="btn-danger" disabled={deleteState.busy || !deletePassword} onClick={deleteAccount} type="button">{deleteState.busy && <Spinner />}Delete forever</button></>}
        onClose={deleteState.busy ? undefined : () => setDeleteOpen(false)}
        open={deleteOpen}
        size="sm"
        title="Delete your account?"
      >
        <p className="mb-4 text-sm text-muted">All of your data will be permanently deleted. Enter your password to confirm.</p>
        <Field label="Password"><input autoComplete="current-password" className="input" onChange={(event) => setDeletePassword(event.target.value)} type="password" value={deletePassword} /></Field>
        <ErrorAlert className="mt-3" message={deleteState.error} />
      </Modal>
    </div>
  );
}

export default SettingsPage;
