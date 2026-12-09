import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, exerciseApiRequest, sendJson } from '../services/api';
import { useApp } from '../contexts/AppContext';
import Icon from '../components/Icon';
import { ConfirmDialog, EmptyState, ErrorAlert, Field, Modal, PageHeader, ProgressBar, Spinner } from '../components/ui';
import { cx } from '../lib/cx';
import { formatClock, formatDate, formatMinutes, formatVolume, formatWeight, kgToUnit, pluralize, roundWeight, unitToKg } from '../lib/format';
import { lastPerformance, newRecordsInWorkout, workoutTotals } from '../lib/stats';
import { expectedSeconds, pickFinishMessage, readLastFinishMessage, saveLastFinishMessage, workoutPace } from '../lib/finishMessage';
import {
  addExercise, addSet, adjustRest, elapsedSeconds, moveExercise, pauseSession, removeExercise, removeSet,
  linkWithNext, restAfterSet, restRemainingSeconds, resumeSession, sessionProgress, setWeightWithFill, startRest, supersetInfo, unlinkExercise, toWorkoutPayload, updateExercise, updateSet,
} from '../lib/workoutSession';
import { getSessionExercises, normalizeFitnessProfile, planMatchesProfile } from '../workoutPlan';
import { exerciseImageUrl, tutorialSearchUrl } from '../exerciseMedia';
import { RoutinesSection } from './Routines';

function beep() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const context = new AudioContext();
    [0, 0.22].forEach((offset) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, context.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + offset + 0.18);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(context.currentTime + offset);
      oscillator.stop(context.currentTime + offset + 0.2);
    });
    window.setTimeout(() => context.close(), 800);
  } catch {
    // Audio is optional.
  }
  window.navigator.vibrate?.([120, 80, 120]);
}

/** Numeric input that keeps the user's typing while committing parsed numbers upward. */
function NumberCell({ value, onCommit, step = 1, min = 0, max = 9999, label, placeholder = '–', decimals = false }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : (value === null || value === undefined ? '' : String(value));
  const commit = (raw) => {
    if (raw.trim() === '') return onCommit(null);
    const parsed = Number(raw.replace(',', '.'));
    if (Number.isNaN(parsed)) return undefined;
    const clamped = Math.min(max, Math.max(min, decimals ? parsed : Math.round(parsed)));
    return onCommit(clamped);
  };
  return (
    <div className="flex items-center overflow-hidden rounded-lg border border-line bg-surface focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
      <button aria-label={`Decrease ${label}`} className="hidden h-9 w-7 items-center justify-center text-muted hover:text-ink sm:flex" onClick={() => onCommit(Math.max(min, roundWeight((Number(value) || 0) - step)))} tabIndex={-1} type="button"><Icon className="h-3.5 w-3.5" name="minus" /></button>
      <input
        aria-label={label}
        className="h-9 w-full min-w-0 bg-transparent text-center text-sm font-semibold tabular-nums outline-none"
        inputMode={decimals ? 'decimal' : 'numeric'}
        onBlur={() => { setFocused(false); commit(text); }}
        onChange={(event) => { setText(event.target.value); commit(event.target.value); }}
        onFocus={(event) => { setFocused(true); setText(value === null || value === undefined ? '' : String(value)); event.target.select(); }}
        placeholder={placeholder}
        type="text"
        value={shown}
      />
      <button aria-label={`Increase ${label}`} className="hidden h-9 w-7 items-center justify-center text-muted hover:text-ink sm:flex" onClick={() => onCommit(Math.min(max, roundWeight((Number(value) || 0) + step)))} tabIndex={-1} type="button"><Icon className="h-3.5 w-3.5" name="plus" /></button>
    </div>
  );
}

