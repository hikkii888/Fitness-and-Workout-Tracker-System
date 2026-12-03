import { useState } from 'react';
import { sendJson } from '../src/services/api.js';
import { EmptyState, ErrorAlert, Segmented, Spinner } from '../src/components/ui.js';
import { formatDateTime, useAdminData } from './adminData.js';
import { Loadable, Pill } from './shared.jsx';

const STATUS_LABELS = { open: 'Open', 'in-progress': 'In progress', done: 'Done' };
const STATUS_TONES = { open: 'warning', 'in-progress': 'info', done: 'success' };
const CATEGORY_LABELS = { bug: 'Bug', idea: 'Idea', other: 'Other' };

function FeedbackItem({ item, onSaved }) {
  const [reply, setReply] = useState(item.reply || '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const save = async (body, label) => {
    setBusy(label);
    setError('');
    try {
      await sendJson(`/admin/feedback/${item.id}`, 'PATCH', body);
      onSaved();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Pill tone={STATUS_TONES[item.status]}>{STATUS_LABELS[item.status]}</Pill>
        <Pill>{CATEGORY_LABELS[item.category] || item.category}</Pill>
        <span>{item.userName} · {item.userEmail}</span>
        <span>· {formatDateTime(item.createdAt)}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm">{item.message}</p>
      <label className="block">
        <span className="field-label">Reply to member (they see it on their Feedback page)</span>
        <textarea className="input" maxLength={2000} onChange={(event) => setReply(event.target.value)} rows={2} value={reply} />
      </label>
      <ErrorAlert message={error} />
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary btn-sm" disabled={Boolean(busy) || reply === (item.reply || '')} onClick={() => save({ reply }, 'reply')} type="button">{busy === 'reply' && <Spinner />}Save reply</button>
        <span className="text-xs text-muted">Mark as:</span>
        {Object.entries(STATUS_LABELS).filter(([status]) => status !== item.status).map(([status, label]) => (
          <button className="btn-secondary btn-sm" disabled={Boolean(busy)} key={status} onClick={() => save({ status }, status)} type="button">{busy === status && <Spinner />}{label}</button>
        ))}
        {item.repliedAt && <span className="text-xs text-muted">Replied {formatDateTime(item.repliedAt)} by {item.repliedBy}</span>}
      </div>
    </li>
  );
}

export default function Feedback() {
  const [status, setStatus] = useState('open');
  const state = useAdminData(`/admin/feedback${status === 'all' ? '' : `?status=${status}`}`);
  return (
    <section className="card card-pad space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="h-title">Member feedback</h2>
        <Segmented
          label="Filter feedback by status"
          onChange={setStatus}
          options={[...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label: `${label}${state.data ? ` (${state.data.counts[value]})` : ''}` })), { value: 'all', label: 'All' }]}
          value={status}
        />
      </div>
      <Loadable label="Loading feedback" state={state}>
        {({ items }) => (items.length
          ? <ul className="divide-y divide-line">{items.map((item) => <FeedbackItem item={item} key={`${item.id}-${item.updatedAt || ''}`} onSaved={state.reload} />)}</ul>
          : <EmptyState icon="message" title="Nothing here" description="Members send feedback from the Feedback page in the app." />)}
      </Loadable>
    </section>
  );
}
