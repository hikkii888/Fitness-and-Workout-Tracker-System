import { DIFFICULTIES } from '../utils/constants.js';
import { isNonEmptyString, isNumberInRange, isOptionalString, parseId } from '../utils/validation.js';

/** Validates and normalizes the exercises/sets of a workout. Returns { error } or { exercises }. */
function normalizeWorkoutExercises(exercises) {
  if (!Array.isArray(exercises) || exercises.length > 100) return { error: 'Provide a list of at most 100 exercises.' };
  const normalized = [];
  for (const exercise of exercises) {
    if (!isNonEmptyString(exercise?.name, 120) || !Array.isArray(exercise.sets) || exercise.sets.length > 50) {
      return { error: 'Each workout exercise needs a name and a sets list (up to 50 sets).' };
    }
    if (!isOptionalString(exercise.exerciseId, 160) || !isOptionalString(exercise.category, 60) || !isOptionalString(exercise.muscles, 300)) {
      return { error: 'Exercise id, category, or muscles are invalid.' };
    }
    if (!isOptionalString(exercise.notes, 500)) return { error: 'Exercise notes must be at most 500 characters.' };
    if (exercise.supersetGroup !== undefined && exercise.supersetGroup !== null
      && !(typeof exercise.supersetGroup === 'string' && /^[A-Za-z0-9-]{1,12}$/.test(exercise.supersetGroup))) {
      return { error: 'Superset group must be a short label.' };
    }
    const sets = [];
    for (const set of exercise.sets) {
      const reps = set?.reps ?? 0;
      const weight = set?.weight ?? null;
      const durationSeconds = set?.durationSeconds ?? null;
      const rpe = set?.rpe ?? null;
      if (!Number.isInteger(reps) || reps < 0 || reps > 1000) return { error: 'Reps must be a whole number from 0 to 1000.' };
      if (rpe !== null && !(isNumberInRange(rpe, 1, 10) && Number.isInteger(rpe * 2))) {
        return { error: 'Effort (RPE) must be between 1 and 10 in half steps.' };
      }
      if (weight !== null && !isNumberInRange(weight, 0, 1000)) return { error: 'Weight must be between 0 and 1000 kg.' };
      if (durationSeconds !== null && (!Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 36000)) {
        return { error: 'Set duration must be between 0 and 36000 seconds.' };
      }
      sets.push({
        completed: Boolean(set?.completed),
        reps,
        weight: weight === null ? null : Math.round(weight * 100) / 100,
        durationSeconds,
        ...(rpe === null ? {} : { rpe }),
      });
    }
    normalized.push({
      name: exercise.name.trim(),
      exerciseId: exercise.exerciseId?.trim() || null,
      category: exercise.category?.trim() || null,
      muscles: exercise.muscles?.trim() || null,
      notes: exercise.notes?.trim() || null,
      supersetGroup: exercise.supersetGroup || null,
      sets,
    });
  }
  return { exercises: normalized };
}

const isInvalidDate = (date) => date !== undefined && (typeof date !== 'string' || Number.isNaN(Date.parse(date)));

export function validateNewWorkout(body) {
  const {
    name, date, duration, status = 'Completed', difficulty = null, feltPain = false, notes = '', exercises = [],
  } = body ?? {};
  if (!isNonEmptyString(name, 120) || !Number.isInteger(duration) || duration < 1 || duration > 1440
    || !['Completed', 'Modified'].includes(status)
    || (difficulty !== null && !DIFFICULTIES.includes(difficulty))
    || typeof feltPain !== 'boolean'
    || !isOptionalString(notes, 2000)
    || isInvalidDate(date)) {
    return { error: 'Provide a valid workout name, date, duration, status, feedback, and exercises list.' };
  }
  const { error, exercises: normalized } = normalizeWorkoutExercises(exercises);
  if (error) return { error };
  return {
    value: {
      workout: {
        name: name.trim(), date: date ? new Date(date) : new Date(), duration, status, difficulty, felt_pain: feltPain, notes: notes?.trim() || null,
      },
      exercises: normalized,
    },
  };
}

/** Fields that were not sent keep their stored value. */
export function validateWorkoutUpdate(body, params) {
  const { name, duration, date, notes, difficulty, exercises } = body ?? {};
  if (!parseId(params.id) || !isNonEmptyString(name, 120) || !Number.isInteger(duration) || duration < 1 || duration > 1440) {
    return { error: 'Provide a valid workout id, name, and duration.' };
  }
  if (isInvalidDate(date)) return { error: 'Date is invalid.' };
  if (!isOptionalString(notes, 2000)) return { error: 'Notes must be at most 2000 characters.' };
  if (difficulty !== undefined && difficulty !== null && !DIFFICULTIES.includes(difficulty)) return { error: 'Difficulty is invalid.' };
  let normalized = null;
  if (exercises !== undefined) {
    const result = normalizeWorkoutExercises(exercises);
    if (result.error) return result;
    normalized = result.exercises;
  }
  return {
    value: {
      workout: {
        name: name.trim(),
        duration,
        ...(date ? { date: new Date(date) } : {}),
        ...(notes === undefined ? {} : { notes: notes?.trim() || null }),
        ...(difficulty === undefined ? {} : { difficulty }),
        ...(normalized ? { status: 'Modified' } : {}),
      },
      exercises: normalized,
    },
  };
}
