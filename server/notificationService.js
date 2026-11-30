export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function getZonedDateParts(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).map(({ type, value }) => [type, value]));

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

function shiftDateKey(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getWeekStart(dateKey) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  return shiftDateKey(dateKey, -mondayOffset);
}

function minutesSinceMidnight(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function insertNotification(database, { userId, type, title, message, dedupeKey }) {
  return database.prepare(`
    INSERT OR IGNORE INTO notifications (user_id, type, title, message, dedupe_key)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, type, title, message, dedupeKey).changes > 0;
}

export function createWeeklyGoalNotification(database, userId, workoutDate) {
  const profile = database.prepare(
    'SELECT days FROM user_fitness_profiles WHERE user_id = ?',
  ).get(userId);
  const targetWorkouts = Number(profile?.days?.match(/\d+/)?.[0]);
  if (!Number.isInteger(targetWorkouts) || targetWorkouts < 1) return false;

  const dateKey = String(workoutDate).slice(0, 10);
  const weekStart = getWeekStart(dateKey);
  const weekEnd = shiftDateKey(weekStart, 7);
  const completedWorkouts = database.prepare(`
    SELECT COUNT(*) AS count
    FROM workout_sessions
    WHERE user_id = ? AND substr(date, 1, 10) >= ? AND substr(date, 1, 10) < ?
  `).get(userId, weekStart, weekEnd).count;
  if (completedWorkouts < targetWorkouts) return false;

  return insertNotification(database, {
    userId,
    type: 'achievement',
    title: 'Weekly workout goal complete',
    message: `You completed your goal of ${targetWorkouts} workouts this week. Great work!`,
    dedupeKey: `weekly-goal:${weekStart}`,
  });
}

export function runScheduledNotificationChecks(database, now = new Date()) {
  const users = database.prepare(`
    SELECT u.id AS userId,
      preferences.missed_workout_time AS missedWorkoutTime,
      preferences.streak_reminder_time AS streakReminderTime,
      preferences.hydration_enabled AS hydrationEnabled,
      preferences.hydration_interval_hours AS hydrationIntervalHours,
      preferences.time_zone AS timeZone,
      plans.plan_json AS planJson
    FROM users u
    LEFT JOIN notification_preferences preferences ON preferences.user_id = u.id
    LEFT JOIN user_generated_workout_plans plans ON plans.user_id = u.id
  `).all();

  for (const user of users) {
    const timeZone = isValidTimeZone(user.timeZone) ? user.timeZone : 'UTC';
    const localNow = getZonedDateParts(now, timeZone);
    const currentMinute = localNow.hour * 60 + localNow.minute;
    const workoutDates = new Set(database.prepare(`
      SELECT DISTINCT substr(date, 1, 10) AS date
      FROM workout_sessions
      WHERE user_id = ?
    `).all(user.userId).map((row) => row.date));
    const hasWorkoutToday = workoutDates.has(localNow.date);

    if (user.planJson && !hasWorkoutToday) {
      const plannedSessions = JSON.parse(user.planJson).sessions || [];
      const session = plannedSessions.find((item) => item.day === localNow.weekday);
      if (session && currentMinute >= minutesSinceMidnight(user.missedWorkoutTime || '18:00')) {
        insertNotification(database, {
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
        insertNotification(database, {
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
      insertNotification(database, {
        userId: user.userId,
        type: 'hydration',
        title: 'Time for a hydration break',
        message: 'Take a moment to drink some water and check in with how you feel.',
        dedupeKey: `hydration:${localNow.date}:${hour}`,
      });
    }
  }
}
