// Imports a backup made by backup-legacy.js into an empty, migrated PostgreSQL database.
// It reads only the backup folder and writes in one transaction: everything is imported and verified, or nothing is.
// Usage: npm run db:import -- ../data/backups/<folder>
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { query, readDatabaseTime, sequelize } from '../src/config/database.js';
import * as models from '../src/models/index.js';

const folder = resolve(process.argv[2] || '');
for (const file of ['fitness.sqlite', 'mongodb.json']) {
  if (!process.argv[2] || !existsSync(join(folder, file))) {
    console.error(`Pass the backup folder that holds fitness.sqlite and mongodb.json. Not found: ${join(folder, file)}`);
    process.exit(1);
  }
}
const sqlite = new DatabaseSync(join(folder, 'fitness.sqlite'), { readOnly: true });
const mongo = JSON.parse(readFileSync(join(folder, 'mongodb.json'), 'utf8'));

const tableNames = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => name));
const rows = (table) => (tableNames.has(table) ? sqlite.prepare(`SELECT * FROM "${table}"`).all() : []);
const documents = (collection) => mongo[collection] ?? [];
// Old timestamps are UTC: either ISO or "YYYY-MM-DD HH:MM:SS" without a zone.
const utc = (value) => (value ? new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(' ', 'T')}Z`) : value);
const key = (row) => `${row.user_id}|${row.exercise_id}`;

const report = [];

function readUsers() {
  const users = documents('users').map((user) => ({ ...user, _id: undefined }));
  // Accounts that were never moved to MongoDB still have their password in SQLite.
  for (const row of rows('users').filter((user) => user.password_hash)) {
    const email = row.email.toLowerCase();
    const sameId = users.find((user) => user.id === row.id);
    if (sameId && sameId.email === email) continue;
    if (sameId || users.some((user) => user.email === email)) {
      throw new Error(`The SQLite account with id ${row.id} clashes with a different MongoDB account. Nothing was imported.`);
    }
    users.push({ ...row, email });
  }
  return users.map((user) => ({
    ...user,
    password_salt: user.password_salt || null,
    is_admin: Boolean(user.is_admin),
    disabled_at: utc(user.disabled_at),
    created_at: utc(user.created_at),
    updated_at: utc(user.updated_at ?? user.created_at),
  }));
}

/** Rows of `table`, plus the rows of its older version that have no newer counterpart. */
function withOlderTable(table, olderTable, keyOf) {
  const current = rows(table);
  const seen = new Set(current.map(keyOf));
  const missing = rows(olderTable).filter((row) => !seen.has(keyOf(row)));
  const archived = rows(olderTable).length - missing.length;
  if (archived) report.push(`${olderTable}: ${archived} older row(s) not imported; ${table} already has newer data for them.`);
  return [...current, ...missing];
}

function readSets(exercise) {
  let sets;
  try {
    sets = JSON.parse(exercise.sets_json);
  } catch {
    throw new Error(`session_exercises ${exercise.id} has unreadable sets. Nothing was imported.`);
  }
  return sets.map((set, position) => ({
    session_exercise_id: exercise.id,
    position,
    completed: Boolean(set.completed),
    reps: set.reps ?? 0,
    weight_kg: set.weight ?? null,
    duration_seconds: set.durationSeconds ?? null,
    rpe: set.rpe ?? null,
  }));
}

async function importAll(transaction) {
  const add = async (Model, values) => {
    if (values.length) await Model.bulkCreate(values, { transaction });
    const count = await Model.count({ transaction });
    assert.equal(count, values.length, `${Model.tableName}: row count differs`);
    report.push(`${Model.tableName}: ${count}`);
  };

  const users = readUsers();
  const userIds = new Set(users.map(({ id }) => id));
  await add(models.User, users);

  const now = await readDatabaseTime(transaction);
  const sessions = documents('sessions').map(({ _id, userId, expiresAt }) => ({ token_hash: _id, user_id: userId, expires_at: new Date(expiresAt) }));
  await add(models.Session, sessions.filter((session) => session.expires_at > now && userIds.has(session.user_id)));
  if (rows('auth_sessions').length) report.push('auth_sessions: SQLite sessions are not imported; those users sign in again.');

  await add(models.Exercise, rows('exercises').map(({ created_at: _ignored, ...row }) => row));
  await add(models.FavoriteExercise, withOlderTable('user_favorite_exercises', 'user_favorites', key)
    .map((row) => ({ ...row, created_at: utc(row.created_at) })));
  await add(models.PlanExercise, rows('user_plan_exercises').map((row) => ({ ...row, added_at: utc(row.added_at) })));

  await add(models.FitnessProfile, rows('user_fitness_profiles')
    .map((row) => ({ ...row, created_at: utc(row.updated_at), updated_at: utc(row.updated_at) })));
  await add(models.WorkoutPlan, withOlderTable('user_generated_workout_plans', 'user_workout_plans', (row) => row.user_id)
    .map((row) => ({ user_id: row.user_id, plan: JSON.parse(row.plan_json), created_at: utc(row.updated_at), updated_at: utc(row.updated_at) })));
  await add(models.PlanTemplate, rows('admin_workout_plan_templates').map((row) => ({
    ...row, plan: JSON.parse(row.plan_json), created_at: utc(row.created_at), updated_at: utc(row.created_at),
  })));
  await add(models.PlanAssignment, rows('user_plan_assignments').map((row) => ({ ...row, assigned_at: utc(row.assigned_at) })));

  const workouts = rows('workout_sessions');
  const unowned = workouts.filter((row) => row.user_id === null).length;
  if (unowned) throw new Error(`${unowned} workout(s) belong to no account. Register an account in the old app first, so it can claim them. Nothing was imported.`);
  await add(models.Workout, workouts.map((row) => ({
    ...row, date: utc(row.date), felt_pain: Boolean(row.felt_pain), created_at: utc(row.created_at), updated_at: utc(row.created_at),
  })));
  const workoutExercises = rows('session_exercises');
  await add(models.WorkoutExercise, workoutExercises);
  await add(models.WorkoutSet, workoutExercises.flatMap(readSets));

  await add(models.BodyWeight, rows('body_weights'));
  await add(models.BodyMeasurement, rows('body_measurements'));
  await add(models.Challenge, rows('user_challenges').map((row) => ({ ...row, ended_at: utc(row.ended_at), created_at: utc(row.created_at) })));
  await add(models.Routine, rows('user_routines').map((row) => ({
    ...row,
    exercises: JSON.parse(row.exercises_json),
    days: JSON.parse(row.days_json || '[]'),
    created_at: utc(row.created_at),
    updated_at: utc(row.updated_at),
  })));
  await add(models.NotificationPreference, rows('notification_preferences').map((row) => ({
    ...row, hydration_enabled: Boolean(row.hydration_enabled), created_at: utc(row.updated_at), updated_at: utc(row.updated_at),
  })));
  await add(models.Notification, rows('notifications').map((row) => ({ ...row, read_at: utc(row.read_at), created_at: utc(row.created_at) })));
  await add(models.ExerciseApiCache, rows('exercise_api_cache').map((row) => ({ ...row, fetched_at: new Date(row.fetched_at) })));

  await add(models.Announcement, documents('announcements').map((item) => ({
    id: item._id,
    title: item.title,
    message: item.message,
    level: item.level,
    starts_at: item.startsAt,
    ends_at: item.endsAt,
    created_by: item.createdBy,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  })));
  await add(models.Feedback, documents('feedback').map((item) => ({
    id: item._id,
    user_id: item.userId,
    user_name: item.userName,
    user_email: item.userEmail,
    category: item.category,
    message: item.message,
    status: item.status,
    reply: item.reply,
    replied_at: item.repliedAt,
    replied_by: item.repliedBy,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  })));
  // Log entries stay even when their account is gone.
  const knownUser = (id) => (userIds.has(id) ? id : null);
  await add(models.AuditLog, documents('audit_logs').map((item) => ({
    id: item._id,
    at: item.at,
    action: item.action,
    admin_id: knownUser(item.adminId),
    admin_email: item.adminEmail,
    target: item.target,
    details: item.details,
  })));
  await add(models.Event, documents('events').map(({ _id, type, userId, at, ...data }) => ({ type, user_id: knownUser(userId), at, data })));
  await add(models.ApiUsage, documents('api_usage').map(({ _id, ...day }) => day));
  await add(models.Setting, documents('settings').map((item) => ({
    id: 'app',
    signups_enabled: item.signupsEnabled,
    feedback_enabled: item.feedbackEnabled,
    login_max_attempts: item.loginMaxAttempts,
    login_window_minutes: item.loginWindowMinutes,
  })));

  for (const table of ['fitness_profile', 'generated_workout_plan', 'favorite_exercises', 'plan_exercises']) {
    const count = rows(table).length;
    if (count) report.push(`${table}: ${count} row(s) from before accounts existed not imported; they stay in the backup.`);
  }
}

/** Compare values, not only counts: accounts and their passwords, and the totals of what was logged. */
async function verify(transaction) {
  const users = await models.User.findAll({ transaction });
  for (const expected of readUsers()) {
    const user = users.find(({ id }) => id === expected.id);
    assert.deepEqual([user?.email, user?.password_hash, user?.password_salt], [expected.email, expected.password_hash, expected.password_salt], `users ${expected.id} differs`);
  }
  const sum = (items, pick) => items.reduce((total, item) => total + (pick(item) ?? 0), 0);
  const sets = rows('session_exercises').flatMap(readSets);
  const [stored] = await query(`
    SELECT COALESCE(SUM(reps), 0)::float AS reps, COALESCE(SUM(reps * weight_kg), 0)::float AS volume,
      COALESCE(SUM(duration_seconds), 0)::float AS seconds, (COUNT(*) FILTER (WHERE completed))::float AS completed,
      (SELECT COALESCE(SUM(duration), 0)::float FROM public.workout_session) AS minutes
    FROM public.workout_set
  `, {}, transaction);
  assert.equal(stored.reps, sum(sets, (set) => set.reps), 'set reps differ');
  assert.ok(Math.abs(stored.volume - sum(sets, (set) => set.reps * set.weight_kg)) < 0.01, 'set weights differ');
  assert.equal(stored.seconds, sum(sets, (set) => set.duration_seconds), 'set durations differ');
  assert.equal(stored.completed, sum(sets, (set) => Number(set.completed)), 'completed sets differ');
  assert.equal(stored.minutes, sum(rows('workout_sessions'), (row) => row.duration), 'workout minutes differ');
  report.push('Verified: row counts, accounts and password hashes, workout minutes, set totals.');
}

try {
  await sequelize.transaction(async (transaction) => {
    if (await models.User.count({ transaction })) throw new Error('The database already has accounts. Import only into an empty database.');
    // Seeded rows make way for the stored (possibly edited) ones.
    await models.Exercise.destroy({ where: {}, transaction });
    await models.PlanTemplate.destroy({ where: {}, transaction });
    await importAll(transaction);
    await verify(transaction);
    // New rows continue after the imported ids. User ids continue after the old counter, so none is reused.
    const lastUserId = documents('counters').find(({ _id }) => _id === 'users')?.seq ?? 0;
    for (const Model of [models.User, models.Workout, models.WorkoutExercise, models.BodyWeight, models.BodyMeasurement,
      models.Challenge, models.Routine, models.Notification]) {
      const last = Math.max(await Model.max('id', { transaction }) || 0, Model === models.User ? lastUserId : 0);
      if (last) await query('SELECT setval(pg_get_serial_sequence($table, \'id\'), $last)', { table: `"${Model.options.schema}"."${Model.tableName}"`, last }, transaction);
    }
  });
  console.log(report.join('\n'));
  console.log('Import finished.');
} catch (error) {
  console.error(`Import failed, the database is unchanged: ${error.original?.message ?? error.message}`);
  process.exitCode = 1;
} finally {
  sqlite.close();
  await sequelize.close();
}
