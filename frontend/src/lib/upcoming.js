import { addDays, localDateKey, workoutDateKey } from './format.js';
import { MUSCLE_GROUPS, groupsForExercise } from './muscles.js';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const weekdayOf = (date) => WEEKDAYS[(date.getDay() + 6) % 7];

/**
 * The next `days` days starting today, with what is planned on each:
 * generated-plan sessions and scheduled routines, plus whether a workout was logged.
 */
export function upcomingDays({ today = new Date(), days = 7, planSessions = [], routines = [], workouts = [] } = {}) {
  const loggedDays = new Set(workouts.map((workout) => workoutDateKey(workout.date)).filter(Boolean));
  return Array.from({ length: days }, (_, offset) => {
    const date = addDays(new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12), offset);
    const weekday = weekdayOf(date);
    const items = [
      ...planSessions.filter((session) => session.day === weekday).map((session) => ({
        kind: 'plan', id: session.id, name: session.name, exerciseCount: session.exercises.length, time: null, source: session,
      })),
      ...routines.filter((routine) => routine.days?.includes(weekday)).map((routine) => ({
        kind: 'routine', id: routine.id, name: routine.name, exerciseCount: routine.exercises.length, time: routine.time || null, source: routine,
      })),
    ].sort((a, b) => String(a.time || '99').localeCompare(String(b.time || '99')));
    const key = localDateKey(date);
    return { date, key, weekday, offset, isToday: offset === 0, isTomorrow: offset === 1, items, done: loggedDays.has(key) };
  });
}

// When several muscles are equally neglected, suggest the bigger groups first.
const PRIORITY = ['back', 'chest', 'quadriceps', 'hamstrings', 'glutes', 'shoulders', 'core', 'biceps', 'triceps', 'calves', 'adductors', 'forearms'];

/** Muscle groups trained longest ago (never trained first). Returns [{ id, label, daysSince }]. */
export function neglectedMuscleGroups(workouts = [], today = new Date(), count = 2) {
  const lastTrained = {};
  for (const workout of workouts) {
    const key = workoutDateKey(workout.date);
    if (!key) continue;
    for (const exercise of workout.exercises || []) {
      if (!(exercise.sets || []).some((set) => set.completed)) continue;
      for (const group of groupsForExercise(exercise)) {
        if (!lastTrained[group] || key > lastTrained[group]) lastTrained[group] = key;
      }
    }
  }
  const todayNoon = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  const daysSince = (key) => (key ? Math.round((todayNoon - new Date(`${key}T12:00:00`)) / 86400000) : Number.POSITIVE_INFINITY);
  return MUSCLE_GROUPS
    .map((group) => ({ id: group.id, label: group.label, daysSince: daysSince(lastTrained[group.id]) }))
    .sort((a, b) => b.daysSince - a.daysSince || PRIORITY.indexOf(a.id) - PRIORITY.indexOf(b.id))
    .slice(0, count);
}
