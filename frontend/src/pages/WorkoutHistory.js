import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import Icon from '../components/Icon';
import { ConfirmDialog, EmptyState, ErrorAlert, Field, LoadingBlock, Modal, PageHeader, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
import {
  formatDate, formatMinutes, formatTime, formatVolume, formatWeight, kgToUnit, localDateKey, parseWorkoutDate, pluralize, roundWeight, unitToKg,
} from '../lib/format';
import { estimateOneRepMax, exerciseKey, isCompleted, workoutTotals } from '../lib/stats';
import { RoutineEditor, routineFromWorkout } from './Routines';

const difficultyLabels = { 'too-easy': 'Too easy', 'just-right': 'Just right', 'too-hard': 'Too hard', unfinished: 'Couldn’t finish' };

function bestSet(sets) {
  const done = sets.filter(isCompleted);
  if (!done.length) return null;
  return done.reduce((best, set) => (estimateOneRepMax(set.weight, set.reps) > estimateOneRepMax(best.weight, best.reps)
    || (!(best.weight > 0) && (set.reps || 0) > (best.reps || 0)) ? set : best), done[0]);
}

function describeSet(set, units) {
  if (!set) return '—';
  if (set.durationSeconds) return `${set.weight ? `${formatWeight(set.weight, units)} · ` : ''}${set.durationSeconds}s`;
  return set.weight ? `${formatWeight(set.weight, units)} × ${set.reps}` : `${set.reps} reps`;
}

function toDateTimeLocal(value) {
  const date = parseWorkoutDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${localDateKey(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function EditWorkoutModal({ workout, open, onClose, onSaved }) {
  // Mounting the form only while open gives it fresh state from the workout each time.
  if (!open || !workout) return null;
  return <EditWorkoutForm onClose={onClose} onSaved={onSaved} workout={workout} />;
}

function EditWorkoutForm({ workout, onClose, onSaved }) {
  const { units } = useApp();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(() => ({
      name: workout.name,
      date: toDateTimeLocal(workout.date),
      duration: String(workout.duration),
      notes: workout.notes || '',
      // Weights are edited as text in the user's unit and converted back to kg on save.
      exercises: workout.exercises.map((exercise, index) => ({
        ...exercise,
        key: `${index}-${exercise.name}`,
        sets: exercise.sets.map((set) => ({ ...set, weight: set.weight === null || set.weight === undefined ? '' : String(roundWeight(kgToUnit(set.weight, units))) })),
      })),
  }));

  const updateSet = (exerciseIndex, setIndex, changes) => setDraft((current) => ({
    ...current,
    exercises: current.exercises.map((exercise, index) => index !== exerciseIndex ? exercise : {
      ...exercise,
      sets: exercise.sets.map((set, currentIndex) => currentIndex === setIndex ? { ...set, ...changes } : set),
    }),
  }));

  const save = async () => {
    const duration = Number(draft.duration);
    if (!draft.name.trim()) return setError('Give the workout a name.');
    if (!Number.isInteger(duration) || duration < 1 || duration > 1440) return setError('Duration must be a whole number of minutes between 1 and 1440.');
    if (!draft.date || Number.isNaN(new Date(draft.date).getTime())) return setError('Choose a valid date and time.');
    setSaving(true);
    setError('');
    try {
      const saved = await sendJson(`/workouts/${workout.id}`, 'PUT', {
        name: draft.name.trim(),
        duration,
        date: new Date(draft.date).toISOString(),
        notes: draft.notes,
        exercises: draft.exercises.filter((exercise) => exercise.sets.length).map((exercise) => ({
          name: exercise.name,
          exerciseId: exercise.exerciseId || undefined,
          category: exercise.category || undefined,
          muscles: exercise.muscles || undefined,
          notes: exercise.notes || undefined,
          supersetGroup: exercise.supersetGroup || undefined,
          sets: exercise.sets.map((set) => ({
            completed: Boolean(set.completed),
            reps: Math.max(0, Math.round(Number(set.reps) || 0)),
            weight: unitToKg(String(set.weight ?? '').replace(',', '.'), units),
            durationSeconds: set.durationSeconds ? Math.round(Number(set.durationSeconds)) : null,
            ...(set.rpe ? { rpe: set.rpe } : {}),
          })),
        })),
      });
      onSaved(saved);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      footer={<><button className="btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button><button className="btn-primary" disabled={saving} onClick={save} type="button">{saving && <Spinner />}Save changes</button></>}
      onClose={saving ? undefined : onClose}
      open
      size="xl"
      title="Edit workout"
    >
      <div className="grid gap-4 sm:grid-cols-[2fr_1.4fr_1fr]">
        <Field label="Name"><input className="input" maxLength={120} onChange={(event) => setDraft({ ...draft, name: event.target.value })} value={draft.name} /></Field>
        <Field label="Date & time"><input className="input" onChange={(event) => setDraft({ ...draft, date: event.target.value })} type="datetime-local" value={draft.date} /></Field>
        <Field label="Minutes"><input className="input" max={1440} min={1} onChange={(event) => setDraft({ ...draft, duration: event.target.value })} type="number" value={draft.duration} /></Field>
      </div>
      <Field className="mt-4" label="Notes"><textarea className="input" maxLength={2000} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} rows={2} value={draft.notes} /></Field>
      <div className="mt-6 space-y-4">
        {draft.exercises.map((exercise, exerciseIndex) => (
          <section className="rounded-xl border border-line p-3" key={exercise.key}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-semibold">{exercise.name}</h3>
              <button className="btn-ghost btn-sm text-danger hover:bg-danger/10 hover:text-danger" onClick={() => setDraft({ ...draft, exercises: draft.exercises.filter((_, index) => index !== exerciseIndex) })} type="button"><Icon name="trash" />Remove</button>
            </div>
            <div className="space-y-1.5">
              {exercise.sets.map((set, setIndex) => (
                <div className="grid grid-cols-[24px_1fr_1fr_1fr_32px_28px] items-center gap-2" key={setIndex}>
                  <span className="text-center text-xs font-semibold text-muted">{setIndex + 1}</span>
                  <input aria-label={`Set ${setIndex + 1} weight (${units})`} className="input h-9 min-h-0 text-center" inputMode="decimal" onChange={(event) => updateSet(exerciseIndex, setIndex, { weight: event.target.value.replace(/[^\d.,]/g, '') })} placeholder={units} value={set.weight ?? ''} />
                  <input aria-label={`Set ${setIndex + 1} reps`} className="input h-9 min-h-0 text-center" inputMode="numeric" onChange={(event) => updateSet(exerciseIndex, setIndex, { reps: event.target.value.replace(/\D/g, '') })} placeholder="reps" value={set.reps ?? ''} />
                  <input aria-label={`Set ${setIndex + 1} seconds`} className="input h-9 min-h-0 text-center" inputMode="numeric" onChange={(event) => updateSet(exerciseIndex, setIndex, { durationSeconds: event.target.value.replace(/\D/g, '') || null })} placeholder="sec" value={set.durationSeconds ?? ''} />
                  <input aria-label={`Set ${setIndex + 1} completed`} checked={Boolean(set.completed)} className="h-5 w-5 justify-self-center accent-[rgb(var(--brand))]" onChange={(event) => updateSet(exerciseIndex, setIndex, { completed: event.target.checked })} type="checkbox" />
                  <button aria-label={`Remove set ${setIndex + 1}`} className="btn-icon h-8 w-7" onClick={() => setDraft({ ...draft, exercises: draft.exercises.map((item, index) => index !== exerciseIndex ? item : { ...item, sets: item.sets.filter((_, i) => i !== setIndex) }) })} type="button"><Icon name="x" /></button>
                </div>
              ))}
            </div>
            <button className="btn-ghost btn-sm mt-2" onClick={() => setDraft({ ...draft, exercises: draft.exercises.map((item, index) => index !== exerciseIndex ? item : { ...item, sets: [...item.sets, { ...(item.sets.at(-1) || { reps: 10, weight: '', durationSeconds: null }), completed: true }] }) })} type="button"><Icon name="plus" />Add set</button>
          </section>
        ))}
      </div>
      <ErrorAlert className="mt-4" message={error} />
    </Modal>
  );
}

function CompareModal({ workouts, open, onClose }) {
  const { units } = useApp();
  if (!open || workouts.length !== 2) return null;
  const [a, b] = [...workouts].sort((x, y) => parseWorkoutDate(x.date) - parseWorkoutDate(y.date));
  const [ta, tb] = [workoutTotals(a), workoutTotals(b)];
  const rows = [
    ['Duration', a.duration, b.duration, (value) => formatMinutes(value)],
    ['Exercises', ta.exercises, tb.exercises, (value) => value],
    ['Sets done', ta.sets, tb.sets, (value) => value],
    ['Reps', ta.reps, tb.reps, (value) => value.toLocaleString()],
    ['Volume', ta.volume, tb.volume, (value) => formatVolume(value, units)],
  ];
  const names = [...new Map([...a.exercises, ...b.exercises].map((exercise) => [exerciseKey(exercise.name), exercise.name])).entries()];
  const find = (workout, key) => workout.exercises.filter((exercise) => exerciseKey(exercise.name) === key).flatMap((exercise) => exercise.sets);
  const diff = (before, after, format) => {
    const delta = after - before;
    if (!delta) return <span className="text-muted">—</span>;
    return <span className={delta > 0 ? 'text-success' : 'text-danger'}>{delta > 0 ? '+' : '−'}{format(Math.abs(delta))}</span>;
  };
  return (
    <Modal onClose={onClose} open={open} size="xl" title="Compare workouts">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              <th className="py-2 pr-3 text-[11px] uppercase tracking-wider text-muted">Metric</th>
              {[a, b].map((workout) => <th className="py-2 pr-3" key={workout.id}><span className="block font-semibold">{workout.name}</span><span className="block text-xs font-normal text-muted">{formatDate(workout.date)} · {formatTime(workout.date)}</span></th>)}
              <th className="py-2 text-right text-[11px] uppercase tracking-wider text-muted">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, before, after, format]) => (
              <tr className="border-b border-line/60" key={label}>
                <td className="py-2.5 pr-3 text-muted">{label}</td>
                <td className="py-2.5 pr-3 font-semibold tabular-nums">{format(before)}</td>
                <td className="py-2.5 pr-3 font-semibold tabular-nums">{format(after)}</td>
                <td className="py-2.5 text-right tabular-nums">{diff(before, after, format)}</td>
              </tr>
            ))}
            <tr><td className="pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-muted" colSpan={4}>Best set per exercise</td></tr>
            {names.map(([key, name]) => {
              const [setsA, setsB] = [find(a, key), find(b, key)];
              const [bestA, bestB] = [bestSet(setsA), bestSet(setsB)];
              return (
                <tr className="border-b border-line/60" key={key}>
                  <td className="py-2.5 pr-3">{name}</td>
                  <td className="py-2.5 pr-3 tabular-nums">{setsA.length ? describeSet(bestA, units) : <span className="text-muted">not done</span>}</td>
                  <td className="py-2.5 pr-3 tabular-nums">{setsB.length ? describeSet(bestB, units) : <span className="text-muted">not done</span>}</td>
                  <td className="py-2.5 text-right tabular-nums">{bestA && bestB ? diff(estimateOneRepMax(bestA.weight, bestA.reps) || bestA.reps, estimateOneRepMax(bestB.weight, bestB.reps) || bestB.reps, (value) => Math.round(value * 10) / 10) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted">Exercise change compares estimated one-rep max (or reps for bodyweight sets).</p>
    </Modal>
  );
}

/** The workout's comment, shown prominently, with add / edit in place. */
function CommentCard({ workout }) {
  const { setWorkouts, notify } = useApp();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(workout.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await sendJson(`/workouts/${workout.id}`, 'PUT', { name: workout.name, duration: workout.duration, notes: text });
      setWorkouts((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      setEditing(false);
      notify(text.trim() ? 'Comment saved.' : 'Comment removed.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby={`comment-${workout.id}`} className="card card-pad">
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold" id={`comment-${workout.id}`}><Icon className="h-4 w-4 text-brand" name="message" />Your comment</h2>
        {!editing && (
          <button className="btn-secondary btn-sm" onClick={() => { setText(workout.notes || ''); setEditing(true); }} type="button">
            <Icon name={workout.notes ? 'edit' : 'plus'} />{workout.notes ? 'Edit comment' : 'Add comment'}
          </button>
        )}
      </div>
      {editing ? (
        <div className="mt-3">
          <label className="sr-only" htmlFor={`comment-text-${workout.id}`}>Comment</label>
          <textarea autoFocus className="input" id={`comment-text-${workout.id}`} maxLength={2000} onChange={(event) => setText(event.target.value)} placeholder="How did it go? Anything to remember next time?" rows={4} value={text} />
          <div className="mt-1 text-right text-xs text-muted">{text.length}/2000</div>
          <ErrorAlert className="mt-2" message={error} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn-primary btn-sm" disabled={saving} onClick={save} type="button">{saving && <Spinner />}Save comment</button>
            <button className="btn-ghost btn-sm" disabled={saving} onClick={() => setEditing(false)} type="button">Cancel</button>
          </div>
        </div>
      ) : workout.notes
        ? <p className="mt-3 whitespace-pre-wrap rounded-xl bg-surface-2 px-4 py-3 text-sm">{workout.notes}</p>
        : <p className="mt-2 text-sm text-muted">No comment yet. Add one to remember how this workout felt or what to change next time.</p>}
    </section>
  );
}

function WorkoutDetail({ workout, onBack }) {
  const { units, setWorkouts, workouts, notify, navigate, startWorkout, reloadRoutines } = useApp();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [savingRoutine, setSavingRoutine] = useState(false);
  const routineDraft = useMemo(() => routineFromWorkout(workout), [workout]);
  const totals = workoutTotals(workout);
  const previousSame = workouts
    .filter((item) => item.id !== workout.id && item.name.trim().toLowerCase() === workout.name.trim().toLowerCase() && parseWorkoutDate(item.date) < parseWorkoutDate(workout.date))
    .sort((x, y) => parseWorkoutDate(y.date) - parseWorkoutDate(x.date))[0];

  return (
    <div className="space-y-5">
      <button className="btn-ghost -ml-2" onClick={onBack} type="button"><Icon name="arrow-left" />All workouts</button>
      <PageHeader
        actions={<>
          <button className="btn-secondary" onClick={() => startWorkout(workout.name, workout.exercises.map((exercise) => ({ name: exercise.name, id: exercise.exerciseId, category: exercise.category, sets: exercise.sets.length || 3, reps: exercise.sets.some((set) => set.durationSeconds) ? `${exercise.sets[0]?.durationSeconds || 30} sec` : `${exercise.sets[0]?.reps || 10} reps` })), { type: 'repeat', workoutId: workout.id })} type="button"><Icon name="refresh" />Repeat</button>
          <button className="btn-secondary" disabled={!routineDraft.exercises.length} onClick={() => setSavingRoutine(true)} type="button"><Icon name="layers" />Save as routine</button>
          {previousSame && <button className="btn-secondary" onClick={() => setComparing(true)} type="button"><Icon name="compare" />Compare to last</button>}
          <button className="btn-secondary" onClick={() => setEditing(true)} type="button"><Icon name="edit" />Edit</button>
          <button aria-label="Delete workout" className="btn-secondary h-10 w-10 px-0 text-danger" onClick={() => setDeleting(true)} type="button"><Icon name="trash" /></button>
        </>}
        description={`${formatDate(workout.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · ${formatTime(workout.date)}`}
        eyebrow={workout.status === 'Modified' ? 'Workout · edited or partly done' : 'Workout · completed'}
        title={workout.name}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['Duration', formatMinutes(workout.duration)],
          ['Exercises', `${totals.exercises}/${workout.exercises.length}`],
          ['Sets', `${totals.sets}/${totals.plannedSets}`],
          ['Reps', totals.reps.toLocaleString()],
          ['Volume', totals.volume ? formatVolume(totals.volume, units) : '—'],
        ].map(([label, value]) => <div className="card p-4" key={label}><p className="eyebrow">{label}</p><p className="mt-1 text-lg font-bold tabular-nums">{value}</p></div>)}
      </div>

      <CommentCard workout={workout} />

      {(workout.difficulty || workout.feltPain) && (
        <div className="card card-pad flex flex-wrap gap-x-8 gap-y-3 text-sm">
          {workout.difficulty && <p><span className="eyebrow block">Felt</span>{difficultyLabels[workout.difficulty]}</p>}
          {workout.feltPain && <p className="text-danger"><span className="eyebrow block">Pain</span>Reported discomfort</p>}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {workout.exercises.map((exercise, index) => (
          <article className="card card-pad" key={`${exercise.name}-${index}`}>
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                {exercise.supersetGroup && <p className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-brand"><Icon className="h-3 w-3" name="layers" />Superset {exercise.supersetGroup}</p>}
                <h3 className="font-semibold">{exercise.name}</h3>
                <p className="text-xs text-muted">{pluralize(exercise.sets.filter(isCompleted).length, 'set')} done{exercise.category ? ` · ${exercise.category}` : ''}</p>
              </div>
              <span className="chip normal-case">Best: {describeSet(bestSet(exercise.sets), units)}</span>
            </div>
            <ol className="space-y-1">
              {exercise.sets.map((set, setIndex) => (
                <li className={cx('flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm', set.completed ? 'bg-surface-2' : 'text-muted line-through')} key={setIndex}>
                  <span className="w-5 text-center text-xs font-semibold text-muted">{setIndex + 1}</span>
                  <span className="flex-1 tabular-nums">{describeSet(set, units)}</span>
                  {set.rpe && <span className="chip normal-case" title="Effort (RPE)">RPE {set.rpe}</span>}
                  {set.completed && <Icon className="h-4 w-4 text-success" name="check" />}
                </li>
              ))}
            </ol>
            {exercise.notes && <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted"><Icon className="mr-1 inline h-3.5 w-3.5" name="note" />{exercise.notes}</p>}
          </article>
        ))}
      </div>

      <EditWorkoutModal
        onClose={() => setEditing(false)}
        onSaved={(saved) => { setWorkouts((current) => current.map((item) => item.id === saved.id ? saved : item)); setEditing(false); notify('Workout updated.'); }}
        open={editing}
        workout={workout}
      />
      <CompareModal onClose={() => setComparing(false)} open={comparing} workouts={previousSame ? [previousSame, workout] : []} />
      <RoutineEditor
        onClose={() => setSavingRoutine(false)}
        onSaved={(saved) => { setSavingRoutine(false); reloadRoutines(); notify(`Saved “${saved.name}” as a routine. Find it in My Plan and on the Workout page.`); }}
        open={savingRoutine}
        routine={routineDraft}
      />
      <ConfirmDialog
        confirmLabel="Delete workout"
        description={`“${workout.name}” and its logged sets will be permanently removed. This can’t be undone.`}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          await apiRequest(`/workouts/${workout.id}`, { method: 'DELETE' });
          setWorkouts((current) => current.filter((item) => item.id !== workout.id));
          notify('Workout deleted.');
          navigate('/history');
        }}
        open={deleting}
        title="Delete this workout?"
      />
    </div>
  );
}

function HistoryScreen({ workoutId }) {
  const { workouts, workoutsLoading, workoutsError, reloadWorkouts, navigate, units } = useApp();
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState('');
  const [selected, setSelected] = useState([]);
  const [comparing, setComparing] = useState(false);

  const months = useMemo(() => [...new Set(workouts.map((workout) => localDateKey(parseWorkoutDate(workout.date)).slice(0, 7)))].sort().reverse(), [workouts]);
  const visible = workouts.filter((workout) => {
    const text = `${workout.name} ${workout.exercises.map((exercise) => exercise.name).join(' ')} ${workout.notes || ''}`.toLowerCase();
    return (!search || text.includes(search.toLowerCase())) && (!month || localDateKey(parseWorkoutDate(workout.date)).startsWith(month));
  });

  if (workoutsLoading) return <LoadingBlock label="Loading history" rows={5} />;

  if (workoutId) {
    const workout = workouts.find((item) => item.id === workoutId);
    if (!workout) {
      return <EmptyState action={<button className="btn-primary" onClick={() => navigate('/history')} type="button">Back to history</button>} description="It may have been deleted." icon="history" title="Workout not found" />;
    }
    return <WorkoutDetail key={workout.id} onBack={() => navigate('/history')} workout={workout} />;
  }

  const toggleSelected = (id) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current.slice(-1), id]);
  const groups = visible.reduce((map, workout) => {
    const key = formatDate(workout.date, { month: 'long', year: 'numeric' });
    map.set(key, [...(map.get(key) || []), workout]);
    return map;
  }, new Map());

  return (
    <div className="space-y-5">
      <PageHeader
        actions={selected.length > 0 && (
          <>
            <span className="text-sm text-muted">{selected.length}/2 selected</span>
            <button className="btn-primary" disabled={selected.length !== 2} onClick={() => setComparing(true)} type="button"><Icon name="compare" />Compare</button>
            <button className="btn-ghost" onClick={() => setSelected([])} type="button">Clear</button>
          </>
        )}
        description={`${pluralize(workouts.length, 'workout')} logged. Tick two to compare them.`}
        eyebrow="History"
        title="Workout history"
      />
      <ErrorAlert message={workoutsError} onRetry={reloadWorkouts} />
      <div className="card flex flex-col gap-2 p-3 sm:flex-row sm:p-4">
        <div className="relative flex-1">
          <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" name="search" />
          <input aria-label="Search workouts" className="input pl-9" onChange={(event) => setSearch(event.target.value)} placeholder="Search by workout, exercise, or note" type="search" value={search} />
        </div>
        <select aria-label="Filter by month" className="input sm:w-52" onChange={(event) => setMonth(event.target.value)} value={month}>
          <option value="">All months</option>
          {months.map((item) => <option key={item} value={item}>{formatDate(`${item}-01`, { month: 'long', year: 'numeric' })}</option>)}
        </select>
      </div>

      {!workouts.length ? (
        <EmptyState action={<Link className="btn-primary" to="/workout"><Icon name="play" />Start a workout</Link>} description="Finished workouts are saved here with every set you logged." icon="history" title="No workouts yet" />
      ) : !visible.length ? (
        <EmptyState action={<button className="btn-secondary" onClick={() => { setSearch(''); setMonth(''); }} type="button">Clear filters</button>} description="Try a different search or month." icon="search" title="No matching workouts" />
      ) : (
        [...groups.entries()].map(([label, items]) => (
          <section key={label}>
            <h2 className="eyebrow mb-2 px-1">{label}</h2>
            <ul className="card divide-y divide-line overflow-hidden">
              {items.map((workout) => {
                const totals = workoutTotals(workout);
                const checked = selected.includes(workout.id);
                return (
                  <li className={cx('flex items-center gap-3 px-3 py-3 transition sm:px-4', checked && 'bg-brand/5')} key={workout.id}>
                    <input aria-label={`Select ${workout.name} for comparison`} checked={checked} className="h-4 w-4 shrink-0 accent-[rgb(var(--brand))]" onChange={() => toggleSelected(workout.id)} type="checkbox" />
                    <Link className="flex min-w-0 flex-1 items-center gap-3" to={`/history/${workout.id}`}>
                      <span className="hidden h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 leading-none sm:flex">
                        <span className="text-[10px] font-semibold uppercase text-muted">{formatDate(workout.date, { weekday: 'short' })}</span>
                        <span className="text-sm font-bold">{formatDate(workout.date, { day: 'numeric' })}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-semibold">{workout.name}</span>
                          {workout.status === 'Modified' && <span className="chip shrink-0">Partial</span>}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          <span className="sm:hidden">{formatDate(workout.date)} · </span>
                          {formatMinutes(workout.duration)} · {pluralize(workout.exercises.length, 'exercise')} · {pluralize(totals.sets, 'set')}{totals.volume ? ` · ${formatVolume(totals.volume, units)}` : ''}
                        </span>
                        <span className="mt-0.5 hidden truncate text-xs text-muted md:block">{workout.exercises.map((exercise) => exercise.name).join(', ')}</span>
                        {workout.notes && (
                          <span className="mt-1 flex items-start gap-1.5 text-xs text-ink/80">
                            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" name="message" />
                            <span className="line-clamp-2 italic">“{workout.notes}”</span>
                          </span>
                        )}
                      </span>
                      <Icon className="h-4 w-4 shrink-0 text-muted" name="chevron-right" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      <CompareModal onClose={() => setComparing(false)} open={comparing} workouts={workouts.filter((workout) => selected.includes(workout.id))} />
    </div>
  );
}

export default HistoryScreen;
