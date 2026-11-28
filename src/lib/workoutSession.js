/**
 * Pure helpers for an in-progress workout. The session object is plain JSON so
 * it can be saved to localStorage and survive a page refresh.
 */

let counter = 0;
export function uid(prefix = 'id') {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** "8-12 reps" → 8, "30 sec" → 30 */
export function parseTarget(reps) {
  const text = String(reps || '');
  const number = Number(text.match(/\d+/)?.[0]);
  const isTime = /\b(sec|second|min|minute)s?\b/i.test(text);
  const seconds = /\bmin/i.test(text) ? number * 60 : number;
  return isTime
    ? { mode: 'time', reps: 0, durationSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 30 }
    : { mode: 'reps', reps: Number.isFinite(number) && number > 0 ? number : 10, durationSeconds: null };
}

export function createSet(template = {}) {
  return {
    uid: uid('set'),
    reps: template.reps ?? 10,
    weight: template.weight ?? null,
    durationSeconds: template.durationSeconds ?? null,
    rpe: null,
    completed: false,
  };
}

/** Builds a workout exercise from a plan / catalog / API exercise. */
/**
 * @param suggestFor optional (info) => suggestion from lib/progression (progressive overload).
 */
export function createWorkoutExercise(source, { previous, suggestFor } = {}) {
  const target = parseTarget(source.reps);
  const setCount = Math.min(10, Math.max(1, Number(source.sets) || 3));
  const previousSets = previous?.allSets || [];
  const muscle = source.primaryMuscles?.join(', ') || source.muscle || null;
  const suggestion = suggestFor?.({
    name: source.name,
    category: source.category,
    muscle,
    mode: target.mode,
    targetSets: setCount,
    targetReps: target.mode === 'time' ? target.durationSeconds : target.reps,
  }) || null;
  const id = source.id
    ? (source.source === 'ExerciseAPI' && !String(source.id).startsWith('exerciseapi:') ? `exerciseapi:${source.id}` : String(source.id))
    : null;
  return {
    uid: uid('ex'),
    name: source.name,
    exerciseId: id,
    category: source.category || null,
    muscle,
    equipment: source.equipment || null,
    image: Array.isArray(source.images) && typeof source.images[0] === 'string' ? source.images[0] : null,
    instruction: source.instructions?.join(' ') || source.instruction || source.overview || '',
    role: source.role || 'workout',
    restSeconds: Number.isInteger(source.restSeconds) ? source.restSeconds : 90,
    mode: target.mode,
    targetLabel: source.reps ? `${setCount} × ${source.reps}` : '',
    suggestion,
    supersetGroup: typeof source.supersetGroup === 'string' ? source.supersetGroup : null,
    notes: '',
    sets: Array.from({ length: setCount }, (_, index) => createSet({
      reps: target.mode === 'reps' ? (suggestion?.reps || previousSets[index]?.reps || target.reps) : 0,
      weight: suggestion?.weightKg ?? previousSets[index]?.weight ?? null,
      durationSeconds: target.mode === 'time' ? (suggestion?.durationSeconds || previousSets[index]?.durationSeconds || target.durationSeconds) : null,
    })),
  };
}

export function createSession({ name, exercises = [], source = { type: 'quick' }, now = Date.now(), previousFor, suggestFor }) {
  return normalizeSupersets({
    id: uid('workout'),
    name: name?.trim() || 'Quick workout',
    source,
    startedAt: now,
    pausedAt: null,
    pausedTotalMs: 0,
    notes: '',
    rest: null,
    exercises: exercises.map((exercise) => createWorkoutExercise(exercise, { previous: previousFor?.(exercise.name), suggestFor })),
  });
}

export function elapsedSeconds(session, now = Date.now()) {
  if (!session) return 0;
  const end = session.pausedAt ?? now;
  return Math.max(0, Math.floor((end - session.startedAt - session.pausedTotalMs) / 1000));
}

export function pauseSession(session, now = Date.now()) {
  if (session.pausedAt) return session;
  return {
    ...session,
    pausedAt: now,
    rest: session.rest ? { ...session.rest, remainingMs: Math.max(0, session.rest.endsAt - now) } : null,
  };
}

export function resumeSession(session, now = Date.now()) {
  if (!session.pausedAt) return session;
  return {
    ...session,
    pausedAt: null,
    pausedTotalMs: session.pausedTotalMs + (now - session.pausedAt),
    rest: session.rest ? { ...session.rest, endsAt: now + (session.rest.remainingMs ?? 0), remainingMs: undefined } : null,
  };
}

export function restRemainingSeconds(session, now = Date.now()) {
  if (!session?.rest) return 0;
  const ms = session.pausedAt ? session.rest.remainingMs ?? 0 : session.rest.endsAt - now;
  return Math.max(0, Math.ceil(ms / 1000));
}

export function startRest(session, seconds, now = Date.now()) {
  if (!seconds) return { ...session, rest: null };
  return { ...session, rest: { endsAt: now + seconds * 1000, duration: seconds } };
}

export function adjustRest(session, deltaSeconds, now = Date.now()) {
  if (!session.rest) return session;
  const endsAt = Math.max(now, session.rest.endsAt + deltaSeconds * 1000);
  return { ...session, rest: { ...session.rest, endsAt, duration: Math.max(1, session.rest.duration + deltaSeconds) } };
}

export function updateExercise(session, exerciseUid, update) {
  return { ...session, exercises: session.exercises.map((exercise) => exercise.uid === exerciseUid ? update(exercise) : exercise) };
}

export function updateSet(session, exerciseUid, setUid, changes) {
  return updateExercise(session, exerciseUid, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => set.uid === setUid ? { ...set, ...changes } : set),
  }));
}

