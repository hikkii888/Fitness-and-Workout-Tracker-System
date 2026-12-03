import { useState } from 'react';
import { sendJson } from '../src/services/api.js';
import { EmptyState, ErrorAlert, Field, Modal, ProgressBar, Spinner } from '../src/components/ui.js';
import { pluralize } from '../src/lib/format.js';
import { formatDay, useAdminData } from './adminData.js';
import { Loadable, Pill } from './shared.jsx';

function setTotals(workout) {
  return workout.exercises.reduce((totals, exercise) => {
    const sets = Array.isArray(exercise.sets) ? exercise.sets : [];
    return { done: totals.done + sets.filter((set) => set.completed).length, total: totals.total + sets.length };
  }, { done: 0, total: 0 });
}

function AssignPlan({ client, plans, onClose, onSaved }) {
  const [templateId, setTemplateId] = useState(client.assignedPlanId || plans[0]?.id || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await sendJson(`/admin/clients/${client.id}/plan`, 'PUT', { templateId });
      onSaved();
      onClose();
    } catch (requestError) {
      setError(requestError.message);
      setSaving(false);
    }
  };
  return (
    <Modal description={`Choose a plan for ${client.name}. It replaces their current plan and goal.`} onClose={saving ? undefined : onClose} open size="sm" title={client.hasPlan ? 'Change workout plan' : 'Assign workout plan'}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Workout plan">
          <select className="input" disabled={!plans.length} onChange={(event) => setTemplateId(event.target.value)} required value={templateId}>
            {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {plan.experience}</option>)}
          </select>
        </Field>
        {templateId && <p className="text-xs text-muted">{plans.find((plan) => plan.id === templateId)?.description}</p>}
        <ErrorAlert message={error} />
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button>
          <button className="btn-primary" disabled={saving || !plans.length} type="submit">{saving && <Spinner />}Save plan</button>
        </div>
      </form>
    </Modal>
  );
}

function ClientProgress({ client, onClose }) {
  const state = useAdminData(`/admin/clients/${client.id}/progress`);
  return (
    <Modal description={`${client.email} · ${client.assignedPlan || 'No plan assigned'}`} onClose={onClose} open size="lg" title={client.name}>
      <Loadable label="Loading progress" state={state}>
        {({ client: summary, workouts }) => (
          <div className="space-y-5">
            <div className="rounded-xl bg-surface-2 p-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="eyebrow">This week</p>
                  <p className="text-2xl font-bold tabular-nums">{summary.completedThisWeek} / {summary.scheduledThisWeek}</p>
                  <p className="text-xs text-muted">scheduled workouts completed</p>
                </div>
                <span className="text-2xl font-bold tabular-nums text-brand">{summary.completionRate}%</span>
              </div>
              <ProgressBar className="mt-3" label="Weekly completion" max={100} value={summary.completionRate} />
            </div>
            <div>
              <p className="eyebrow mb-2">Recent logged workouts ({workouts.length})</p>
              {workouts.length ? (
                <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                  {workouts.map((workout) => {
                    const totals = setTotals(workout);
                    return (
                      <li className="flex items-center justify-between gap-3 px-3 py-2" key={workout.id}>
                        <span className="min-w-0"><span className="block truncate font-medium">{workout.name}</span><span className="block text-xs text-muted">{formatDay(workout.date)} · {workout.duration} min</span></span>
                        <span className="shrink-0 text-xs tabular-nums text-muted">{totals.done}/{totals.total} sets</span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="text-sm text-muted">No workouts have been logged yet.</p>}
            </div>
          </div>
        )}
      </Loadable>
    </Modal>
  );
}

/** Members who are not admins: assign a shared plan template and follow their weekly progress. */
export default function Clients() {
  const clients = useAdminData('/admin/clients');
  const plans = useAdminData('/admin/plans');
  const [assigning, setAssigning] = useState(null);
  const [viewing, setViewing] = useState(null);

  return (
    <section className="card card-pad space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="h-title">Clients & plans</h2>
          <p className="text-sm text-muted">Assign a plan template and review each client’s training. Active = a workout in the last 30 days.</p>
        </div>
        {clients.data && <Pill>{pluralize(clients.data.length, 'client')}</Pill>}
      </div>
      <Loadable label="Loading clients" state={clients}>
        {(items) => (items.length ? (
          <ul className="divide-y divide-line">
            {items.map((client) => (
              <li className="flex flex-wrap items-center gap-3 py-3" key={client.id}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{client.name}</p>
                  <p className="truncate text-xs text-muted">{client.email}</p>
                </div>
                <div className="min-w-[10rem] text-sm">
                  <p className="truncate">{client.assignedPlan || <span className="text-muted">No plan assigned</span>}</p>
                  <p className="text-xs text-muted">{client.currentWeekDay || '—'} · last active {client.lastActive ? formatDay(client.lastActive) : 'never'}</p>
                </div>
                <Pill tone={client.status === 'Active' ? 'success' : 'neutral'}>{client.status}</Pill>
                <div className="flex gap-2">
                  <button className="btn-secondary btn-sm" disabled={!plans.data} onClick={() => setAssigning(client)} type="button">{client.hasPlan ? 'Change plan' : 'Assign plan'}</button>
                  <button className="btn-ghost btn-sm" onClick={() => setViewing(client)} type="button">View progress</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon="user" title="No clients yet" description="Members who are not admins appear here once they sign up." />)}
      </Loadable>
      {plans.data && (
        <div>
          <p className="eyebrow mb-2">Plan templates</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {plans.data.map((plan) => (
              <li className="rounded-xl bg-surface-2 p-3 text-sm" key={plan.id}>
                <p className="font-semibold">{plan.name}</p>
                <p className="text-xs text-muted">{plan.goal} · {plan.days} · {plan.experience}</p>
                <p className="mt-1 text-xs text-muted">{plan.description}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {assigning && <AssignPlan client={assigning} onClose={() => setAssigning(null)} onSaved={clients.reload} plans={plans.data || []} />}
      {viewing && <ClientProgress client={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}
