import { useMemo, useState } from 'react';
import { exerciseApiRequest } from '../services/api';
import { useApp } from '../contexts/AppContext';
import MuscleMap from '../components/MuscleMap';
import { ErrorAlert, Segmented, SectionTitle, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
import { pluralize } from '../lib/format';
import { MUSCLE_GROUPS, MUSCLE_LABELS, muscleSetsByGroup, pickExercisesForGroups } from '../lib/muscles';
import { createPlannedExercise, equipmentFilterFor, needsNoGear, normalizeFitnessProfile } from '../workoutPlan';
import Icon from '../components/Icon';

/** Progress card: which muscles were trained recently, shaded by completed sets. */
export function MuscleBalanceCard() {
  const { workouts } = useApp();
  const [days, setDays] = useState(7);
  const [today] = useState(() => new Date());
  const { totals, max, trained } = useMemo(() => muscleSetsByGroup(workouts, days, today), [workouts, days, today]);
  const untrained = MUSCLE_GROUPS.filter((group) => !totals[group.id]);

  return (
    <section className="card card-pad">
      <SectionTitle
        action={<Segmented label="Muscle map period" onChange={setDays} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }]} value={days} />}
        eyebrow="Muscle map"
        title="Muscles you trained"
      />
      <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex justify-center"><MuscleMap max={max} values={totals} /></div>
        <div>
          {trained.length ? (
            <ul className="space-y-2">
              {trained.map((group) => (
                <li className="flex items-center gap-3 text-sm" key={group.id}>
                  <span className="w-24 shrink-0">{group.label}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-brand" style={{ width: `${(group.sets / max) * 100}%` }} /></span>
                  <span className="w-14 text-right tabular-nums text-muted">{pluralize(group.sets, 'set')}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No completed sets in the last {days} days. Finish a workout and the trained muscles light up here.</p>}
          {trained.length > 0 && untrained.length > 0 && (
            <p className="mt-4 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
              <strong className="text-ink">Not trained:</strong> {untrained.map((group) => group.label).join(', ')}. Use “Train by muscle” on My Plan to target them.
            </p>
          )}
          <p className="mt-3 text-[11px] text-muted">Darker = more completed sets. Muscles come from ExerciseAPI.dev data, or are estimated from the exercise name for older workouts.</p>
        </div>
      </div>
    </section>
  );
}

const MAX_GROUPS = 4;
const RECOVERY_CATEGORIES = new Set(['stretching', 'mobility', 'yoga', 'physical_therapy']);

export function muscleWorkoutName(groups) {
  return `${groups.map((group) => MUSCLE_LABELS[group]).join(' & ')} workout`;
}

/** Fetches ExerciseAPI.dev exercises for the muscle groups and returns planned workout exercises. */
export async function buildMuscleWorkoutExercises(groups, experience = 'Beginner', perGroup = 2, equipmentFilter = '') {
  const status = await exerciseApiRequest('/status');
  if (!status?.configured) throw new Error('ExerciseAPI.dev is not configured. Add EXERCISEAPI_KEY to .env to build workouts by muscle.');
  const fetchGroup = async (group) => {
    const query = (withLevel, equipment) => new URLSearchParams({ muscle: group, limit: '20', offset: '0', ...(withLevel ? { level: experience.toLowerCase() } : {}), ...(equipment ? { equipment } : {}) });
    const usable = (response) => (Array.isArray(response?.data) ? response.data : [])
      .filter((exercise) => exercise?.name && Array.isArray(exercise.primaryMuscles) && exercise.primaryMuscles.length
        && Array.isArray(exercise.instructions) && exercise.instructions.length && !RECOVERY_CATEGORIES.has(exercise.category)
        && (!equipmentFilter || needsNoGear(exercise)));
    // The API returns at most 20 results in alphabetical order, so also ask for common equipment
    // to get past the "A…" names (e.g. Dumbbell Lateral Raise, Cable Curl).
    // With no equipment, only bodyweight exercises are asked for.
    const equipmentList = equipmentFilter ? [equipmentFilter] : ['', 'dumbbell', 'cable'];
    const pages = await Promise.all(equipmentList.map((equipment) => exerciseApiRequest(`/exercises?${query(true, equipment)}`)));
    let items = [...new Map(pages.flatMap(usable).map((exercise) => [exercise.id || exercise.name, exercise])).values()];
    if (items.length < perGroup) items = [...items, ...usable(await exerciseApiRequest(`/exercises?${query(false, equipmentFilter)}`))];
    return items;
  };
  const lists = await Promise.all(groups.map(fetchGroup));
  const picked = pickExercisesForGroups(groups, Object.fromEntries(groups.map((group, index) => [group, lists[index]])), perGroup, Math.random);
  if (!picked.length) throw new Error('No exercises were found for those muscles. Try different muscles.');
  return picked.map((exercise) => createPlannedExercise(exercise, experience, 'workout'));
}

/** Workout page: tap muscles on the body map and build a workout from ExerciseAPI.dev. */
export function TrainByMuscleCard() {
  const { fitnessProfile, startWorkout } = useApp();
  const profile = normalizeFitnessProfile(fitnessProfile);
  const experience = profile?.experience || 'Beginner';
  const [selected, setSelected] = useState([]);
  const [perGroup, setPerGroup] = useState(2);
  const [state, setState] = useState({ loading: false, error: '' });

  const toggle = (id) => setSelected((current) => {
    if (current.includes(id)) return current.filter((item) => item !== id);
    if (current.length >= MAX_GROUPS) return current;
    return [...current, id];
  });

  const build = async () => {
    setState({ loading: true, error: '' });
    try {
      const exercises = await buildMuscleWorkoutExercises(selected, experience, perGroup, equipmentFilterFor(profile));
      setState({ loading: false, error: '' });
      startWorkout(muscleWorkoutName(selected), exercises, { type: 'muscles', groups: selected });
    } catch (error) {
      setState({ loading: false, error: error.message || 'The workout could not be built.' });
    }
  };

  return (
    <section className="card card-pad">
      <SectionTitle eyebrow="Muscle map" title="Train by muscle" />
      <p className="-mt-2 mb-4 text-sm text-muted">Tap up to {MAX_GROUPS} muscles on the body (or the chips) and we’ll build a {experience.toLowerCase()} workout from the exercise catalog.</p>
      <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex justify-center"><MuscleMap onToggle={toggle} selected={selected} /></div>
        <div>
          <div aria-label="Muscle groups" className="flex flex-wrap gap-2" role="group">
            {MUSCLE_GROUPS.map((group) => {
              const on = selected.includes(group.id);
              const disabled = !on && selected.length >= MAX_GROUPS;
              return (
                <button aria-pressed={on} className={cx('rounded-full border px-3 py-1.5 text-xs font-semibold transition', on ? 'border-brand bg-accent text-accent-fg' : 'border-line text-muted hover:text-ink', disabled && 'opacity-40')} disabled={disabled} key={group.id} onClick={() => toggle(group.id)} type="button">
                  {on && <Icon className="mr-1 inline h-3 w-3" name="check" />}{group.label}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-muted">
              Exercises per muscle
              <select className="input h-9 min-h-0 w-auto py-0 text-sm" onChange={(event) => setPerGroup(Number(event.target.value))} value={perGroup}>
                {[1, 2, 3].map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
            {selected.length > 0 && <button className="btn-ghost btn-sm" onClick={() => setSelected([])} type="button">Clear</button>}
          </div>
          <ErrorAlert className="mt-4" message={state.error} />
          <button className="btn-primary mt-4 w-full sm:w-auto" disabled={!selected.length || state.loading} onClick={build} type="button">
            {state.loading ? <Spinner /> : <Icon name="play" />}
            {state.loading ? 'Finding exercises…' : selected.length ? `Build & start (${selected.length * perGroup} exercises)` : 'Select muscles to start'}
          </button>
        </div>
      </div>
    </section>
  );
}
