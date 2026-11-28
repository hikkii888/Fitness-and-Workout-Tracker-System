import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Tests for the shared ExerciseAPI.dev cache, saved routines, and data export.
// A small fake ExerciseAPI server stands in for the real one.

let mongoServer;
let apiProcess;
let apiUrl;
let fakeApi;
let temporaryDirectory;
let databasePath;
let processOutput = '';
const upstream = { hits: [], mode: 'ok' };

async function getAvailablePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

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
      if (setCookie) cookie = setCookie.split(';')[0];
      return response;
    },
  };
}

const json = (body) => JSON.stringify(body);
const alice = createClient();
const bob = createClient();

before(async () => {
  // Accounts live in MongoDB: each test file gets its own throwaway MongoDB.
  mongoServer = await MongoMemoryServer.create();
  temporaryDirectory = await mkdtemp(join(tmpdir(), 'fitness-features-api-'));
  databasePath = join(temporaryDirectory, 'test.sqlite');
  fakeApi = createHttpServer((request, response) => {
    upstream.hits.push(request.url);
    if (request.headers['x-api-key'] !== 'test-key') {
      response.writeHead(401, { 'Content-Type': 'application/json' });
      return response.end('{"error":{"code":"INVALID_API_KEY"}}');
    }
    if (upstream.mode === 'rate-limited') {
      response.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '30' });
      return response.end('{"error":{"code":"RATE_LIMIT_EXCEEDED","message":"Slow down"}}');
    }
    response.writeHead(200, { 'Content-Type': 'application/json' });
    return response.end(json({ data: [{ id: 'Bench', name: 'Bench Press', request: request.url }], total: 1, limit: 20, offset: 0 }));
  });
  fakeApi.listen(0, '127.0.0.1');
  await once(fakeApi, 'listening');

  const port = await getAvailablePort();
  apiUrl = `http://127.0.0.1:${port}/api`;
  apiProcess = spawn(process.execPath, [fileURLToPath(new URL('./index.js', import.meta.url))], {
    env: {
      ...process.env,
      MONGODB_URI: mongoServer.getUri(),
      MONGODB_DB: 'form_test',
      DATABASE_PATH: databasePath,
      EXERCISEAPI_KEY: 'test-key',
      EXERCISEAPI_BASE_URL: `http://127.0.0.1:${fakeApi.address().port}/v1`,
      ADMIN_EMAILS: '',
      PORT: String(port),
    },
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
  assert.equal((await alice.fetch('/auth/register', { method: 'POST', body: json({ name: 'Alice', email: 'alice@example.com', password: 'alice-password' }) })).status, 201);
  assert.equal((await bob.fetch('/auth/register', { method: 'POST', body: json({ name: 'Bob', email: 'bob@example.com', password: 'bob-password-1' }) })).status, 201);
});

after(async () => {
  await mongoServer?.stop();
  if (apiProcess && apiProcess.exitCode === null) {
    apiProcess.kill('SIGTERM');
    await once(apiProcess, 'exit');
  }
  fakeApi?.close();
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

test('ExerciseAPI.dev responses are cached on the server and shared', async (context) => {
  await context.test('first request goes upstream, the same request from another user is served from cache', async () => {
    const first = await alice.fetch('/exercise-api/exercises?q=bench&limit=20&offset=0');
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('x-cache'), 'MISS');
    const second = await bob.fetch('/exercise-api/exercises?offset=0&limit=20&q=bench');
    assert.equal(second.status, 200);
    assert.equal(second.headers.get('x-cache'), 'HIT');
    assert.equal(upstream.hits.length, 1, 'parameter order does not create a second cache entry');
    assert.equal((await second.json()).data[0].name, 'Bench Press');
  });

  await context.test('unknown query parameters are not forwarded', async () => {
    await alice.fetch('/exercise-api/exercises?q=row&apiKey=steal&limit=5');
    assert.ok(!upstream.hits.at(-1).includes('apiKey'));
  });

  await context.test('random results are never cached', async () => {
    const before = upstream.hits.length;
    await alice.fetch('/exercise-api/exercises?random=true');
    await alice.fetch('/exercise-api/exercises?random=true');
    assert.equal(upstream.hits.length, before + 2);
  });

  await context.test('rate-limit errors pass through when nothing is cached', async () => {
    upstream.mode = 'rate-limited';
    const response = await alice.fetch('/exercise-api/exercises?q=squat');
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('retry-after'), '30');
    upstream.mode = 'ok';
  });

  await context.test('serves older cached data when the API is rate-limited', async () => {
    // Age the cached "bench" search so it is past its freshness window.
    const db = new Database(databasePath);
    db.prepare("UPDATE exercise_api_cache SET fetched_at = 0 WHERE cache_key LIKE '/exercises?%q=bench%'").run();
    db.close();
    upstream.mode = 'rate-limited';
    const before = upstream.hits.length;
    const response = await bob.fetch('/exercise-api/exercises?q=bench&limit=20&offset=0');
    assert.equal(upstream.hits.length, before + 1, 'tried the API first');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-cache'), 'STALE');
    assert.equal((await response.json()).data[0].name, 'Bench Press');
    upstream.mode = 'ok';
  });
});

