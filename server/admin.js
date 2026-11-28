import express from 'express';
import { randomBytes } from 'node:crypto';
import { database } from './database.js';
import {
  DEFAULT_SETTINGS, getSettings, mongoDb, mongoStatus, recordAudit, requireMongo, saveSettings, toObjectId, validateSettings,
} from './mongo.js';

export const ANNOUNCEMENT_LEVELS = ['info', 'success', 'warning'];
export const FEEDBACK_STATUSES = ['open', 'in-progress', 'done'];
const DAY_MS = 24 * 60 * 60 * 1000;

const isText = (value, min, max) => typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
const readInt = (value, fallback, min, max) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
};
const likePattern = (text) => `%${text.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
const readDate = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value) : null);

/** Validate an announcement body. Returns { error } or { announcement }. */
export function validateAnnouncement(body, now = new Date()) {
  const { title, message, level = 'info', startsAt, endsAt = null } = body ?? {};
  if (!isText(title, 1, 100)) return { error: 'Title must be 1 to 100 characters.' };
  if (!isText(message, 1, 1000)) return { error: 'Message must be 1 to 1000 characters.' };
  if (!ANNOUNCEMENT_LEVELS.includes(level)) return { error: `Level must be one of: ${ANNOUNCEMENT_LEVELS.join(', ')}.` };
  const start = startsAt === undefined || startsAt === null || startsAt === '' ? now : readDate(startsAt);
  if (!start) return { error: 'Start must be a valid date.' };
  const end = endsAt === null || endsAt === '' ? null : readDate(endsAt);
  if (endsAt !== null && endsAt !== '' && !end) return { error: 'End must be a valid date.' };
  if (end && end <= start) return { error: 'End must be after the start.' };
  return { announcement: { title: title.trim(), message: message.trim(), level, startsAt: start, endsAt: end } };
}

/** Monday 00:00 (local server time) of the week that contains `date`. */
function weekStart(date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}
const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Admin API. Member data lives in SQLite; audit log, announcements, feedback, events, and settings in MongoDB. */
export function adminRouter({ requireAdmin, setPassword, isAdminEmail }) {
  const router = express.Router();
  router.use(requireAdmin);

  // Audit failures are logged, never allowed to undo or block the admin action itself.
  const audit = (request, action, target, details) => recordAudit(request.user, action, target, details)
    .catch((error) => console.error('Could not write audit log:', error.message));

  const findUser = (request, response) => {
    const id = Number(request.params.id);
    const user = Number.isInteger(id) ? database.prepare('SELECT * FROM users WHERE id = ?').get(id) : null;
    if (!user) response.status(404).json({ error: 'Member not found.' });
    return user;
  };
  const memberRow = (user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.created_at,
    disabled: Boolean(user.disabled_at),
    disabledAt: user.disabled_at,
    isAdmin: isAdminEmail(user.email) || Boolean(user.is_admin),
    adminFromEnv: isAdminEmail(user.email),
    workouts: user.workouts ?? undefined,
    lastWorkoutAt: user.last_workout ?? null,
  });

  // -------------------------------------------------------------------------
  // Status
  // -------------------------------------------------------------------------
  router.get('/status', async (_request, response) => {
    const status = mongoStatus();
    const db = mongoDb();
    const collections = {};
    if (db) {
      for (const name of ['audit_logs', 'announcements', 'feedback', 'events', 'api_usage', 'settings']) {
        collections[name] = await db.collection(name).estimatedDocumentCount();
      }
    }
    response.json({ mongodb: { ...status, collections }, exerciseApiKey: Boolean(process.env.EXERCISEAPI_KEY) });
  });

  // -------------------------------------------------------------------------
  // Members (SQLite)
  // -------------------------------------------------------------------------
  router.get('/users', (request, response) => {
    const q = typeof request.query.q === 'string' ? request.query.q.trim().slice(0, 100) : '';
    const limit = readInt(request.query.limit, 25, 1, 100);
    const offset = readInt(request.query.offset, 0, 0, 1_000_000);
    const where = q ? "WHERE u.name LIKE @like ESCAPE '\\' OR u.email LIKE @like ESCAPE '\\'" : '';
    const params = { like: likePattern(q), limit, offset };
    const rows = database.prepare(`
      SELECT u.*,
        (SELECT COUNT(*) FROM workout_sessions w WHERE w.user_id = u.id) AS workouts,
        (SELECT MAX(date) FROM workout_sessions w WHERE w.user_id = u.id) AS last_workout
      FROM users u ${where}
      ORDER BY u.created_at DESC, u.id DESC
      LIMIT @limit OFFSET @offset
    `).all(params);
    const { total } = database.prepare(`SELECT COUNT(*) AS total FROM users u ${where}`).get(params);
    response.json({ total, items: rows.map(memberRow) });
  });

  router.get('/users/:id', (request, response) => {
    const user = findUser(request, response);
    if (!user) return undefined;
    const count = (sql) => database.prepare(sql).get(user.id).count;
    const profile = database.prepare('SELECT goal, days, experience, split, updated_at AS updatedAt FROM user_fitness_profiles WHERE user_id = ?').get(user.id) || null;
    const recentWorkouts = database.prepare(`
      SELECT w.id, w.name, w.date, w.duration, w.status,
        (SELECT COUNT(*) FROM session_exercises e WHERE e.session_id = w.id) AS exercises
      FROM workout_sessions w WHERE w.user_id = ? ORDER BY w.date DESC LIMIT 10
    `).all(user.id);
    return response.json({
      ...memberRow({
        ...user,
        workouts: count('SELECT COUNT(*) AS count FROM workout_sessions WHERE user_id = ?'),
        last_workout: recentWorkouts[0]?.date ?? null,
      }),
      profile,
      counts: {
        routines: count('SELECT COUNT(*) AS count FROM user_routines WHERE user_id = ?'),
        customExercises: count('SELECT COUNT(*) AS count FROM exercises WHERE owner_id = ?'),
        bodyWeights: count('SELECT COUNT(*) AS count FROM body_weights WHERE user_id = ?'),
      },
      recentWorkouts,
    });
  });

  router.patch('/users/:id', (request, response) => {
    const user = findUser(request, response);
    if (!user) return undefined;
    const { disabled, isAdmin } = request.body ?? {};
    if ((disabled !== undefined && typeof disabled !== 'boolean') || (isAdmin !== undefined && typeof isAdmin !== 'boolean')
      || (disabled === undefined && isAdmin === undefined)) {
      return response.status(400).json({ error: 'Send disabled and/or isAdmin as true or false.' });
    }
    const self = user.id === request.user.id;
    if (self && (disabled === true || isAdmin === false)) {
      return response.status(400).json({ error: 'You cannot disable your own account or remove your own admin access.' });
    }
    if (isAdmin === false && isAdminEmail(user.email)) {
      return response.status(400).json({ error: 'This admin is set in ADMIN_EMAILS on the server. Remove the address there instead.' });
    }
    const target = { userId: user.id, email: user.email };
    if (disabled !== undefined && disabled !== Boolean(user.disabled_at)) {
      database.transaction(() => {
        database.prepare('UPDATE users SET disabled_at = ? WHERE id = ?').run(disabled ? new Date().toISOString() : null, user.id);
        if (disabled) database.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(user.id);
      })();
      audit(request, disabled ? 'user.disable' : 'user.enable', target);
    }
    if (isAdmin !== undefined && isAdmin !== Boolean(user.is_admin) && !isAdminEmail(user.email)) {
      database.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(Number(isAdmin), user.id);
      audit(request, isAdmin ? 'user.grant_admin' : 'user.revoke_admin', target);
    }
    return response.json(memberRow(database.prepare('SELECT * FROM users WHERE id = ?').get(user.id)));
  });

  router.post('/users/:id/reset-password', (request, response) => {
    const user = findUser(request, response);
    if (!user) return undefined;
    const temporaryPassword = randomBytes(9).toString('base64url');
    database.transaction(() => {
      setPassword(user.id, temporaryPassword);
      database.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(user.id);
    })();
    audit(request, 'user.reset_password', { userId: user.id, email: user.email });
    // Shown to the admin once; never stored or logged in plain text.
    return response.json({ temporaryPassword });
  });

  router.delete('/users/:id', async (request, response) => {
    const user = findUser(request, response);
    if (!user) return undefined;
    if (user.id === request.user.id) return response.status(400).json({ error: 'You cannot delete your own account here.' });
    database.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    const db = mongoDb();
    if (db) {
      await Promise.all([
        db.collection('feedback').deleteMany({ userId: user.id }),
        db.collection('events').deleteMany({ userId: user.id }),
      ]);
    }
    audit(request, 'user.delete', { userId: user.id, email: user.email }, { name: user.name });
    return response.status(204).end();
  });

  // -------------------------------------------------------------------------
  // Custom exercises made by members (SQLite)
  // -------------------------------------------------------------------------
  router.get('/exercises', (request, response) => {
    const q = typeof request.query.q === 'string' ? request.query.q.trim().slice(0, 100) : '';
    const rows = database.prepare(`
      SELECT e.id, e.name, e.category, e.level, e.equipment, e.muscle, e.instruction, u.id AS ownerId, u.name AS ownerName, u.email AS ownerEmail
      FROM exercises e JOIN users u ON u.id = e.owner_id
      ${q ? "WHERE e.name LIKE @like ESCAPE '\\' OR u.email LIKE @like ESCAPE '\\'" : ''}
      ORDER BY e.name COLLATE NOCASE LIMIT 200
    `).all({ like: likePattern(q) });
    response.json(rows);
  });

  router.delete('/exercises/:exerciseId', (request, response) => {
    const exercise = database.prepare('SELECT id, name, owner_id FROM exercises WHERE id = ? AND owner_id IS NOT NULL').get(request.params.exerciseId);
    if (!exercise) return response.status(404).json({ error: 'Custom exercise not found.' });
    database.prepare('DELETE FROM exercises WHERE id = ?').run(exercise.id);
    audit(request, 'exercise.delete', { exerciseId: exercise.id, ownerId: exercise.owner_id }, { name: exercise.name });
    return response.status(204).end();
  });

  // -------------------------------------------------------------------------
  // Analytics (SQLite totals + MongoDB events)
  // -------------------------------------------------------------------------
  router.get('/analytics', async (_request, response) => {
    const now = new Date();
    const firstWeek = weekStart(new Date(now.getTime() - 11 * 7 * DAY_MS));
    const signups = new Map(Array.from({ length: 12 }, (_, index) => [dateKey(new Date(firstWeek.getTime() + index * 7 * DAY_MS)), 0]));
    for (const { created_at: createdAt } of database.prepare('SELECT created_at FROM users WHERE created_at >= ?').all(dateKey(firstWeek))) {
      const key = dateKey(weekStart(new Date(`${createdAt.replace(' ', 'T')}Z`)));
      if (signups.has(key)) signups.set(key, signups.get(key) + 1);
    }

    const firstDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    const workoutsByDay = new Map(Array.from({ length: 30 }, (_, index) => [dateKey(new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + index)), 0]));
    for (const { date } of database.prepare('SELECT date FROM workout_sessions WHERE date >= ?').all(firstDay.toISOString())) {
      const key = dateKey(new Date(date));
      if (workoutsByDay.has(key)) workoutsByDay.set(key, workoutsByDay.get(key) + 1);
    }

    const since = (days) => new Date(now.getTime() - days * DAY_MS).toISOString();
    const activeMembers = (days) => database.prepare('SELECT COUNT(DISTINCT user_id) AS count FROM workout_sessions WHERE date >= ?').get(since(days)).count;
    const groupCount = (sql) => database.prepare(sql).all().map(({ label, count }) => ({ label, count }));

    let mongo = null;
    const db = mongoDb();
    if (db) {
      const distinctUsers = async (types, days) => (await db.collection('events').distinct('userId', {
        type: { $in: types }, at: { $gte: new Date(now.getTime() - days * DAY_MS) }, userId: { $ne: null },
      })).length;
      const eventsByType = await db.collection('events').aggregate([
        { $match: { at: { $gte: new Date(now.getTime() - 30 * DAY_MS) } } },
        { $group: { _id: '$type', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]).toArray();
      mongo = {
        signedIn7: await distinctUsers(['login', 'signup'], 7),
        signedIn30: await distinctUsers(['login', 'signup'], 30),
        eventsByType: eventsByType.map(({ _id, count }) => ({ label: _id, count })),
      };
    }

    response.json({
      totals: database.prepare(`
        SELECT (SELECT COUNT(*) FROM users) AS members,
          (SELECT COUNT(*) FROM users WHERE disabled_at IS NOT NULL) AS disabled,
          (SELECT COUNT(*) FROM workout_sessions) AS workouts,
          (SELECT COUNT(*) FROM user_challenges) AS challengesStarted,
          (SELECT COUNT(*) FROM user_challenges WHERE ended_at IS NULL AND date(start_date, '+' || length_days || ' days') >= date('now')) AS challengesActive
      `).get(),
      activeMembers7: activeMembers(7),
      activeMembers30: activeMembers(30),
      signupsByWeek: [...signups].map(([week, count]) => ({ week, count })),
      workoutsByDay: [...workoutsByDay].map(([day, count]) => ({ day, count })),
      topExercises: database.prepare(`
        SELECT MIN(e.exercise_name) AS label, COUNT(*) AS count
        FROM session_exercises e JOIN workout_sessions w ON w.id = e.session_id
        WHERE w.date >= ? GROUP BY lower(e.exercise_name) ORDER BY count DESC, label LIMIT 10
      `).all(since(30)),
      goals: groupCount('SELECT goal AS label, COUNT(*) AS count FROM user_fitness_profiles GROUP BY goal ORDER BY count DESC'),
      splits: groupCount('SELECT split AS label, COUNT(*) AS count FROM user_fitness_profiles GROUP BY split ORDER BY count DESC'),
      mongo,
    });
  });

  // -------------------------------------------------------------------------
  // ExerciseAPI.dev usage and cache
  // -------------------------------------------------------------------------
  router.get('/api-usage', async (_request, response) => {
    const db = mongoDb();
    const days = db
      ? (await db.collection('api_usage').find({}, { projection: { _id: 0 } }).sort({ date: -1 }).limit(14).toArray())
        .map((day) => ({ date: day.date, hit: day.hit || 0, miss: day.miss || 0, stale: day.stale || 0, error: day.error || 0 }))
      : null;
    const cache = database.prepare('SELECT COUNT(*) AS entries, MIN(fetched_at) AS oldest FROM exercise_api_cache').get();
    response.json({ keyConfigured: Boolean(process.env.EXERCISEAPI_KEY), dailyLimit: 100, days, cache });
  });

  router.delete('/api-cache', (request, response) => {
    const { changes } = database.prepare('DELETE FROM exercise_api_cache').run();
    audit(request, 'api_cache.clear', {}, { entries: changes });
    response.json({ cleared: changes });
  });

  // -------------------------------------------------------------------------
  // Settings (MongoDB)
  // -------------------------------------------------------------------------
  router.get('/settings', (_request, response) => {
    response.json({ settings: getSettings(), defaults: DEFAULT_SETTINGS, persisted: Boolean(mongoDb()) });
  });

  router.put('/settings', requireMongo, async (request, response) => {
    const { error, settings } = validateSettings(request.body);
    if (error) return response.status(400).json({ error });
    const before = { ...getSettings() };
    const saved = await saveSettings(settings);
    audit(request, 'settings.update', {}, { before, after: saved });
    return response.json({ settings: saved, defaults: DEFAULT_SETTINGS, persisted: true });
  });

  // Everything below needs MongoDB.
  router.use(requireMongo);

  // -------------------------------------------------------------------------
  // Audit log
  // -------------------------------------------------------------------------
  router.get('/audit', async (request, response) => {
    const filter = {};
    if (typeof request.query.action === 'string' && request.query.action) filter.action = request.query.action.slice(0, 60);
    const before = readDate(request.query.before);
    if (before) filter.at = { $lt: before };
    const limit = readInt(request.query.limit, 50, 1, 100);
    const items = await mongoDb().collection('audit_logs').find(filter).sort({ at: -1 }).limit(limit).toArray();
    response.json(items.map(({ _id, ...item }) => ({ id: String(_id), ...item })));
  });

  // -------------------------------------------------------------------------
  // Announcements
  // -------------------------------------------------------------------------
  const announcements = () => mongoDb().collection('announcements');
  const announcementRow = ({ _id, ...item }) => ({ id: String(_id), ...item });

  router.get('/announcements', async (_request, response) => {
    response.json((await announcements().find().sort({ startsAt: -1 }).limit(100).toArray()).map(announcementRow));
  });

  router.post('/announcements', async (request, response) => {
    const { error, announcement } = validateAnnouncement(request.body);
    if (error) return response.status(400).json({ error });
    const document = { ...announcement, createdAt: new Date(), createdBy: request.user.email };
    const { insertedId } = await announcements().insertOne(document);
    audit(request, 'announcement.create', { announcementId: String(insertedId) }, { title: announcement.title });
    return response.status(201).json(announcementRow({ _id: insertedId, ...document }));
  });

  router.put('/announcements/:id', async (request, response) => {
    const id = toObjectId(request.params.id);
    if (!id) return response.status(404).json({ error: 'Announcement not found.' });
    const { error, announcement } = validateAnnouncement(request.body);
    if (error) return response.status(400).json({ error });
    const updated = await announcements().findOneAndUpdate({ _id: id }, { $set: { ...announcement, updatedAt: new Date() } }, { returnDocument: 'after' });
    if (!updated) return response.status(404).json({ error: 'Announcement not found.' });
    audit(request, 'announcement.update', { announcementId: request.params.id }, { title: announcement.title });
    return response.json(announcementRow(updated));
  });

  router.delete('/announcements/:id', async (request, response) => {
    const id = toObjectId(request.params.id);
    const deleted = id && await announcements().findOneAndDelete({ _id: id });
    if (!deleted) return response.status(404).json({ error: 'Announcement not found.' });
    audit(request, 'announcement.delete', { announcementId: request.params.id }, { title: deleted.title });
    return response.status(204).end();
  });

  // -------------------------------------------------------------------------
  // Member feedback
  // -------------------------------------------------------------------------
  const feedback = () => mongoDb().collection('feedback');
  const feedbackRow = ({ _id, ...item }) => ({ id: String(_id), ...item });

  router.get('/feedback', async (request, response) => {
    const status = FEEDBACK_STATUSES.includes(request.query.status) ? request.query.status : null;
    const items = await feedback().find(status ? { status } : {}).sort({ createdAt: -1 }).limit(200).toArray();
    const counts = Object.fromEntries(FEEDBACK_STATUSES.map((name) => [name, 0]));
    for (const { _id, count } of await feedback().aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]).toArray()) counts[_id] = count;
    response.json({ counts, items: items.map(feedbackRow) });
  });

  router.patch('/feedback/:id', async (request, response) => {
    const id = toObjectId(request.params.id);
    if (!id) return response.status(404).json({ error: 'Feedback not found.' });
    const { status, reply } = request.body ?? {};
    if ((status !== undefined && !FEEDBACK_STATUSES.includes(status)) || (reply !== undefined && reply !== null && !isText(reply, 0, 2000))
      || (status === undefined && reply === undefined)) {
      return response.status(400).json({ error: `Send a status (${FEEDBACK_STATUSES.join(', ')}) and/or a reply up to 2000 characters.` });
    }
    const set = { updatedAt: new Date() };
    if (status !== undefined) set.status = status;
    if (reply !== undefined) Object.assign(set, reply?.trim() ? { reply: reply.trim(), repliedAt: new Date(), repliedBy: request.user.name } : { reply: null, repliedAt: null, repliedBy: null });
    const updated = await feedback().findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: 'after' });
    if (!updated) return response.status(404).json({ error: 'Feedback not found.' });
    audit(request, 'feedback.update', { feedbackId: request.params.id, userId: updated.userId }, { status: set.status, replied: reply !== undefined });
    return response.json(feedbackRow(updated));
  });

  return router;
}