/**
 * Sets a weight and copies it down to later sets that are still empty and not done,
 * so lifters only type the working weight once.
 */
export function setWeightWithFill(session, exerciseUid, setUid, weight) {
  return updateExercise(session, exerciseUid, (exercise) => {
    const index = exercise.sets.findIndex((set) => set.uid === setUid);
    const previous = exercise.sets[index]?.weight ?? null;
    return {
      ...exercise,
      sets: exercise.sets.map((set, setIndex) => {
        if (setIndex === index) return { ...set, weight };
        // Follow along while the later set is still empty or still mirrors this one (typing "4" then "40").
        if (setIndex > index && !set.completed && (set.weight === null || set.weight === previous)) return { ...set, weight };
        return set;
      }),
    };
  });
}

export function addSet(session, exerciseUid) {
  return updateExercise(session, exerciseUid, (exercise) => {
    const last = exercise.sets.at(-1);
    return {
      ...exercise,
      sets: [...exercise.sets, createSet({
        reps: last?.reps ?? (exercise.mode === 'time' ? 0 : 10),
        weight: last?.weight ?? null,
        durationSeconds: last?.durationSeconds ?? (exercise.mode === 'time' ? 30 : null),
      })].slice(0, 50),
    };
  });
}

export function removeSet(session, exerciseUid, setUid) {
  return updateExercise(session, exerciseUid, (exercise) => ({
    ...exercise,
    sets: exercise.sets.filter((set) => set.uid !== setUid),
  }));
}

export function addExercise(session, exercise, previous, suggestFor) {
  return { ...session, exercises: [...session.exercises, createWorkoutExercise(exercise, { previous, suggestFor })] };
}

export function removeExercise(session, exerciseUid) {
  return normalizeSupersets({ ...session, exercises: session.exercises.filter((exercise) => exercise.uid !== exerciseUid) });
}

// ---------------------------------------------------------------------------
// Supersets / circuits: consecutive exercises sharing a supersetGroup label are done
// back to back; rest only starts after the last exercise of the group.
// ---------------------------------------------------------------------------

/** Consecutive runs of exercises with the same group label. */
function supersetRuns(exercises) {
  const runs = [];
  exercises.forEach((exercise, index) => {
    const last = runs.at(-1);
    if (exercise.supersetGroup && last && last.group === exercise.supersetGroup && last.end === index - 1) last.end = index;
    else if (exercise.supersetGroup) runs.push({ group: exercise.supersetGroup, start: index, end: index });
  });
  return runs;
}

/** Removes labels that no longer link at least two consecutive exercises, then relabels A, B, C… */
export function normalizeSupersets(session) {
  const runs = supersetRuns(session.exercises).filter((run) => run.end > run.start);
  const labels = new Map();
  runs.forEach((run, index) => {
    for (let position = run.start; position <= run.end; position += 1) labels.set(position, String.fromCharCode(65 + (index % 26)));
  });
  return { ...session, exercises: session.exercises.map((exercise, index) => ({ ...exercise, supersetGroup: labels.get(index) || null })) };
}

/** Links an exercise with the one after it (joining any existing superset). */
export function linkWithNext(session, exerciseUid) {
  const index = session.exercises.findIndex((exercise) => exercise.uid === exerciseUid);
  if (index < 0 || index >= session.exercises.length - 1) return session;
  const current = session.exercises[index];
  const next = session.exercises[index + 1];
  const label = current.supersetGroup || next.supersetGroup || `new-${Date.now().toString(36)}`;
  const nextGroup = next.supersetGroup;
  const exercises = session.exercises.map((exercise, position) => {
    if (position === index || position === index + 1) return { ...exercise, supersetGroup: label };
    if (nextGroup && exercise.supersetGroup === nextGroup && position > index) return { ...exercise, supersetGroup: label };
    return exercise;
  });
  return normalizeSupersets({ ...session, exercises });
}

