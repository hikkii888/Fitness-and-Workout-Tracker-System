import { query, sequelize } from '../config/database.js';
import { env } from '../config/env.js';
import { recordAudit } from './activity.js';
import { clearCache } from './exerciseApi.js';
import { getSettings, saveSettings } from './system.js';

export async function getStatus() {
  const [tables] = await query(`
    SELECT (SELECT COUNT(*) FROM auth.user)::int AS users,
      (SELECT COUNT(*) FROM public.workout_session)::int AS workout_sessions,
      (SELECT COUNT(*) FROM admin.audit_log)::int AS audit_logs,
      (SELECT COUNT(*) FROM admin.announcement)::int AS announcements,
      (SELECT COUNT(*) FROM admin.feedback)::int AS feedback,
      (SELECT COUNT(*) FROM admin.event)::int AS events,
      (SELECT COUNT(*) FROM admin.api_usage)::int AS api_usage,
      (SELECT COUNT(*) FROM admin.setting)::int AS settings
  `);
  return {
    database: { connected: true, name: sequelize.getDatabaseName(), tables },
    exerciseApiKey: Boolean(env.exerciseApiKey),
  };
}

export async function getAnalytics() {
  const count = async (sql, days) => (await query(sql, { days }))[0].count;
  const activeMembers = (days) => count('SELECT COUNT(DISTINCT user_id)::int AS count FROM public.workout_session WHERE date >= now() - make_interval(days => $days)', days);
  const signedIn = (days) => count(`
    SELECT COUNT(DISTINCT user_id)::int AS count FROM admin.event WHERE type IN ('login', 'signup') AND at >= now() - make_interval(days => $days)
  `, days);
  const [totals] = await query(`
    SELECT (SELECT COUNT(*) FROM auth.user)::int AS members,
      (SELECT COUNT(*) FROM auth.user WHERE disabled_at IS NOT NULL)::int AS disabled,
      (SELECT COUNT(*) FROM public.workout_session)::int AS workouts,
      (SELECT COUNT(*) FROM public.user_challenge)::int AS "challengesStarted",
      (SELECT COUNT(*) FROM public.user_challenge
        WHERE ended_at IS NULL AND start_date + length_days >= (now() AT TIME ZONE 'UTC')::date)::int AS "challengesActive"
  `);
  return {
    totals,
    activeMembers7: await activeMembers(7),
    activeMembers30: await activeMembers(30),
    // The last 12 weeks (Monday first) and 30 days, in UTC.
    signupsByWeek: await query(`
      SELECT to_char(weeks.week, 'YYYY-MM-DD') AS week, COUNT(u.id)::int AS count
      FROM generate_series(
        date_trunc('week', now() AT TIME ZONE 'UTC') - interval '11 weeks', date_trunc('week', now() AT TIME ZONE 'UTC'), interval '1 week'
      ) AS weeks(week)
      LEFT JOIN auth.user u ON date_trunc('week', u.created_at AT TIME ZONE 'UTC') = weeks.week
      GROUP BY weeks.week ORDER BY weeks.week
    `),
    workoutsByDay: await query(`
      SELECT to_char(days.day, 'YYYY-MM-DD') AS day, COUNT(w.id)::int AS count
      FROM generate_series(
        date_trunc('day', now() AT TIME ZONE 'UTC') - interval '29 days', date_trunc('day', now() AT TIME ZONE 'UTC'), interval '1 day'
      ) AS days(day)
      LEFT JOIN public.workout_session w ON date_trunc('day', w.date AT TIME ZONE 'UTC') = days.day
      GROUP BY days.day ORDER BY days.day
    `),
    topExercises: await query(`
      SELECT MIN(e.exercise_name COLLATE "C") AS label, COUNT(*)::int AS count
      FROM public.session_exercise e JOIN public.workout_session w ON w.id = e.session_id
      WHERE w.date >= now() - make_interval(days => 30) GROUP BY lower(e.exercise_name) ORDER BY count DESC, label LIMIT 10
    `),
    goals: await query('SELECT goal AS label, COUNT(*)::int AS count FROM public.user_fitness_profile GROUP BY goal ORDER BY count DESC'),
    splits: await query('SELECT split AS label, COUNT(*)::int AS count FROM public.user_fitness_profile GROUP BY split ORDER BY count DESC'),
    usage: {
      signedIn7: await signedIn(7),
      signedIn30: await signedIn(30),
      eventsByType: await query('SELECT type AS label, COUNT(*)::int AS count FROM admin.event WHERE at >= now() - make_interval(days => 30) GROUP BY type ORDER BY count DESC'),
    },
  };
}

export async function getApiUsage() {
  const days = await query('SELECT date, hit, miss, stale, error FROM admin.api_usage ORDER BY date DESC LIMIT 14');
  const [cache] = await query('SELECT COUNT(*)::int AS entries, MIN(fetched_at) AS oldest FROM public.exercise_api_cache');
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
    FROM admin.audit_log
    WHERE ($action = '' OR action = $action) AND ($before::timestamptz IS NULL OR at < $before::timestamptz)
    ORDER BY at DESC LIMIT $limit
  `, { action, before, limit });
}
