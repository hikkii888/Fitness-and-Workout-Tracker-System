import { readDatabaseTime, sequelize } from '../config/database.js';
import { Workout, WorkoutExercise, WorkoutSet } from '../models/index.js';
import { notFound } from '../utils/HttpError.js';
import { trackEvent } from './activity.js';
import { createWeeklyGoalNotification } from './notification.js';

const toWorkout = (row) => ({
  id: row.id,
  name: row.name,
  date: row.date.toISOString(),
  duration: row.duration,
  status: row.status,
  difficulty: row.difficulty,
  feltPain: row.felt_pain,
  notes: row.notes || '',
  exercises: row.exercises.map((exercise) => ({
    name: exercise.exercise_name,
    exerciseId: exercise.exercise_id,
    category: exercise.category,
    muscles: exercise.muscles,
    notes: exercise.notes || '',
    supersetGroup: exercise.superset_group,
    sets: exercise.sets.map((set) => ({
      completed: set.completed,
      reps: set.reps,
      weight: set.weight_kg,
      durationSeconds: set.duration_seconds,
      ...(set.rpe === null ? {} : { rpe: set.rpe }),
    })),
  })),
});

/** A user's workouts, newest first, with exercises and sets in logged order. */
export async function listWorkouts(userId, where = {}) {
  const exercises = { model: WorkoutExercise, as: 'exercises' };
  const sets = { model: WorkoutSet, as: 'sets' };
  const rows = await Workout.findAll({
    where: { ...where, user_id: userId },
    include: [{ ...exercises, include: [sets] }],
    order: [['date', 'DESC'], ['id', 'DESC'], [exercises, 'id', 'ASC'], [exercises, sets, 'position', 'ASC']],
  });
  return rows.map(toWorkout);
}

export async function getWorkout(userId, id) {
  const [workout] = await listWorkouts(userId, { id });
  if (!workout) throw notFound('Workout not found.');
  return workout;
}

async function insertExercises(sessionId, exercises, transaction) {
  const rows = await WorkoutExercise.bulkCreate(exercises.map((exercise) => ({
    session_id: sessionId,
    exercise_name: exercise.name,
    exercise_id: exercise.exerciseId,
    category: exercise.category,
    muscles: exercise.muscles,
    notes: exercise.notes,
    superset_group: exercise.supersetGroup,
  })), { transaction });
  await WorkoutSet.bulkCreate(exercises.flatMap((exercise, index) => exercise.sets.map((set, position) => ({
    session_exercise_id: rows[index].id,
    position,
    completed: set.completed,
    reps: set.reps,
    weight_kg: set.weight,
    duration_seconds: set.durationSeconds,
    rpe: set.rpe ?? null,
  }))), { transaction });
}

export async function createWorkout(userId, { workout, exercises }) {
  const { id } = await sequelize.transaction(async (transaction) => {
    // The workout started `duration` minutes before it is saved, on PostgreSQL's clock.
    const date = new Date((await readDatabaseTime(transaction)).getTime() - workout.duration * 60 * 1000);
    const row = await Workout.create({ ...workout, date, user_id: userId }, { transaction });
    await insertExercises(row.id, exercises, transaction);
    await createWeeklyGoalNotification(userId, date.toISOString(), transaction);
    return row;
  });
  trackEvent('workout_saved', userId, { exercises: exercises.length });
  return getWorkout(userId, id);
}

/** Sent exercises replace the stored ones; `exercises: null` keeps them. */
export async function updateWorkout(userId, id, { workout, exercises }) {
  await sequelize.transaction(async (transaction) => {
    const [changes] = await Workout.update(workout, { where: { id, user_id: userId }, transaction });
    if (!changes) throw notFound('Workout not found.');
    if (!exercises) return;
    await WorkoutExercise.destroy({ where: { session_id: id }, transaction });
    await insertExercises(id, exercises, transaction);
  });
  return getWorkout(userId, id);
}

export async function deleteWorkout(userId, id) {
  const changes = await Workout.destroy({ where: { id, user_id: userId } });
  if (!changes) throw notFound('Workout not found.');
}
