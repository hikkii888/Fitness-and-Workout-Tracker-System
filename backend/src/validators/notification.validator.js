import { isValidTimeZone } from '../utils/timeZone.js';
import { isValidClockTime } from '../utils/validation.js';

export function validateNotificationPreferences(body) {
  const { missedWorkoutTime, streakReminderTime, hydrationEnabled, hydrationIntervalHours, timeZone } = body ?? {};
  if (!isValidClockTime(missedWorkoutTime)
    || !isValidClockTime(streakReminderTime)
    || typeof hydrationEnabled !== 'boolean'
    || ![1, 2, 3, 4, 6].includes(hydrationIntervalHours)
    || !isValidTimeZone(timeZone)) {
    return { error: 'Provide valid reminder times, a hydration interval, and a time zone.' };
  }
  return { value: { missedWorkoutTime, streakReminderTime, hydrationEnabled, hydrationIntervalHours, timeZone } };
}
