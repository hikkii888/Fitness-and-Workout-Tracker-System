import { query } from '../config/database.js';
import { AuditLog, Event } from '../models/index.js';

/** Fire-and-forget usage event; never blocks or breaks the request that triggered it. */
export function trackEvent(type, userId, data = {}) {
  Event.create({ type, user_id: userId, data })
    .catch((error) => console.error('Could not record event:', error.message));
}

/** Audit failures are logged, never allowed to undo or block the admin action itself. */
export async function recordAudit(admin, action, target = {}, details = {}) {
  try {
    await AuditLog.create({ action, admin_id: admin.id, admin_email: admin.email, target, details });
  } catch (error) {
    console.error('Could not write audit log:', error.message);
  }
}

/** Count one ExerciseAPI.dev proxy request by cache state (HIT, MISS, STALE, ERROR) for today. */
export function countApiUsage(state) {
  const column = { HIT: 'hit', MISS: 'miss', STALE: 'stale', ERROR: 'error' }[state];
  query(`
    INSERT INTO admin.api_usage (date, ${column}) VALUES ((now() AT TIME ZONE 'UTC')::date, 1)
    ON CONFLICT (date) DO UPDATE SET ${column} = api_usage.${column} + 1
  `).catch((error) => console.error('Could not count API usage:', error.message));
}
