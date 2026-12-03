import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import { createClient as newClient, createDatabase, json, runSql, startServer } from './helpers.js';

// Imports a small SQLite + MongoDB backup, with one account in each, and signs in to both.

let database;
let server;
let apiUrl;
const createClient = () => newClient(() => apiUrl);

function earlierBuildHash(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}

const runImport = (folder) => promisify(execFile)(process.execPath, ['scripts/import-legacy.js', folder], {
  env: { ...process.env, DATABASE_URL: database.url },
});

/** Writes a backup to a new temporary folder and returns its path. */
async function writeBackup({ workoutOwner }) {
  const folder = await mkdtemp(join(tmpdir(), 'fitness-import-'));
  const sqlite = new DatabaseSync(join(folder, 'fitness.sqlite'));
  sqlite.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL,
      units TEXT NOT NULL DEFAULT 'kg', created_at TEXT NOT NULL
    );
    CREATE TABLE exercises (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, level TEXT NOT NULL,
      sets INTEGER NOT NULL, reps TEXT NOT NULL, instruction TEXT NOT NULL, equipment TEXT NOT NULL, owner_id INTEGER
    );
    INSERT INTO exercises VALUES ('squat', 'Edited Squat', 'Lower body', 'Beginner', 3, '10 reps', 'Squat.', 'Bodyweight', NULL);
    CREATE TABLE user_favorites (user_id INTEGER, exercise_id TEXT, created_at TEXT);
    INSERT INTO user_favorites VALUES (1, 'squat', '2026-01-01 09:00:00');
    CREATE TABLE user_workout_plans (user_id INTEGER, plan_json TEXT, updated_at TEXT);
    INSERT INTO user_workout_plans VALUES (1, '{"profile":{"goal":"Build Strength"}}', '2026-01-01 09:00:00');
    CREATE TABLE workout_sessions (
      id INTEGER PRIMARY KEY, name TEXT, date TEXT, duration INTEGER, status TEXT, difficulty TEXT, felt_pain INTEGER,
      created_at TEXT, user_id INTEGER, notes TEXT
    );
    CREATE TABLE session_exercises (id INTEGER PRIMARY KEY, session_id INTEGER, exercise_name TEXT, sets_json TEXT);
    INSERT INTO session_exercises VALUES (3, 7, 'Squat', '[{"completed":true,"reps":8,"weight":62.5},{"completed":false,"reps":6,"rpe":8.5}]');
  `);
  sqlite.prepare("INSERT INTO workout_sessions VALUES (7, 'Early workout', '2026-01-05T10:00:00.000Z', 30, 'Completed', NULL, 0, '2026-01-05 10:30:00', ?, 'kept')")
    .run(workoutOwner);
  const insertUser = sqlite.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)');
  insertUser.run(1, 'Early@Example.com', 'Early User', earlierBuildHash('early-password-1'), 'lb', '2026-01-01 08:00:00');
  insertUser.run(2, 'user-2@users.mongodb', '', '', 'kg', '2026-01-02 08:00:00');
  sqlite.close();
  await writeFile(join(folder, 'mongodb.json'), json({
    users: [{
      _id: 'x',
      id: 2,
      name: 'Mongo User',
      email: 'mongo@example.com',
      password_salt: 'salt',
      password_hash: scryptSync('mongo-password', 'salt', 64).toString('hex'),
      units: 'kg',
      theme: 'dark',
      weekly_minutes_goal: 150,
      reminder_minutes: 15,
      is_admin: true,
      disabled_at: null,
      created_at: '2026-01-02 08:00:00',
    }],
    counters: [{ _id: 'users', seq: 9 }],
    announcements: [{
      _id: 'abc123',
      title: 'Hi',
      message: 'Hello',
      level: 'info',
      startsAt: '2026-01-01T00:00:00.000Z',
      endsAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'mongo@example.com',
    }],
    audit_logs: [{
      _id: 'def456', at: '2026-01-01T00:00:00.000Z', action: 'user.delete', adminId: 5, adminEmail: 'gone@example.com', target: {}, details: {},
    }],
    events: [{ _id: 'e1', type: 'login', userId: 2, at: '2026-01-01T00:00:00.000Z', category: 'x' }],
    settings: [{ _id: 'app', signupsEnabled: true, feedbackEnabled: false, loginMaxAttempts: 5, loginWindowMinutes: 10 }],
  }));
  return folder;
}

before(async () => {
  database = await createDatabase();
});

after(async () => {
  await server?.stop();
  await database?.drop();
});

test('a backup that cannot be imported changes nothing', async () => {
  await assert.rejects(runImport(await writeBackup({ workoutOwner: null })), /belong to no account/);
  const [counts] = await runSql(database.url, 'SELECT (SELECT COUNT(*)::int FROM auth.user) AS users, (SELECT COUNT(*)::int FROM public.exercise) AS exercises');
  assert.deepEqual(counts, { users: 0, exercises: 15 });
});

test('imports both databases once', async () => {
  const folder = await writeBackup({ workoutOwner: 1 });
  const { stdout } = await runImport(folder);
  assert.match(stdout, /Import finished/);
  await assert.rejects(runImport(folder), /already has accounts/);
  server = await startServer(database.url);
  ({ apiUrl } = server);
});

test('an account with the earlier password format signs in and keeps its data', async () => {
  const client = createClient();
  const credentials = json({ email: 'early@example.com', password: 'early-password-1' });
  const login = await client.fetch('/auth/login', { method: 'POST', body: credentials });
  assert.equal(login.status, 200);
  const { user } = await login.json();
  assert.deepEqual([user.units, user.createdAt], ['lb', '2026-01-01 08:00:00']);
  const [workout] = await (await client.fetch('/workouts')).json();
  assert.deepEqual([workout.id, workout.date, workout.notes], [7, '2026-01-05T10:00:00.000Z', 'kept']);
  assert.deepEqual(workout.exercises[0].sets, [
    { completed: true, reps: 8, weight: 62.5, durationSeconds: null },
    { completed: false, reps: 6, weight: null, durationSeconds: null, rpe: 8.5 },
  ]);
  assert.deepEqual((await (await client.fetch('/favorites')).json()).map(({ name }) => name), ['Edited Squat']);
  assert.equal((await (await client.fetch('/workout-plan')).json()).profile.goal, 'Build Strength');
  const [{ password_salt: salt }] = await runSql(database.url, 'SELECT password_salt FROM auth.user WHERE id = 1');
  assert.ok(salt, 'the password is upgraded to the current format');
  assert.equal((await createClient().fetch('/auth/login', { method: 'POST', body: credentials })).status, 200);
});

test('the MongoDB account, settings and logs are kept, and ids continue after the old ones', async () => {
  const client = createClient();
  const login = await client.fetch('/auth/login', { method: 'POST', body: json({ email: 'mongo@example.com', password: 'mongo-password' }) });
  assert.equal((await login.json()).user.isAdmin, true);
  assert.equal((await (await client.fetch('/admin/settings')).json()).settings.loginMaxAttempts, 5);
  const audit = await (await client.fetch('/admin/audit')).json();
  assert.deepEqual([audit[0].id, audit[0].adminId, audit[0].adminEmail], ['def456', null, 'gone@example.com']);
  assert.deepEqual((await (await client.fetch('/announcements')).json()).map(({ id }) => id), ['abc123']);
  const registered = await createClient().fetch('/auth/register', { method: 'POST', body: json({ name: 'New', email: 'new@example.com', password: 'new-password' }) });
  assert.equal((await registered.json()).user.id, 10);
  const workout = await client.fetch('/workouts', { method: 'POST', body: json({ name: 'Next', duration: 20 }) });
  assert.equal((await workout.json()).id, 8);
});
