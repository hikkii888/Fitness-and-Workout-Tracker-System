import { useState } from 'react';

import { Link } from 'react-router-dom';
import { apiRequest } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { fetchWorkoutExerciseCandidates } from '../services/exerciseApiService';
import { tutorialSearchUrl } from '../exerciseMedia';
import Icon from '../components/Icon';
import { EmptyState, ErrorAlert, PageHeader, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
import { formatDate, formatMinutes, pluralize } from '../lib/format';
import { workoutTotals } from '../lib/stats';
import { RoutineEditor, RoutinesSection, routineFromWorkout, routineToWorkoutExercises } from './Routines';
import { TrainByMuscleCard } from './MuscleTraining';
import { isGeneratedPlanShown, setGeneratedPlanShown } from '../lib/preferences';
import {
  SPLIT_GOALS, TRAINING_SPLITS, createPlannedExercise, exerciseMatchesFocus, getSessionExercises, getTrainingDays,
  normalizeFitnessProfile, planMatchesProfile,
} from '../workoutPlan';

/** The latest logged workouts, with quick actions to repeat them or keep them as routines. */
function RecentWorkoutsSection() {
  const { workouts, startWorkout, reloadRoutines, notify } = useApp();
  const [savingFrom, setSavingFrom] = useState(null);
  const recent = workouts.slice(0, 3);
  return (
    <section className="card card-pad">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="h-title">Recently logged workouts</h2>
          <p className="text-sm text-muted">Workouts you just created can be repeated or kept as a routine for your plan.</p>
        </div>
        <Link className="btn-ghost btn-sm" to="/history">All history <Icon name="arrow" /></Link>
      </div>
      {recent.length ? (
        <ul className="divide-y divide-line">
          {recent.map((workout) => {
            const totals = workoutTotals(workout);
            const asRoutine = routineFromWorkout(workout);
            return (
              <li className="flex flex-wrap items-center gap-3 py-3" key={workout.id}>
                <Link className="min-w-0 flex-1" to={`/history/${workout.id}`}>
                  <span className="block truncate font-semibold hover:text-brand">{workout.name}</span>
                  <span className="block text-xs text-muted">{formatDate(workout.date)} · {formatMinutes(workout.duration)} · {pluralize(totals.sets, 'set')}{workout.notes ? ' · has a comment' : ''}</span>
                </Link>
                <div className="flex gap-2">
                  <button className="btn-secondary btn-sm" disabled={!asRoutine.exercises.length} onClick={() => setSavingFrom(asRoutine)} type="button"><Icon name="layers" />Save as routine</button>
                  <button className="btn-secondary btn-sm" disabled={!asRoutine.exercises.length} onClick={() => startWorkout(workout.name, routineToWorkoutExercises(asRoutine), { type: 'repeat', workoutId: workout.id })} type="button"><Icon name="refresh" />Repeat</button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="py-4 text-center text-sm text-muted">No workouts logged yet. Finished workouts appear here.</p>}
      <RoutineEditor
        onClose={() => setSavingFrom(null)}
        onSaved={(saved) => { setSavingFrom(null); reloadRoutines(); notify(saved.days?.length ? `Saved “${saved.name}” as a routine for ${saved.days.map((day) => day.slice(0, 3)).join(' · ')}.` : `Saved “${saved.name}” as a routine. Pick its days to add it to your week.`); }}
        open={Boolean(savingFrom)}
        routine={savingFrom}
      />
    </section>
  );
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function PlannedExercise({ exercise, editable, replaceOptions, busy, onReplace, onRemove, onToggle }) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState('');
  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex items-start gap-3">
        <button
          aria-label={`${exercise.completed ? 'Unmark' : 'Mark'} ${exercise.name} as done this week`}
          aria-pressed={exercise.completed}
          className={cx('mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition', exercise.completed ? 'border-success bg-success text-white' : 'border-line hover:border-success/60')}
          disabled={busy}
          onClick={onToggle}
          type="button"
        >
          {exercise.completed && <Icon className="h-3.5 w-3.5" name="check" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className={cx('text-sm font-semibold', exercise.completed && 'text-muted line-through')}>{exercise.name}</p>
          <p className="mt-0.5 text-xs capitalize text-muted">{exercise.sets} × {exercise.reps} · rest {exercise.restSeconds}s · {exercise.primaryMuscles.slice(0, 2).join(', ')} · {exercise.equipment}</p>
          {open && (
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-muted">
              {exercise.instructions.map((step, index) => <li key={index}>{step}</li>)}
            </ol>
          )}
          {open && (
            <a className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline" href={tutorialSearchUrl(exercise.name)} rel="noreferrer" target="_blank">
              <Icon className="h-3.5 w-3.5" name="video" />Watch a form tutorial
            </a>
          )}
          {editable && open && (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <select aria-label={`Replacement for ${exercise.name}`} className="input h-9 min-h-0 text-xs" onChange={(event) => setChoice(event.target.value)} value={choice}>
                <option value="">{replaceOptions.length ? 'Replace with…' : 'Load alternatives first'}</option>
                {replaceOptions.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
              </select>
              <button className="btn-secondary btn-sm" disabled={!choice || busy} onClick={() => { onReplace(choice); setChoice(''); }} type="button"><Icon name="swap" />Replace</button>
              {onRemove && <button className="btn-ghost btn-sm text-danger hover:bg-danger/10 hover:text-danger" disabled={busy} onClick={onRemove} type="button"><Icon name="trash" />Remove</button>}
            </div>
          )}
        </div>
        <button aria-expanded={open} aria-label={open ? 'Hide details' : 'Show details'} className="btn-icon h-8 w-8" onClick={() => setOpen((value) => !value)} type="button"><Icon className={cx('transition', open && 'rotate-180')} name="chevron-down" /></button>
      </div>
    </li>
  );
}

/** Exercises added from the library with "Add to plan" — shown with or without a goal. */
function SavedExercisesSection() {
  const { planExercises, refreshPlanExercises, startWorkout, notify } = useApp();
  return (
    <section className="card card-pad">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="h-title">Saved exercises</h2>
          <p className="text-sm text-muted">Exercises you added to your plan list from the library.</p>
        </div>
        <div className="flex gap-2">
          <Link className="btn-secondary btn-sm" to="/library"><Icon name="library" />Browse library</Link>
          {planExercises.length > 0 && <button className="btn-primary btn-sm" onClick={() => startWorkout('Saved exercises workout', planExercises, { type: 'saved' })} type="button"><Icon name="play" />Start with these</button>}
        </div>
      </div>
      {planExercises.length ? (
        <ul className="divide-y divide-line">
          {planExercises.map((exercise) => (
            <li className="flex items-center gap-3 py-2.5" key={exercise.id}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{exercise.name}</span>
                <span className="block text-xs text-muted">{exercise.category} · {exercise.level} · {exercise.sets} × {exercise.reps}</span>
              </span>
              <button
                className="btn-ghost btn-sm"
                onClick={async () => {
                  try {
                    await apiRequest(`/plan/exercises/${encodeURIComponent(exercise.id)}`, { method: 'DELETE' });
                    await refreshPlanExercises();
                    notify(`${exercise.name} removed.`);
                  } catch (error) {
                    notify(error.message, 'error');
                  }
                }}
                type="button"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="py-4 text-center text-sm text-muted">Nothing saved yet. Use “Add to plan” in the exercise library.</p>}
    </section>
  );
}

function PlanScreen() {
  const { fitnessProfile, workoutPlan, planStatus, generateWorkoutPlan, saveWorkoutPlan, startWorkout, navigate, coreLoading, routines } = useApp();
  const profile = normalizeFitnessProfile(fitnessProfile);
  const ready = planMatchesProfile(workoutPlan, profile);
  const [expanded, setExpanded] = useState('');
  const [showGenerated, setShowGeneratedState] = useState(isGeneratedPlanShown);
  const setShowGenerated = (value) => {
    setShowGeneratedState(value);
    setGeneratedPlanShown(value);
  };
  const [candidates, setCandidates] = useState({ items: [], loading: false, error: '' });
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [addChoice, setAddChoice] = useState({});

  if (coreLoading) return <div className="flex justify-center py-20 text-muted"><Spinner className="h-6 w-6" /></div>;

  if (!profile) {
    return (
      <div className="space-y-6">
        <PageHeader description="Build workouts by muscle, schedule your routines, and repeat what you just did." eyebrow="My plan" title="Your training plan" />
        <TrainByMuscleCard />
        <RoutinesSection />
        <RecentWorkoutsSection />
        <section className="card card-pad flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="h-title">Generated weekly plan</h2>
            <p className="text-sm text-muted">Optional: set a goal and we’ll build a weekly schedule from the ExerciseAPI.dev catalog.</p>
          </div>
          <button className="btn-secondary" onClick={() => navigate('/goals')} type="button"><Icon name="target" />Set a training goal</button>
        </section>
        <SavedExercisesSection />
      </div>
    );
  }

  const sessions = ready ? workoutPlan.sessions : [];
  // The generated plan is hidden unless the user chooses to show it.
  const weekSessions = showGenerated ? sessions : [];
  // Days with a scheduled routine are training days, not recovery days.
  const recoveryDays = ready ? workoutPlan.recoveryDays.filter((day) => !routines.some((routine) => routine.days?.includes(day))) : [];
  const splitLabel = TRAINING_SPLITS.find((item) => item.value === profile.split)?.label;
  const trainingDays = getTrainingDays(profile.days);
  // Days where the generated plan and a scheduled routine would both ask for a workout.
  const clashDays = weekSessions.filter((item) => routines.some((routine) => routine.days?.includes(item.day))).map((item) => item.day);

  const loadCandidates = async () => {
    if (candidates.items.length || candidates.loading) return;
    setCandidates({ items: [], loading: true, error: '' });
    try {
      const result = await fetchWorkoutExerciseCandidates(profile);
      setCandidates({ items: result.exercises, loading: false, error: '' });
    } catch (error) {
      setCandidates({ items: [], loading: false, error: error.message });
    }
  };

  const updateSession = async (sessionId, update) => {
    setSaving(true);
    setEditError('');
    try {
      await saveWorkoutPlan({ ...workoutPlan, sessions: workoutPlan.sessions.map((item) => item.id === sessionId ? update(item) : item) });
    } catch (error) {
      setEditError(error.message || 'The plan could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const usedIds = new Set(sessions.flatMap((item) => item.exercises.map((exercise) => exercise.id)));
  const optionsFor = (planned) => candidates.items.filter((candidate) => !usedIds.has(candidate.id) && exerciseMatchesFocus(candidate, planned.focus));

  const toggleDone = (planned, exercise) => updateSession(planned.id, (current) => {
    const flip = (list) => list.map((item) => item.id === exercise.id ? { ...item, completed: !item.completed } : item);
    return { ...current, warmup: flip(current.warmup), exercises: flip(current.exercises), cooldown: flip(current.cooldown) };
  });

  return (
    <div className="space-y-6">
      <PageHeader description="Build workouts by muscle, schedule your routines, and repeat what you just did." eyebrow="My plan" title="Your training plan" />

      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map((day) => {
          const planned = weekSessions.find((item) => item.day === day);
          const dayRoutines = routines.filter((routine) => routine.days?.includes(day));
          const isTraining = showGenerated && trainingDays.includes(day);
          const busy = planned || dayRoutines.length;
          return (
            <button
              className={cx('rounded-xl border p-2 text-center transition', busy ? 'border-brand/30 bg-brand/10 hover:bg-brand/15' : 'border-line bg-surface')}
              disabled={!busy}
              key={day}
              onClick={() => {
                if (planned) { setExpanded(planned.id); document.getElementById('generated-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
                else document.getElementById('plan-routines')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              title={[planned?.name, ...dayRoutines.map((routine) => `Routine: ${routine.name}`)].filter(Boolean).join('\n') || undefined}
              type="button"
            >
              <span className="block text-[11px] font-semibold uppercase text-muted">{day.slice(0, 3)}</span>
              <span className="mt-1 block truncate text-xs font-semibold">{planned ? planned.focus : dayRoutines.length ? dayRoutines[0].name : isTraining ? '—' : 'Rest'}</span>
              {(planned ? dayRoutines.length : dayRoutines.length - 1) > 0 && (
                <span className="mt-0.5 block truncate text-[10px] text-brand">+{planned ? dayRoutines.length : dayRoutines.length - 1} routine{(planned ? dayRoutines.length : dayRoutines.length - 1) > 1 ? 's' : ''}</span>
              )}
            </button>
          );
        })}
      </div>

      <TrainByMuscleCard />

      <div id="plan-routines" className="scroll-mt-24"><RoutinesSection /></div>

      <RecentWorkoutsSection />

      <section className="card card-pad scroll-mt-24" id="generated-plan">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="h-title">Generated weekly plan</h2>
            <p className="text-sm text-muted">{profile.goal === 'Improve Endurance' ? 'Improve Fitness' : profile.goal} · {profile.days} · {profile.experience}{splitDescription(profile, splitLabel)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {showGenerated && <button className="btn-secondary btn-sm" onClick={() => navigate('/goals')} type="button"><Icon name="edit" />Edit goal</button>}
            {showGenerated && ready && <button className="btn-secondary btn-sm" disabled={planStatus.loading || saving} onClick={() => generateWorkoutPlan(profile, true)} type="button">{planStatus.loading ? <Spinner /> : <Icon name="refresh" />}Regenerate</button>}
            <button aria-expanded={showGenerated} className="btn-secondary btn-sm" onClick={() => setShowGenerated(!showGenerated)} type="button">
              <Icon className={cx('transition', showGenerated && 'rotate-180')} name="chevron-down" />{showGenerated ? 'Hide generated plan' : 'Show generated plan'}
            </button>
          </div>
        </div>
        {showGenerated && (
          <div className="mt-5 space-y-4">
          {clashDays.length > 0 && (
            <p className="rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning" role="status">
              {clashDays.join(' and ')} {clashDays.length === 1 ? 'has' : 'have'} both a routine and a generated session. Pick one, or move the routine to another day.
            </p>
          )}
          <ErrorAlert message={planStatus.error} onRetry={() => generateWorkoutPlan(profile, false)} />
          <ErrorAlert message={editError} />

          {planStatus.loading ? (
            <div className="card card-pad flex items-center gap-3 text-sm text-muted"><Spinner />Fetching exercises from ExerciseAPI.dev and building your week…</div>
          ) : !ready ? (
            <EmptyState
              action={<button className="btn-primary" onClick={() => generateWorkoutPlan(profile, false)} type="button"><Icon name="bolt" />Generate my plan</button>}
              description={workoutPlan ? 'Your saved plan was made for different settings. Generate a new one to match your current goal.' : 'We’ll pick exercises from ExerciseAPI.dev and add sets, reps, and rest for your level.'}
              icon="calendar"
              title={workoutPlan ? 'Your settings changed' : 'Generate your weekly plan'}
            />
          ) : (
            <div className="space-y-3">
              {sessions.map((planned) => {
                const open = expanded === planned.id;
                const total = getSessionExercises(planned);
                const doneCount = total.filter((item) => item.completed).length;
                return (
                  <article className="card overflow-hidden" key={planned.id}>
                    <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
                      <span className="inline-flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 leading-none">
                        <span className="text-[10px] font-semibold uppercase text-muted">{planned.day.slice(0, 3)}</span>
                        <Icon className="mt-1 h-4 w-4 text-brand" name="bolt" />
                      </span>
                      <button className="min-w-0 flex-1 text-left" onClick={() => setExpanded(open ? '' : planned.id)} type="button">
                        <p className="eyebrow">{planned.day} · {planned.focus}</p>
                        <p className="font-semibold">{planned.name}</p>
                        <p className="text-xs text-muted">{pluralize(planned.exercises.length, 'main exercise')} · ~{Math.max(20, planned.exercises.length * 8 + 10)} min · {doneCount}/{total.length} checked off</p>
                      </button>
                      <div className="flex w-full gap-2 sm:w-auto">
                        <button className="btn-secondary flex-1 sm:flex-none" onClick={() => { setExpanded(open ? '' : planned.id); if (!open) void loadCandidates(); }} type="button">{open ? 'Close' : 'Customize'}</button>
                        <button className="btn-primary flex-1 sm:flex-none" onClick={() => startWorkout(planned.name, total, { type: 'plan', sessionId: planned.id })} type="button"><Icon name="play" />Start</button>
                      </div>
                    </div>
                    {open && (
                      <div className="space-y-5 border-t border-line bg-surface-2/40 p-4 sm:p-5">
                        {candidates.loading && <p className="flex items-center gap-2 text-xs text-muted"><Spinner className="h-3.5 w-3.5" />Loading alternatives from ExerciseAPI.dev…</p>}
                        <ErrorAlert message={candidates.error} />
                        {[
                          ['Warm-up', planned.warmup, false],
                          ['Main workout', planned.exercises, true],
                          ['Cool-down', planned.cooldown, false],
                        ].map(([title, list, editable]) => (
                          <section key={title}>
                            <h4 className="eyebrow mb-2">{title}</h4>
                            <ul className="space-y-2">
                              {list.map((exercise) => (
                                <PlannedExercise
                                  busy={saving}
                                  editable={editable}
                                  exercise={exercise}
                                  key={exercise.id}
                                  onRemove={editable && planned.exercises.length > 1 ? () => updateSession(planned.id, (current) => ({ ...current, exercises: current.exercises.filter((item) => item.id !== exercise.id) })) : null}
                                  onReplace={(id) => {
                                    const candidate = candidates.items.find((item) => item.id === id);
                                    if (candidate) void updateSession(planned.id, (current) => ({ ...current, exercises: current.exercises.map((item) => item.id === exercise.id ? createPlannedExercise(candidate, profile.experience) : item) }));
                                  }}
                                  onToggle={() => toggleDone(planned, exercise)}
                                  replaceOptions={optionsFor(planned)}
                                />
                              ))}
                            </ul>
                            {editable && planned.exercises.length < 10 && candidates.items.length > 0 && (
                              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                                <select aria-label={`Exercise to add to ${planned.name}`} className="input h-9 min-h-0 text-xs" onChange={(event) => setAddChoice((current) => ({ ...current, [planned.id]: event.target.value }))} value={addChoice[planned.id] || ''}>
                                  <option value="">Add an exercise…</option>
                                  {optionsFor(planned).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
                                </select>
                                <button
                                  className="btn-secondary btn-sm"
                                  disabled={!addChoice[planned.id] || saving}
                                  onClick={() => {
                                    const candidate = candidates.items.find((item) => item.id === addChoice[planned.id]);
                                    if (!candidate) return;
                                    void updateSession(planned.id, (current) => ({ ...current, exercises: [...current.exercises, createPlannedExercise(candidate, profile.experience)] }));
                                    setAddChoice((current) => ({ ...current, [planned.id]: '' }));
                                  }}
                                  type="button"
                                >
                                  <Icon name="plus" />Add
                                </button>
                              </div>
                            )}
                          </section>
                        ))}
                        <p className="text-[11px] text-muted">Exercise details come from ExerciseAPI.dev. Sets, reps, and rest times are app recommendations for your level.</p>
                      </div>
                    )}
                  </article>
                );
              })}
              {recoveryDays.length > 0 && (
                <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-muted"><strong className="text-ink">Recovery days:</strong> {recoveryDays.join(', ')}. Rest, walk, or stretch lightly.</p>
              )}
            </div>
          )}
          </div>
        )}
      </section>

      <SavedExercisesSection />
    </div>
  );
}

function splitDescription(profile, splitLabel) {
  if (!SPLIT_GOALS.includes(profile.goal)) return '';
  return ` · ${profile.split === 'auto' ? 'Recommended split' : splitLabel}`;
}

export default PlanScreen;
