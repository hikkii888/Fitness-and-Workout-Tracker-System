import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient as newClient, createDatabase, json, startServer } from './helpers.js';

// Workout logging with weights, body weight, preferences, per-account privacy, and API errors.

let database;
let server;
let apiUrl;
const createClient = () => newClient(() => apiUrl);
const alice = createClient();
const bob = createClient();

before(async () => {
  database = await createDatabase();
  server = await startServer(database.url, { CORS_ORIGINS: 'http://localhost:5173' });
  ({ apiUrl } = server);
});

after(async () => {
  await server?.stop();
  await database?.drop();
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

  await context.test('sends a locked-down Content-Security-Policy', async () => {
    const response = await fetch(`${apiUrl}/health`);
    assert.equal(response.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
    // HSTS is production-only; the test server runs in development.
    assert.equal(response.headers.get('strict-transport-security'), null);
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
    assert.deepEqual(await (await alice.fetch('/fitness-goal', { method: 'PUT', body: json(goal) })).json(), { ...goal, equipment: 'any' });
    assert.equal((await alice.fetch('/fitness-goal', { method: 'PUT', body: json({ ...goal, split: 'bro-split' }) })).status, 400);
  });

  await context.test('stores the no-equipment option with the goal', async () => {
    const goal = { goal: 'Lose Weight', days: '3 days per week', experience: 'Beginner', split: 'auto', equipment: 'none' };
    assert.deepEqual(await (await alice.fetch('/fitness-goal', { method: 'PUT', body: json(goal) })).json(), goal);
    assert.deepEqual(await (await alice.fetch('/fitness-goal')).json(), goal);
    assert.equal((await alice.fetch('/fitness-goal', { method: 'PUT', body: json({ ...goal, equipment: 'barbell' }) })).status, 400);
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

test('only the configured frontends may call the API with credentials', async () => {
  const preflight = (origin) => fetch(`${apiUrl}/workouts`, {
    method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT' },
  });
  const allowed = await preflight('http://localhost:5173');
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  assert.equal((await preflight('http://evil.example')).headers.get('access-control-allow-origin'), null);
});

test('bad requests get clear errors, never a server error', async () => {
  const post = (body, headers = {}) => alice.fetch('/workouts', { method: 'POST', body, headers });
  assert.equal((await post('{not json')).status, 400);
  assert.equal((await post(json({ name: 'x'.repeat(900 * 1024) }))).status, 413);
  const routine = { name: 'R', exercises: [{ name: 'NUL \u0000 name', sets: 3, reps: '10 reps' }] };
  assert.equal((await alice.fetch('/routines', { method: 'POST', body: json(routine) })).status, 400);
  assert.equal((await alice.fetch('/workouts/99999999999')).status, 400);
  assert.equal((await alice.fetch('/body-weights/2026-02-31', { method: 'PUT', body: json({ weightKg: 80 }) })).status, 400);
  assert.equal((await alice.fetch('/body-weights/not-a-date', { method: 'DELETE' })).status, 404);
  assert.equal((await alice.fetch('/no-such-endpoint')).status, 404);
  assert.equal((await fetch(`${apiUrl}/no-such-endpoint`)).status, 401);
});

test('health reports the database', async () => {
  assert.deepEqual(await (await fetch(`${apiUrl}/health`)).json(), { status: 'ok', database: 'connected' });
});
