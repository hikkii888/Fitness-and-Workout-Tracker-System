import { query } from '../config/database.js';
import { getWorkoutPlan } from './plan.service.js';

const exerciseColumns = 'e.id, e.name, e.category, e.level, e.equipment, e.target_muscle_group AS "targetMuscleGroup"';

function popularExercises(userId) {
  return query(`
    SELECT ${exerciseColumns},
      (
        (SELECT COUNT(*) FROM user_favorite_exercises favorites WHERE favorites.exercise_id = e.id)
        + (SELECT COUNT(*) FROM user_plan_exercises planned WHERE planned.exercise_id = e.id)
      )::int AS popularity
    FROM exercises e
    WHERE e.owner_id IS NULL OR e.owner_id = $userId
    ORDER BY popularity DESC, lower(e.name) COLLATE "C"
    LIMIT 6
  `, { userId });
}

function searchExercises(userId, term) {
  return query(`
    SELECT ${exerciseColumns}
    FROM exercises e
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
    FROM workout_sessions s
    LEFT JOIN session_exercises se ON se.session_id = s.id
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