function ExerciseDemo({ exerciseId }) {
  const [state, setState] = useState({ loading: true, url: '', error: '' });
  useEffect(() => {
    let active = true;
    exerciseApiRequest(`/exercises/${encodeURIComponent(exerciseId.replace(/^exerciseapi:/, ''))}`)
      .then((response) => {
        const url = (response?.data?.videos || []).map((video) => video?.url).find((item) => /^https:\/\//i.test(item || '')) || '';
        if (active) setState({ loading: false, url, error: url ? '' : 'No video demo is available for this exercise.' });
      })
      .catch((error) => { if (active) setState({ loading: false, url: '', error: error.message }); });
    return () => { active = false; };
  }, [exerciseId]);
  if (state.loading) return <p className="flex items-center gap-2 text-xs text-muted"><Spinner className="h-3.5 w-3.5" />Loading demo…</p>;
  if (!state.url) return <p className="text-xs text-muted">{state.error}</p>;
  return <video className="aspect-video w-full rounded-xl bg-black" controls playsInline preload="metadata" src={state.url}>Your browser does not support embedded videos.</video>;
}

const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const RPE_HELP = 'Effort (RPE): 10 = no reps left, 9 = one rep left, 8 = two left, 7 = three left, 6 = easy.';

function ExerciseCard({ exercise, index, count, units, previous, superset, nextName, onChange, onToggleSet, onRemove }) {
  const [showInfo, setShowInfo] = useState(false);
  const [showNote, setShowNote] = useState(Boolean(exercise.notes));
  const [showMenu, setShowMenu] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const done = exercise.sets.filter((set) => set.completed).length;
  const isTime = exercise.mode === 'time';
  const weightStep = units === 'lb' ? 5 : 2.5;
  const allDone = exercise.sets.length > 0 && done === exercise.sets.length;
  const isApi = exercise.exerciseId?.startsWith('exerciseapi:');
  const trackRpe = Boolean(exercise.trackRpe);
  const columns = trackRpe
    ? 'grid-cols-[24px_1fr_1fr_58px_40px_24px] sm:grid-cols-[36px_1fr_1fr_72px_44px_32px]'
    : 'grid-cols-[28px_1fr_1fr_40px_28px] sm:grid-cols-[36px_1fr_1fr_44px_32px]';
  const menuItem = 'flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-surface-2 disabled:opacity-40';

  return (
    <article className={cx('card overflow-visible transition', allDone && 'border-success/40', superset && 'border-l-4 border-l-brand')}>
      {superset && (
        <div className="flex items-center gap-2 border-b border-line bg-brand/5 px-4 py-1.5 text-xs font-semibold text-brand sm:px-5">
          <Icon className="h-3.5 w-3.5" name="layers" />
          {superset.kind} {superset.label} · {superset.position + 1} of {superset.size}
          <span className="font-normal text-muted">{superset.isLast ? '· rest after this one' : `· no rest — go straight to ${nextName}`}</span>
        </div>
      )}
      <header className="flex items-start gap-3 p-4 sm:p-5">
        <span className={cx('relative mt-0.5 inline-flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl text-sm font-bold', allDone ? 'bg-success/15 text-success' : 'bg-surface-2 text-muted')}>
          {exercise.image && !imageFailed
            ? <img alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setImageFailed(true)} src={exerciseImageUrl(exercise.image)} />
            : allDone ? <Icon className="h-4 w-4" name="check" /> : index + 1}
          {exercise.image && !imageFailed && allDone && <span className="absolute inset-0 flex items-center justify-center bg-success/70 text-white"><Icon className="h-5 w-5" name="check" /></span>}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {exercise.role !== 'workout' && <span className="chip-accent">{exercise.role}</span>}
            {exercise.muscle && <span className="chip">{exercise.muscle.split(',')[0]}</span>}
            {exercise.equipment && <span className="chip">{exercise.equipment}</span>}
          </div>
          <h3 className="mt-1.5 text-base font-semibold leading-snug">{exercise.name}</h3>
          <p className="mt-0.5 text-xs text-muted">
            {exercise.targetLabel && <>Target {exercise.targetLabel} · </>}Rest {exercise.restSeconds}s
            {previous && <> · Last time {formatDate(previous.date, { month: 'short', day: 'numeric' })}: {previous.topSet?.weight ? `${formatWeight(previous.topSet.weight, units)} × ${previous.topSet.reps}` : previous.maxDuration ? `${previous.maxDuration}s` : `${previous.topSet?.reps} reps`}</>}
          </p>
          {exercise.suggestion && (
            <p className={cx('mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-lg px-2 py-1 text-xs', exercise.suggestion.type === 'increase' ? 'bg-success/10 text-success' : exercise.suggestion.type === 'deload' ? 'bg-warning/15 text-warning' : 'bg-surface-2 text-muted')}>
              <Icon className="h-3.5 w-3.5" name={exercise.suggestion.type === 'increase' ? 'trend' : exercise.suggestion.type === 'deload' ? 'refresh' : 'target'} />
              <strong>Today:</strong>
              {exercise.suggestion.weightKg ? `${formatWeight(exercise.suggestion.weightKg, units)} × ${exercise.suggestion.reps}` : exercise.suggestion.durationSeconds ? `${exercise.suggestion.durationSeconds}s holds` : `${exercise.suggestion.reps} reps`}
              <span className="opacity-80">· {exercise.suggestion.reason}</span>
            </p>
          )}
        </div>
        <div className="relative">
          <button aria-expanded={showMenu} aria-label={`Options for ${exercise.name}`} className="btn-icon h-9 w-9" onClick={() => setShowMenu((open) => !open)} type="button"><Icon name="more" /></button>
          {showMenu && (
            <>
              <button aria-label="Close options" className="fixed inset-0 z-10 cursor-default" onClick={() => setShowMenu(false)} type="button" />
              <div className="absolute right-0 z-20 mt-1 w-52 animate-scale-in rounded-xl border border-line bg-surface p-1 text-sm shadow-pop" role="menu">
                <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-surface-2 disabled:opacity-40" disabled={index === 0} onClick={() => { onChange('move', -1); setShowMenu(false); }} role="menuitem" type="button"><Icon className="h-4 w-4 -rotate-90" name="arrow" />Move up</button>
                <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-surface-2 disabled:opacity-40" disabled={index === count - 1} onClick={() => { onChange('move', 1); setShowMenu(false); }} role="menuitem" type="button"><Icon className="h-4 w-4 rotate-90" name="arrow" />Move down</button>
                <button className={menuItem} onClick={() => { onChange('mode', isTime ? 'reps' : 'time'); setShowMenu(false); }} role="menuitem" type="button"><Icon className="h-4 w-4" name={isTime ? 'layers' : 'timer'} />Log by {isTime ? 'reps' : 'time'}</button>
                <button className={menuItem} disabled={index === count - 1 || (superset && !superset.isLast)} onClick={() => { onChange('link'); setShowMenu(false); }} role="menuitem" type="button"><Icon className="h-4 w-4" name="layers" />Superset with next</button>
                {superset && <button className={menuItem} onClick={() => { onChange('unlink'); setShowMenu(false); }} role="menuitem" type="button"><Icon className="h-4 w-4" name="x" />Remove from {superset.kind.toLowerCase()}</button>}
                <button className={menuItem} onClick={() => { onChange('track-rpe', !trackRpe); setShowMenu(false); }} role="menuitem" type="button"><Icon className="h-4 w-4" name="flame" />{trackRpe ? 'Hide effort (RPE)' : 'Track effort (RPE)'}</button>
                <button className={menuItem} onClick={() => { setShowNote(true); setShowMenu(false); }} role="menuitem" type="button"><Icon className="h-4 w-4" name="note" />{exercise.notes ? 'Edit note' : 'Add note'}</button>
                <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-danger hover:bg-danger/10" onClick={() => { onRemove(); setShowMenu(false); }} role="menuitem" type="button"><Icon className="h-4 w-4" name="trash" />Remove exercise</button>
              </div>
            </>
          )}
        </div>
      </header>

      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
        <div className={cx('grid items-center gap-2 px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted', columns)}>
          <span>Set</span>
          <span className="text-center">Weight ({units})</span>
          <span className="text-center">{isTime ? 'Seconds' : 'Reps'}</span>
          {trackRpe && <span className="text-center" title={RPE_HELP}>RPE</span>}
          <span className="text-center">Done</span>
          <span />
        </div>
        <ol className="space-y-1.5">
          {exercise.sets.map((set, setIndex) => (
            <li className={cx('grid items-center gap-2 rounded-xl px-1 py-1 transition', columns, set.completed && 'bg-success/10')} key={set.uid}>
              <span className="text-center text-sm font-semibold text-muted">{setIndex + 1}</span>
              <NumberCell
                decimals
                label={`Set ${setIndex + 1} weight in ${units}`}
                max={units === 'lb' ? 2200 : 1000}
                onCommit={(value) => onChange('set', set.uid, { weight: value === null ? null : unitToKg(value, units) })}
                placeholder={/body ?only|bodyweight/i.test(exercise.equipment || '') ? 'Body' : units}
                step={weightStep}
                value={set.weight === null ? null : roundWeight(kgToUnit(set.weight, units))}
              />
              {isTime ? (
                <NumberCell label={`Set ${setIndex + 1} seconds`} max={36000} onCommit={(value) => onChange('set', set.uid, { durationSeconds: value ?? 0 })} step={5} value={set.durationSeconds ?? 0} />
              ) : (
                <NumberCell label={`Set ${setIndex + 1} reps`} max={1000} onCommit={(value) => onChange('set', set.uid, { reps: value ?? 0 })} value={set.reps} />
              )}
              {trackRpe && (
                <select aria-label={`Set ${setIndex + 1} effort (RPE)`} className="h-9 w-full rounded-lg border border-line bg-surface px-1 text-center text-sm font-semibold tabular-nums" onChange={(event) => onChange('set', set.uid, { rpe: event.target.value ? Number(event.target.value) : null })} title={RPE_HELP} value={set.rpe ?? ''}>
                  <option value="">–</option>
                  {RPE_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              )}
              <button
                aria-label={`${set.completed ? 'Unmark' : 'Mark'} set ${setIndex + 1} as done`}
                aria-pressed={set.completed}
                className={cx('mx-auto inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 transition', set.completed ? 'border-success bg-success text-white' : 'border-line text-transparent hover:border-success/60')}
                onClick={() => onToggleSet(set)}
                type="button"
              >
                <Icon className="h-4 w-4" name="check" />
              </button>
              <button aria-label={`Remove set ${setIndex + 1}`} className="inline-flex h-8 w-7 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger" onClick={() => onChange('remove-set', set.uid)} type="button"><Icon className="h-3.5 w-3.5" name="x" /></button>
            </li>
          ))}
        </ol>
        {exercise.sets.length === 0 && <p className="py-2 text-center text-xs text-muted">No sets — add one below or remove the exercise.</p>}
        {trackRpe && <p className="mt-2 text-[11px] text-muted">{RPE_HELP}</p>}
        {showNote && (
          <label className="mt-3 block">
            <span className="sr-only">Note for {exercise.name}</span>
            <textarea className="input text-sm" maxLength={500} onChange={(event) => onChange('notes', event.target.value)} placeholder="Note for this exercise — seat height, grip, how it felt…" rows={2} value={exercise.notes || ''} />
          </label>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="btn-secondary btn-sm" onClick={() => onChange('add-set')} type="button"><Icon name="plus" />Add set</button>
          <label className="flex items-center gap-1.5 text-xs text-muted">
            Rest
            <select className="input h-8 min-h-0 w-auto rounded-lg py-0 pl-2 text-xs" onChange={(event) => onChange('rest', Number(event.target.value))} value={exercise.restSeconds}>
              {[0, 15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300].map((seconds) => <option key={seconds} value={seconds}>{seconds ? `${seconds}s` : 'Off'}</option>)}
            </select>
          </label>
          <button aria-expanded={showInfo} className="btn-ghost btn-sm ml-auto" onClick={() => setShowInfo((open) => !open)} type="button">
            <Icon name={showInfo ? 'chevron-down' : 'info'} />{showInfo ? 'Hide guide' : 'How to'}
          </button>
        </div>
        {showInfo && (
          <div className="mt-3 space-y-3 rounded-xl bg-surface-2 p-3 text-sm text-muted">
            {exercise.instruction && <p>{exercise.instruction}</p>}
            {isApi && <ExerciseDemo exerciseId={exercise.exerciseId} />}
            <a className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline" href={tutorialSearchUrl(exercise.name)} rel="noreferrer" target="_blank">
              <Icon className="h-3.5 w-3.5" name="video" />Watch a form tutorial on YouTube
            </a>
          </div>
        )}
      </div>
    </article>
  );
}

function RestTimer({ session, onAdjust, onSkip }) {
  const remaining = restRemainingSeconds(session);
  if (!session.rest) return null;
  const percent = session.rest.duration ? (remaining / session.rest.duration) * 100 : 0;
  return (
    <div className="fixed inset-x-3 bottom-[76px] z-30 mx-auto max-w-xl animate-fade-up rounded-2xl border border-line bg-surface p-3 shadow-pop lg:bottom-6 lg:left-64 lg:right-0">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-fg"><Icon className="h-5 w-5" name="timer" /></span>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{session.pausedAt ? 'Rest paused' : 'Resting'}</p>
          <p aria-live="polite" className="font-mono text-2xl font-bold tabular-nums">{formatClock(remaining)}</p>
        </div>
        <button aria-label="Rest 15 seconds less" className="btn-secondary btn-sm" onClick={() => onAdjust(-15)} type="button">−15</button>
        <button aria-label="Rest 15 seconds more" className="btn-secondary btn-sm" onClick={() => onAdjust(15)} type="button">+15</button>
        <button className="btn-primary btn-sm" onClick={onSkip} type="button"><Icon name="skip" />Skip</button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

function AddExerciseModal({ open, onClose, onAdd }) {
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState({ loading: true, items: [], error: '' });
  const [custom, setCustom] = useState('');
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    apiRequest('/exercises')
      .then((items) => { if (active) setCatalog({ loading: false, items, error: '' }); })
      .catch((error) => { if (active) setCatalog({ loading: false, items: [], error: error.message }); });
    return () => { active = false; };
  }, [open]);
  const filtered = catalog.items
    .filter((item) => `${item.name} ${item.category} ${item.muscle || ''}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || Number(b.isAdded) - Number(a.isAdded) || a.name.localeCompare(b.name));
  return (
    <Modal description="Pick from your catalog and favorites, or type any exercise name." onClose={onClose} open={open} size="lg" title="Add exercise">
      <div className="relative mb-4">
        <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" name="search" />
        <input aria-label="Search exercises" className="input pl-9" onChange={(event) => setQuery(event.target.value)} placeholder="Search your exercises" type="search" value={query} />
      </div>
      <ErrorAlert message={catalog.error} />
      {catalog.loading ? <p className="flex items-center gap-2 py-6 text-sm text-muted"><Spinner />Loading exercises…</p> : (
        <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
          {filtered.map((item) => (
            <li key={item.id}>
              <button className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-2" onClick={() => { onAdd(item); onClose(); }} type="button">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{item.name}</span>
                  <span className="block truncate text-xs text-muted">{item.category} · {item.level}{item.equipment ? ` · ${item.equipment}` : ''}</span>
                </span>
                {item.isFavorite && <Icon className="h-4 w-4 text-danger" name="heart" />}
                {item.isCustom && <span className="chip">Custom</span>}
                <Icon className="h-4 w-4 text-muted" name="plus" />
              </button>
            </li>
          ))}
          {!filtered.length && <li className="px-3 py-6 text-center text-sm text-muted">No matches. Add it by name below.</li>}
        </ul>
      )}
      <form className="mt-4 flex gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!custom.trim()) return;
        onAdd({ name: custom.trim().slice(0, 120), sets: 3, reps: '10 reps', category: 'Custom' });
        setCustom('');
        onClose();
      }}>
        <input aria-label="Exercise name" className="input" maxLength={120} onChange={(event) => setCustom(event.target.value)} placeholder="Or type a name, e.g. Cable fly" value={custom} />
        <button className="btn-primary" disabled={!custom.trim()} type="submit">Add</button>
      </form>
      <p className="mt-3 text-xs text-muted">Looking for more? Browse 2,000+ exercises in the <Link className="font-semibold text-brand hover:underline" to="/library">Exercise library</Link> and tap “Add to workout”.</p>
    </Modal>
  );
}

const difficultyOptions = [
  { value: 'too-easy', title: 'Too easy', description: 'Could do much more' },
  { value: 'just-right', title: 'Just right', description: 'Challenging but doable' },
  { value: 'too-hard', title: 'Too hard', description: 'Struggled to finish' },
  { value: 'unfinished', title: 'Couldn’t finish', description: 'Had to stop early' },
];

function FinishModal({ open, session, workouts, units, onClose, onSaved }) {
  const [difficulty, setDifficulty] = useState('just-right');
  const [feltPain, setFeltPain] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const payload = useMemo(() => (open ? toWorkoutPayload(session, { difficulty, feltPain, notes }) : null), [open, session, difficulty, feltPain, notes]);
  // Picked once per opening, so typing a comment does not change the message.
  const cheer = useMemo(() => {
    if (!open) return null;
    const expected = expectedSeconds(session);
    const actual = elapsedSeconds(session);
    const pace = workoutPace(actual, expected);
    return { pace, expectedMinutes: Math.max(1, Math.round(expected / 60)), message: pickFinishMessage(pace, readLastFinishMessage()) };
  }, [open, session]);
  if (!open || !payload) return null;
  const totals = workoutTotals(payload);
  const records = newRecordsInWorkout({ ...payload, id: -1 }, workouts);
  const nothingDone = totals.sets === 0;

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await sendJson('/workouts', 'POST', payload);
      if (cheer && !nothingDone) saveLastFinishMessage(cheer.message);
      onSaved(saved, records);
    } catch (requestError) {
      setError(requestError.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      footer={<>
        <button className="btn-secondary" disabled={saving} onClick={onClose} type="button">Keep training</button>
        <button className="btn-primary" disabled={saving || nothingDone} onClick={save} type="button">{saving && <Spinner />}Save workout</button>
      </>}
      onClose={saving ? undefined : onClose}
      open={open}
      size="lg"
      title="Workout summary"
    >
      {!nothingDone && cheer && (
        <div className="mb-4 rounded-xl border border-success/40 bg-success/10 p-4" role="status">
          <p className="flex items-center gap-2 font-semibold"><Icon className="h-5 w-5 text-success" name="trophy" />Congratulations, workout finished!</p>
          <p className="mt-1 text-sm">{cheer.message}</p>
          <p className="mt-1 text-xs text-muted">
            {cheer.pace === 'fast' ? 'Faster than' : cheer.pace === 'slow' ? 'Slower than' : 'Close to'} the estimated {formatMinutes(cheer.expectedMinutes)} for the sets you did.
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Duration', formatMinutes(payload.duration)],
          ['Sets done', `${totals.sets} / ${totals.plannedSets}`],
          ['Reps', totals.reps.toLocaleString()],
          ['Volume', totals.volume ? formatVolume(totals.volume, units) : '—'],
        ].map(([label, value]) => (
          <div className="rounded-xl bg-surface-2 p-3" key={label}>
            <p className="eyebrow">{label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      {records.length > 0 && (
        <div className="mt-4 rounded-xl border border-accent/50 bg-accent/15 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4" name="trophy" />New personal records</p>
          <ul className="mt-2 space-y-1 text-sm">
            {records.map((record) => (
              <li key={`${record.name}-${record.type}`}>
                <strong>{record.name}</strong> — {record.type}: {record.unit === 'weight' ? formatWeight(record.value, units) : record.unit === 'seconds' ? `${record.value}s` : `${record.value} reps`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {nothingDone && <div className="alert-info mt-4"><Icon className="mt-0.5 h-4 w-4" name="info" />Mark at least one set as done before saving, or discard this workout.</div>}

      <p className="mb-2 mt-6 text-sm font-semibold">How did it feel?</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group">
        {difficultyOptions.map((option) => (
          <button
            aria-pressed={difficulty === option.value}
            className={cx('rounded-xl border p-3 text-left transition', difficulty === option.value ? 'border-brand bg-brand/10' : 'border-line hover:bg-surface-2')}
            key={option.value}
            onClick={() => setDifficulty(option.value)}
            type="button"
          >
            <span className="block text-sm font-semibold">{option.title}</span>
            <span className="block text-xs text-muted">{option.description}</span>
          </button>
        ))}
      </div>
      <label className="mt-4 flex items-start gap-3 rounded-xl border border-line p-3">
        <input checked={feltPain} className="mt-1 h-4 w-4 accent-[rgb(var(--danger))]" onChange={(event) => setFeltPain(event.target.checked)} type="checkbox" />
        <span>
          <span className="block text-sm font-semibold">I felt pain or discomfort</span>
          <span className="block text-xs text-muted">Sharp pain is different from muscle effort. If something doesn’t feel right, stop and talk to a health professional.</span>
        </span>
      </label>
      <Field className="mt-4" hint={`${notes.length}/2000 · You can read or edit this later on the workout’s page in History.`} label="Comment (optional)">
        <textarea className="input" maxLength={2000} onChange={(event) => setNotes(event.target.value)} placeholder="How did it go? e.g. “Felt strong, try 5 kg more on bench next time.”" rows={3} value={notes} />
      </Field>
      <ErrorAlert className="mt-4" message={error} />
    </Modal>
  );
}

function StartWorkout() {
  const { fitnessProfile, workoutPlan, workouts, startWorkout, navigate } = useApp();
  const [name, setName] = useState('');
  const profile = normalizeFitnessProfile(fitnessProfile);
  const planReady = planMatchesProfile(workoutPlan, profile);
  const recent = workouts.slice(0, 4);
  return (
    <div className="space-y-6">
      <PageHeader description="Start from your plan, repeat a past session, or build one as you go." eyebrow="Workout" title="Start a workout" />
      <section className="card card-pad">
        <h2 className="h-title mb-3">Empty workout</h2>
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); startWorkout(name.trim() || 'Quick workout', [], { type: 'quick' }); }}>
          <input aria-label="Workout name" className="input" maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Name it, e.g. Evening pull session" value={name} />
          <button className="btn-primary" type="submit"><Icon name="play" />Start</button>
        </form>
      </section>
      <Link className="card card-pad flex items-center gap-4 transition hover:-translate-y-0.5 hover:shadow-pop" to="/plan">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg"><Icon className="h-5 w-5" name="target" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Train by muscle</span>
          <span className="block text-sm text-muted">Tap muscles on the body map in My Plan and we’ll build the workout for you.</span>
        </span>
        <Icon className="h-4 w-4 text-muted" name="chevron-right" />
      </Link>
      <RoutinesSection />
      <section>
        <h2 className="h-title mb-3">From your plan</h2>
        {planReady ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {workoutPlan.sessions.map((planned) => (
              <button className="card card-pad group text-left transition hover:-translate-y-0.5 hover:shadow-pop" key={planned.id} onClick={() => startWorkout(planned.name, getSessionExercises(planned), { type: 'plan', sessionId: planned.id })} type="button">
                <p className="eyebrow">{planned.day}</p>
                <p className="mt-1 font-semibold">{planned.name}</p>
                <p className="mt-1 text-xs text-muted">{pluralize(planned.exercises.length, 'exercise')} + warm-up & cool-down</p>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand">Start <Icon className="h-4 w-4 transition group-hover:translate-x-0.5" name="arrow" /></span>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState action={<button className="btn-primary" onClick={() => navigate(profile ? '/plan' : '/goals')} type="button">{profile ? 'Generate plan' : 'Set a training goal'}</button>} description="Your personalized plan will list ready-made sessions here." icon="target" title="No plan yet" />
        )}
      </section>
      {recent.length > 0 && (
        <section>
          <h2 className="h-title mb-3">Repeat a recent workout</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {recent.map((workout) => (
              <button
                className="card card-pad text-left transition hover:-translate-y-0.5 hover:shadow-pop"
                key={workout.id}
                onClick={() => startWorkout(workout.name, workout.exercises.map((exercise) => ({
                  name: exercise.name,
                  id: exercise.exerciseId,
                  category: exercise.category,
                  sets: exercise.sets.length || 3,
                  reps: exercise.sets.some((set) => set.durationSeconds) ? `${exercise.sets[0]?.durationSeconds || 30} sec` : `${exercise.sets[0]?.reps || 10} reps`,
                })), { type: 'repeat', workoutId: workout.id })}
                type="button"
              >
                <p className="eyebrow">{formatDate(workout.date)}</p>
                <p className="mt-1 font-semibold">{workout.name}</p>
                <p className="mt-1 text-xs text-muted">{pluralize(workout.exercises.length, 'exercise')} · {formatMinutes(workout.duration)}</p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ActiveWorkout() {
  const { session, setSession, workouts, units, notify, navigate, setWorkouts, suggestFor } = useApp();
  const [now, setNow] = useState(() => Date.now());
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const restWasActive = useRef(false);

  useEffect(() => {
    if (!session || session.pausedAt) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [session]);

  // Rest finished → beep and clear.
  const restLeft = session ? restRemainingSeconds(session, now) : 0;
  useEffect(() => {
    if (!session?.rest) { restWasActive.current = false; return; }
    if (restLeft > 0) { restWasActive.current = true; return; }
    if (restWasActive.current && !session.pausedAt) beep();
    restWasActive.current = false;
    setSession((current) => (current ? { ...current, rest: null } : current));
  }, [restLeft, session, setSession]);

  if (!session) return <StartWorkout />;

  const { done, total } = sessionProgress(session);
  const supersets = supersetInfo(session);
  const elapsed = elapsedSeconds(session, now);
  const previousFor = (name) => lastPerformance(workouts, name);

  const handleChange = (exercise) => (action, ...args) => {
    setSession((current) => {
      if (action === 'set' && 'weight' in args[1]) return setWeightWithFill(current, exercise.uid, args[0], args[1].weight);
      if (action === 'set') return updateSet(current, exercise.uid, args[0], args[1]);
      if (action === 'add-set') return addSet(current, exercise.uid);
      if (action === 'remove-set') return removeSet(current, exercise.uid, args[0]);
      if (action === 'move') return moveExercise(current, exercise.uid, args[0]);
      if (action === 'rest') return updateExercise(current, exercise.uid, (item) => ({ ...item, restSeconds: args[0] }));
      if (action === 'link') return linkWithNext(current, exercise.uid);
      if (action === 'unlink') return unlinkExercise(current, exercise.uid);
      if (action === 'track-rpe') return updateExercise(current, exercise.uid, (item) => ({ ...item, trackRpe: args[0] }));
      if (action === 'notes') return updateExercise(current, exercise.uid, (item) => ({ ...item, notes: args[0].slice(0, 500) }));
      if (action === 'mode') {
        return updateExercise(current, exercise.uid, (item) => ({
          ...item,
          mode: args[0],
          sets: item.sets.map((set) => ({ ...set, durationSeconds: args[0] === 'time' ? set.durationSeconds || 30 : null })),
        }));
      }
      return current;
    });
  };

  const toggleSet = (exercise) => (set) => {
    setSession((current) => {
      const next = updateSet(current, exercise.uid, set.uid, { completed: !set.completed });
      const remaining = sessionProgress(next);
      // Inside a superset there is no rest until the last exercise of the group.
      const rest = restAfterSet(next, exercise.uid);
      if (!set.completed && rest > 0 && remaining.done < remaining.total) {
        return startRest(next, rest);
      }
      return set.completed ? next : { ...next, rest: null };
    });
  };

  const sourceLabel = {
    plan: 'From your plan',
    repeat: 'Repeated workout',
    routine: 'Saved routine',
    saved: 'Saved exercises',
    muscles: 'Built from the muscle map',
  }[session.source?.type] || 'Custom workout';

  return (
    <div className={cx('space-y-5', session.rest && 'pb-24')}>
      <section className="card sticky top-[72px] z-20 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
            <p className="eyebrow flex items-center gap-2">
              <span className={cx('h-2 w-2 rounded-full', session.pausedAt ? 'bg-warning' : 'animate-pulse bg-success')} />
              {session.pausedAt ? 'Paused' : 'In progress'} · {sourceLabel}
            </p>
            {editingName ? (
              <input
                aria-label="Workout name"
                autoFocus
                className="input mt-1 h-9 min-h-0 text-base font-semibold"
                defaultValue={session.name}
                maxLength={120}
                onBlur={(event) => { const value = event.target.value.trim(); if (value) setSession((current) => ({ ...current, name: value })); setEditingName(false); }}
                onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') setEditingName(false); }}
              />
            ) : (
              <button className="group mt-0.5 flex max-w-full items-center gap-2 text-left" onClick={() => setEditingName(true)} type="button">
                <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">{session.name}</h1>
                <Icon className="h-4 w-4 shrink-0 text-muted opacity-0 transition group-hover:opacity-100" name="edit" />
              </button>
            )}
          </div>
          <p aria-label={`Elapsed time ${formatClock(elapsed)}`} className="mr-auto font-mono text-2xl font-bold tabular-nums sm:mr-0 sm:text-3xl">{formatClock(elapsed)}</p>
          <div className="flex gap-2">
            <button
              aria-label={session.pausedAt ? 'Resume workout' : 'Pause workout'}
              className="btn-secondary h-11 w-11 px-0"
              onClick={() => setSession((current) => (current.pausedAt ? resumeSession(current) : pauseSession(current)))}
              type="button"
            >
              <Icon name={session.pausedAt ? 'play' : 'pause'} />
            </button>
            <button className="btn-primary h-11" onClick={() => setFinishing(true)} type="button"><Icon name="check" />Finish</button>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <ProgressBar className="flex-1" label="Sets completed" max={total || 1} value={done} />
          <span className="text-xs font-semibold tabular-nums text-muted">{done}/{total} sets</span>
        </div>
      </section>

      {session.pausedAt && (
        <div className="alert-info"><Icon className="mt-0.5 h-4 w-4" name="pause" /><p className="flex-1">Workout paused. The timer is stopped until you resume.</p><button className="btn-primary btn-sm" onClick={() => setSession(resumeSession)} type="button">Resume</button></div>
      )}

      {session.exercises.length === 0 ? (
        <EmptyState action={<button className="btn-primary" onClick={() => setAdding(true)} type="button"><Icon name="plus" />Add exercise</button>} description="Add your first exercise to start logging sets." icon="dumbbell" title="No exercises yet" />
      ) : (
        <div className="space-y-4">
          {session.exercises.map((exercise, index) => (
            <ExerciseCard
              nextName={session.exercises[index + 1]?.name}
              superset={supersets[exercise.uid]}
              count={session.exercises.length}
              exercise={exercise}
              index={index}
              key={exercise.uid}
              onChange={handleChange(exercise)}
              onRemove={() => setSession((current) => removeExercise(current, exercise.uid))}
              onToggleSet={toggleSet(exercise)}
              previous={previousFor(exercise.name)}
              units={units}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap justify-between gap-2">
        <button className="btn-secondary" onClick={() => setAdding(true)} type="button"><Icon name="plus" />Add exercise</button>
        <button className="btn-ghost text-danger hover:bg-danger/10 hover:text-danger" onClick={() => setConfirmDiscard(true)} type="button"><Icon name="trash" />Discard workout</button>
      </div>

      <RestTimer
        onAdjust={(delta) => setSession((current) => adjustRest(current, delta))}
        onSkip={() => setSession((current) => ({ ...current, rest: null }))}
        session={session}
      />

      <AddExerciseModal onAdd={(exercise) => setSession((current) => addExercise(current, exercise, previousFor(exercise.name), suggestFor))} onClose={() => setAdding(false)} open={adding} />
      <FinishModal
        onClose={() => setFinishing(false)}
        onSaved={(saved, records) => {
          setFinishing(false);
          setSession(null);
          setWorkouts((current) => [saved, ...current]);
          notify(records.length ? `Workout saved — ${pluralize(records.length, 'new record')}!` : 'Workout saved to your history.');
          navigate(`/history/${saved.id}`);
        }}
        open={finishing}
        session={session}
        units={units}
        workouts={workouts}
      />
      <ConfirmDialog
        confirmLabel="Discard"
        description="This workout and all logged sets will be removed. This can’t be undone."
        onClose={() => setConfirmDiscard(false)}
        onConfirm={async () => { setSession(null); notify('Workout discarded.', 'info'); }}
        open={confirmDiscard}
        title="Discard this workout?"
      />
    </div>
  );
}

export default ActiveWorkout;