/** Takes an exercise out of its superset. */
export function unlinkExercise(session, exerciseUid) {
  return normalizeSupersets({
    ...session,
    exercises: session.exercises.map((exercise) => (exercise.uid === exerciseUid ? { ...exercise, supersetGroup: null } : exercise)),
  });
}

/** uid → { label, size, position (0-based), isLast, kind: 'Superset' | 'Circuit' } */
export function supersetInfo(session) {
  const info = {};
  for (const run of supersetRuns(session?.exercises || [])) {
    const size = run.end - run.start + 1;
    if (size < 2) continue;
    for (let position = run.start; position <= run.end; position += 1) {
      info[session.exercises[position].uid] = {
        label: run.group,
        size,
        position: position - run.start,
        isLast: position === run.end,
        kind: size >= 3 ? 'Circuit' : 'Superset',
      };
    }
  }
  return info;
}

/**
 * Rest to start after completing a set of `exerciseUid`: none between exercises inside a
 * superset (go straight to the next one), the longest rest of the group after the last one.
 */
export function restAfterSet(session, exerciseUid) {
  const info = supersetInfo(session)[exerciseUid];
  const exercise = session.exercises.find((item) => item.uid === exerciseUid);
  if (!exercise) return 0;
  if (!info) return exercise.restSeconds || 0;
  if (!info.isLast) return 0;
  const index = session.exercises.findIndex((item) => item.uid === exerciseUid);
  const group = session.exercises.slice(index - info.size + 1, index + 1);
  return Math.max(0, ...group.map((item) => item.restSeconds || 0));
}

export function moveExercise(session, exerciseUid, direction) {
  const index = session.exercises.findIndex((exercise) => exercise.uid === exerciseUid);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= session.exercises.length) return session;
  const exercises = [...session.exercises];
  [exercises[index], exercises[target]] = [exercises[target], exercises[index]];
  return normalizeSupersets({ ...session, exercises });
}

export function sessionProgress(session) {
  const sets = session?.exercises.flatMap((exercise) => exercise.sets) || [];
  const done = sets.filter((set) => set.completed).length;
  return { done, total: sets.length };
}

/** Converts the in-progress session to the POST /api/workouts payload. */
export function toWorkoutPayload(session, { difficulty = null, feltPain = false, notes = '', now = Date.now() } = {}) {
  const ended = session.pausedAt ? session : { ...session, pausedAt: now };
  const minutes = Math.max(1, Math.round(elapsedSeconds(ended, now) / 60));
  const exercises = session.exercises
    .filter((exercise) => exercise.sets.length > 0)
    .map((exercise) => ({
      name: exercise.name,
      exerciseId: exercise.exerciseId || undefined,
      category: exercise.category || undefined,
      muscles: exercise.muscle ? String(exercise.muscle).slice(0, 300) : undefined,
      notes: exercise.notes?.trim() ? exercise.notes.trim().slice(0, 500) : undefined,
      supersetGroup: exercise.supersetGroup || undefined,
      sets: exercise.sets.map((set) => ({
        completed: Boolean(set.completed),
        reps: Math.max(0, Math.round(Number(set.reps) || 0)),
        weight: set.weight === null || set.weight === '' || Number.isNaN(Number(set.weight)) ? null : Math.max(0, Number(set.weight)),
        durationSeconds: set.durationSeconds === null || set.durationSeconds === undefined ? null : Math.max(0, Math.round(Number(set.durationSeconds) || 0)),
        ...(set.rpe ? { rpe: set.rpe } : {}),
      })),
    }));
  const allDone = exercises.length > 0 && exercises.every((exercise) => exercise.sets.every((set) => set.completed));
  return {
    name: session.name,
    date: new Date(session.startedAt).toISOString(),
    duration: Math.min(1440, minutes),
    status: allDone ? 'Completed' : 'Modified',
    difficulty,
    feltPain,
    notes: notes.trim(),
    exercises,
  };
}

const storageKey = (userId) => `form.activeWorkout.${userId}`;

export function loadStoredSession(userId) {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const session = JSON.parse(raw);
    return session && Array.isArray(session.exercises) && typeof session.startedAt === 'number' ? session : null;
  } catch {
    return null;
  }
}

export function storeSession(userId, session) {
  try {
    if (session) window.localStorage.setItem(storageKey(userId), JSON.stringify(session));
    else window.localStorage.removeItem(storageKey(userId));
  } catch {
    // Storage can be unavailable (private mode); the workout still works in memory.
  }
}
