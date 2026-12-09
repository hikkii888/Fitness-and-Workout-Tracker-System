import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';
import Icon from '../components/Icon';
import { BarChart, Ring } from '../components/charts';
import { Avatar, ErrorAlert, LoadingBlock, ProgressBar, SectionTitle, StatCard } from '../components/ui';
import { formatDate, formatMinutes, formatVolume, greeting, localDateKey, pluralize, workoutDateKey } from '../lib/format';
import { computeStreaks, dailySeries, summarize, workoutTotals } from '../lib/stats';
import { routineToWorkoutExercises } from './Routines';
import UpNextCard from './UpNext';
import GoalChallengeCard from './GoalChallenge';
import { getNextPlannedSession, getSessionExercises, normalizeFitnessProfile, planMatchesProfile } from '../workoutPlan';
import AnnouncementBanner from '../components/AnnouncementBanner';

const dayLetters = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Quick start without a plan: a beginner full-body session from the seeded catalog, so it never opens empty.
const starterWorkout = [
  { id: 'march', name: 'March in Place', category: 'Cardio', sets: 1, reps: '60 sec', restSeconds: 30, role: 'warm-up' },
  { id: 'squat', name: 'Bodyweight Squat', category: 'Lower body', muscle: 'Legs', sets: 3, reps: '10 reps', restSeconds: 60 },
  { id: 'wall-push-up', name: 'Wall Push-up', category: 'Upper body', muscle: 'Chest', sets: 3, reps: '10 reps', restSeconds: 60 },
  { id: 'bridge', name: 'Glute Bridge', category: 'Lower body', muscle: 'Glutes', sets: 3, reps: '12 reps', restSeconds: 60 },
  { id: 'bird-dog', name: 'Bird Dog', category: 'Core', muscle: 'Core', sets: 2, reps: '10 / side', restSeconds: 45 },
];

