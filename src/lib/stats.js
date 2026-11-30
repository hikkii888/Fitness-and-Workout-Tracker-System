import { addDays, localDateKey, parseWorkoutDate, startOfWeek, workoutDateKey } from './format.js';

export function isCompleted(set) {
  return Boolean(set?.completed);
}

export function setVolume(set) {
  if (!isCompleted(set)) return 0;
  return (Number(set.reps) || 0) * (Number(set.weight) || 0);
}

/** Epley estimate of a one-rep max. */
export function estimateOneRepMax(weight, reps) {
  const w = Number(weight) || 0;
  const r = Number(reps) || 0;
  if (w <= 0 || r <= 0) return 0;
  if (r === 1) return w;
  return w * (1 + r / 30);
}

export function exerciseKey(name = '') {
  return name.trim().toLowerCase();
}

export function workoutTotals(workout) {
  const totals = { exercises: 0, sets: 0, plannedSets: 0, reps: 0, volume: 0, timedSeconds: 0 };
  for (const exercise of workout?.exercises || []) {
    const sets = Array.isArray(exercise.sets) ? exercise.sets : [];
    totals.plannedSets += sets.length;
    const done = sets.filter(isCompleted);
    if (done.length) totals.exercises += 1;
    totals.sets += done.length;
    for (const set of done) {
      totals.reps += Number(set.reps) || 0;
      totals.volume += setVolume(set);
      totals.timedSeconds += Number(set.durationSeconds) || 0;
    }
  }
  return totals;
}

export function summarize(workouts = []) {
  return workouts.reduce((summary, workout) => {
    const totals = workoutTotals(workout);
    summary.workouts += 1;
    summary.minutes += Number(workout.duration) || 0;
    summary.sets += totals.sets;
    summary.reps += totals.reps;
    summary.volume += totals.volume;
    return summary;
  }, { workouts: 0, minutes: 0, sets: 0, reps: 0, volume: 0 });
}

function uniqueDayKeys(workouts) {
  return new Set(workouts.map((workout) => workoutDateKey(workout.date)).filter(Boolean));
}

/** Daily streak (consecutive days with a workout; today may still be empty) and weekly streak. */
export function computeStreaks(workouts = [], today = new Date()) {
  const days = uniqueDayKeys(workouts);
  let current = 0;
  let cursor = new Date(today);
  cursor.setHours(12, 0, 0, 0);
  if (!days.has(localDateKey(cursor))) cursor = addDays(cursor, -1);
  while (days.has(localDateKey(cursor))) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  const sorted = [...days].sort();
  let longest = 0;
  let run = 0;
  let previous = null;
  for (const key of sorted) {
    const date = new Date(`${key}T12:00:00`);
    run = previous && localDateKey(addDays(previous, 1)) === key ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }

  const weeks = new Set(sorted.map((key) => localDateKey(startOfWeek(new Date(`${key}T12:00:00`)))));
  let weekCursor = startOfWeek(today);
  if (!weeks.has(localDateKey(weekCursor))) weekCursor = addDays(weekCursor, -7);
  let weekly = 0;
  while (weeks.has(localDateKey(weekCursor))) {
    weekly += 1;
    weekCursor = addDays(weekCursor, -7);
  }

  return { current, longest: Math.max(longest, current), weekly };
}

function emptyBucket(extra) {
  return { workouts: 0, minutes: 0, sets: 0, reps: 0, volume: 0, ...extra };
}

function addToBucket(bucket, workout) {
  const totals = workoutTotals(workout);
  bucket.workouts += 1;
  bucket.minutes += Number(workout.duration) || 0;
  bucket.sets += totals.sets;
  bucket.reps += totals.reps;
  bucket.volume += totals.volume;
}

export function dailySeries(workouts = [], days = 7, endDate = new Date(), { alignToWeek = true } = {}) {
  const start = alignToWeek ? startOfWeek(endDate) : addDays(endDate, -(days - 1));
  const buckets = Array.from({ length: days }, (_, index) => {
    const date = addDays(start, index);
    return emptyBucket({ key: localDateKey(date), date });
  });
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  for (const workout of workouts) {
    const bucket = byKey.get(workoutDateKey(workout.date));
    if (bucket) addToBucket(bucket, workout);
  }
  return buckets;
}

export function weeklySeries(workouts = [], weeks = 8, today = new Date()) {
  const thisWeek = startOfWeek(today);
  const buckets = Array.from({ length: weeks }, (_, index) => {
    const date = addDays(thisWeek, -(weeks - 1 - index) * 7);
    return emptyBucket({ key: localDateKey(date), date });
  });
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  for (const workout of workouts) {
    const date = parseWorkoutDate(workout.date);
    if (Number.isNaN(date.getTime())) continue;
    const bucket = byKey.get(localDateKey(startOfWeek(date)));
    if (bucket) addToBucket(bucket, workout);
  }
  return buckets;
}

