import { useEffect, useState } from 'react';
import { apiRequest, sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { ConfirmDialog, EmptyState, ErrorAlert, Field, LoadingBlock, Modal, Spinner } from '../components/ui';
import { pluralize } from '../lib/format';
import { cx } from '../lib/cx';
import Icon from '../components/Icon';

const REST_OPTIONS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240];
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
let rowCounter = 0;
const rowKey = () => `row-${Date.now().toString(36)}-${(rowCounter += 1)}`;

/** Converts a saved workout into routine exercises (sets and a target taken from what was logged). */
export function routineFromWorkout(workout) {
  return {
    name: workout.name.slice(0, 80),
    notes: '',
    exercises: workout.exercises.filter((exercise) => exercise.sets.length).slice(0, 30).map((exercise) => {
      const timed = exercise.sets.some((set) => set.durationSeconds);
      const first = exercise.sets.find((set) => set.completed) || exercise.sets[0];
      return {
        name: exercise.name,
        exerciseId: exercise.exerciseId || null,
        category: exercise.category || null,
        muscle: exercise.muscles || null,
        supersetGroup: exercise.supersetGroup || null,
        sets: Math.min(10, Math.max(1, exercise.sets.length)),
        reps: timed ? `${first?.durationSeconds || 30} sec` : `${first?.reps || 10} reps`,
        restSeconds: 90,
      };
    }),
  };
}

/** Keeps only labels shared by 2+ consecutive rows and re-letters them A, B, C… */
export function relabelSupersets(rows) {
  const result = rows.map((row) => ({ ...row }));
  let letter = 0;
  for (let start = 0; start < result.length;) {
    let end = start;
    while (result[start].supersetGroup && end + 1 < result.length && result[end + 1].supersetGroup === result[start].supersetGroup) end += 1;
    const label = end > start ? String.fromCharCode(65 + (letter++ % 26)) : null;
    for (let position = start; position <= end; position += 1) result[position].supersetGroup = label;
    start = end + 1;
  }
  return result;
}

/** Exercises shape expected by startWorkout() / createWorkoutExercise(). */
export function routineToWorkoutExercises(routine) {
  return routine.exercises.map((exercise) => ({ ...exercise, id: exercise.exerciseId || undefined }));
}

export function RoutineEditor({ open, routine, onClose, onSaved }) {
  // Mounted only while open, so every opening starts from the given routine.
  if (!open) return null;
  return <RoutineEditorForm onClose={onClose} onSaved={onSaved} routine={routine} />;
}