export function RecentWorkouts({ workouts, limit = 5 }) {
  const { units } = useApp();
  if (!workouts.length) return <p className="py-6 text-center text-sm text-muted">No workouts yet — your sessions will show up here.</p>;
  return (
    <ul className="divide-y divide-line">
      {workouts.slice(0, limit).map((workout) => {
        const totals = workoutTotals(workout);
        return (
          <li key={workout.id}>
            <Link className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-surface-2" to={`/history/${workout.id}`}>
              <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 leading-none">
                <span className="text-[10px] font-semibold uppercase text-muted">{formatDate(workout.date, { month: 'short' })}</span>
                <span className="text-sm font-bold">{formatDate(workout.date, { day: 'numeric' })}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{workout.name}</span>
                <span className="block truncate text-xs text-muted">
                  {formatMinutes(workout.duration)} · {pluralize(totals.sets, 'set')}{totals.volume > 0 ? ` · ${formatVolume(totals.volume, units)}` : ''}
                </span>
              </span>
              <Icon className="h-4 w-4 text-muted" name="chevron-right" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Dashboard() {
  const { user, workouts, workoutsLoading, workoutsError, reloadWorkouts, fitnessProfile, workoutPlan, startWorkout, navigate, session, units, coreLoading, routines, challenge } = useApp();
  const [today] = useState(() => new Date());
  const profile = normalizeFitnessProfile(fitnessProfile);
  const planReady = planMatchesProfile(workoutPlan, profile);
  const next = planReady ? getNextPlannedSession(workoutPlan.sessions, workouts, today) : null;
  const nextIsToday = next?.date === localDateKey(today);

  const week = dailySeries(workouts, 7, today);
  const weekMinutes = week.reduce((total, day) => total + day.minutes, 0);
  const weekWorkouts = week.reduce((total, day) => total + day.workouts, 0);
  const lastWeek = dailySeries(workouts, 7, new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7));
  const lastWeekMinutes = lastWeek.reduce((total, day) => total + day.minutes, 0);
  const target = Number(profile?.days?.match(/\d/)?.[0]) || 3;
  const streaks = computeStreaks(workouts, today);
  const totals = summarize(workouts);
  const todayKey = localDateKey(today);
  const todays = workouts.filter((workout) => workoutDateKey(workout.date) === todayKey);
  const todayTotals = summarize(todays);
  const trend = lastWeekMinutes
    ? Math.round(((weekMinutes - lastWeekMinutes) / lastWeekMinutes) * 100)
    : null;

  // Routines scheduled on weekdays (from My Plan / the routine editor), in week order.
  const scheduledRoutines = dayLetters.flatMap((day, index) => routines
    .filter((routine) => routine.days?.some((scheduled) => scheduled.startsWith(day)))
    .map((routine) => ({ routine, day, done: week[index]?.workouts > 0 })));

  const quickStart = () => {
    if (session) return navigate('/workout');
    if (next) return startWorkout(next.session.name, getSessionExercises(next.session), { type: 'plan', sessionId: next.session.id });
    return startWorkout('Full-body starter', starterWorkout, { type: 'quick' });
  };

  return (
    <div className="space-y-6">
      <AnnouncementBanner />
      <section className="relative overflow-hidden rounded-3xl bg-[#0f2a24] p-6 text-white shadow-card sm:p-8">
        <div aria-hidden="true" className="absolute -right-16 -top-20 h-72 w-72 rounded-full bg-[#c4ee4a]/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl">
            <div className="mb-3 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
                <Icon className="h-3.5 w-3.5 text-[#c4ee4a]" name="flame" />{pluralize(streaks.current, 'day')} streak
              </span>
              {profile && <span className="inline-flex rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">{profile.goal} · {profile.experience}</span>}
            </div>
            <div className="flex items-center gap-3">
              {user.avatarDataUrl && <Avatar className="h-12 w-12 ring-2 ring-white/30" name={user.name} src={user.avatarDataUrl} />}
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{greeting(today)}, {user.name.split(' ')[0]}.</h1>
            </div>
            <p className="mt-2 text-sm text-white/70 sm:text-base">
              {session
                ? `“${session.name}” is in progress — pick up where you left off.`
                : next
                  ? `${nextIsToday ? 'Today' : `Next up on ${next.session.day}`}: ${next.session.name}. ${pluralize(next.session.exercises.length, 'exercise')} plus warm-up and cool-down.`
                  : planReady
                    ? weekWorkouts >= target
                      ? 'You’ve hit this week’s planned sessions. Nice work — rest up or log a bonus workout.'
                      : 'No more planned sessions this week. Your plan restarts on Monday — or log a bonus workout now.'
                    : profile ? 'Generate your weekly plan to get daily sessions.' : 'Set a training goal to get a personalized weekly plan.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn h-12 bg-[#c4ee4a] px-5 text-[#0f2a24] hover:brightness-105" onClick={quickStart} type="button">
              <Icon name="play" />{session ? 'Resume workout' : next ? (nextIsToday ? 'Start today’s workout' : 'Start next workout') : 'Quick start'}
            </button>
            {!planReady && (
              <button className="btn h-12 border border-white/20 px-5 text-white hover:bg-white/10" onClick={() => navigate(profile ? '/plan' : '/goals')} type="button">
                {profile ? 'Open plan' : 'Set a training goal'}
              </button>
            )}
          </div>
        </div>
      </section>

      <ErrorAlert message={workoutsError} onRetry={reloadWorkouts} />

      {workoutsLoading || coreLoading ? <LoadingBlock label="Loading your dashboard" rows={3} /> : (
        <>
          <section aria-label="Totals" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard hint={todays.length ? `${formatMinutes(todayTotals.minutes)} · ${pluralize(todayTotals.sets, 'set')} today` : 'Nothing logged today yet'} icon="calendar" label="Today" tone="accent" unit={todays.length === 1 ? 'workout' : 'workouts'} value={todays.length} />
            <StatCard hint={`Longest: ${pluralize(streaks.longest, 'day')}`} icon="flame" label="Streak" tone="warning" unit={streaks.current === 1 ? 'day' : 'days'} value={streaks.current} />
            <StatCard hint={`${formatMinutes(totals.minutes)} in total`} icon="dumbbell" label="All workouts" value={totals.workouts} />
            <StatCard hint={totals.volume ? `${formatVolume(totals.volume, units)} lifted` : 'Log weights to track volume'} icon="layers" label="Sets done" tone="info" value={totals.sets.toLocaleString()} />
          </section>

          <section className={challenge ? 'grid gap-4 lg:grid-cols-[1.6fr_1fr]' : ''}>
            <UpNextCard compact />
            <GoalChallengeCard compact />
          </section>

          <section className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            <article className="card card-pad">
              <SectionTitle
                action={trend !== null && (
                  <span className={`chip ${trend >= 0 ? 'bg-success/12 text-success' : 'bg-danger/10 text-danger'}`}>
                    {trend >= 0 ? '+' : ''}{trend}% vs last week
                  </span>
                )}
                eyebrow="This week"
                title="Weekly activity"
              />
              <BarChart
                ariaLabel="Active minutes per day this week"
                data={week.map((day, index) => ({
                  label: dayLetters[index],
                  title: formatDate(day.date, { weekday: 'long', month: 'short', day: 'numeric' }),
                  value: day.minutes,
                  highlight: day.key === todayKey,
                }))}
                emptyLabel="No workouts logged this week yet"
                formatValue={(value) => `${value} min`}
              />
              <p className="mt-2 text-sm text-muted">{formatMinutes(weekMinutes)} active · {pluralize(weekWorkouts, 'workout')} this week</p>
            </article>

            <article className="card card-pad">
              <SectionTitle eyebrow="Goals" title="Weekly goal check-in" />
              <div className="flex items-center gap-5">
                <Ring label={`${weekWorkouts} of ${target} workouts`} max={target} size={112} value={weekWorkouts}>
                  <span className="text-2xl font-bold tabular-nums">{Math.min(100, Math.round((weekWorkouts / target) * 100))}%</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">sessions</span>
                </Ring>
                <div className="min-w-0 flex-1 space-y-4">
                  <div>
                    <div className="mb-1.5 flex justify-between text-xs"><span className="font-semibold">Workouts</span><span className="tabular-nums text-muted">{weekWorkouts} / {target}</span></div>
                    <ProgressBar label="Weekly workouts" max={target} value={weekWorkouts} />
                  </div>
                  <div>
                    <div className="mb-1.5 flex justify-between text-xs"><span className="font-semibold">Active minutes</span><span className="tabular-nums text-muted">{weekMinutes} / {user.weeklyMinutesGoal}</span></div>
                    <ProgressBar label="Weekly active minutes" max={user.weeklyMinutesGoal} value={weekMinutes} />
                  </div>
                </div>
              </div>
              <p className="mt-4 text-xs text-muted">
                {profile ? `Target from your plan: ${profile.days}.` : 'Set a fitness goal to choose your training days.'} Minutes goal can be changed in <Link className="font-semibold text-brand hover:underline" to="/profile">settings</Link>.
              </p>
            </article>
          </section>

          <section className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            <article className="card card-pad">
              <SectionTitle action={<Link className="btn-ghost btn-sm" to="/history">View all <Icon name="arrow" /></Link>} eyebrow="Recent" title="Workout history" />
              <RecentWorkouts workouts={workouts} />
            </article>
            <article className="card card-pad">
              <SectionTitle eyebrow="Plan" title={planReady ? 'This week’s sessions' : 'Your plan'} />
              {planReady ? (
                <ul className="space-y-2">
                  {workoutPlan.sessions.map((planned) => {
                    const dayIndex = dayLetters.indexOf(planned.day.slice(0, 3));
                    const done = week[dayIndex]?.workouts > 0;
                    return (
                      <li className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5" key={planned.id}>
                        <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold ${next?.session.id === planned.id ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-muted'}`}>{planned.day.slice(0, 2)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{planned.focus}</span>
                          <span className="block text-xs text-muted">{pluralize(planned.exercises.length, 'exercise')}</span>
                        </span>
                        {next?.session.id === planned.id
                          ? <span className="chip-accent">Up next</span>
                          : done && <Icon className="h-4 w-4 text-muted" name="check" />}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="space-y-3 text-sm text-muted">
                  <p>{profile ? 'Your plan isn’t generated for your current settings yet.' : 'Pick a goal, how often you can train, and your experience level.'}</p>
                  <button className="btn-primary w-full" onClick={() => navigate(profile ? '/plan' : '/goals')} type="button">{profile ? 'Generate plan' : 'Set a training goal'}<Icon name="arrow" /></button>
                </div>
              )}
              {scheduledRoutines.length > 0 && (
                <div className="mt-4 border-t border-line pt-4">
                  <p className="eyebrow mb-2">Your routines this week</p>
                  <ul className="space-y-2">
                    {scheduledRoutines.map(({ routine, day, done }) => (
                      <li className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5" key={`${routine.id}-${day}`}>
                        <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold ${day === dayLetters[(today.getDay() + 6) % 7] ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-muted'}`}>{day.slice(0, 2)}</span>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{routine.name}</span>
                        {done
                          ? <Icon className="h-4 w-4 text-muted" name="check" />
                          : <button aria-label={`Start ${routine.name}`} className="btn-icon h-8 w-8" onClick={() => startWorkout(routine.name, routineToWorkoutExercises(routine), { type: 'routine', routineId: routine.id })} type="button"><Icon name="play" /></button>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          </section>
        </>
      )}
    </div>
  );
}

export default Dashboard;
