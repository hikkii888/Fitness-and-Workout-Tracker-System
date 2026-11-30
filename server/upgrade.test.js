import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Tests for the platform upgrade: migration from the earlier upgrade build's schema,
// workout logging with weights, body weight, preferences, and per-account privacy.

let mongoServer;
let apiProcess;
let apiUrl;
let temporaryDirectory;
let databasePath;
let processOutput = '';

async function getAvailablePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

/** Cookie-aware client so each test user keeps its own session. */
function createClient() {
  let cookie = '';
  return {
    async fetch(path, options = {}) {
      const response = await fetch(`${apiUrl}${path}`, {
        ...options,
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          ...options.headers,
        },
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0].endsWith('=') ? '' : setCookie.split(';')[0];
      return response;
    },
  };
}

const json = (body) => JSON.stringify(body);
const earlyUser = createClient();
const alice = createClient();
const bob = createClient();

function earlierBuildHash(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}

before(async () => {
  // Accounts live in MongoDB: each test file gets its own throwaway MongoDB.
  mongoServer = await MongoMemoryServer.create();
  temporaryDirectory = await mkdtemp(join(tmpdir(), 'fitness-upgrade-api-'));
  databasePath = join(temporaryDirectory, 'test.sqlite');

  // A database written by the earlier upgrade build (different users/sessions layout).
  const earlier = new Database(databasePath);
  earlier.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      units TEXT NOT NULL DEFAULT 'kg',
      theme TEXT NOT NULL DEFAULT 'system',
      weekly_minutes_goal INTEGER NOT NULL DEFAULT 150,
      height_cm REAL,
      target_weight_kg REAL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE exercises (
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, category TEXT NOT NULL, level TEXT NOT NULL,
      sets INTEGER NOT NULL, reps TEXT NOT NULL, instruction TEXT NOT NULL,
      equipment TEXT NOT NULL DEFAULT 'No equipment', owner_id INTEGER, muscle TEXT
    );
    INSERT INTO exercises (id, name, category, level, sets, reps, instruction)
      VALUES ('squat', 'Bodyweight Squat', 'Lower body', 'Beginner', 3, '10 reps', 'Squat with control.');
    CREATE TABLE user_favorites (user_id INTEGER NOT NULL, exercise_id TEXT NOT NULL, created_at TEXT, PRIMARY KEY (user_id, exercise_id));
    CREATE TABLE user_workout_plans (user_id INTEGER PRIMARY KEY, plan_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE workout_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, date TEXT NOT NULL, duration INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Completed', difficulty TEXT, felt_pain INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, user_id INTEGER, notes TEXT
    );
  `);
  earlier.prepare("INSERT INTO users (email, name, password_hash, units) VALUES ('early@example.com', 'Early User', ?, 'lb')")
    .run(earlierBuildHash('early-password-1'));
  earlier.exec(`
    INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ('old-token', 1, '2099-01-01T00:00:00.000Z');
    INSERT INTO user_favorites (user_id, exercise_id) VALUES (1, 'squat');
    INSERT INTO user_workout_plans (user_id, plan_json) VALUES (1, '{"profile":{"goal":"Build Strength"}}');
    INSERT INTO workout_sessions (name, date, duration, user_id, notes) VALUES ('Early workout', '2026-01-05T10:00:00.000Z', 30, 1, 'kept');
  `);
  earlier.close();

  const port = await getAvailablePort();
  apiUrl = `http://127.0.0.1:${port}/api`;
  apiProcess = spawn(process.execPath, [fileURLToPath(new URL('./index.js', import.meta.url))], {
    env: { ...process.env, MONGODB_URI: mongoServer.getUri(), MONGODB_DB: 'form_test', DATABASE_PATH: databasePath, EXERCISEAPI_KEY: '', ADMIN_EMAILS: '', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProcess.stdout.on('data', (data) => { processOutput += data.toString(); });
  apiProcess.stderr.on('data', (data) => { processOutput += data.toString(); });
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (apiProcess.exitCode !== null) throw new Error(`API process exited early: ${processOutput}`);
    try {
      if ((await fetch(`${apiUrl}/health`)).ok) break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
});

after(async () => {
  await mongoServer?.stop();
  if (apiProcess && apiProcess.exitCode === null) {
    apiProcess.kill('SIGTERM');
    await once(apiProcess, 'exit');
  }
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

test('migrates a database from the earlier upgrade build', async (context) => {
  await context.test('old text-expiry sessions are cleared, so old cookies no longer work', async () => {
    const response = await fetch(`${apiUrl}/workouts`, { headers: { Cookie: 'fitness_session=old-token' } });
    assert.equal(response.status, 401);
  });

  await context.test('an account with the earlier password format can sign in and keeps its data', async () => {
    const login = await earlyUser.fetch('/auth/login', { method: 'POST', body: json({ email: 'early@example.com', password: 'early-password-1' }) });
    assert.equal(login.status, 200);
    const { user } = await login.json();
    assert.equal(user.units, 'lb');
    const workouts = await (await earlyUser.fetch('/workouts')).json();
    assert.deepEqual(workouts.map((workout) => [workout.name, workout.notes]), [['Early workout', 'kept']]);
    const favorites = await (await earlyUser.fetch('/favorites')).json();
    assert.deepEqual(favorites.map((exercise) => exercise.id), ['squat']);
    const plan = await (await earlyUser.fetch('/workout-plan')).json();
    assert.equal(plan.profile.goal, 'Build Strength');
  });

  await context.test('the account moved to MongoDB; SQLite keeps only an id link row and a backup', async () => {
    const sqlite = new Database(databasePath, { readonly: true });
    const row = sqlite.prepare('SELECT name, email, password_hash FROM users WHERE id = 1').get();
    sqlite.close();
    assert.deepEqual(row, { name: '', email: 'user-1@users.mongodb', password_hash: '' });
    assert.match(processOutput, /Moved 1 account\(s\) from SQLite to MongoDB\. SQLite backup: .*fitness\.backup-before-mongo-users-\d+\.sqlite/);
  });

  await context.test('the password is upgraded to the current format on sign-in and still works', async () => {
    const again = await createClient().fetch('/auth/login', { method: 'POST', body: json({ email: 'early@example.com', password: 'early-password-1' }) });
    assert.equal(again.status, 200);
    const wrong = await createClient().fetch('/auth/login', { method: 'POST', body: json({ email: 'early@example.com', password: 'nope-nope-nope' }) });
    assert.equal(wrong.status, 401);
  });
});

test('platform features and per-account privacy', async (context) => {
  await context.test('rejects form-encoded state-changing requests (CSRF guard)', async () => {
    const response = await fetch(`${apiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=a%40example.com&password=whatever1',
    });
    assert.equal(response.status, 415);
  });

  await context.test('requires sign-in for the ExerciseAPI.dev proxy', async () => {
    assert.equal((await fetch(`${apiUrl}/exercise-api/exercises?q=bench`)).status, 401);
  });

  await context.test('registers two separate accounts', async () => {
    assert.equal((await alice.fetch('/auth/register', { method: 'POST', body: json({ name: 'Alice', email: 'alice@example.com', password: 'alice-password' }) })).status, 201);
    assert.equal((await bob.fetch('/auth/register', { method: 'POST', body: json({ name: 'Bob', email: 'bob@example.com', password: 'bob-password-1' }) })).status, 201);
    assert.deepEqual(await (await bob.fetch('/workouts')).json(), []);
  });

  await context.test('saves preferences through the profile endpoint', async () => {
    const response = await alice.fetch('/auth/profile', { method: 'PATCH', body: json({ units: 'lb', theme: 'dark', weeklyMinutesGoal: 200, heightCm: 170 }) });
    assert.equal(response.status, 200);
    const { user } = await response.json();
    assert.deepEqual([user.units, user.theme, user.weeklyMinutesGoal, user.heightCm], ['lb', 'dark', 200, 170]);
    assert.equal((await alice.fetch('/auth/profile', { method: 'PATCH', body: json({ units: 'stone' }) })).status, 400);
    assert.equal((await alice.fetch('/auth/profile', { method: 'PATCH', body: json({ weeklyMinutesGoal: 5 }) })).status, 400);
  });

  await context.test('stores the training split with the goal', async () => {
    const goal = { goal: 'Build Muscle', days: '3 days per week', experience: 'Beginner', split: 'ppl' };
    assert.deepEqual(await (await alice.fetch('/fitness-goal', { method: 'PUT', body: json(goal) })).json(), goal);
    assert.equal((await alice.fetch('/fitness-goal', { method: 'PUT', body: json({ ...goal, split: 'bro-split' }) })).status, 400);
  });

  await context.test('logs sets with weight and time, and edits them later', async () => {
    const created = await alice.fetch('/workouts', {
      method: 'POST',
      body: json({
        name: 'Push day',
        duration: 40,
        notes: 'Felt strong',
        exercises: [
          { name: 'Bench Press', exerciseId: 'exerciseapi:bench', category: 'strength', sets: [{ completed: true, reps: 8, weight: 60 }, { completed: true, reps: 6, weight: 62.5 }] },
          { name: 'Plank', sets: [{ completed: true, reps: 0, durationSeconds: 45 }] },
        ],
      }),
    });
    assert.equal(created.status, 201);
    const workout = await created.json();
    assert.equal(workout.notes, 'Felt strong');
    assert.equal(workout.exercises[0].sets[1].weight, 62.5);
    assert.equal(workout.exercises[1].sets[0].durationSeconds, 45);

    const invalid = await alice.fetch('/workouts', { method: 'POST', body: json({ name: 'Bad', duration: 10, exercises: [{ name: 'X', sets: [{ reps: 5, weight: -3 }] }] }) });
    assert.equal(invalid.status, 400);

    const edited = await (await alice.fetch(`/workouts/${workout.id}`, {
      method: 'PUT',
      body: json({ name: 'Push day', duration: 42, exercises: [{ name: 'Bench Press', sets: [{ completed: true, reps: 8, weight: 65 }] }] }),
    })).json();
    assert.equal(edited.exercises.length, 1);
    assert.equal(edited.exercises[0].sets[0].weight, 65);
    assert.equal(edited.status, 'Modified');

    // Bob cannot read, edit, or delete Alice's workout.
    assert.equal((await bob.fetch(`/workouts/${workout.id}`)).status, 404);
    assert.equal((await bob.fetch(`/workouts/${workout.id}`, { method: 'PUT', body: json({ name: 'Hacked', duration: 5 }) })).status, 404);
    assert.equal((await bob.fetch(`/workouts/${workout.id}`, { method: 'DELETE' })).status, 404);
  });

  await context.test('tracks body weight per account', async () => {
    assert.equal((await alice.fetch('/body-weights/2026-01-05', { method: 'PUT', body: json({ weightKg: 80.5 }) })).status, 200);
    assert.equal((await alice.fetch('/body-weights/2026-01-12', { method: 'PUT', body: json({ weightKg: 79.9 }) })).status, 200);
    assert.equal((await alice.fetch('/body-weights/not-a-date', { method: 'PUT', body: json({ weightKg: 79.9 }) })).status, 400);
    assert.equal((await alice.fetch('/body-weights/2026-01-19', { method: 'PUT', body: json({ weightKg: 5 }) })).status, 400);
    assert.deepEqual(await (await alice.fetch('/body-weights')).json(), [
      { date: '2026-01-05', weightKg: 80.5 },
      { date: '2026-01-12', weightKg: 79.9 },
    ]);
    assert.deepEqual(await (await bob.fetch('/body-weights')).json(), []);
    assert.equal((await alice.fetch('/body-weights/2026-01-12', { method: 'DELETE' })).status, 204);
  });

  await context.test('keeps custom exercises private and supports equipment filtering', async () => {
    const created = await bob.fetch('/exercises', {
      method: 'POST',
      body: json({ name: 'Bob Secret Curl', category: 'Upper body', level: 'Beginner', sets: 3, reps: '10 reps', instruction: 'Curl.', equipment: 'Dumbbell', muscle: 'Biceps' }),
    });
    assert.equal(created.status, 201);
    const { id, muscle, isCustom } = await created.json();
    assert.match(id, /^custom-/);
    assert.equal(muscle, 'Biceps');
    assert.equal(isCustom, true);
    assert.equal((await alice.fetch(`/exercises/${id}`)).status, 404);
    assert.equal((await alice.fetch(`/favorites/${id}`, { method: 'PUT' })).status, 404);
    assert.equal((await alice.fetch(`/exercises/${id}`, { method: 'DELETE' })).status, 404);
    const filtered = await (await bob.fetch('/exercises?equipment=Dumbbell')).json();
    assert.deepEqual(filtered.map((item) => item.name), ['Bob Secret Curl']);
  });

  await context.test('favorites an ExerciseAPI.dev exercise without adding it to the plan list', async () => {
    const response = await alice.fetch('/favorites/external-exercises', {
      method: 'POST',
      body: json({ externalId: 'Test_Row', name: 'Test Cable Row', category: 'strength', level: 'beginner', equipment: 'cable', instruction: 'Row it.', muscle: 'latissimus dorsi' }),
    });
    assert.equal(response.status, 201);
    const saved = await response.json();
    assert.equal(saved.isFavorite, true);
    assert.equal(saved.isAdded, false);
  });

  await context.test('deletes an account only with the right password', async () => {
    assert.equal((await bob.fetch('/auth/account', { method: 'DELETE', body: json({ password: 'wrong' }) })).status, 401);
    assert.equal((await bob.fetch('/auth/account', { method: 'DELETE', body: json({ password: 'bob-password-1' }) })).status, 204);
    const login = await createClient().fetch('/auth/login', { method: 'POST', body: json({ email: 'bob@example.com', password: 'bob-password-1' }) });
    assert.equal(login.status, 401);
  });
});
