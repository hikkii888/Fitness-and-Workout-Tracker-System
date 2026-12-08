import { useState } from 'react';
import { sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { ErrorAlert, Field, SectionTitle, Spinner } from '../components/ui';
import { downloadFile } from '../lib/exportCsv';
import { localDateKey } from '../lib/format';
import { buildIcs } from '../lib/ics';
import { isGeneratedPlanShown } from '../lib/preferences';
import { normalizeFitnessProfile, planMatchesProfile } from '../workoutPlan';
import Icon from '../components/Icon';

const REMINDER_OPTIONS = [0, 5, 10, 15, 30, 60];

/** Pick when you work out, and download a calendar file whose alarms remind you. */
export function WorkoutTimeCard() {
  const { user, setUser, routines, reloadRoutines, workoutPlan, fitnessProfile, notify } = useApp();
  const [time, setTime] = useState(user.workoutTime || '');
  const [reminder, setReminder] = useState(user.reminderMinutes ?? 15);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const scheduled = routines.filter((routine) => routine.days?.length);
  const profile = normalizeFitnessProfile(fitnessProfile);
  const planSessions = planMatchesProfile(workoutPlan, profile) && isGeneratedPlanShown() ? workoutPlan.sessions : [];

  const saveDefaults = async (event) => {
    event.preventDefault();
    setSaving('defaults');
    setError('');
    try {
      const { user: saved } = await sendJson('/auth/profile', 'PATCH', { workoutTime: time || null, reminderMinutes: Number(reminder) });
      setUser(saved);
      notify(time ? 'Workout time saved.' : 'Workout time cleared.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving('');
    }
  };

  const saveRoutineTime = async (routine, value) => {
    setSaving(`routine-${routine.id}`);
    setError('');
    try {
      await sendJson(`/routines/${routine.id}`, 'PUT', { name: routine.name, notes: routine.notes, exercises: routine.exercises, days: routine.days, time: value || null });
      await reloadRoutines();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving('');
    }
  };

  const events = [
    ...scheduled.map((routine) => ({
      uid: `routine-${routine.id}`,
      title: routine.name,
      description: `Routine: ${routine.exercises.map((exercise) => exercise.name).join(', ')}`,
      weekdays: routine.days,
      time: routine.time || user.workoutTime,
      durationMinutes: Math.max(20, routine.exercises.reduce((total, exercise) => total + exercise.sets * 3, 0)),
      alarmMinutes: user.reminderMinutes ?? 15,
    })),
    ...planSessions.map((session) => ({
      uid: `plan-${session.id}`,
      title: session.name,
      description: `Generated plan: ${session.exercises.map((exercise) => exercise.name).join(', ')}`,
      weekdays: [session.day],
      time: user.workoutTime,
      durationMinutes: Math.max(20, session.exercises.length * 8 + 10),
      alarmMinutes: user.reminderMinutes ?? 15,
    })),
  ].filter((event) => event.time);
  const missingTime = scheduled.some((routine) => !routine.time && !user.workoutTime) || (planSessions.length > 0 && !user.workoutTime);

  const downloadCalendar = () => {
    downloadFile(`form-workouts-${localDateKey()}.ics`, buildIcs(events), 'text/calendar;charset=utf-8');
    notify('Calendar file downloaded — open it to add your workouts and alarms.');
  };

  return (
    <section className="card card-pad">
      <SectionTitle eyebrow="Reminders" title="Workout time & calendar" />
      <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={saveDefaults}>
        <Field label="Usual workout time"><input className="input" onChange={(event) => setTime(event.target.value)} type="time" value={time} /></Field>
        <Field label="Remind me">
          <select className="input" onChange={(event) => setReminder(Number(event.target.value))} value={reminder}>
            {REMINDER_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{minutes ? `${minutes} min before` : 'At start time'}</option>)}
          </select>
        </Field>
        <button className="btn-primary" disabled={saving === 'defaults'} type="submit">{saving === 'defaults' && <Spinner />}Save</button>
      </form>

      {scheduled.length > 0 && (
        <div className="mt-5">
          <p className="field-label">Routine times (optional — otherwise your usual time is used)</p>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {scheduled.map((routine) => (
              <li className="flex flex-wrap items-center gap-3 px-3 py-2" key={routine.id}>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-semibold">{routine.name}</span>
                  <span className="block text-xs text-muted">{routine.days.map((day) => day.slice(0, 3)).join(' · ')}</span>
                </span>
                <input
                  aria-label={`Time for ${routine.name}`}
                  className="input h-9 min-h-0 w-32"
                  defaultValue={routine.time || ''}
                  key={`${routine.id}-${routine.time}`}
                  onBlur={(event) => { if ((event.target.value || null) !== (routine.time || null)) saveRoutineTime(routine, event.target.value); }}
                  type="time"
                />
                {saving === `routine-${routine.id}` && <Spinner />}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ErrorAlert className="mt-4" message={error} />

      <div className="mt-5 rounded-xl bg-surface-2 p-4">
        <p className="text-sm font-semibold">Get a real alarm on your phone</p>
        <p className="mt-1 text-xs text-muted">
          Download your weekly workouts as a calendar file and open it on your phone or computer (Google Calendar, Apple Calendar, Outlook).
          Your calendar will remind you {user.reminderMinutes ? `${user.reminderMinutes} minutes before` : 'at the start of'} each workout — even when this app is closed.
        </p>
        <button className="btn-secondary btn-sm mt-3" disabled={!events.length} onClick={downloadCalendar} type="button"><Icon name="calendar" />Add to my calendar ({events.length})</button>
        {!events.length && (
          <p className="mt-2 text-xs text-muted">{scheduled.length || planSessions.length ? 'Set a workout time first.' : 'Schedule a routine on some days in My Plan first.'}</p>
        )}
        {events.length > 0 && missingTime && <p className="mt-2 text-xs text-warning">Some workouts have no time yet and are left out.</p>}
      </div>
    </section>
  );
}

export default WorkoutTimeCard;
