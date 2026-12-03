import { dbNow, query, readDatabaseTime } from '../config/database.js';
import { Notification, NotificationPreference } from '../models/index.js';
import { notFound } from '../utils/HttpError.js';
import { getWeekStart, getZonedDateParts, isValidTimeZone, shiftDateKey, toTimestamp } from '../utils/dates.js';

export async function getPreferences(userId, requestedTimeZone) {
  const serverTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const timeZone = isValidTimeZone(requestedTimeZone) ? requestedTimeZone : serverTimeZone;
  await NotificationPreference.bulkCreate([{ user_id: userId, time_zone: timeZone }], { updateOnDuplicate: ['time_zone'] });
  const preferences = await NotificationPreference.findByPk(userId);
  return {
    missedWorkoutTime: preferences.missed_workout_time,
    streakReminderTime: preferences.streak_reminder_time,
    hydrationEnabled: preferences.hydration_enabled,
    hydrationIntervalHours: preferences.hydration_interval_hours,
    timeZone: preferences.time_zone,
  };
}

export async function savePreferences(userId, preferences) {
  await NotificationPreference.upsert({
    user_id: userId,
    missed_workout_time: preferences.missedWorkoutTime,
    streak_reminder_time: preferences.streakReminderTime,
    hydration_enabled: preferences.hydrationEnabled,
    hydration_interval_hours: preferences.hydrationIntervalHours,
    time_zone: preferences.timeZone,
  });
  return preferences;
}

export async function listNotifications(userId) {
  const [rows, unreadCount] = await Promise.all([
    Notification.findAll({ where: { user_id: userId }, order: [['created_at', 'DESC'], ['id', 'DESC']], limit: 50 }),
    Notification.count({ where: { user_id: userId, read_at: null } }),
  ]);
  return {
    notifications: rows.map(({ id, type, title, message, read_at: readAt, created_at: createdAt }) => ({
      id, type, title, message, readAt: toTimestamp(readAt), createdAt: toTimestamp(createdAt),
    })),
    unreadCount,
  };
}

const markRead = (where) => Notification.update({ read_at: dbNow }, { where: { ...where, read_at: null } });

export const markAllRead = (userId) => markRead({ user_id: userId });

export async function markNotificationRead(userId, id) {
  const [changes] = await markRead({ id, user_id: userId });
  if (!changes && !await Notification.count({ where: { id, user_id: userId } })) throw notFound('Notification not found.');
}

function minutesSinceMidnight(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Returns false when this notification was already sent (same dedupe key). */
async function insertNotification({ userId, type, title, message, dedupeKey }, transaction = undefined) {
  const rows = await query(`
    INSERT INTO public.notification (user_id, type, title, message, dedupe_key)
    VALUES ($userId, $type, $title, $message, $dedupeKey)
    ON CONFLICT (user_id, dedupe_key) DO NOTHING
    RETURNING id
  `, { userId, type, title, message, dedupeKey }, transaction);
  return rows.length > 0;
}

export async function createWeeklyGoalNotification(userId, workoutDate, transaction = undefined) {
  const [profile] = await query('SELECT days FROM public.user_fitness_profile WHERE user_id = $userId', { userId }, transaction);
  const targetWorkouts = Number(profile?.days?.match(/\d+/)?.[0]);
  if (!Number.isInteger(targetWorkouts) || targetWorkouts < 1) return false;

  const weekStart = getWeekStart(String(workoutDate).slice(0, 10));
  const weekEnd = shiftDateKey(weekStart, 7);
  const [{ count }] = await query(`
    SELECT COUNT(*)::int AS count
    FROM public.workout_session
    WHERE user_id = $userId AND date >= $weekStart::timestamptz AND date < $weekEnd::timestamptz
  `, { userId, weekStart: `${weekStart}T00:00:00Z`, weekEnd: `${weekEnd}T00:00:00Z` }, transaction);
  if (count < targetWorkouts) return false;

  return insertNotification({
    userId,
    type: 'achievement',
    title: 'Weekly workout goal complete',
    message: `You completed your goal of ${targetWorkouts} workouts this week. Great work!`,
    dedupeKey: `weekly-goal:${weekStart}`,
  }, transaction);
}

/** `at` is for tests; normally the time comes from PostgreSQL. */
export async function runScheduledNotificationChecks(at = null) {
  const now = at ?? await readDatabaseTime();
  const users = await query(`
    SELECT u.id AS "userId",
      preferences.missed_workout_time AS "missedWorkoutTime",
      preferences.streak_reminder_time AS "streakReminderTime",
      preferences.hydration_enabled AS "hydrationEnabled",
      preferences.hydration_interval_hours AS "hydrationIntervalHours",
      preferences.time_zone AS "timeZone",
      plans.plan
    FROM auth.user u
    LEFT JOIN public.notification_preference preferences ON preferences.user_id = u.id
    LEFT JOIN public.user_generated_workout_plan plans ON plans.user_id = u.id
  `);
  const workoutDatesByUser = new Map();
  for (const { userId, date } of await query(`
    SELECT DISTINCT user_id AS "userId", to_char(date AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date FROM public.workout_session
  `)) {
    if (!workoutDatesByUser.has(userId)) workoutDatesByUser.set(userId, new Set());
    workoutDatesByUser.get(userId).add(date);
  }

  for (const user of users) {
    const timeZone = isValidTimeZone(user.timeZone) ? user.timeZone : 'UTC';
    const localNow = getZonedDateParts(now, timeZone);
    const currentMinute = localNow.hour * 60 + localNow.minute;
    const workoutDates = workoutDatesByUser.get(user.userId) ?? new Set();
    const hasWorkoutToday = workoutDates.has(localNow.date);

    if (user.plan && !hasWorkoutToday) {
      const plannedSessions = user.plan.sessions || [];
      const session = plannedSessions.find((item) => item.day === localNow.weekday);
      if (session && currentMinute >= minutesSinceMidnight(user.missedWorkoutTime || '18:00')) {
        await insertNotification({
          userId: user.userId,
          type: 'missed-workout',
          title: 'Scheduled workout missed',
          message: `You had ${session.name} scheduled today. Log a workout to keep your plan on track.`,
          dedupeKey: `missed-workout:${localNow.date}`,
        });
      }
    }

    if (!hasWorkoutToday && currentMinute >= minutesSinceMidnight(user.streakReminderTime || '21:00')) {
      let activeStreak = 0;
      let streakDate = shiftDateKey(localNow.date, -1);
      while (workoutDates.has(streakDate)) {
        activeStreak += 1;
        streakDate = shiftDateKey(streakDate, -1);
      }

      if (activeStreak > 0) {
        await insertNotification({
          userId: user.userId,
          type: 'streak',
          title: 'Protect your workout streak',
          message: `Your ${activeStreak}-day streak is at risk. Log a workout today to keep it going.`,
          dedupeKey: `streak-protection:${localNow.date}`,
        });
      }
    }

    const hydrationInterval = user.hydrationIntervalHours || 2;
    const isHydrationTime = user.hydrationEnabled
      && localNow.hour >= 8
      && localNow.hour <= 20
      && localNow.minute === 0
      && (localNow.hour - 8) % hydrationInterval === 0;
    if (isHydrationTime) {
      const hour = String(localNow.hour).padStart(2, '0');
      await insertNotification({
        userId: user.userId,
        type: 'hydration',
        title: 'Time for a hydration break',
        message: 'Take a moment to drink some water and check in with how you feel.',
        dedupeKey: `hydration:${localNow.date}:${hour}`,
      });
    }
  }
}