function RoutineEditorForm({ routine, onClose, onSaved }) {
  const [draft, setDraft] = useState(() => ({
    name: routine?.name || '',
    notes: routine?.notes || '',
    days: routine?.days || [],
    exercises: (routine?.exercises || []).map((exercise) => ({ ...exercise, key: rowKey() })),
  }));
  const [catalog, setCatalog] = useState({ items: [], loading: true, error: '' });
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('/exercises')
      .then((items) => { if (active) setCatalog({ items, loading: false, error: '' }); })
      .catch((requestError) => { if (active) setCatalog({ items: [], loading: false, error: requestError.message }); });
    return () => { active = false; };
  }, []);

  const updateRow = (key, changes) => setDraft((current) => ({
    ...current,
    exercises: current.exercises.map((row) => (row.key === key ? { ...row, ...changes } : row)),
  }));
  // Link a row with the next one (or unlink it); labels are re-lettered A, B, C…
  const toggleLink = (index) => setDraft((current) => {
    const rows = current.exercises.map((row) => ({ ...row }));
    const row = rows[index];
    const next = rows[index + 1];
    if (!next) return current;
    if (row.supersetGroup && row.supersetGroup === next.supersetGroup) {
      for (let position = index + 1; position < rows.length && rows[position].supersetGroup === row.supersetGroup; position += 1) rows[position].supersetGroup = `split-${index}`;
    } else {
      const label = row.supersetGroup || next.supersetGroup || `link-${index}`;
      const nextLabel = next.supersetGroup;
      row.supersetGroup = label;
      for (let position = index + 1; position < rows.length && (position === index + 1 || (nextLabel && rows[position].supersetGroup === nextLabel)); position += 1) rows[position].supersetGroup = label;
    }
    return { ...current, exercises: relabelSupersets(rows) };
  });
  const moveRow = (index, direction) => setDraft((current) => {
    const exercises = [...current.exercises];
    const target = index + direction;
    if (target < 0 || target >= exercises.length) return current;
    [exercises[index], exercises[target]] = [exercises[target], exercises[index]];
    return { ...current, exercises: relabelSupersets(exercises) };
  });
  const addExercise = (exercise) => setDraft((current) => (current.exercises.length >= 30 ? current : {
    ...current,
    exercises: [...current.exercises, {
      key: rowKey(),
      name: exercise.name,
      exerciseId: exercise.id || null,
      category: exercise.category || null,
      muscle: exercise.muscle || exercise.primaryMuscles?.join(', ') || null,
      sets: Math.min(10, Number(exercise.sets) || 3),
      reps: exercise.reps || '10 reps',
      restSeconds: 90,
    }],
  }));

  const matches = query.trim()
    ? catalog.items.filter((item) => `${item.name} ${item.category} ${item.muscle || ''}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8)
    : [];

  const save = async () => {
    if (!draft.name.trim()) return setError('Give the routine a name.');
    if (!draft.exercises.length) return setError('Add at least one exercise.');
    if (draft.exercises.some((row) => !row.reps.trim())) return setError('Every exercise needs a target, e.g. "10 reps" or "30 sec".');
    setSaving(true);
    setError('');
    try {
      const body = {
        name: draft.name.trim(),
        notes: draft.notes,
        days: draft.days,
        exercises: relabelSupersets(draft.exercises).map(({ key: _key, ...row }) => ({ ...row, reps: row.reps.trim(), sets: Number(row.sets), supersetGroup: row.supersetGroup || null })),
      };
      const saved = routine?.id
        ? await sendJson(`/routines/${routine.id}`, 'PUT', body)
        : await sendJson('/routines', 'POST', body);
      onSaved(saved);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <Modal
      description="A routine is a reusable workout. Start it any time and the app fills in your last weights."
      footer={<><button className="btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button><button className="btn-primary" disabled={saving} onClick={save} type="button">{saving && <Spinner />}Save routine</button></>}
      onClose={saving ? undefined : onClose}
      open
      size="xl"
      title={routine?.id ? 'Edit routine' : 'New routine'}
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_1.4fr]">
        <Field label="Routine name"><input className="input" maxLength={80} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Upper body A" value={draft.name} /></Field>
        <Field label="Notes (optional)"><input className="input" maxLength={1000} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="Cues, equipment, or reminders" value={draft.notes} /></Field>
      </div>

      <div className="mt-4">
        <p className="field-label">Schedule on (optional)</p>
        <div aria-label="Days to do this routine" className="flex flex-wrap gap-1.5" role="group">
          {WEEKDAYS.map((day) => {
            const on = draft.days.includes(day);
            return (
              <button aria-pressed={on} className={cx('rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition', on ? 'border-brand bg-accent text-accent-fg' : 'border-line text-muted hover:text-ink')} key={day} onClick={() => setDraft((current) => ({ ...current, days: on ? current.days.filter((item) => item !== day) : [...current.days, day] }))} type="button">
                {day.slice(0, 3)}
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-xs text-muted">Scheduled routines appear in My Plan, the Schedule, and on your dashboard’s week.</p>
      </div>

      <div className="mt-5 space-y-2">
        {draft.exercises.map((row, index) => (
          <div className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-xl border border-line p-2 sm:grid-cols-[1fr_80px_120px_96px_auto]" key={row.key}>
            <span className="flex min-w-0 items-center gap-2 px-1 text-sm font-semibold">
              <span className="truncate">{index + 1}. {row.name}</span>
              {row.supersetGroup && <span className="chip-accent shrink-0">Superset {row.supersetGroup}</span>}
            </span>
            <div className="order-last col-span-2 grid grid-cols-3 gap-2 sm:order-none sm:col-span-3">
              <label className="sr-only" htmlFor={`${row.key}-sets`}>Sets</label>
              <select aria-label={`Sets for ${row.name}`} className="input h-9 min-h-0 text-xs" id={`${row.key}-sets`} onChange={(event) => updateRow(row.key, { sets: Number(event.target.value) })} value={row.sets}>
                {Array.from({ length: 10 }, (_, count) => <option key={count + 1} value={count + 1}>{pluralize(count + 1, 'set')}</option>)}
              </select>
              <input aria-label={`Target for ${row.name}`} className="input h-9 min-h-0 text-xs" maxLength={40} onChange={(event) => updateRow(row.key, { reps: event.target.value })} placeholder="10 reps" value={row.reps} />
              <select aria-label={`Rest for ${row.name}`} className="input h-9 min-h-0 text-xs" onChange={(event) => updateRow(row.key, { restSeconds: Number(event.target.value) })} value={row.restSeconds ?? 90}>
                {REST_OPTIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds ? `${seconds}s rest` : 'No rest'}</option>)}
              </select>
            </div>
            <div className="flex">
              <button aria-label={`Move ${row.name} up`} className="btn-icon h-8 w-8" disabled={index === 0} onClick={() => moveRow(index, -1)} type="button"><Icon className="-rotate-90" name="arrow" /></button>
              <button aria-label={`Move ${row.name} down`} className="btn-icon h-8 w-8" disabled={index === draft.exercises.length - 1} onClick={() => moveRow(index, 1)} type="button"><Icon className="rotate-90" name="arrow" /></button>
              <button aria-label={row.supersetGroup && draft.exercises[index + 1]?.supersetGroup === row.supersetGroup ? `Unlink ${row.name} from the next exercise` : `Superset ${row.name} with the next exercise`} aria-pressed={Boolean(row.supersetGroup && draft.exercises[index + 1]?.supersetGroup === row.supersetGroup)} className="btn-icon h-8 w-8" disabled={index === draft.exercises.length - 1} onClick={() => toggleLink(index)} title="Superset with next" type="button"><Icon name="layers" /></button>
              <button aria-label={`Remove ${row.name}`} className="btn-icon h-8 w-8 hover:text-danger" onClick={() => setDraft({ ...draft, exercises: draft.exercises.filter((item) => item.key !== row.key) })} type="button"><Icon name="x" /></button>
            </div>
          </div>
        ))}
        {!draft.exercises.length && <p className="rounded-xl border border-dashed border-line py-6 text-center text-sm text-muted">No exercises yet — search below to add some.</p>}
      </div>

      <div className="mt-5">
        <p className="field-label">Add exercises</p>
        <div className="relative">
          <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" name="search" />
          <input aria-label="Search exercises to add" className="input pl-9" onChange={(event) => setQuery(event.target.value)} placeholder="Search your exercises, favorites, and saved catalog" type="search" value={query} />
        </div>
        <ErrorAlert className="mt-2" message={catalog.error} />
        {catalog.loading && <p className="mt-2 flex items-center gap-2 text-xs text-muted"><Spinner className="h-3.5 w-3.5" />Loading exercises…</p>}
        {matches.length > 0 && (
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
            {matches.map((item) => (
              <li key={item.id}>
                <button className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => { addExercise(item); setQuery(''); }} type="button">
                  <span className="min-w-0 flex-1 truncate"><strong>{item.name}</strong> <span className="text-muted">· {item.category}</span></span>
                  <Icon className="h-4 w-4 text-muted" name="plus" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {query.trim() && !matches.length && !catalog.loading && (
          <button className="btn-secondary btn-sm mt-2" onClick={() => { addExercise({ name: query.trim().slice(0, 120), sets: 3, reps: '10 reps' }); setQuery(''); }} type="button">
            <Icon name="plus" />Add “{query.trim().slice(0, 40)}” as a new exercise
          </button>
        )}
      </div>
      <ErrorAlert className="mt-4" message={error} />
    </Modal>
  );
}

/** List of the user's routines with start / edit / delete, used on My Plan and the Workout page. */
export function RoutinesSection({ title = 'Your routines' }) {
  const { startWorkout, notify, routines, reloadRoutines, coreLoading, coreError } = useApp();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const state = { items: routines, loading: coreLoading, error: coreError };
  const load = () => reloadRoutines().catch((error) => notify(error.message, 'error'));

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="h-title">{title}</h2>
        <button className="btn-secondary btn-sm" onClick={() => setEditing({})} type="button"><Icon name="plus" />New routine</button>
      </div>
      <ErrorAlert className="mb-3" message={state.error} onRetry={load} />
      {state.loading ? <LoadingBlock label="Loading routines" rows={2} /> : state.items.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {state.items.map((routine) => (
            <article className="card card-pad flex flex-col" key={routine.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{routine.name}</p>
                  <p className="text-xs text-muted">{pluralize(routine.exercises.length, 'exercise')} · {routine.exercises.reduce((total, exercise) => total + exercise.sets, 0)} sets</p>
                  {routine.days?.length > 0 && <p className="mt-1 text-xs font-semibold text-brand">{routine.days.map((day) => day.slice(0, 3)).join(' · ')}</p>}
                </div>
                <div className="flex">
                  <button aria-label={`Edit ${routine.name}`} className="btn-icon h-8 w-8" onClick={() => setEditing(routine)} type="button"><Icon name="edit" /></button>
                  <button aria-label={`Delete ${routine.name}`} className="btn-icon h-8 w-8 hover:text-danger" onClick={() => setDeleting(routine)} type="button"><Icon name="trash" /></button>
                </div>
              </div>
              <p className="mt-2 line-clamp-2 text-xs text-muted">{routine.exercises.map((exercise) => exercise.name).join(' · ')}</p>
              <button className="btn-primary btn-sm mt-3 self-start" onClick={() => startWorkout(routine.name, routineToWorkoutExercises(routine), { type: 'routine', routineId: routine.id })} type="button"><Icon name="play" />Start</button>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          action={<button className="btn-primary" onClick={() => setEditing({})} type="button"><Icon name="plus" />Create a routine</button>}
          className="py-8"
          description="Save workouts you repeat — like “Upper A” or “Leg day” — and start them in one tap. You can also save any past workout as a routine from History."
          icon="layers"
          title="No routines yet"
        />
      )}
      <RoutineEditor
        onClose={() => setEditing(null)}
        onSaved={async (saved) => { setEditing(null); await load(); notify(`Routine “${saved.name}” saved.`); }}
        open={Boolean(editing)}
        routine={editing?.id ? editing : null}
      />
      <ConfirmDialog
        confirmLabel="Delete routine"
        description={`“${deleting?.name}” will be removed. Past workouts are not affected.`}
        onClose={() => setDeleting(null)}
        onConfirm={async () => { await apiRequest(`/routines/${deleting.id}`, { method: 'DELETE' }); await load(); notify('Routine deleted.'); }}
        open={Boolean(deleting)}
        title="Delete routine?"
      />
    </section>
  );
}
