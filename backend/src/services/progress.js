import { query, readDatabaseTime } from '../config/database.js';
import { listBodyMeasurements, listBodyWeights } from './body.js';
import { listExercises } from './exercise.js';
import { getFitnessGoal, getWorkoutPlan } from './plan.js';
import { listRoutines } from './routine.js';
import { publicUser } from './user.js';
import { listWorkouts } from './workout.js';

/** Workouts, minutes and completed reps for the last 8 weeks (UTC, Monday first). */
export function getProgressStats(userId) {
  return query(`
    SELECT to_char(weeks.week, 'YYYY-MM-DD') AS week,
      COUNT(s.id)::int AS workouts,
      COALESCE(SUM(s.duration), 0)::int AS minutes,
      COALESCE(SUM((
        SELECT SUM(ws.reps)
        FROM public.session_exercise se JOIN public.workout_set ws ON ws.session_exercise_id = se.id
        WHERE se.session_id = s.id AND ws.completed
      )), 0)::int AS reps
    FROM generate_series(
      date_trunc('week', now() AT TIME ZONE 'UTC') - interval '7 weeks', date_trunc('week', now() AT TIME ZONE 'UTC'), interval '1 week'
    ) AS weeks(week)
    LEFT JOIN public.workout_session s
      ON s.user_id = $userId AND date_trunc('week', s.date AT TIME ZONE 'UTC') = weeks.week
    GROUP BY weeks.week
    ORDER BY weeks.week
  `, { userId });
}

/** Workouts and completed reps per exercise category. */
export function getProgressBalance(userId) {
  return query(`
    SELECT COALESCE(se.category, e.category, 'Other') AS category,
      COUNT(DISTINCT se.session_id)::int AS workouts,
      COALESCE(SUM((
        SELECT SUM(ws.reps) FROM public.workout_set ws WHERE ws.session_exercise_id = se.id AND ws.completed
      )), 0)::int AS volume
    FROM public.session_exercise se
    JOIN public.workout_session s ON s.id = se.session_id AND s.user_id = $userId
    LEFT JOIN public.exercise e ON e.name = se.exercise_name
    GROUP BY 1
    ORDER BY volume DESC, 1
  `, { userId });
}

// Search
const exerciseColumns = 'e.id, e.name, e.category, e.level, e.equipment, e.target_muscle_group AS "targetMuscleGroup"';

function popularExercises(userId) {
  return query(`
    SELECT ${exerciseColumns},
      (
        (SELECT COUNT(*) FROM public.user_favorite_exercise favorites WHERE favorites.exercise_id = e.id)
        + (SELECT COUNT(*) FROM public.user_plan_exercise planned WHERE planned.exercise_id = e.id)
      )::int AS popularity
    FROM public.exercise e
    WHERE e.owner_id IS NULL OR e.owner_id = $userId
    ORDER BY popularity DESC, lower(e.name) COLLATE "C"
    LIMIT 6
  `, { userId });
}

function searchExercises(userId, term) {
  return query(`
    SELECT ${exerciseColumns}
    FROM public.exercise e
    WHERE (e.owner_id IS NULL OR e.owner_id = $userId)
      AND (
        strpos(lower(e.name), $term) > 0
        OR strpos(lower(e.category), $term) > 0
        OR strpos(lower(e.level), $term) > 0
        OR strpos(lower(e.equipment), $term) > 0
        OR strpos(lower(e.target_muscle_group), $term) > 0
      )
    ORDER BY CASE WHEN strpos(lower(e.name), $term) = 1 THEN 0 ELSE 1 END, lower(e.name) COLLATE "C"
    LIMIT 8
  `, { userId, term });
}

async function searchSavedWorkouts(userId, term) {
  const workouts = await query(`
    SELECT s.id, s.name, s.date, s.duration,
      COALESCE(MAX(se.exercise_name COLLATE "C") FILTER (WHERE strpos(lower(se.exercise_name), $term) > 0), '') AS "matchingExercise"
    FROM public.workout_session s
    LEFT JOIN public.session_exercise se ON se.session_id = s.id
    WHERE s.user_id = $userId AND (strpos(lower(s.name), $term) > 0 OR strpos(lower(se.exercise_name), $term) > 0)
    GROUP BY s.id
    ORDER BY s.date DESC, s.id DESC
    LIMIT 6
  `, { userId, term });
  return workouts.map((workout) => ({
    id: `history:${workout.id}`,
    name: workout.name,
    subtitle: [workout.date.toISOString().slice(0, 10), workout.matchingExercise, `${workout.duration} min`].filter(Boolean).join(' · '),
    screen: 'history',
  }));
}

async function searchPlannedWorkouts(userId, term) {
  const plan = await getWorkoutPlan(userId);
  return (plan?.sessions ?? [])
    .filter((session) => {
      const exerciseNames = [
        ...(session.warmup || []),
        ...(session.exercises || []),
        ...(session.cooldown || []),
      ].map((exercise) => exercise.name || '').join(' ');
      return `${session.name} ${session.day} ${session.focus} ${exerciseNames}`.toLowerCase().includes(term);
    })
    .slice(0, 4)
    .map((session, index) => ({
      id: `plan:${session.id || session.day || index}`,
      name: session.name,
      subtitle: [session.day, session.focus].filter(Boolean).join(' · '),
      screen: 'plan',
    }));
}

export async function searchFitnessData(userId, searchTerm) {
  const term = searchTerm.toLowerCase();
  if (!term) return { exercises: [], workouts: [], popularExercises: await popularExercises(userId) };
  const [exercises, planned, saved] = await Promise.all([
    searchExercises(userId, term),
    searchPlannedWorkouts(userId, term),
    searchSavedWorkouts(userId, term),
  ]);
  return { exercises, workouts: [...planned, ...saved].slice(0, 8), popularExercises: [] };
}

// Export
/** Everything stored for the account. */
export async function exportAccount(user) {
  const exercises = await listExercises(user.id);
  return {
    format: 'form-fitness-export',
    version: 1,
    exportedAt: (await readDatabaseTime()).toISOString(),
    account: publicUser(user),
    fitnessGoal: await getFitnessGoal(user.id),
    workoutPlan: await getWorkoutPlan(user.id),
    workouts: await listWorkouts(user.id),
    bodyWeights: await listBodyWeights(user.id),
    bodyMeasurements: await listBodyMeasurements(user.id),
    routines: await listRoutines(user.id, [['id', 'ASC']]),
    customExercises: exercises.filter((exercise) => exercise.isCustom),
    favorites: exercises.filter((exercise) => exercise.isFavorite).map(({ id, name }) => ({ id, name })),
  };
}
