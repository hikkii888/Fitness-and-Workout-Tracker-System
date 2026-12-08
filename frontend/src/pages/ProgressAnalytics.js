import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../services/api';
import { useApp } from '../contexts/AppContext';
import Icon from '../components/Icon';
import { BarChart, Heatmap, LineChart } from '../components/charts';
import { EmptyState, ErrorAlert, LoadingBlock, PageHeader, ProgressBar, SectionTitle, Segmented, StatCard } from '../components/ui';
import { formatDate, formatMinutes, formatVolume, formatWeight, kgToUnit, pluralize, roundWeight } from '../lib/format';
import {
  computeStreaks, consistencyGrid, exerciseHistory, monthlySeries, personalRecords, summarize, trainedExercises, weeklySeries,
} from '../lib/stats';
import { normalizeFitnessProfile } from '../workoutPlan';
import { MuscleBalanceCard } from './MuscleTraining';
import { MEASUREMENTS, formatMeasurement, lengthUnit, toDisplay } from '../lib/measurements';

const METRICS = [
  { value: 'workouts', label: 'Workouts' },
  { value: 'minutes', label: 'Minutes' },
  { value: 'sets', label: 'Sets' },
  { value: 'volume', label: 'Volume' },
];

function ExerciseProgress({ workouts, units }) {
  const exercises = useMemo(() => trainedExercises(workouts), [workouts]);
  const [name, setName] = useState('');
  const [metric, setMetric] = useState('maxWeight');
  const selected = name || exercises[0]?.name || '';
  const history = useMemo(() => exerciseHistory(workouts, selected), [workouts, selected]);
  const hasWeight = history.some((row) => row.maxWeight > 0);
  const hasTime = history.some((row) => row.maxDuration > 0);
  const options = [
    ...(hasWeight ? [{ value: 'maxWeight', label: 'Top weight' }, { value: 'bestOneRepMax', label: 'Est. 1RM' }, { value: 'volume', label: 'Volume' }] : []),
    { value: 'reps', label: 'Reps' },
    ...(hasTime ? [{ value: 'maxDuration', label: 'Time' }] : []),
  ];
  const activeMetric = options.some((option) => option.value === metric) ? metric : options[0].value;
  const isWeight = ['maxWeight', 'bestOneRepMax', 'volume'].includes(activeMetric);

  if (!exercises.length) {
    return <EmptyState description="Complete sets in a workout to see how each exercise improves over time." icon="trend" title="No exercise history yet" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select aria-label="Choose exercise" className="input sm:max-w-xs" onChange={(event) => setName(event.target.value)} value={selected}>
          {exercises.map((item) => <option key={item.name} value={item.name}>{item.name} ({item.count})</option>)}
        </select>
        <Segmented label="Exercise metric" onChange={setMetric} options={options} value={activeMetric} />
      </div>
      <LineChart
        ariaLabel={`${selected} progression`}
        emptyLabel="No completed sets for this exercise"
        formatValue={(value) => (isWeight ? `${roundWeight(value).toLocaleString()} ${units}` : activeMetric === 'maxDuration' ? `${value}s` : `${value} reps`)}
        minZero={activeMetric === 'reps' || activeMetric === 'volume'}
        points={history.map((row) => ({
          label: formatDate(row.date, { month: 'short', day: 'numeric' }),
          title: `${formatDate(row.date)} · ${row.workoutName}`,
          value: isWeight ? kgToUnit(row[activeMetric], units) : row[activeMetric],
        }))}
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
              <th className="py-2 font-semibold">Date</th><th className="py-2 font-semibold">Sets</th><th className="py-2 font-semibold">Best set</th><th className="py-2 font-semibold">Est. 1RM</th><th className="py-2 text-right font-semibold">Volume</th>
            </tr>
          </thead>
          <tbody>
            {[...history].reverse().slice(0, 8).map((row) => (
              <tr className="border-b border-line/60" key={`${row.workoutId}-${row.date}`}>
                <td className="py-2.5"><Link className="font-medium hover:text-brand" to={`/history/${row.workoutId}`}>{formatDate(row.date)}</Link></td>
                <td className="py-2.5 tabular-nums">{row.sets}</td>
                <td className="py-2.5 tabular-nums">{row.topSet.weight ? `${formatWeight(row.topSet.weight, units)} × ${row.topSet.reps}` : row.maxDuration ? `${row.maxDuration}s` : `${row.topSet.reps} reps`}</td>
                <td className="py-2.5 tabular-nums">{row.bestOneRepMax ? formatWeight(row.bestOneRepMax, units) : '—'}</td>
                <td className="py-2.5 text-right tabular-nums">{row.volume ? formatVolume(row.volume, units) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MeasurementsCard() {
  const { bodyMeasurements, units } = useApp();
  const available = MEASUREMENTS.filter(({ key }) => bodyMeasurements.some((entry) => entry[key] !== null));
  const [metric, setMetric] = useState('waistCm');
  const active = available.some(({ key }) => key === metric) ? metric : available[0]?.key;
  const points = bodyMeasurements.filter((entry) => entry[active] !== null && entry[active] !== undefined);
  const first = points[0];
  const last = points.at(-1);
  const unit = active === 'bodyFatPct' ? '%' : lengthUnit(units);
  const change = first && last && points.length > 1 ? toDisplay(active, last[active], units) - toDisplay(active, first[active], units) : null;

  return (
    <section className="card card-pad">
      <SectionTitle action={<Link className="btn-ghost btn-sm" to="/profile">Add measurements <Icon name="arrow" /></Link>} eyebrow="Body" title="Measurements" />
      {available.length ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <Segmented label="Measurement" onChange={setMetric} options={available.map(({ key, label }) => ({ value: key, label }))} value={active} />
            <p className="text-sm text-muted">
              <strong className="text-lg font-bold text-ink">{formatMeasurement(active, last[active], units)}</strong>
              {change !== null && <span className="ml-2">{change > 0 ? '+' : ''}{Math.round(change * 10) / 10} {unit} since {formatDate(first.date, { month: 'short', day: 'numeric' })}</span>}
            </p>
          </div>
          <LineChart
            ariaLabel={`${MEASUREMENTS.find(({ key }) => key === active)?.label} over time`}
            formatValue={(value) => `${Math.round(value * 10) / 10} ${unit}`}
            points={points.map((entry) => ({ label: formatDate(entry.date, { month: 'short', day: 'numeric' }), title: formatDate(entry.date), value: toDisplay(active, entry[active], units) }))}
          />
        </>
      ) : <EmptyState className="py-8" description="Log your waist, chest, arms, and more in Profile to see how they change." icon="scale" title="No measurements yet" />}
    </section>
  );
}

function ProgressScreen() {
  const { workouts, workoutsLoading, workoutsError, reloadWorkouts, units, bodyWeights, fitnessProfile, user } = useApp();
  const [today] = useState(() => new Date());
  const [period, setPeriod] = useState('weeks');
  const [metric, setMetric] = useState('workouts');
  const [balance, setBalance] = useState({ items: [], error: '' });

  useEffect(() => {
    let active = true;
    apiRequest('/progress/balance')
      .then((items) => { if (active) setBalance({ items, error: '' }); })
      .catch((error) => { if (active) setBalance({ items: [], error: error.message }); });
    return () => { active = false; };
  }, [workouts]);

  const series = period === 'weeks' ? weeklySeries(workouts, 12, today) : monthlySeries(workouts, 6, today);
  const periodWorkouts = workouts.filter((workout) => new Date(workout.date) >= series[0].date);
  const periodTotals = summarize(periodWorkouts);
  const allTotals = summarize(workouts);
  const streaks = computeStreaks(workouts, today);
  const records = useMemo(() => personalRecords(workouts).sort((a, b) => b.sessions - a.sessions).slice(0, 10), [workouts]);
  const profile = normalizeFitnessProfile(fitnessProfile);
  const weeklyTarget = Number(profile?.days?.match(/\d/)?.[0]) || 3;
  const weeks = weeklySeries(workouts, 8, today);
  const completedWeeks = weeks.slice(0, -1).filter((week) => week.workouts >= weeklyTarget).length;
  const goalRate = Math.round((completedWeeks / 7) * 100);
  const minutesWeeks = weeks.slice(0, -1).filter((week) => week.minutes >= user.weeklyMinutesGoal).length;
  const balanceTotal = balance.items.reduce((total, item) => total + item.volume, 0);
  const latestWeight = bodyWeights.at(-1);
  const firstWeight = bodyWeights[0];

  const metricFormat = (value) => (metric === 'volume' ? formatVolume(value, units) : metric === 'minutes' ? `${value} min` : pluralize(value, metric.slice(0, -1)));

  if (workoutsLoading) return <LoadingBlock label="Loading progress" rows={4} />;

  return (
    <div className="space-y-6">
      <PageHeader
        actions={<Segmented label="Time range" onChange={setPeriod} options={[{ value: 'weeks', label: '12 weeks' }, { value: 'months', label: '6 months' }]} value={period} />}
        description="Everything here is calculated from the workouts you’ve logged."
        eyebrow="Progress"
        title="Your progress"
      />
      <ErrorAlert message={workoutsError} onRetry={reloadWorkouts} />

      {!workouts.length ? (
        <EmptyState action={<Link className="btn-primary" to="/workout"><Icon name="play" />Start a workout</Link>} description="Log your first workout and your charts, records, and streaks will appear here." icon="trend" title="No progress to show yet" />
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard hint={`${(periodTotals.workouts / (period === 'weeks' ? 12 : 26)).toFixed(1)} per week`} icon="calendar" label="Workouts" value={periodTotals.workouts} />
            <StatCard hint={periodTotals.workouts ? `Avg ${Math.round(periodTotals.minutes / periodTotals.workouts)} min / workout` : 'No workouts in range'} icon="clock" label="Time trained" tone="info" value={formatMinutes(periodTotals.minutes)} />
            <StatCard hint={`${periodTotals.reps.toLocaleString()} reps`} icon="layers" label="Sets completed" tone="accent" value={periodTotals.sets.toLocaleString()} />
            <StatCard hint={`All time: ${formatVolume(allTotals.volume, units)}`} icon="dumbbell" label="Volume lifted" tone="warning" value={formatVolume(periodTotals.volume, units)} />
          </section>

          <section className="card card-pad">
            <SectionTitle action={<Segmented label="Metric" onChange={setMetric} options={METRICS} value={metric} />} eyebrow={period === 'weeks' ? 'Per week' : 'Per month'} title="Training frequency" />
            <BarChart
              ariaLabel={`${metric} per ${period === 'weeks' ? 'week' : 'month'}`}
              data={series.map((bucket, index) => ({
                label: period === 'weeks' ? formatDate(bucket.date, { month: 'numeric', day: 'numeric' }) : formatDate(bucket.date, { month: 'short' }),
                title: period === 'weeks' ? `Week of ${formatDate(bucket.date, { month: 'short', day: 'numeric' })}` : formatDate(bucket.date, { month: 'long', year: 'numeric' }),
                value: metric === 'volume' ? Math.round(kgToUnit(bucket.volume, units)) : bucket[metric],
                highlight: index === series.length - 1,
              }))}
              formatValue={(value) => (metric === 'volume' ? `${value.toLocaleString()} ${units}` : metricFormat(value))}
            />
          </section>

          <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <article className="card card-pad">
              <SectionTitle eyebrow="Last 16 weeks" title="Consistency" />
              <Heatmap weeks={consistencyGrid(workouts, 16, today)} />
            </article>
            <article className="card card-pad space-y-5">
              <SectionTitle eyebrow="Goals" title="Goal completion" />
              <div>
                <div className="mb-1.5 flex justify-between text-sm"><span>Weeks hitting {pluralize(weeklyTarget, 'workout')}</span><strong className="tabular-nums">{goalRate}%</strong></div>
                <ProgressBar label="Workout goal completion" value={goalRate} />
                <p className="mt-1 text-xs text-muted">{completedWeeks} of the last 7 full weeks</p>
              </div>
              <div>
                <div className="mb-1.5 flex justify-between text-sm"><span>Weeks hitting {user.weeklyMinutesGoal} min</span><strong className="tabular-nums">{Math.round((minutesWeeks / 7) * 100)}%</strong></div>
                <ProgressBar label="Minutes goal completion" max={7} value={minutesWeeks} />
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-surface-2 p-3"><p className="text-xl font-bold tabular-nums">{streaks.current}</p><p className="text-[11px] text-muted">Day streak</p></div>
                <div className="rounded-xl bg-surface-2 p-3"><p className="text-xl font-bold tabular-nums">{streaks.longest}</p><p className="text-[11px] text-muted">Best streak</p></div>
                <div className="rounded-xl bg-surface-2 p-3"><p className="text-xl font-bold tabular-nums">{streaks.weekly}</p><p className="text-[11px] text-muted">Week streak</p></div>
              </div>
            </article>
          </section>

          <MuscleBalanceCard />

          <section className="card card-pad">
            <SectionTitle eyebrow="Per exercise" title="Exercise progression" />
            <ExerciseProgress units={units} workouts={workouts} />
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <article className="card card-pad">
              <SectionTitle eyebrow="Records" title="Personal records" />
              {records.length ? (
                <ul className="divide-y divide-line">
                  {records.map((record) => (
                    <li className="flex items-center gap-3 py-2.5" key={record.key}>
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent/25 text-accent-fg dark:text-accent"><Icon className="h-4 w-4" name="trophy" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{record.name}</span>
                        <span className="block text-xs text-muted">{pluralize(record.sessions, 'session')}{record.bestOneRepMax ? ` · est. 1RM ${formatWeight(record.bestOneRepMax.value, units)}` : ''}</span>
                      </span>
                      <span className="text-right text-sm font-semibold tabular-nums">
                        {record.maxWeight ? `${formatWeight(record.maxWeight.value, units)} × ${record.maxWeight.reps}` : record.longestHold ? `${record.longestHold.value}s` : `${record.maxReps?.value ?? 0} reps`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">Records appear after you complete sets.</p>}
            </article>

            <article className="card card-pad">
              <SectionTitle action={<Link className="btn-ghost btn-sm" to="/profile">Log weight <Icon name="arrow" /></Link>} eyebrow="Body" title="Body weight" />
              {bodyWeights.length ? (
                <>
                  <p className="mb-3 text-sm text-muted">
                    <strong className="text-2xl font-bold text-ink">{formatWeight(latestWeight.weightKg, units)}</strong>
                    {bodyWeights.length > 1 && <span className="ml-2">{latestWeight.weightKg - firstWeight.weightKg >= 0 ? '+' : ''}{roundWeight(kgToUnit(latestWeight.weightKg - firstWeight.weightKg, units))} {units} since {formatDate(firstWeight.date, { month: 'short', day: 'numeric' })}</span>}
                  </p>
                  <LineChart
                    ariaLabel="Body weight over time"
                    formatValue={(value) => `${roundWeight(value)} ${units}`}
                    points={bodyWeights.map((entry) => ({ label: formatDate(entry.date, { month: 'short', day: 'numeric' }), title: formatDate(entry.date), value: kgToUnit(entry.weightKg, units) }))}
                  />
                </>
              ) : <EmptyState className="py-8" description="Track your weight in Profile to see the trend here." icon="scale" title="No weigh-ins yet" />}
            </article>
          </section>

          <MeasurementsCard />

          <section className="card card-pad">
            <SectionTitle eyebrow="Balance" title="Training balance by category" />
            <ErrorAlert message={balance.error} />
            {balance.items.length && balanceTotal ? (
              <ul className="space-y-3">
                {balance.items.filter((item) => item.volume > 0).map((item) => (
                  <li key={item.category}>
                    <div className="mb-1 flex justify-between text-sm"><span className="capitalize">{item.category.replaceAll('_', ' ')}</span><span className="tabular-nums text-muted">{Math.round((item.volume / balanceTotal) * 100)}% · {item.volume.toLocaleString()} reps</span></div>
                    <ProgressBar label={item.category} max={balanceTotal} value={item.volume} />
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">Category split appears once you complete sets with reps.</p>}
          </section>
        </>
      )}
    </div>
  );
}

export default ProgressScreen;
