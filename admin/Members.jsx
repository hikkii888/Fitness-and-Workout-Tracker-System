import { useEffect, useState } from 'react';
import { apiRequest, sendJson } from '../src/api.js';
import { ConfirmDialog, EmptyState, ErrorAlert, Modal, Spinner } from '../src/components/ui.js';
import { pluralize } from '../src/lib/format.js';
import Icon from '../src/pages/Icon.js';
import { formatDay, useAdminData } from './adminData.js';
import { Loadable, Pill } from './shared.jsx';

const PAGE_SIZE = 25;

function MemberDetail({ id, currentUserId, onClose, onChanged }) {
  const state = useAdminData(`/admin/users/${id}`);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [confirm, setConfirm] = useState(null);

  const patch = async (body, label) => {
    setBusy(label);
    setError('');
    try {
      await sendJson(`/admin/users/${id}`, 'PATCH', body);
      state.reload();
      onChanged();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <Modal onClose={onClose} open size="lg" title="Member details">
      <Loadable label="Loading member" state={state}>
        {(member) => {
          const self = member.id === currentUserId;
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-lg font-bold">{member.name}</p>
                  <p className="truncate text-sm text-muted">{member.email}</p>
                  <p className="mt-1 text-xs text-muted">Joined {formatDay(member.createdAt)} · {pluralize(member.workouts, 'workout')} · last {formatDay(member.lastWorkoutAt)}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {member.isAdmin && <Pill tone="brand">Admin{member.adminFromEnv ? ' (ADMIN_EMAILS)' : ''}</Pill>}
                  {member.disabled ? <Pill tone="danger">Disabled</Pill> : <Pill tone="success">Active</Pill>}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-surface-2 p-3 text-sm">
                  <p className="eyebrow mb-1">Training goal</p>
                  {member.profile ? <p>{member.profile.goal} · {member.profile.days} · {member.profile.experience}</p> : <p className="text-muted">Not set</p>}
                </div>
                <div className="rounded-xl bg-surface-2 p-3 text-sm">
                  <p className="eyebrow mb-1">Saved data</p>
                  <p>{pluralize(member.counts.routines, 'routine')} · {pluralize(member.counts.customExercises, 'custom exercise')} · {pluralize(member.counts.bodyWeights, 'weigh-in')}</p>
                </div>
              </div>

              <div>
                <p className="eyebrow mb-2">Recent workouts</p>
                {member.recentWorkouts.length ? (
                  <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                    {member.recentWorkouts.map((workout) => (
                      <li className="flex items-center justify-between gap-3 px-3 py-2" key={workout.id}>
                        <span className="min-w-0 truncate font-medium">{workout.name}</span>
                        <span className="shrink-0 text-xs text-muted">{formatDay(workout.date)} · {workout.duration} min · {workout.exercises} ex.</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted">No workouts yet.</p>}
              </div>

              {tempPassword && (
                <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm" role="status">
                  <p className="font-semibold">Temporary password (shown once)</p>
                  <p className="mt-1 font-mono text-base tracking-wide">{tempPassword}</p>
                  <p className="mt-1 text-xs text-muted">Give it to the member privately. They are signed out everywhere and should change it in Profile.</p>
                </div>
              )}
              <ErrorAlert message={error} />

              <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                <button className="btn-secondary btn-sm" disabled={self || Boolean(busy)} onClick={() => patch({ disabled: !member.disabled }, 'disable')} type="button">
                  {busy === 'disable' ? <Spinner /> : <Icon name={member.disabled ? 'check' : 'pause'} />}{member.disabled ? 'Enable account' : 'Disable account'}
                </button>
                <button className="btn-secondary btn-sm" disabled={self || member.adminFromEnv || Boolean(busy)} onClick={() => patch({ isAdmin: !member.isAdmin }, 'admin')} type="button">
                  {busy === 'admin' ? <Spinner /> : <Icon name="settings" />}{member.isAdmin ? 'Remove admin' : 'Make admin'}
                </button>
                <button className="btn-secondary btn-sm" disabled={Boolean(busy)} onClick={() => setConfirm('reset')} type="button"><Icon name="refresh" />Reset password</button>
                <button className="btn-ghost btn-sm text-danger hover:bg-danger/10" disabled={self || Boolean(busy)} onClick={() => setConfirm('delete')} type="button"><Icon name="trash" />Delete</button>
              </div>
              {self && <p className="text-xs text-muted">You can’t disable, demote, or delete your own account here.</p>}

              <ConfirmDialog
                confirmLabel="Reset password"
                description={`${member.name} will be signed out everywhere and need the temporary password to sign in.`}
                onClose={() => setConfirm(null)}
                onConfirm={async () => { setTempPassword((await sendJson(`/admin/users/${id}/reset-password`, 'POST')).temporaryPassword); }}
                open={confirm === 'reset'}
                title="Reset this member’s password?"
                tone="primary"
              />
              <ConfirmDialog
                confirmLabel="Delete member"
                description={`This permanently deletes ${member.name}’s account, workouts, plan, routines, and feedback. It can’t be undone.`}
                onClose={() => setConfirm(null)}
                onConfirm={async () => { await apiRequest(`/admin/users/${id}`, { method: 'DELETE' }); onChanged(); onClose(); }}
                open={confirm === 'delete'}
                title={`Delete ${member.name}?`}
              />
            </div>
          );
        }}
      </Loadable>
    </Modal>
  );
}

export default function Members({ currentUserId }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [openId, setOpenId] = useState(null);
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(query.trim()); setOffset(0); }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const state = useAdminData(`/admin/users?${new URLSearchParams({ q: search, offset: String(offset), limit: String(PAGE_SIZE) })}`);

  return (
    <section className="card card-pad space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="h-title">Members</h2>
        <input aria-label="Search members by name or email" className="input max-w-xs" onChange={(event) => setQuery(event.target.value)} placeholder="Search name or email" type="search" value={query} />
      </div>
      <Loadable label="Loading members" state={state}>
        {({ total, items }) => (items.length ? (
          <>
            <ul className="divide-y divide-line">
              {items.map((member) => (
                <li key={member.id}>
                  <button className="flex w-full items-center gap-3 py-3 text-left hover:bg-surface-2/60" onClick={() => setOpenId(member.id)} type="button">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{member.name}</span>
                      <span className="block truncate text-xs text-muted">{member.email}</span>
                    </span>
                    <span className="hidden text-right text-xs text-muted sm:block">{member.workouts} workouts<br />joined {formatDay(member.createdAt)}</span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {member.isAdmin && <Pill tone="brand">Admin</Pill>}
                      {member.disabled && <Pill tone="danger">Disabled</Pill>}
                    </span>
                    <Icon className="h-4 w-4 shrink-0 text-muted" name="chevron-right" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between text-sm text-muted">
              <span>{offset + 1}–{offset + items.length} of {total}</span>
              <div className="flex gap-2">
                <button className="btn-secondary btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} type="button">Previous</button>
                <button className="btn-secondary btn-sm" disabled={offset + items.length >= total} onClick={() => setOffset(offset + PAGE_SIZE)} type="button">Next</button>
              </div>
            </div>
          </>
        ) : <EmptyState icon="user" title={search ? 'No members match' : 'No members yet'} />)}
      </Loadable>
      {openId && <MemberDetail currentUserId={currentUserId} id={openId} onChanged={state.reload} onClose={() => setOpenId(null)} />}
    </section>
  );
}
