import { query } from '../config/database.js';
import { currentUtcWeekStart, utcDateKey } from '../utils/dates.js';

/** Workouts, minutes and completed reps for the last 8 weeks (UTC, Monday first). */
export async function getProgressStats(userId) {
  const rows = await query(`
    SELECT to_char(date_trunc('week', s.date AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week,
      COUNT(*)::int AS workouts,
      COALESCE(SUM(s.duration), 0)::int AS minutes,
      COALESCE(SUM((
        SELECT SUM(ws.reps)
        FROM session_exercises se JOIN workout_sets ws ON ws.session_exercise_id = se.id
        WHERE se.session_id = s.id AND ws.completed
      )), 0)::int AS reps
    FROM workout_sessions s
    WHERE s.user_id = $userId AND s.date >= ((now() AT TIME ZONE 'UTC')::date - 56)::timestamp AT TIME ZONE 'UTC'
    GROUP BY week
  `, { userId });
  const statsByWeek = new Map(rows.map((row) => [row.week, row]));
  const monday = currentUtcWeekStart();
  return Array.from({ length: 8 }, (_, index) => {
    const weekStart = new Date(monday);
    weekStart.setUTCDate(monday.getUTCDate() - (7 - index) * 7);
    const week = utcDateKey(weekStart);
    return statsByWeek.get(week) ?? { week, workouts: 0, minutes: 0, reps: 0 };
  });
}

/** Workouts and completed reps per exercise category. */
export function getProgressBalance(userId) {
  return query(`
    SELECT COALESCE(se.category, e.category, 'Other') AS category,
      COUNT(DISTINCT se.session_id)::int AS workouts,
      COALESCE(SUM((
        SELECT SUM(ws.reps) FROM workout_sets ws WHERE ws.session_exercise_id = se.id AND ws.completed
      )), 0)::int AS volume
    FROM session_exercises se
    JOIN workout_sessions s ON s.id = se.session_id AND s.user_id = $userId
    LEFT JOIN exercises e ON e.name = se.exercise_name
    GROUP BY 1
    ORDER BY volume DESC, 1
  `, { userId });
}
