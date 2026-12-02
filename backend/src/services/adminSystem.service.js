import { query, sequelize } from '../config/database.js';
import { env } from '../config/env.js';
import { DAY_MS } from '../utils/constants.js';
import { recordAudit } from './activity.service.js';
import { clearCache } from './exerciseApi.service.js';
import { getSettings, saveSettings } from './settings.service.js';

/** Monday 00:00 (local server time) of the week that contains `date`. */
function weekStart(date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}
const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export async function getStatus() {
  const [tables] = await query(`
    SELECT (SELECT COUNT(*) FROM users)::int AS users,
      (SELECT COUNT(*) FROM workout_sessions)::int AS workout_sessions,
      (SELECT COUNT(*) FROM audit_logs)::int AS audit_logs,
      (SELECT COUNT(*) FROM announcements)::int AS announcements,
      (SELECT COUNT(*) FROM feedback)::int AS feedback,
      (SELECT COUNT(*) FROM events)::int AS events,
      (SELECT COUNT(*) FROM api_usage)::int AS api_usage,
      (SELECT COUNT(*) FROM settings)::int AS settings
  `);
  return {
    database: { connected: true, name: sequelize.getDatabaseName(), tables },
    exerciseApiKey: Boolean(env.exerciseApiKey),
  };
}

export async function getAnalytics() {
  const now = new Date();
  const since = (days) => new Date(now.getTime() - days * DAY_MS);

  const firstWeek = weekStart(since(11 * 7));
  const signups = new Map(Array.from({ length: 12 }, (_, index) => [dateKey(new Date(firstWeek.getTime() + index * 7 * DAY_MS)), 0]));
  for (const { created_at: createdAt } of await query('SELECT created_at FROM users WHERE created_at >= $firstWeek', { firstWeek })) {
    const key = dateKey(weekStart(createdAt));
    if (signups.has(key)) signups.set(key, signups.get(key) + 1);
  }

  const firstDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
  const workoutsByDay = new Map(Array.from({ length: 30 }, (_, index) => [dateKey(new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + index)), 0]));
  for (const { date } of await query('SELECT date FROM workout_sessions WHERE date >= $firstDay', { firstDay })) {
    const key = dateKey(date);
    if (workoutsByDay.has(key)) workoutsByDay.set(key, workoutsByDay.get(key) + 1);
  }

  const count = async (sql, days) => (await query(sql, { since: since(days) }))[0].count;
  const activeMembers = (days) => count('SELECT COUNT(DISTINCT user_id)::int AS count FROM workout_sessions WHERE date >= $since', days);
  const signedIn = (days) => count(`
    SELECT COUNT(DISTINCT user_id)::int AS count FROM events WHERE type IN ('login', 'signup') AND at >= $since
  `, days);
  const [totals] = await query(`
    SELECT (SELECT COUNT(*) FROM users)::int AS members,
      (SELECT COUNT(*) FROM users WHERE disabled_at IS NOT NULL)::int AS disabled,
      (SELECT COUNT(*) FROM workout_sessions)::int AS workouts,
      (SELECT COUNT(*) FROM user_challenges)::int AS "challengesStarted",
      (SELECT COUNT(*) FROM user_challenges
        WHERE ended_at IS NULL AND start_date + length_days >= (now() AT TIME ZONE 'UTC')::date)::int AS "challengesActive"
  `);
  return {
    totals,
    activeMembers7: await activeMembers(7),
    activeMembers30: await activeMembers(30),
    signupsByWeek: [...signups].map(([week, total]) => ({ week, count: total })),
    workoutsByDay: [...workoutsByDay].map(([day, total]) => ({ day, count: total })),
    topExercises: await query(`
      SELECT MIN(e.exercise_name COLLATE "C") AS label, COUNT(*)::int AS count
      FROM session_exercises e JOIN workout_sessions w ON w.id = e.session_id
      WHERE w.date >= $since GROUP BY lower(e.exercise_name) ORDER BY count DESC, label LIMIT 10
    `, { since: since(30) }),
    goals: await query('SELECT goal AS label, COUNT(*)::int AS count FROM user_fitness_profiles GROUP BY goal ORDER BY count DESC'),
    splits: await query('SELECT split AS label, COUNT(*)::int AS count FROM user_fitness_profiles GROUP BY split ORDER BY count DESC'),
    usage: {
      signedIn7: await signedIn(7),
      signedIn30: await signedIn(30),
      eventsByType: await query('SELECT type AS label, COUNT(*)::int AS count FROM events WHERE at >= $since GROUP BY type ORDER BY count DESC', { since: since(30) }),
    },
  };
}

export async function getApiUsage() {
  const days = await query('SELECT date, hit, miss, stale, error FROM api_usage ORDER BY date DESC LIMIT 14');
  const [cache] = await query('SELECT COUNT(*)::int AS entries, MIN(fetched_at) AS oldest FROM exercise_api_cache');
  return {
    keyConfigured: Boolean(env.exerciseApiKey),
    dailyLimit: 100,
    days,
    cache: { entries: cache.entries, oldest: cache.oldest?.getTime() ?? null },
  };
}

export async function clearApiCache(admin) {
  const cleared = await clearCache();
  await recordAudit(admin, 'api_cache.clear', {}, { entries: cleared });
  return { cleared };
}

export async function updateSettings(admin, patch) {
  const before = getSettings();
  const after = await saveSettings(patch);
  await recordAudit(admin, 'settings.update', {}, { before, after });
  return after;
}

export function listAudit({ action, before, limit }) {
  return query(`
    SELECT id, at, action, admin_id AS "adminId", admin_email AS "adminEmail", target, details
    FROM audit_logs
    WHERE ($action = '' OR action = $action) AND ($before::timestamptz IS NULL OR at < $before::timestamptz)
    ORDER BY at DESC LIMIT $limit
  `, { action, before, limit });
}
