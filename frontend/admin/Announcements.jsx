import { useState } from 'react';
import { apiRequest, sendJson } from '../src/services/api.js';
import { ConfirmDialog, EmptyState, ErrorAlert, Field, Modal, Spinner } from '../src/components/ui.js';
import Icon from '../src/components/Icon.js';
import { formatDateTime, useAdminData } from './adminData.js';
import { Loadable, Pill } from './shared.jsx';

const LEVELS = [['info', 'Info'], ['success', 'Good news'], ['warning', 'Warning']];
const LEVEL_TONES = { info: 'info', success: 'success', warning: 'warning' };

// <input type="datetime-local"> wants local "YYYY-MM-DDTHH:MM".
const toLocalInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

function statusOf(item, now = Date.now()) {
  if (new Date(item.startsAt).getTime() > now) return ['Scheduled', 'info'];
  if (item.endsAt && new Date(item.endsAt).getTime() <= now) return ['Ended', 'neutral'];
  return ['Live', 'success'];
}

function AnnouncementForm({ initial, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: initial?.title || '',
    message: initial?.message || '',
    level: initial?.level || 'info',
    startsAt: toLocalInput(initial?.startsAt),
    endsAt: toLocalInput(initial?.endsAt),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = { ...form, startsAt: fromLocalInput(form.startsAt), endsAt: fromLocalInput(form.endsAt) };
      await (initial ? sendJson(`/admin/announcements/${initial.id}`, 'PUT', body) : sendJson('/admin/announcements', 'POST', body));
      onSaved();
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} open title={initial ? 'Edit announcement' : 'New announcement'}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Title"><input className="input" maxLength={100} onChange={update('title')} required value={form.title} /></Field>
        <Field hint="Shown on every member’s dashboard while it is live." label="Message">
          <textarea className="input" maxLength={1000} onChange={update('message')} required rows={3} value={form.message} />
        </Field>
        <Field label="Style">
          <select className="input" onChange={update('level')} value={form.level}>{LEVELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field hint="Empty = now" label="Starts"><input className="input" onChange={update('startsAt')} type="datetime-local" value={form.startsAt} /></Field>
          <Field hint="Empty = until you delete it" label="Ends"><input className="input" onChange={update('endsAt')} type="datetime-local" value={form.endsAt} /></Field>
        </div>
        <ErrorAlert message={error} />
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose} type="button">Cancel</button>
          <button className="btn-primary" disabled={saving} type="submit">{saving && <Spinner />}{initial ? 'Save changes' : 'Publish'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Announcements() {
  const state = useAdminData('/admin/announcements');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  return (
    <section className="card card-pad space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="h-title">Announcements</h2>
        <button className="btn-primary btn-sm" onClick={() => setEditing('new')} type="button"><Icon name="plus" />New announcement</button>
      </div>
      <Loadable label="Loading announcements" state={state}>
        {(items) => (items.length ? (
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const [status, tone] = statusOf(item);
              return (
                <li className="flex flex-wrap items-start gap-3 py-3" key={item.id}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{item.title}</span>
                      <Pill tone={tone}>{status}</Pill>
                      <Pill tone={LEVEL_TONES[item.level]}>{LEVELS.find(([value]) => value === item.level)?.[1]}</Pill>
                    </div>
                    <p className="mt-1 text-sm text-muted">{item.message}</p>
                    <p className="mt-1 text-xs text-muted">{formatDateTime(item.startsAt)} → {item.endsAt ? formatDateTime(item.endsAt) : 'no end'}</p>
                  </div>
                  <div className="flex gap-1">
                    <button aria-label={`Edit ${item.title}`} className="btn-icon h-8 w-8" onClick={() => setEditing(item)} type="button"><Icon name="edit" /></button>
                    <button aria-label={`Delete ${item.title}`} className="btn-icon h-8 w-8 hover:text-danger" onClick={() => setDeleting(item)} type="button"><Icon name="trash" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <EmptyState icon="bell" title="No announcements" description="Post news, gym hours, or maintenance notices for all members." />)}
      </Loadable>
      {editing && <AnnouncementForm initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={state.reload} />}
      <ConfirmDialog
        confirmLabel="Delete"
        description="Members stop seeing it right away."
        onClose={() => setDeleting(null)}
        onConfirm={async () => { await apiRequest(`/admin/announcements/${deleting.id}`, { method: 'DELETE' }); state.reload(); }}
        open={Boolean(deleting)}
        title={`Delete “${deleting?.title}”?`}
      />
    </section>
  );
}