test('saved routines are validated and private', async (context) => {
  let routineId;
  const routine = {
    name: 'Push A',
    notes: 'Heavy day',
    exercises: [
      { name: 'Bench Press', exerciseId: 'exerciseapi:Bench', category: 'strength', sets: 4, reps: '6-8 reps', restSeconds: 120, images: ['Bench/0.jpg'] },
      { name: 'Plank', sets: 3, reps: '30 sec' },
    ],
  };

  await context.test('creates, lists, and updates a routine', async () => {
    const created = await alice.fetch('/routines', { method: 'POST', body: json(routine) });
    assert.equal(created.status, 201);
    const body = await created.json();
    routineId = body.id;
    assert.equal(body.exercises[1].restSeconds, 90, 'rest defaults to 90 seconds');
    assert.deepEqual(body.days, [], 'not scheduled by default');
    const updated = await alice.fetch(`/routines/${routineId}`, { method: 'PUT', body: json({ ...routine, name: 'Push A (v2)', days: ['Thursday', 'Monday'] }) });
    const updatedBody = await updated.json();
    assert.equal(updatedBody.name, 'Push A (v2)');
    assert.deepEqual(updatedBody.days, ['Monday', 'Thursday'], 'days are stored in week order');
    assert.equal((await alice.fetch(`/routines/${routineId}`, { method: 'PUT', body: json({ ...routine, days: ['Funday'] }) })).status, 400);
    assert.deepEqual((await (await alice.fetch('/routines')).json()).map((item) => item.name), ['Push A (v2)']);
  });

  await context.test('rejects invalid routines', async () => {
    assert.equal((await alice.fetch('/routines', { method: 'POST', body: json({ name: '', exercises: routine.exercises }) })).status, 400);
    assert.equal((await alice.fetch('/routines', { method: 'POST', body: json({ name: 'Empty', exercises: [] }) })).status, 400);
    assert.equal((await alice.fetch('/routines', { method: 'POST', body: json({ name: 'Bad sets', exercises: [{ name: 'X', sets: 99, reps: '5' }] }) })).status, 400);
  });

  await context.test('another account cannot see, edit, or delete it', async () => {
    assert.deepEqual(await (await bob.fetch('/routines')).json(), []);
    assert.equal((await bob.fetch(`/routines/${routineId}`, { method: 'PUT', body: json(routine) })).status, 404);
    assert.equal((await bob.fetch(`/routines/${routineId}`, { method: 'DELETE' })).status, 404);
    assert.equal((await alice.fetch(`/routines/${routineId}`, { method: 'DELETE' })).status, 204);
  });
});

test('exports only the signed-in account data', async () => {
  await alice.fetch('/workouts', { method: 'POST', body: json({ name: 'Export me', duration: 20, exercises: [{ name: 'Squat', sets: [{ completed: true, reps: 5, weight: 100 }] }] }) });
  await alice.fetch('/body-weights/2026-02-01', { method: 'PUT', body: json({ weightKg: 70 }) });
  await bob.fetch('/workouts', { method: 'POST', body: json({ name: 'Bob only', duration: 10, exercises: [] }) });
  const response = await alice.fetch('/export');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /attachment; filename="form-export-/);
  const data = await response.json();
  assert.equal(data.format, 'form-fitness-export');
  assert.equal(data.account.email, 'alice@example.com');
  assert.equal(data.account.password_hash, undefined);
  assert.deepEqual(data.workouts.map((workout) => workout.name), ['Export me']);
  assert.deepEqual(data.bodyWeights, [{ date: '2026-02-01', weightKg: 70 }]);
  assert.equal((await fetch(`${apiUrl}/export`)).status, 401);
});

test('stores the muscles trained by each logged exercise', async () => {
  const created = await alice.fetch('/workouts', {
    method: 'POST',
    body: json({ name: 'Chest day', duration: 30, exercises: [{ name: 'Bench Press', muscles: 'Pectoralis Major Sternal Head, Triceps Brachii', sets: [{ completed: true, reps: 8, weight: 60 }] }] }),
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).exercises[0].muscles, 'Pectoralis Major Sternal Head, Triceps Brachii');
  const tooLong = await alice.fetch('/workouts', { method: 'POST', body: json({ name: 'Bad', duration: 5, exercises: [{ name: 'X', muscles: 'x'.repeat(301), sets: [] }] }) });
  assert.equal(tooLong.status, 400);
});

