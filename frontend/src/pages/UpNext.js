import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';
import { ErrorAlert, SectionTitle, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
import { formatDate, pluralize } from '../lib/format';
import { isGeneratedPlanShown } from '../lib/preferences';
import { neglectedMuscleGroups, upcomingDays } from '../lib/upcoming';
import { equipmentFilterFor, getSessionExercises, normalizeFitnessProfile, planMatchesProfile } from '../workoutPlan';
import Icon from '../components/Icon';
import { buildMuscleWorkoutExercises, muscleWorkoutName } from './MuscleTraining';
import { routineToWorkoutExercises } from './Routines';

function formatClockTime(time) {
  if (!time) return '';
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function dayLabel(day) {
  if (day.isToday) return 'Today';
  if (day.isTomorrow) return 'Tomorrow';
  return formatDate(day.date, { weekday: 'long' });
}

/**
 * "Up next": what is planned for today/tomorrow and the coming week (routines + generated plan),
 * with a one-tap suggestion that targets the most neglected muscles when nothing is planned.
 */
function UpNextCard({ compact = false }) {
  const { workouts, workoutPlan, fitnessProfile, routines, startWorkout, user } = useApp();
  const [today] = useState(() => new Date());
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');
  const profile = normalizeFitnessProfile(fitnessProfile);
  const showPlan = planMatchesProfile(workoutPlan, profile) && isGeneratedPlanShown();
  const days = useMemo(
    () => upcomingDays({ today, days: 8, planSessions: showPlan ? workoutPlan.sessions : [], routines, workouts }),
    [today, showPlan, workoutPlan, routines, workouts],
  );
  const neglected = useMemo(() => neglectedMuscleGroups(workouts, today, 2), [workouts, today]);

  // Focus on today if something is planned and not yet logged; otherwise tomorrow.
  const focus = days[0].items.length && !days[0].done ? days[0] : days[1];
  const nextDays = days.slice(focus.isToday ? 1 : 2).filter((day) => day.items.length);

  const start = (item) => {
    if (item.kind === 'plan') startWorkout(item.source.name, getSessionExercises(item.source), { type: 'plan', sessionId: item.source.id });
    else startWorkout(item.source.name, routineToWorkoutExercises(item.source), { type: 'routine', routineId: item.source.id });
  };

  const buildSuggestion = async () => {
    setBuilding(true);
    setError('');
    try {
      const groups = neglected.map((group) => group.id);
      const exercises = await buildMuscleWorkoutExercises(groups, profile?.experience || 'Beginner', 2, equipmentFilterFor(profile));
      startWorkout(muscleWorkoutName(groups), exercises, { type: 'muscles', groups });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBuilding(false);
    }
  };

  const neglectText = neglected.map((group) => group.label).join(' & ');
  const neglectWhen = Number.isFinite(neglected[0]?.daysSince)
    ? `in ${pluralize(Math.min(...neglected.map((group) => group.daysSince)), 'day')}`
    : 'yet';

  return (
    <section className="card card-pad">
      <SectionTitle action={!compact && <Link className="btn-ghost btn-sm" to="/plan">Plan routines <Icon name="arrow" /></Link>} eyebrow="Up next" title={`${dayLabel(focus)} · ${formatDate(focus.date, { month: 'short', day: 'numeric' })}`} />

      {focus.items.length ? (
        <ul className="space-y-2">
          {focus.items.map((item) => (
            <li className="flex flex-wrap items-center gap-3 rounded-xl bg-accent/15 px-4 py-3 dark:bg-accent/10" key={`${item.kind}-${item.id}`}>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg"><Icon className="h-5 w-5" name={item.kind === 'routine' ? 'layers' : 'bolt'} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{item.name}</span>
                <span className="block text-xs text-muted">
                  {item.kind === 'routine' ? 'Your routine' : 'Generated plan'} · {pluralize(item.exerciseCount, 'exercise')}
                  {(item.time || user.workoutTime) && ` · ${formatClockTime(item.time || user.workoutTime)}`}
                </span>
              </span>
              {focus.done && focus.isToday
                ? <span className="chip bg-success/15 text-success"><Icon className="h-3.5 w-3.5" name="check" />Done today</span>
                : <button className="btn-primary btn-sm" onClick={() => start(item)} type="button"><Icon name="play" />Start</button>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed border-line p-4">
          <p className="text-sm">
            <strong>Nothing planned {focus.isToday ? 'today' : 'tomorrow'}.</strong>{' '}
            {neglected.length > 0 && <>You haven’t trained <strong>{neglectText}</strong> {neglectWhen}.</>}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {neglected.length > 0 && (
              <button className="btn-primary btn-sm" disabled={building} onClick={buildSuggestion} type="button">
                {building ? <Spinner /> : <Icon name="target" />}{building ? 'Building…' : `Build a ${neglectText} workout`}
              </button>
            )}
            <Link className="btn-secondary btn-sm" to="/plan"><Icon name="calendar" />Schedule a routine</Link>
          </div>
          <ErrorAlert className="mt-3" message={error} />
        </div>
      )}

      {!compact && (
        <>
          <p className="eyebrow mb-2 mt-5">Coming up</p>
          {nextDays.length ? (
            <ul className="divide-y divide-line">
              {nextDays.slice(0, 5).map((day) => (
                <li className="flex items-center gap-3 py-2.5" key={day.key}>
                  <span className={cx('inline-flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl leading-none', day.done ? 'bg-success/15 text-success' : 'bg-surface-2')}>
                    <span className="text-[10px] font-semibold uppercase text-muted">{day.weekday.slice(0, 3)}</span>
                    <span className="text-sm font-bold">{day.date.getDate()}</span>
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    {day.items.map((item) => (
                      <span className="block truncate" key={`${item.kind}-${item.id}`}>
                        <span className="font-semibold">{item.name}</span>
                        {(item.time || user.workoutTime) && <span className="text-muted"> · {formatClockTime(item.time || user.workoutTime)}</span>}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Nothing else scheduled this week. Pick days for a routine in My Plan to fill your week.</p>}
        </>
      )}
    </section>
  );
}

export default UpNextCard;
