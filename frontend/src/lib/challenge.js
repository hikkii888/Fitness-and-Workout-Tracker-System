import { addDays, localDateKey, workoutDateKey } from './format.js';

/**
 * Progress for a workout goal such as "12 workouts in 30 days".
 * Counts workouts whose date falls inside [startDate, startDate + lengthDays).
 */
export function challengeProgress(challenge, workouts = [], today = new Date()) {
  if (!challenge) return null;
  const start = new Date(`${challenge.startDate}T12:00:00`);
  const length = challenge.lengthDays || 30;
  const end = addDays(start, length - 1);
  const startKey = challenge.startDate;
  const endKey = localDateKey(end);
  const todayKey = localDateKey(today);

  const perDay = new Map();
  for (const workout of workouts) {
    const key = workoutDateKey(workout.date);
    if (!key || key < startKey || key > endKey) continue;
    perDay.set(key, (perDay.get(key) || 0) + 1);
  }
  const done = [...perDay.values()].reduce((total, count) => total + count, 0);
  const target = challenge.targetWorkouts;
  const daysElapsed = Math.min(length, Math.max(0, Math.round((new Date(`${todayKey}T12:00:00`) - start) / 86400000) + 1));
  const daysLeft = Math.max(0, length - daysElapsed);
  const remaining = Math.max(0, target - done);
  const expectedByNow = (target * daysElapsed) / length;
  const status = done >= target ? 'complete' : todayKey > endKey ? 'expired' : todayKey < startKey ? 'upcoming' : 'active';

  return {
    start,
    end,
    startKey,
    endKey,
    target,
    done,
    remaining,
    percent: Math.min(100, Math.round((done / target) * 100)),
    daysElapsed,
    daysLeft,
    status,
    onTrack: done >= Math.floor(expectedByNow),
    // Workouts per week needed for the rest of the goal (rounded up to one decimal).
    neededPerWeek: daysLeft > 0 ? Math.ceil((remaining / daysLeft) * 7 * 10) / 10 : remaining,
    calendar: Array.from({ length }, (_, index) => {
      const date = addDays(start, index);
      const key = localDateKey(date);
      return { key, date, count: perDay.get(key) || 0, isToday: key === todayKey, future: key > todayKey };
    }),
  };
}
