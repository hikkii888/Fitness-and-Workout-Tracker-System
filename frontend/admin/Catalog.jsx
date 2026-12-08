import { useMemo, useState } from 'react';
import { apiRequest, sendJson } from '../src/services/api.js';
import { ConfirmDialog, EmptyState, ErrorAlert, Field, Modal, Spinner } from '../src/components/ui.js';
import Icon from '../src/components/Icon.js';
import { useAdminData } from './adminData.js';
import { Loadable, Pill } from './shared.jsx';

// Same lists the server accepts for the shared catalog (backend/src/validators/exercise.validator.js).
const MUSCLE_GROUPS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio'];
const EQUIPMENT = ['Bodyweight', 'Dumbbells', 'Barbell', 'Machine'];
const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const LEVEL_TONES = { Beginner: 'success', Intermediate: 'info', Advanced: 'warning' };
const emptyDraft = { name: '', targetMuscleGroup: 'Chest', equipment: 'Bodyweight', difficulty: 'Beginner', mediaUrl: '', formCues: '' };

function ExerciseForm({ initial, onClose, onSaved }) {
  const [draft, setDraft] = useState(initial ? { ...emptyDraft, ...initial } : emptyDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (event) => setDraft((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = { name: draft.name, targetMuscleGroup: draft.targetMuscleGroup, equipment: draft.equipment, difficulty: draft.difficulty, mediaUrl: draft.mediaUrl, formCues: draft.formCues };
      await (initial ? sendJson(`/admin/exercises/${encodeURIComponent(initial.id)}`, 'PUT', body) : sendJson('/admin/exercises', 'POST', body));
      onSaved();
      onClose();
    } catch (requestError) {
      setError(requestError.message);
      setSaving(false);
    }
  };

  return (
    <Modal onClose={saving ? undefined : onClose} open title={initial ? 'Edit exercise' : 'Add exercise'}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Exercise name"><input className="input" maxLength={100} onChange={set('name')} required value={draft.name} /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Target muscle group">
            <select className="input" onChange={set('targetMuscleGroup')} value={draft.targetMuscleGroup}>{MUSCLE_GROUPS.map((group) => <option key={group}>{group}</option>)}</select>
          </Field>
          <Field label="Equipment">
            <select className="input" onChange={set('equipment')} value={draft.equipment}>{EQUIPMENT.map((item) => <option key={item}>{item}</option>)}</select>
          </Field>
          <Field label="Difficulty">
            <select className="input" onChange={set('difficulty')} value={draft.difficulty}>{LEVELS.map((level) => <option key={level}>{level}</option>)}</select>
          </Field>
        </div>
        <Field hint="Optional. A video or image link (https://…)." label="Video / image URL">
          <input className="input" onChange={set('mediaUrl')} placeholder="https://" type="url" value={draft.mediaUrl} />
        </Field>
        <Field label="Form cues / notes"><textarea className="input" maxLength={1000} onChange={set('formCues')} required rows={4} value={draft.formCues} /></Field>
        <ErrorAlert message={error} />
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button>
          <button className="btn-primary" disabled={saving} type="submit">{saving && <Spinner />}{initial ? 'Save changes' : 'Add exercise'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** The shared exercise catalog every member sees (not members' own custom exercises). */
export default function Catalog() {
  const state = useAdminData('/admin/exercises');
  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState('');
  const [level, setLevel] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const filtered = useMemo(() => (state.data || []).filter((exercise) => (
    (!search.trim() || `${exercise.name} ${exercise.formCues}`.toLowerCase().includes(search.trim().toLowerCase()))
    && (!muscle || exercise.targetMuscleGroup === muscle)
    && (!level || exercise.difficulty === level)
  )), [state.data, search, muscle, level]);

  return (
    <section className="card card-pad space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="h-title">Exercise catalog</h2>
          <p className="text-sm text-muted">Shared exercises every member sees in the library and search.</p>
        </div>
        <button className="btn-primary" onClick={() => setEditing('new')} type="button"><Icon name="plus" />Add exercise</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input aria-label="Search the catalog" className="input" onChange={(event) => setSearch(event.target.value)} placeholder="Search exercises" type="search" value={search} />
        <select aria-label="Filter by muscle group" className="input" onChange={(event) => setMuscle(event.target.value)} value={muscle}>
          <option value="">All muscle groups</option>{MUSCLE_GROUPS.map((group) => <option key={group}>{group}</option>)}
        </select>
        <select aria-label="Filter by difficulty" className="input" onChange={(event) => setLevel(event.target.value)} value={level}>
          <option value="">All levels</option>{LEVELS.map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      <Loadable label="Loading catalog" state={state}>
        {() => (filtered.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((exercise) => (
              <li className="flex flex-col rounded-xl border border-line p-4" key={exercise.id}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Pill tone={LEVEL_TONES[exercise.difficulty]}>{exercise.difficulty}</Pill>
                  <span className="text-xs text-muted">{exercise.targetMuscleGroup} · {exercise.equipment}</span>
                </div>
                <p className="mt-2 font-semibold">{exercise.name}</p>
                <p className="mt-1 line-clamp-3 flex-1 text-sm text-muted">{exercise.formCues}</p>
                {exercise.mediaUrl
                  ? <a className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline" href={exercise.mediaUrl} rel="noreferrer" target="_blank">Open video / image <Icon className="h-3 w-3" name="arrow" /></a>
                  : <p className="mt-2 text-xs text-muted">No video or image link</p>}
                <div className="mt-3 flex gap-2">
                  <button className="btn-secondary btn-sm" onClick={() => setEditing(exercise)} type="button"><Icon name="edit" />Edit</button>
                  <button className="btn-ghost btn-sm text-danger hover:bg-danger/10" onClick={() => setDeleting(exercise)} type="button"><Icon name="trash" />Delete</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon="dumbbell" title="No exercises match" description="Try a different search or add an exercise." />)}
      </Loadable>
      {editing && <ExerciseForm initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={state.reload} />}
      <ConfirmDialog
        confirmLabel="Delete exercise"
        description={`“${deleting?.name}” is removed from the shared catalog, favorites, and saved lists. Logged workouts keep their sets.`}
        onClose={() => setDeleting(null)}
        onConfirm={async () => { await apiRequest(`/admin/exercises/${encodeURIComponent(deleting.id)}`, { method: 'DELETE' }); state.reload(); }}
        open={Boolean(deleting)}
        title="Delete this exercise?"
      />
    </section>
  );
}