test('stores effort (RPE), exercise notes, and supersets', async () => {
  const created = await alice.fetch('/workouts', {
    method: 'POST',
    body: json({
      name: 'Superset day',
      duration: 30,
      exercises: [
        { name: 'Bench Press', supersetGroup: 'A', notes: 'Pause at the bottom', sets: [{ completed: true, reps: 8, weight: 60, rpe: 8.5 }] },
        { name: 'Row', supersetGroup: 'A', sets: [{ completed: true, reps: 10, weight: 40 }] },
      ],
    }),
  });
  assert.equal(created.status, 201);
  const [bench, row] = (await created.json()).exercises;
  assert.equal(bench.sets[0].rpe, 8.5);
  assert.equal(bench.notes, 'Pause at the bottom');
  assert.equal(bench.supersetGroup, 'A');
  assert.equal(row.supersetGroup, 'A');
  assert.equal(row.sets[0].rpe, undefined);
  const badRpe = await alice.fetch('/workouts', { method: 'POST', body: json({ name: 'Bad', duration: 5, exercises: [{ name: 'X', sets: [{ reps: 5, rpe: 11 }] }] }) });
  assert.equal(badRpe.status, 400);
  const badGroup = await alice.fetch('/workouts', { method: 'POST', body: json({ name: 'Bad', duration: 5, exercises: [{ name: 'X', supersetGroup: '<script>', sets: [] }] }) });
  assert.equal(badGroup.status, 400);
});

test('tracks body measurements per account', async () => {
  const saved = await alice.fetch('/body-measurements/2026-03-01', { method: 'PUT', body: json({ waistCm: 82.25, bodyFatPct: 18 }) });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { date: '2026-03-01', waistCm: 82.3, chestCm: null, hipsCm: null, armCm: null, thighCm: null, neckCm: null, bodyFatPct: 18 });
  assert.equal((await alice.fetch('/body-measurements/2026-03-02', { method: 'PUT', body: json({}) })).status, 400);
  assert.equal((await alice.fetch('/body-measurements/2026-03-02', { method: 'PUT', body: json({ waistCm: 5 }) })).status, 400);
  assert.equal((await alice.fetch('/body-measurements/2026-03-01', { method: 'PUT', body: json({ waistCm: 81, armCm: 33 }) })).status, 200);
  const list = await (await alice.fetch('/body-measurements')).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].armCm, 33);
  assert.deepEqual(await (await bob.fetch('/body-measurements')).json(), []);
  assert.equal((await bob.fetch('/body-measurements/2026-03-01', { method: 'DELETE' })).status, 404);
  const exported = await (await alice.fetch('/export')).json();
  assert.equal(exported.bodyMeasurements[0].waistCm, 81);
  assert.equal((await alice.fetch('/body-measurements/2026-03-01', { method: 'DELETE' })).status, 204);
});

test('30-day goal: one active goal per account, validated', async () => {
  assert.equal(await (await alice.fetch('/challenge')).json(), null);
  const created = await alice.fetch('/challenge', { method: 'PUT', body: json({ targetWorkouts: 12, startDate: '2026-11-28' }) });
  assert.equal(created.status, 200);
  const goal = await created.json();
  assert.deepEqual([goal.targetWorkouts, goal.lengthDays, goal.startDate], [12, 30, '2026-11-28']);
  const replaced = await (await alice.fetch('/challenge', { method: 'PUT', body: json({ targetWorkouts: 16, lengthDays: 28, startDate: '2026-12-01' }) })).json();
  assert.equal((await (await alice.fetch('/challenge')).json()).id, replaced.id, 'the newest goal is the active one');
  assert.equal((await alice.fetch('/challenge', { method: 'PUT', body: json({ targetWorkouts: 0, startDate: '2026-11-28' }) })).status, 400);
  assert.equal((await alice.fetch('/challenge', { method: 'PUT', body: json({ targetWorkouts: 5, startDate: 'soon' }) })).status, 400);
  assert.equal(await (await bob.fetch('/challenge')).json(), null, 'goals are private');
  assert.equal((await alice.fetch('/challenge', { method: 'DELETE' })).status, 204);
  assert.equal(await (await alice.fetch('/challenge')).json(), null);
});

test('stores a workout time, reminder, and routine times', async () => {
  const saved = await (await alice.fetch('/auth/profile', { method: 'PATCH', body: json({ workoutTime: '18:30', reminderMinutes: 30 }) })).json();
  assert.deepEqual([saved.user.workoutTime, saved.user.reminderMinutes], ['18:30', 30]);
  assert.equal((await alice.fetch('/auth/profile', { method: 'PATCH', body: json({ workoutTime: '25:00' }) })).status, 400);
  const routine = await (await alice.fetch('/routines', { method: 'POST', body: json({ name: 'Morning', days: ['Monday'], time: '07:15', exercises: [{ name: 'Plank', sets: 2, reps: '30 sec' }] }) })).json();
  assert.equal(routine.time, '07:15');
  assert.equal((await alice.fetch('/routines', { method: 'POST', body: json({ name: 'Bad', time: '7pm', exercises: [{ name: 'X', sets: 1, reps: '5' }] }) })).status, 400);
});