export function monthlySeries(workouts = [], months = 6, today = new Date()) {
  const buckets = Array.from({ length: months }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth() - (months - 1 - index), 1, 12);
    return emptyBucket({ key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`, date });
  });
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  for (const workout of workouts) {
    const bucket = byKey.get(workoutDateKey(workout.date).slice(0, 7));
    if (bucket) addToBucket(bucket, workout);
  }
  return buckets;
}

/** Weeks × 7 grid (Monday first) of workout counts for a consistency heatmap. */
export function consistencyGrid(workouts = [], weeks = 16, today = new Date()) {
  const counts = new Map();
  for (const workout of workouts) {
    const key = workoutDateKey(workout.date);
    if (!key) continue;
    const entry = counts.get(key) || { count: 0, minutes: 0 };
    entry.count += 1;
    entry.minutes += Number(workout.duration) || 0;
    counts.set(key, entry);
  }
  const firstWeek = addDays(startOfWeek(today), -(weeks - 1) * 7);
  const todayKey = localDateKey(today);
  return Array.from({ length: weeks }, (_, weekIndex) => Array.from({ length: 7 }, (_, dayIndex) => {
    const date = addDays(firstWeek, weekIndex * 7 + dayIndex);
    const key = localDateKey(date);
    return { key, date, ...(counts.get(key) || { count: 0, minutes: 0 }), future: key > todayKey };
  }));
}

function sortByDateAscending(workouts) {
  return [...workouts].sort((a, b) => parseWorkoutDate(a.date) - parseWorkoutDate(b.date) || (a.id || 0) - (b.id || 0));
}

/** Per-exercise records. Weight values are in kg. */
export function personalRecords(workouts = []) {
  const records = new Map();
  for (const workout of sortByDateAscending(workouts)) {
    for (const exercise of workout.exercises || []) {
      const key = exerciseKey(exercise.name);
      if (!key) continue;
      const record = records.get(key) || {
        key,
        name: exercise.name,
        category: exercise.category || null,
        sessions: 0,
        lastDate: null,
        maxWeight: null,
        bestOneRepMax: null,
        maxReps: null,
        maxVolume: null,
        longestHold: null,
      };
      const done = (exercise.sets || []).filter(isCompleted);
      if (!done.length) {
        records.set(key, record);
        continue;
      }
      record.sessions += 1;
      record.lastDate = workout.date;
      const sessionVolume = done.reduce((total, set) => total + setVolume(set), 0);
      for (const set of done) {
        const weight = Number(set.weight) || 0;
        const reps = Number(set.reps) || 0;
        if (weight > 0 && (!record.maxWeight || weight > record.maxWeight.value)) {
          record.maxWeight = { value: weight, reps, date: workout.date, workoutId: workout.id };
        }
        const oneRepMax = estimateOneRepMax(weight, reps);
        if (oneRepMax > 0 && (!record.bestOneRepMax || oneRepMax > record.bestOneRepMax.value)) {
          record.bestOneRepMax = { value: oneRepMax, date: workout.date, workoutId: workout.id };
        }
        if (reps > 0 && (!record.maxReps || reps > record.maxReps.value)) {
          record.maxReps = { value: reps, weight, date: workout.date, workoutId: workout.id };
        }
        const hold = Number(set.durationSeconds) || 0;
        if (hold > 0 && (!record.longestHold || hold > record.longestHold.value)) {
          record.longestHold = { value: hold, date: workout.date, workoutId: workout.id };
        }
      }
      if (sessionVolume > 0 && (!record.maxVolume || sessionVolume > record.maxVolume.value)) {
        record.maxVolume = { value: sessionVolume, date: workout.date, workoutId: workout.id };
      }
      records.set(key, record);
    }
  }
  return [...records.values()].filter((record) => record.sessions > 0);
}

/** Records that a (new) workout beats compared with earlier workouts. */
export function newRecordsInWorkout(workout, previousWorkouts = []) {
  const before = new Map(personalRecords(previousWorkouts).map((record) => [record.key, record]));
  const [after] = [personalRecords([workout])];
  const results = [];
  for (const record of after) {
    const previous = before.get(record.key);
    if (!previous) continue; // first time doing an exercise is not a "record"
    if (record.maxWeight && record.maxWeight.value > (previous.maxWeight?.value || 0)) {
      results.push({ name: record.name, type: 'Heaviest weight', value: record.maxWeight.value, unit: 'weight' });
    } else if (record.bestOneRepMax && record.bestOneRepMax.value > (previous.bestOneRepMax?.value || 0) + 0.01) {
      results.push({ name: record.name, type: 'Best estimated 1RM', value: record.bestOneRepMax.value, unit: 'weight' });
    }
    if (record.maxReps && !record.maxWeight && record.maxReps.value > (previous.maxReps?.value || 0)) {
      results.push({ name: record.name, type: 'Most reps', value: record.maxReps.value, unit: 'reps' });
    }
    if (record.longestHold && record.longestHold.value > (previous.longestHold?.value || 0)) {
      results.push({ name: record.name, type: 'Longest hold', value: record.longestHold.value, unit: 'seconds' });
    }
  }
  return results;
}

export function exerciseHistory(workouts = [], name = '') {
  const key = exerciseKey(name);
  const rows = [];
  for (const workout of sortByDateAscending(workouts)) {
    const entries = (workout.exercises || []).filter((exercise) => exerciseKey(exercise.name) === key);
    if (!entries.length) continue;
    const done = entries.flatMap((exercise) => (exercise.sets || []).filter(isCompleted));
    if (!done.length) continue;
    const topSet = done.reduce((best, set) => (
      estimateOneRepMax(set.weight, set.reps) > estimateOneRepMax(best.weight, best.reps)
        || ((Number(set.weight) || 0) === (Number(best.weight) || 0) && (Number(set.reps) || 0) > (Number(best.reps) || 0))
        ? set : best
    ), done[0]);
    rows.push({
      workoutId: workout.id,
      date: workout.date,
      workoutName: workout.name,
      sets: done.length,
      reps: done.reduce((total, set) => total + (Number(set.reps) || 0), 0),
      volume: done.reduce((total, set) => total + setVolume(set), 0),
      maxWeight: Math.max(0, ...done.map((set) => Number(set.weight) || 0)),
      bestOneRepMax: Math.max(0, ...done.map((set) => estimateOneRepMax(set.weight, set.reps))),
      maxDuration: Math.max(0, ...done.map((set) => Number(set.durationSeconds) || 0)),
      topSet,
      allSets: done,
    });
  }
  return rows;
}

/** Exercise names ordered by how often they were trained (most frequent first). */
export function trainedExercises(workouts = []) {
  const counts = new Map();
  for (const workout of workouts) {
    for (const exercise of workout.exercises || []) {
      if (!(exercise.sets || []).some(isCompleted)) continue;
      const key = exerciseKey(exercise.name);
      const entry = counts.get(key) || { name: exercise.name, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Previous performance of an exercise (most recent completed sets), used as hints while logging. */
export function lastPerformance(workouts = [], name = '') {
  const history = exerciseHistory(workouts, name);
  return history.at(-1) || null;
}

export function computeAchievements(workouts = [], today = new Date()) {
  const summary = summarize(workouts);
  const streaks = computeStreaks(workouts, today);
  const records = personalRecords(workouts);
  const longestWorkout = Math.max(0, ...workouts.map((workout) => Number(workout.duration) || 0));
  const definitions = [
    { id: 'first', title: 'First Step', description: 'Complete your first workout', icon: 'star', progress: summary.workouts, target: 1 },
    { id: 'ten', title: 'Getting Going', description: 'Complete 10 workouts', icon: 'target', progress: summary.workouts, target: 10 },
    { id: 'fifty', title: 'Committed', description: 'Complete 50 workouts', icon: 'trophy', progress: summary.workouts, target: 50 },
    { id: 'hundred', title: 'Century Club', description: 'Complete 100 workouts', icon: 'trophy', progress: summary.workouts, target: 100 },
    { id: 'streak3', title: 'On a Roll', description: 'Train 3 days in a row', icon: 'flame', progress: streaks.longest, target: 3 },
    { id: 'streak7', title: 'On Fire', description: 'Train 7 days in a row', icon: 'flame', progress: streaks.longest, target: 7 },
    { id: 'weeks4', title: 'Healthy Habit', description: 'Train at least once a week for 4 weeks in a row', icon: 'heart', progress: streaks.weekly, target: 4 },
    { id: 'hour', title: 'Power Hour', description: 'Finish a workout lasting 60 minutes', icon: 'clock', progress: longestWorkout, target: 60 },
    { id: 'minutes1000', title: 'Time Well Spent', description: 'Log 1,000 active minutes', icon: 'clock', progress: summary.minutes, target: 1000 },
    { id: 'sets500', title: 'Set Stacker', description: 'Complete 500 sets', icon: 'layers', progress: summary.sets, target: 500 },
    { id: 'volume10t', title: 'Ten Tonne Club', description: 'Lift 10,000 kg of total volume', icon: 'dumbbell', progress: Math.round(summary.volume), target: 10000 },
    { id: 'variety', title: 'Explorer', description: 'Train 15 different exercises', icon: 'library', progress: records.length, target: 15 },
  ];
  return definitions.map((item) => ({
    ...item,
    progress: Math.min(item.progress, item.target),
    unlocked: item.progress >= item.target,
  }));
}
