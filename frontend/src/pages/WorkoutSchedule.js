import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';
import Icon from '../components/Icon';
import { EmptyState, PageHeader } from '../components/ui';
import { cx } from '../lib/cx';
import { addDays, formatDate, formatMinutes, formatVolume, localDateKey, pluralize, startOfWeek, workoutDateKey } from '../lib/format';
import { workoutTotals } from '../lib/stats';
import { routineToWorkoutExercises } from './Routines';
import UpNextCard from './UpNext';
import GoalChallengeCard from './GoalChallenge';
import WorkoutTimeCard from './WorkoutReminders';
import { getSessionExercises, getTrainingDays, normalizeFitnessProfile, planMatchesProfile } from '../workoutPlan';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function ScheduleScreen() {
  const { fitnessProfile, workoutPlan, workouts, startWorkout, navigate, units, routines } = useApp();
  const [today] = useState(() => new Date());
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [selected, setSelected] = useState(() => (today.getDay() + 6) % 7);
  const profile = normalizeFitnessProfile(fitnessProfile);
  const ready = planMatchesProfile(workoutPlan, profile);
  const trainingDays = getTrainingDays(profile?.days);
  const todayKey = localDateKey(today);
  const isCurrentWeek = localDateKey(weekStart) === localDateKey(startOfWeek(today));

  const days = WEEKDAYS.map((weekday, index) => {
    const date = addDays(weekStart, index);
    const key = localDateKey(date);
    const planned = ready ? workoutPlan.sessions.find((item) => item.day === weekday) : null;
    const logged = workouts.filter((workout) => workoutDateKey(workout.date) === key);
    const dayRoutines = routines.filter((routine) => routine.days?.includes(weekday));
    const hasPlan = planned || dayRoutines.length;
    const status = logged.length ? 'done' : hasPlan ? (key < todayKey ? 'missed' : 'planned') : profile && !trainingDays.includes(weekday) ? 'rest' : 'open';
    return { weekday, date, key, planned, dayRoutines, logged, status };
  });
  const day = days[selected];
  const range = `${formatDate(days[0].date, { month: 'short', day: 'numeric' })} – ${formatDate(days[6].date, { month: 'short', day: 'numeric' })}`;
  const styles = {
    done: 'bg-success/15 text-success',
    missed: 'bg-danger/10 text-danger',
    planned: 'bg-brand/10 text-brand',
    rest: 'bg-surface-2 text-muted',
    open: 'bg-surface-2 text-muted',
  };
  const labels = { done: 'Completed', missed: 'Missed', planned: 'Planned', rest: 'Rest day', open: 'Free day' };

  return (
    <div className="space-y-5">
      <PageHeader description="What’s next, your goal, and when you train — plus the week at a glance." eyebrow="Schedule" title="Your schedule" />

      <UpNextCard />

      <div className="grid gap-4 lg:grid-cols-2">
        <GoalChallengeCard />
        <WorkoutTimeCard />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <p className="eyebrow">Week view</p>
          <h2 className="h-title">{range}</h2>
          <p className="text-sm text-muted">{ready ? 'Planned sessions and routines, matched against what you logged.' : 'Your routines and logged workouts by day.'}</p>
        </div>
        <div className="flex items-center gap-2">
          <button aria-label="Previous week" className="btn-secondary h-10 w-10 px-0" onClick={() => setWeekStart((date) => addDays(date, -7))} type="button"><Icon name="chevron-left" /></button>
          <button className="btn-secondary" disabled={isCurrentWeek} onClick={() => { setWeekStart(startOfWeek(today)); setSelected((today.getDay() + 6) % 7); }} type="button">Today</button>
          <button aria-label="Next week" className="btn-secondary h-10 w-10 px-0" onClick={() => setWeekStart((date) => addDays(date, 7))} type="button"><Icon name="chevron-right" /></button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 sm:gap-3">
        {days.map((item, index) => (
          <button
            aria-label={`${item.weekday} ${formatDate(item.date, { month: 'long', day: 'numeric' })}: ${labels[item.status]}`}
            aria-pressed={selected === index}
            className={cx('flex flex-col items-center gap-1 rounded-2xl border p-2 transition sm:p-3', selected === index ? 'border-brand bg-surface shadow-card ring-2 ring-brand/25' : 'border-line bg-surface hover:bg-surface-2', item.key === todayKey && 'border-accent')}
            key={item.key}
            onClick={() => setSelected(index)}
            type="button"
          >
            <span className="text-[10px] font-semibold uppercase text-muted sm:text-xs">{item.weekday.slice(0, 3)}</span>
            <span className="text-lg font-bold tabular-nums sm:text-xl">{item.date.getDate()}</span>
            <span className={cx('inline-flex h-6 w-6 items-center justify-center rounded-full', styles[item.status])}>
              <Icon className="h-3.5 w-3.5" name={item.status === 'done' ? 'check' : item.status === 'missed' ? 'x' : item.status === 'planned' ? 'bolt' : 'clock'} />
            </span>
            <span className="hidden max-w-full truncate text-[11px] text-muted sm:block">{item.planned?.focus || item.dayRoutines[0]?.name || labels[item.status]}</span>
          </button>
        ))}
      </div>

      <article className="card card-pad">
        <p className="eyebrow">{formatDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })} · {labels[day.status]}</p>
        {day.logged.length > 0 ? (
          <div className="mt-3 space-y-2">
            {day.logged.map((workout) => {
              const totals = workoutTotals(workout);
              return (
                <Link className="flex items-center gap-3 rounded-xl border border-line p-3 hover:bg-surface-2" to={`/history/${workout.id}`} key={workout.id}>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-success/15 text-success"><Icon className="h-4 w-4" name="check" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{workout.name}</span>
                    <span className="block text-xs text-muted">{formatMinutes(workout.duration)} · {pluralize(totals.sets, 'set')} · {pluralize(workout.exercises.length, 'exercise')}{totals.volume ? ` · ${formatVolume(totals.volume, units)}` : ''}</span>
                  </span>
                  <Icon className="h-4 w-4 text-muted" name="chevron-right" />
                </Link>
              );
            })}
          </div>
        ) : day.planned || day.dayRoutines.length ? (
          <div className="mt-2 space-y-4">
          {day.planned && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{day.planned.name}</h2>
              <p className="text-sm text-muted">{pluralize(day.planned.exercises.length, 'exercise')} plus warm-up and cool-down</p>
              <p className="mt-2 text-xs text-muted">{day.planned.exercises.map((exercise) => exercise.name).join(' · ')}</p>
            </div>
            {day.key >= todayKey && (
              <button className="btn-primary" onClick={() => startWorkout(day.planned.name, getSessionExercises(day.planned), { type: 'plan', sessionId: day.planned.id })} type="button"><Icon name="play" />Start workout</button>
            )}
          </div>
          )}
          {day.dayRoutines.map((routine) => (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3" key={routine.id}>
              <div className="min-w-0">
                <p className="eyebrow">Your routine</p>
                <h2 className="font-semibold">{routine.name}</h2>
                <p className="mt-1 text-xs text-muted">{routine.exercises.map((exercise) => exercise.name).join(' · ')}</p>
              </div>
              {day.key >= todayKey && (
                <button className="btn-primary" onClick={() => startWorkout(routine.name, routineToWorkoutExercises(routine), { type: 'routine', routineId: routine.id })} type="button"><Icon name="play" />Start routine</button>
              )}
            </div>
          ))}
          </div>
        ) : (
          <EmptyState
            action={!profile
              ? <button className="btn-primary" onClick={() => navigate('/goals')} type="button">Set a training goal</button>
              : day.key >= todayKey && <button className="btn-secondary" onClick={() => startWorkout('Quick workout', [], { type: 'quick' })} type="button"><Icon name="plus" />Log a workout</button>}
            className="mt-3 border-0 py-8"
            description={day.status === 'rest' ? 'Recovery matters — rest, walk, or stretch lightly.' : 'No session planned for this day.'}
            icon={day.status === 'rest' ? 'clock' : 'calendar'}
            title={day.status === 'rest' ? 'Rest day' : 'Nothing scheduled'}
          />
        )}
      </article>
    </div>
  );
}

export default ScheduleScreen;
