import { useMemo, useState } from 'react';
import { apiRequest, sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { Ring } from '../components/charts';
import { ConfirmDialog, ErrorAlert, Field, SectionTitle, Spinner } from '../components/ui';
import { challengeProgress } from '../lib/challenge';
import { cx } from '../lib/cx';
import { formatDate, localDateKey, pluralize } from '../lib/format';
import { normalizeFitnessProfile } from '../workoutPlan';
import Icon from '../components/Icon';

const LENGTH_OPTIONS = [14, 21, 30, 60, 90];

function GoalForm({ initial, onCancel }) {
  const { fitnessProfile, setChallenge, notify } = useApp();
  const profile = normalizeFitnessProfile(fitnessProfile);
  const perWeek = Number(profile?.days?.match(/\d/)?.[0]) || 3;
  const [lengthDays, setLengthDays] = useState(initial?.lengthDays || 30);
  const [target, setTarget] = useState(String(initial?.targetWorkouts || Math.round((perWeek * 30) / 7)));
  const [startDate, setStartDate] = useState(localDateKey());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    const targetWorkouts = Number(target);
    if (!Number.isInteger(targetWorkouts) || targetWorkouts < 1 || targetWorkouts > 200) return setError('Choose a whole number of workouts between 1 and 200.');
    if (targetWorkouts > lengthDays * 2) return setError('That is more than two workouts a day — try a smaller target.');
    setSaving(true);
    setError('');
    try {
      setChallenge(await sendJson('/challenge', 'PUT', { targetWorkouts, lengthDays, startDate }));
      notify(`Challenge started: ${pluralize(targetWorkouts, 'workout')} in ${lengthDays} days.`);
      onCancel?.();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field hint={`About ${Math.round((Number(target) || 0) / (lengthDays / 7) * 10) / 10} per week`} label="Workouts to complete">
          <input className="input" inputMode="numeric" max={200} min={1} onChange={(event) => setTarget(event.target.value)} type="number" value={target} />
        </Field>
        <Field label="In this many days">
          <select className="input" onChange={(event) => setLengthDays(Number(event.target.value))} value={lengthDays}>
            {LENGTH_OPTIONS.map((days) => <option key={days} value={days}>{days} days</option>)}
          </select>
        </Field>
        <Field label="Starting">
          <input className="input" onChange={(event) => setStartDate(event.target.value)} type="date" value={startDate} />
        </Field>
      </div>
      <p className="text-xs text-muted">Suggested from your plan ({perWeek} days a week). Every workout you log in this window counts.</p>
      <ErrorAlert message={error} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={saving} type="submit">{saving ? <Spinner /> : <Icon name="target" />}{initial ? 'Start new challenge' : 'Start challenge'}</button>
        {onCancel && <button className="btn-ghost" onClick={onCancel} type="button">Cancel</button>}
      </div>
    </form>
  );
}

/** 30-day (or custom) workout goal with a progress ring, pace, and a day-by-day calendar. */
export function GoalChallengeCard({ compact = false }) {
  const { challenge, setChallenge, workouts, notify } = useApp();
  const [today] = useState(() => new Date());
  const [editing, setEditing] = useState(false);
  const [ending, setEnding] = useState(false);
  const progress = useMemo(() => challengeProgress(challenge, workouts, today), [challenge, workouts, today]);

  if (!challenge || editing) {
    if (compact) return null;
    return (
      <section className="card card-pad">
        <SectionTitle eyebrow="Challenge" title={challenge ? 'Start a new challenge' : 'Set a 30-day challenge'} />
        {!challenge && <p className="-mt-2 mb-4 text-sm text-muted">Commit to a number of workouts and watch your progress fill up. Great for building a habit.</p>}
        <GoalForm initial={challenge} onCancel={challenge ? () => setEditing(false) : undefined} />
      </section>
    );
  }

  const statusText = {
    complete: `Challenge complete — ${progress.done} workouts! 🎉`,
    expired: `Challenge ended: ${progress.done} of ${progress.target} workouts.`,
    upcoming: `Starts ${formatDate(progress.start, { month: 'short', day: 'numeric' })}.`,
    active: progress.onTrack
      ? `On track — ${pluralize(progress.remaining, 'workout')} to go.`
      : `A little behind — about ${progress.neededPerWeek} workouts a week will get you there.`,
  }[progress.status];

  return (
    <section className="card card-pad">
      <SectionTitle
        action={!compact && (
          <div className="flex gap-1">
            <button className="btn-ghost btn-sm" onClick={() => setEditing(true)} type="button"><Icon name="edit" />{progress.status === 'active' ? 'Change' : 'New challenge'}</button>
            {progress.status !== 'expired' && <button aria-label="End challenge" className="btn-icon h-8 w-8 hover:text-danger" onClick={() => setEnding(true)} type="button"><Icon name="x" /></button>}
          </div>
        )}
        eyebrow={`${progress.target} workouts · ${challenge.lengthDays} days`}
        title="Workout challenge"
      />
      <div className="flex flex-wrap items-center gap-5">
        <Ring label={`${progress.done} of ${progress.target} workouts`} max={progress.target} size={compact ? 92 : 112} value={progress.done}>
          <span className="text-2xl font-bold tabular-nums">{progress.done}</span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">of {progress.target}</span>
        </Ring>
        <div className="min-w-0 flex-1 space-y-1 text-sm">
          <p className={cx('font-semibold', progress.status === 'complete' && 'text-success', progress.status === 'active' && !progress.onTrack && 'text-warning')}>{statusText}</p>
          <p className="text-muted">
            {progress.status === 'active' || progress.status === 'upcoming'
              ? `${pluralize(progress.daysLeft, 'day')} left · ends ${formatDate(progress.end, { month: 'short', day: 'numeric' })}`
              : `${formatDate(progress.start, { month: 'short', day: 'numeric' })} – ${formatDate(progress.end, { month: 'short', day: 'numeric' })}`}
          </p>
        </div>
      </div>
      {!compact && (
        <div className="mt-5">
          <div aria-label="Challenge calendar" className="grid grid-cols-10 gap-1.5" role="list">
            {progress.calendar.map((day) => (
              <span
                aria-label={`${formatDate(day.date, { month: 'short', day: 'numeric' })}: ${day.count ? pluralize(day.count, 'workout') : day.future ? 'upcoming' : 'no workout'}`}
                className={cx(
                  'flex aspect-square items-center justify-center rounded-md text-[10px] font-semibold tabular-nums',
                  day.count ? 'bg-brand text-white' : day.future ? 'bg-surface-2/60 text-muted/60' : 'bg-surface-2 text-muted',
                  day.isToday && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
                )}
                key={day.key}
                role="listitem"
                title={formatDate(day.date)}
              >
                {day.date.getDate()}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted">Filled = workout logged · ringed = today</p>
        </div>
      )}
      <ConfirmDialog
        confirmLabel="End challenge"
        description="Your workouts stay in History. You can start a new challenge any time."
        onClose={() => setEnding(false)}
        onConfirm={async () => { await apiRequest('/challenge', { method: 'DELETE' }); setChallenge(null); notify('Challenge ended.'); }}
        open={ending}
        title="End this challenge?"
      />
    </section>
  );
}

export default GoalChallengeCard;
