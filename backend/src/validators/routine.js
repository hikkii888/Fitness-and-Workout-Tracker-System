import { WEEKDAY_NAMES } from '../utils/constants.js';
import { hasOnly, isNonEmptyString, isOptionalString, isSupersetGroup, isValidClockTime } from '../utils/validation.js';

const routineExerciseFields = ['name', 'exerciseId', 'category', 'muscle', 'supersetGroup', 'sets', 'reps', 'restSeconds', 'images'];

export function validateRoutine(body) {
  const { name, notes = '', exercises, days = [], time = null } = body;
  if (!isNonEmptyString(name, 80)) return { error: 'Routine name must be 1 to 80 characters.' };
  if (time !== null && !isValidClockTime(time)) return { error: 'Routine time must look like 18:30.' };
  if (!Array.isArray(days) || days.some((day) => !WEEKDAY_NAMES.includes(day))) {
    return { error: 'Scheduled days must be weekday names, e.g. "Monday".' };
  }
  if (!isOptionalString(notes, 1000)) return { error: 'Notes must be at most 1000 characters.' };
  if (!Array.isArray(exercises) || exercises.length < 1 || exercises.length > 30) {
    return { error: 'Add between 1 and 30 exercises to the routine.' };
  }
  const normalized = [];
  for (const exercise of exercises) {
    const restSeconds = exercise?.restSeconds ?? 90;
    if (!isNonEmptyString(exercise?.name, 120)
      || !Number.isInteger(exercise.sets) || exercise.sets < 1 || exercise.sets > 10
      || !isNonEmptyString(exercise.reps, 40)
      || !Number.isInteger(restSeconds) || restSeconds < 0 || restSeconds > 600
      || !isOptionalString(exercise.exerciseId, 160) || !isOptionalString(exercise.category, 60)
      || !isOptionalString(exercise.muscle, 300)
      || ((exercise.supersetGroup ?? null) !== null && !isSupersetGroup(exercise.supersetGroup))
      || (exercise.images !== undefined && (!Array.isArray(exercise.images) || exercise.images.length > 2
        || !exercise.images.every((image) => isNonEmptyString(image, 200))))) {
      return { error: 'Each routine exercise needs a name, 1–10 sets, a target (e.g. "10 reps"), and a rest time up to 600 seconds.' };
    }
    if (!hasOnly(exercise, routineExerciseFields)) return { error: 'A routine exercise has an unknown field.' };
    normalized.push({
      name: exercise.name.trim(),
      exerciseId: exercise.exerciseId?.trim() || null,
      category: exercise.category?.trim() || null,
      muscle: exercise.muscle?.trim() || null,
      supersetGroup: exercise.supersetGroup || null,
      sets: exercise.sets,
      reps: exercise.reps.trim(),
      restSeconds,
      images: exercise.images || [],
    });
  }
  const scheduledDays = WEEKDAY_NAMES.filter((day) => days.includes(day));
  return { value: { name: name.trim(), notes: notes?.trim() || '', exercises: normalized, days: scheduledDays, time } };
}
validateRoutine.fields = ['name', 'notes', 'exercises', 'days', 'time'];
