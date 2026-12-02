import { isValidDateKey } from '../utils/validation.js';

export function validateChallenge(body) {
  const { targetWorkouts, lengthDays = 30, startDate } = body ?? {};
  if (!Number.isInteger(targetWorkouts) || targetWorkouts < 1 || targetWorkouts > 200) {
    return { error: 'Choose a target between 1 and 200 workouts.' };
  }
  if (!Number.isInteger(lengthDays) || lengthDays < 7 || lengthDays > 120) return { error: 'Goal length must be 7 to 120 days.' };
  if (!isValidDateKey(startDate)) return { error: 'Start date must use the YYYY-MM-DD format.' };
  return { value: { targetWorkouts, lengthDays, startDate } };
}
