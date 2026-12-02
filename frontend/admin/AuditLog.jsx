import { useState } from 'react';
import { apiRequest } from '../src/services/api.js';
import { EmptyState, ErrorAlert, Spinner } from '../src/components/ui.js';
import { formatDateTime, useAdminData } from './adminData.js';
import { Loadable, Pill } from './shared.jsx';

const ACTIONS = {
  'user.disable': 'Disabled account',
  'user.enable': 'Enabled account',
  'user.grant_admin': 'Granted admin',
  'user.revoke_admin': 'Removed admin',
  'user.reset_password': 'Reset password',
  'user.delete': 'Deleted member',
  'exercise.delete': 'Deleted custom exercise',
  'announcement.create': 'Posted announcement',
  'announcement.update': 'Edited announcement',
  'announcement.delete': 'Deleted announcement',
  'feedback.update': 'Updated feedback',
  'settings.update': 'Changed settings',
  'api_cache.clear': 'Cleared API cache',
};
const TONES = { 'user.delete': 'danger', 'exercise.delete': 'danger', 'user.disable': 'warning', 'user.reset_password': 'warning', 'settings.update': 'info' };

function describe(entry) {
  const target = entry.target?.email || entry.details?.title || entry.details?.name || '';
  if (entry.action === 'settings.update') {
    const changed = Object.keys(entry.details?.after || {}).filter((key) => entry.details.before?.[key] !== entry.details.after[key]);
    return changed.map((key) => `${key}: ${entry.details.before?.[key]} → ${entry.details.after[key]}`).join(', ') || 'No change';
  }
  if (entry.action === 'api_cache.clear') return `${entry.details?.entries ?? 0} cached responses`;
  if (entry.action === 'feedback.update') return [entry.details?.status && `status ${entry.details.status}`, entry.details?.replied && 'replied'].filter(Boolean).join(', ');
  return target;
}

export default function AuditLog() {
  const [action, setAction] = useState('');
  const state = useAdminData(`/admin/audit${action ? `?action=${encodeURIComponent(action)}` : ''}`);
  const [older, setOlder] = useState({ items: [], loading: false, done: false, error: '' });
  const items = [...(state.data || []), ...older.items];

  const loadOlder = async () => {
    const last = items.at(-1);
    setOlder((current) => ({ ...current, loading: true, error: '' }));
    try {
      const next = await apiRequest(`/admin/audit?${new URLSearchParams({ before: new Date(last.at).toISOString(), ...(action ? { action } : {}) })}`);
      setOlder((current) => ({ items: [...current.items, ...next], loading: false, done: next.length < 50, error: '' }));
    } catch (error) {
      setOlder((current) => ({ ...current, loading: false, error: error.message }));
    }
  };

  return (
    <section className="card card-pad space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="h-title">Audit log</h2>
          <p className="text-sm text-muted">Every admin action, newest first. Stored in PostgreSQL.</p>
        </div>
        <select aria-label="Filter by action" className="input max-w-xs" onChange={(event) => { setAction(event.target.value); setOlder({ items: [], loading: false, done: false, error: '' }); }} value={action}>
          <option value="">All actions</option>
          {Object.entries(ACTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <Loadable label="Loading audit log" state={state}>
        {() => (items.length ? (
          <>
            <ul className="divide-y divide-line">
              {items.map((entry) => (
                <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm" key={entry.id}>
                  <span className="w-40 shrink-0 text-xs text-muted">{formatDateTime(entry.at)}</span>
                  <Pill tone={TONES[entry.action] || 'neutral'}>{ACTIONS[entry.action] || entry.action}</Pill>
                  <span className="min-w-0 flex-1 truncate">{describe(entry)}</span>
                  <span className="text-xs text-muted">by {entry.adminEmail}</span>
                </li>
              ))}
            </ul>
            <ErrorAlert message={older.error} />
            {!older.done && (state.data?.length ?? 0) >= 50 && (
              <button className="btn-secondary btn-sm" disabled={older.loading} onClick={loadOlder} type="button">{older.loading && <Spinner />}Load older</button>
            )}
          </>
        ) : <EmptyState icon="history" title="No admin actions yet" />)}
      </Loadable>
    </section>
  );
}
