import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongoServer;
let apiProcess;
let apiUrl;
let authCookie;
let temporaryDirectory;
let processOutput = '';

async function fetch(url, options = {}) {
  const headers = new Headers(options.headers);
  if (authCookie && !headers.has('cookie')) headers.set('Cookie', authCookie);
  return globalThis.fetch(url, { ...options, headers });
}

async function getAvailablePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForApi() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (apiProcess.exitCode !== null) throw new Error(`API process exited early: ${processOutput}`);
    try {
      const response = await fetch(`${apiUrl}/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`API did not start in time: ${processOutput}`);
}

before(async () => {
  // Accounts live in MongoDB: each test file gets its own throwaway MongoDB.
  mongoServer = await MongoMemoryServer.create();
  temporaryDirectory = await mkdtemp(join(tmpdir(), 'fitness-tracker-api-'));
  const port = await getAvailablePort();
  apiUrl = `http://127.0.0.1:${port}/api`;
  const databasePath = join(temporaryDirectory, 'test.sqlite');
  const legacyDatabase = new Database(databasePath);
  legacyDatabase.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE exercises (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      level TEXT NOT NULL,
      sets INTEGER NOT NULL,
      reps TEXT NOT NULL,
      instruction TEXT NOT NULL,
      equipment TEXT NOT NULL DEFAULT 'No equipment'
    );
    INSERT INTO exercises (id, name, category, level, sets, reps, instruction)
      VALUES ('squat', 'Bodyweight Squat', 'Lower body', 'Beginner', 3, '10 reps', 'Squat with control.');
    CREATE TABLE favorite_exercises (
      exercise_id TEXT PRIMARY KEY REFERENCES exercises(id) ON DELETE CASCADE
    );
    INSERT INTO favorite_exercises (exercise_id) VALUES ('squat');
    CREATE TABLE plan_exercises (
      exercise_id TEXT PRIMARY KEY REFERENCES exercises(id) ON DELETE CASCADE,
      added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO plan_exercises (exercise_id) VALUES ('squat');
  `);
  legacyDatabase.close();
  apiProcess = spawn(process.execPath, [fileURLToPath(new URL('./index.js', import.meta.url))], {
    env: {
      ...process.env,
      MONGODB_URI: mongoServer.getUri(),
      MONGODB_DB: 'form_test',
      DATABASE_PATH: databasePath,
      EXERCISEAPI_KEY: '',
      ADMIN_EMAILS: ' API-TEST@example.com ',
      PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProcess.stdout.on('data', (data) => { processOutput += data.toString(); });
  apiProcess.stderr.on('data', (data) => { processOutput += data.toString(); });
  await waitForApi();
  const account = await globalThis.fetch(`${apiUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'API Test User',
      email: 'api-test@example.com',
      password: 'strong-test-password',
    }),
  });
  assert.equal(account.status, 201);
  authCookie = account.headers.get('set-cookie').split(';')[0];
});

after(async () => {
  await mongoServer?.stop();
  if (apiProcess && apiProcess.exitCode === null) {
    apiProcess.kill('SIGTERM');
    await once(apiProcess, 'exit');
  }
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

test('admin overview is restricted to configured email addresses', async () => {
  const anonymousResponse = await globalThis.fetch(`${apiUrl}/admin/overview`);
  assert.equal(anonymousResponse.status, 401);

  const adminUser = await (await fetch(`${apiUrl}/auth/me`)).json();
  assert.equal(adminUser.user.isAdmin, true);

  const adminResponse = await fetch(`${apiUrl}/admin/overview`);
  assert.equal(adminResponse.status, 200);
  const overview = await adminResponse.json();
  assert.equal(overview.users, 1);
  assert.equal(overview.workouts, 0);
  assert.equal(overview.exercises, 15);
  assert.equal(overview.workoutsLast7Days, 0);

  const regularAccount = await globalThis.fetch(`${apiUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Regular User',
      email: 'regular-user@example.com',
      password: 'strong-test-password',
    }),
  });
  const regularCookie = regularAccount.headers.get('set-cookie').split(';')[0];
  assert.equal((await regularAccount.json()).user.isAdmin, false);
  const forbiddenResponse = await globalThis.fetch(`${apiUrl}/admin/overview`, {
    headers: { Cookie: regularCookie },
  });
  assert.equal(forbiddenResponse.status, 403);
});

test('admin dashboard manages shared exercises, assignments, and client progress', async () => {
  const anonymousExercises = await globalThis.fetch(`${apiUrl}/admin/exercises`);
  assert.equal(anonymousExercises.status, 401);

  const regularRegistration = await globalThis.fetch(`${apiUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Admin Dashboard Client',
      email: 'admin-dashboard-client@example.com',
      password: 'strong-test-password',
    }),
  });
  assert.equal(regularRegistration.status, 201);
  const regularBody = await regularRegistration.json();
  const clientId = regularBody.user.id;
  const clientCookie = regularRegistration.headers.get('set-cookie').split(';')[0];

  const forbiddenExercises = await globalThis.fetch(`${apiUrl}/admin/exercises`, {
    headers: { Cookie: clientCookie },
  });
  assert.equal(forbiddenExercises.status, 403);

  const initialExercises = await fetch(`${apiUrl}/admin/exercises`).then((response) => response.json());
  assert.equal(initialExercises.length, 15);
  assert.equal(initialExercises.find((exercise) => exercise.id === 'squat').targetMuscleGroup, 'Legs');

  const exercisePayload = {
    name: 'Admin Catalog Test Exercise',
    targetMuscleGroup: 'Back',
    equipment: 'Dumbbells',
    difficulty: 'Intermediate',
    mediaUrl: 'https://example.com/row-demo',
    formCues: 'Keep your back neutral and pull with control.',
  };
  const createdExerciseResponse = await fetch(`${apiUrl}/admin/exercises`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(exercisePayload),
  });
  assert.equal(createdExerciseResponse.status, 201);
  const createdExercise = await createdExerciseResponse.json();
  assert.equal(createdExercise.targetMuscleGroup, 'Back');
  assert.equal(createdExercise.mediaUrl, exercisePayload.mediaUrl);

  const invalidMediaResponse = await fetch(`${apiUrl}/admin/exercises`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...exercisePayload, name: 'Invalid Media Exercise', mediaUrl: 'javascript:alert(1)' }),
  });
  assert.equal(invalidMediaResponse.status, 400);

  const updatedExerciseResponse = await fetch(`${apiUrl}/admin/exercises/${createdExercise.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...exercisePayload, targetMuscleGroup: 'Shoulders', difficulty: 'Advanced' }),
  });
  assert.equal(updatedExerciseResponse.status, 200);
  const updatedExercise = await updatedExerciseResponse.json();
  assert.equal(updatedExercise.targetMuscleGroup, 'Shoulders');
  assert.equal(updatedExercise.difficulty, 'Advanced');

  const templates = await fetch(`${apiUrl}/admin/plans`).then((response) => response.json());
  assert.equal(templates.length, 4);
  assert.ok(templates.every((template) => template.days === '3 days per week'));

  const clients = await fetch(`${apiUrl}/admin/clients`).then((response) => response.json());
  const client = clients.find((item) => item.id === clientId);
  assert.ok(client);
  assert.equal(client.hasPlan, false);
  assert.equal(client.status, 'Inactive');
  assert.equal(clients.some((item) => item.email === 'api-test@example.com'), false);

  const assignmentResponse = await fetch(`${apiUrl}/admin/clients/${clientId}/plan`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ templateId: 'strength-foundations' }),
  });
  assert.equal(assignmentResponse.status, 200);
  const assignedClient = await assignmentResponse.json();
  assert.equal(assignedClient.assignedPlan, 'Strength Foundations');
  assert.equal(assignedClient.hasPlan, true);

  const clientPlan = await fetch(`${apiUrl}/workout-plan`, {
    headers: { Cookie: clientCookie },
  }).then((response) => response.json());
  assert.equal(clientPlan.templateId, 'strength-foundations');
  assert.equal(clientPlan.sessions.length, 3);
  assert.ok(clientPlan.sessions.every((session) => session.exercises.length === 3));

  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const workoutResponse = await fetch(`${apiUrl}/workouts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: clientCookie },
    body: JSON.stringify({
      name: 'Full Body A',
      date: `${monday.toISOString().slice(0, 10)}T12:00:00.000Z`,
      duration: 30,
      exercises: [{ name: 'Bodyweight Squat', sets: [{ completed: true, reps: 10 }] }],
    }),
  });
  assert.equal(workoutResponse.status, 201);

  const progressResponse = await fetch(`${apiUrl}/admin/clients/${clientId}/progress`);
  assert.equal(progressResponse.status, 200);
  const progress = await progressResponse.json();
  assert.equal(progress.client.completedThisWeek, 1);
  assert.equal(progress.client.scheduledThisWeek, 3);
  assert.equal(progress.workouts.length, 1);

  const overview = await fetch(`${apiUrl}/admin/overview`).then((response) => response.json());
  assert.equal(overview.totalWorkoutPlans, 4);
  assert.equal(overview.totalExercises, 16);
  assert.equal(overview.assignedClients, 1);
  assert.equal(overview.activeClients, 1);
  assert.equal(overview.weeklyCompletionRate, 33);

  const deletedExerciseResponse = await fetch(`${apiUrl}/admin/exercises/${createdExercise.id}`, {
    method: 'DELETE',
  });
  assert.equal(deletedExerciseResponse.status, 204);
  const deletedExerciseLookup = await fetch(`${apiUrl}/admin/exercises/${createdExercise.id}`);
  assert.equal(deletedExerciseLookup.status, 404);
});

test('exercise, plan, workout, and progress API workflows persist correctly', async (context) => {
  await context.test('assigns existing single-user favorites and plan items to the first account', async () => {
    const [squat] = (await fetch(`${apiUrl}/exercises?search=Bodyweight%20Squat`).then((response) => response.json()));
    assert.equal(squat.isFavorite, true);
    assert.equal(squat.isAdded, true);
  });

  await context.test('reports missing ExerciseAPI.dev configuration without exposing credentials', async () => {
    const status = await (await fetch(`${apiUrl}/exercise-api/status`)).json();
    assert.equal(status.configured, false);

    const response = await fetch(`${apiUrl}/exercise-api/exercises?q=bench&limit=1`);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error.code, 'API_NOT_CONFIGURED');
    assert.ok(body.error.hint.includes('EXERCISEAPI_KEY'));
    assert.equal(body.error.details.setup_url, 'https://exerciseapi.dev/dashboard');
  });

  await context.test('filters the seeded exercise catalog', async () => {
    const response = await fetch(`${apiUrl}/exercises?category=Core`);
    assert.equal(response.status, 200);
    const exercises = await response.json();
    assert.ok(exercises.length >= 3);
    assert.ok(exercises.every((exercise) => exercise.category === 'Core'));
  });

  await context.test('persists fitness goal preferences for recommendations', async () => {
    assert.equal(await (await fetch(`${apiUrl}/fitness-goal`)).json(), null);
    const profile = {
      goal: 'Improve Endurance',
      days: '6 days per week',
      experience: 'Intermediate',
    };
    const saveResponse = await fetch(`${apiUrl}/fitness-goal`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    assert.equal(saveResponse.status, 200);
    // The training split defaults to "auto" when it is not provided.
    assert.deepEqual(await saveResponse.json(), { ...profile, split: 'auto' });
    assert.deepEqual(await (await fetch(`${apiUrl}/fitness-goal`)).json(), { ...profile, split: 'auto' });

    const invalidResponse = await fetch(`${apiUrl}/fitness-goal`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...profile, goal: 'Run faster' }),
    });
    assert.equal(invalidResponse.status, 400);
  });

  await context.test('persists a validated generated workout plan', async () => {
    assert.equal(await (await fetch(`${apiUrl}/workout-plan`)).json(), null);
    const plannedExercise = {
      id: 'API_Test_Squat',
      source: 'ExerciseAPI',
      name: 'API Test Squat',
      category: 'strength',
      level: 'beginner',
      equipment: 'body only',
      primaryMuscles: ['quadriceps'],
      secondaryMuscles: [],
      instructions: ['Squat with control.'],
      overview: 'A catalog exercise.',
      sets: 3,
      reps: '10 reps',
      restSeconds: 60,
      role: 'workout',
      completed: false,
      prescriptionSource: 'Application recommendation',
    };
    const recoveryExercise = {
      ...plannedExercise,
      id: 'API_Test_Mobility',
      name: 'API Test Mobility',
      category: 'mobility',
      role: 'warm-up',
      reps: '30 sec',
      sets: 1,
      restSeconds: 15,
    };
    const cooldownExercise = {
      ...recoveryExercise,
      id: 'API_Test_Stretch',
      name: 'API Test Stretch',
      category: 'stretching',
      role: 'cool-down',
    };
    const plan = {
      profile: {
        goal: 'Build Strength',
        days: '2 days per week',
        experience: 'Beginner',
      },
      generatedAt: new Date().toISOString(),
      recoveryDays: ['Tuesday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'],
      sessions: ['Monday', 'Thursday'].map((day, index) => ({
        id: `session-${index + 1}`,
        day,
        name: `Strength · Full Body ${index + 1}`,
        focus: `Full Body ${index + 1}`,
        warmup: [recoveryExercise],
        exercises: [
          plannedExercise,
          { ...plannedExercise, id: `API_Test_Squat_${index}`, name: `API Test Squat ${index}` },
          { ...plannedExercise, id: `API_Test_Press_${index}`, name: `API Test Press ${index}` },
        ],
        cooldown: [cooldownExercise],
      })),
    };
    const saveResponse = await fetch(`${apiUrl}/workout-plan`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(plan),
    });
    assert.equal(saveResponse.status, 200);
    assert.deepEqual(await saveResponse.json(), plan);
    assert.deepEqual(await (await fetch(`${apiUrl}/workout-plan`)).json(), plan);

    const updatedPlan = structuredClone(plan);
    updatedPlan.sessions[0].exercises[0].completed = true;
    const updateResponse = await fetch(`${apiUrl}/workout-plan`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedPlan),
    });
    assert.equal(updateResponse.status, 200);
    const persistedPlan = await (await fetch(`${apiUrl}/workout-plan`)).json();
    assert.equal(persistedPlan.sessions[0].exercises[0].completed, true);

    const invalidResponse = await fetch(`${apiUrl}/workout-plan`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...updatedPlan, sessions: [] }),
    });
    assert.equal(invalidResponse.status, 400);
  });

  await context.test('creates, reads, updates, and deletes catalog exercises', async () => {
    const newExercise = {
      id: 'api-test-step-up',
      name: 'API Test Step-up',
      category: 'Lower body',
      level: 'Beginner',
      sets: 3,
      reps: '8 / side',
      instruction: 'Step up with control.',
    };
    const createResponse = await fetch(`${apiUrl}/exercises`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newExercise),
    });
    assert.equal(createResponse.status, 201);

    const readResponse = await fetch(`${apiUrl}/exercises/${newExercise.id}`);
    assert.equal((await readResponse.json()).name, newExercise.name);

    const updateResponse = await fetch(`${apiUrl}/exercises/${newExercise.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newExercise, name: 'Updated API Test Step-up' }),
    });
    assert.equal((await updateResponse.json()).name, 'Updated API Test Step-up');

    const deleteResponse = await fetch(`${apiUrl}/exercises/${newExercise.id}`, { method: 'DELETE' });
    assert.equal(deleteResponse.status, 204);
    assert.equal((await fetch(`${apiUrl}/exercises/${newExercise.id}`)).status, 404);
  });

  await context.test('persists favorites and planned exercises', async () => {
    const favoriteResponse = await fetch(`${apiUrl}/favorites/squat`, { method: 'PUT' });
    const planResponse = await fetch(`${apiUrl}/plan/exercises/squat`, { method: 'PUT' });
    assert.equal(favoriteResponse.status, 204);
    assert.equal(planResponse.status, 204);

    const response = await fetch(`${apiUrl}/exercises?search=Bodyweight%20Squat`);
    const [squat] = await response.json();
    assert.equal(squat.isFavorite, true);
    assert.equal(squat.isAdded, true);

    await fetch(`${apiUrl}/favorites/squat`, { method: 'DELETE' });
    await fetch(`${apiUrl}/plan/exercises/squat`, { method: 'DELETE' });
  });

  await context.test('adds an ExerciseAPI.dev exercise to the persistent workout plan', async () => {
    const externalExercise = {
      externalId: 'API_Test_External_Squat',
      name: 'API Test External Squat',
      category: 'strength',
      level: 'beginner',
      equipment: 'body only',
      instruction: 'Keep your chest lifted and squat with control.',
    };
    const response = await fetch(`${apiUrl}/plan/external-exercises`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(externalExercise),
    });
    assert.equal(response.status, 201);
    const savedExercise = await response.json();
    assert.equal(savedExercise.id, 'exerciseapi:API_Test_External_Squat');
    assert.equal(savedExercise.isAdded, true);

    const plannedExercises = await (await fetch(`${apiUrl}/plan/exercises`)).json();
    assert.ok(plannedExercises.some((exercise) => exercise.id === savedExercise.id));

    const duplicateResponse = await fetch(`${apiUrl}/plan/external-exercises`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(externalExercise),
    });
    assert.equal(duplicateResponse.status, 200);

    await fetch(`${apiUrl}/plan/exercises/${encodeURIComponent(savedExercise.id)}`, { method: 'DELETE' });
    await fetch(`${apiUrl}/exercises/${encodeURIComponent(savedExercise.id)}`, { method: 'DELETE' });
  });

  await context.test('rejects invalid external exercises before saving them', async () => {
    const response = await fetch(`${apiUrl}/plan/external-exercises`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ externalId: 'missing-fields' }),
    });
    assert.equal(response.status, 400);
    assert.ok((await response.json()).error);
  });

  await context.test('creates, updates, summarizes, and deletes workout sessions', async () => {
    const createResponse = await fetch(`${apiUrl}/workouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'API test workout',
        duration: 25,
        difficulty: 'just-right',
        feltPain: false,
        exercises: [{
          name: 'Bodyweight Squat',
          sets: [{ completed: true, reps: 10 }, { completed: false, reps: 8 }],
        }],
      }),
    });
    assert.equal(createResponse.status, 201);
    const workout = await createResponse.json();
    assert.equal(workout.exercises[0].name, 'Bodyweight Squat');
    assert.equal(workout.exercises[0].sets[0].reps, 10);

    const stats = await (await fetch(`${apiUrl}/progress`)).json();
    assert.equal(stats.reduce((total, week) => total + week.workouts, 0), 1, JSON.stringify(stats));
    assert.equal(stats.reduce((total, week) => total + week.minutes, 0), 25);
    assert.equal(stats.reduce((total, week) => total + week.reps, 0), 10);

    const balance = await (await fetch(`${apiUrl}/progress/balance`)).json();
    assert.equal(balance[0].category, 'Lower body');
    assert.equal(balance[0].volume, 10);

    const updateResponse = await fetch(`${apiUrl}/workouts/${workout.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Updated test workout', duration: 30 }),
    });
    assert.equal((await updateResponse.json()).name, 'Updated test workout');

    const deleteResponse = await fetch(`${apiUrl}/workouts/${workout.id}`, { method: 'DELETE' });
    assert.equal(deleteResponse.status, 204);
    assert.deepEqual(await (await fetch(`${apiUrl}/workouts`)).json(), []);
  });

  await context.test('rejects invalid workout input', async () => {
    const response = await fetch(`${apiUrl}/workouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '', duration: -1 }),
    });
    assert.equal(response.status, 400);
    assert.ok((await response.json()).error);
  });
});

test('accounts persist profile details and keep workout data private', async () => {
  const anonymousWorkouts = await globalThis.fetch(`${apiUrl}/workouts`);
  assert.equal(anonymousWorkouts.status, 401);
  const anonymousProfile = await globalThis.fetch(`${apiUrl}/auth/me`);
  assert.deepEqual(await anonymousProfile.json(), { user: null });
  const wrongPassword = await globalThis.fetch(`${apiUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'api-test@example.com', password: 'wrong-password' }),
  });
  assert.equal(wrongPassword.status, 401);

  const login = await globalThis.fetch(`${apiUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'API-TEST@example.com', password: 'strong-test-password' }),
  });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /HttpOnly/);

  const profileUpdate = await fetch(`${apiUrl}/auth/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: '+1 (555) 123-4567',
      addressLine1: '123 Fitness Street',
      city: 'Portland',
      region: 'Oregon',
      postalCode: '97201',
      country: 'United States',
    }),
  });
  assert.equal(profileUpdate.status, 200);
  const profile = (await profileUpdate.json()).user;
  assert.equal(profile.addressLine1, '123 Fitness Street');
  assert.equal(profile.city, 'Portland');
  assert.equal(profile.phone, '+1 (555) 123-4567');
  assert.equal('password_hash' in profile, false);

  const invalidProfileUpdate = await fetch(`${apiUrl}/auth/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: 'not a phone' }),
  });
  assert.equal(invalidProfileUpdate.status, 400);

  const duplicateAccount = await globalThis.fetch(`${apiUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Another User',
      email: 'API-TEST@example.com',
      password: 'strong-test-password',
    }),
  });
  assert.equal(duplicateAccount.status, 409);

  const workoutResponse = await fetch(`${apiUrl}/workouts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Private workout',
      duration: 20,
      exercises: [],
    }),
  });
  assert.equal(workoutResponse.status, 201);
  const workout = await workoutResponse.json();
  await fetch(`${apiUrl}/favorites/squat`, { method: 'PUT' });

  const secondAccount = await globalThis.fetch(`${apiUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Second API User',
      email: 'second-api-test@example.com',
      password: 'another-strong-password',
    }),
  });
  assert.equal(secondAccount.status, 201);
  const secondCookie = secondAccount.headers.get('set-cookie').split(';')[0];
  const secondWorkouts = await globalThis.fetch(`${apiUrl}/workouts`, {
    headers: { Cookie: secondCookie },
  });
  assert.deepEqual(await secondWorkouts.json(), []);
  const secondSquat = (await globalThis.fetch(`${apiUrl}/exercises?search=Bodyweight%20Squat`, {
    headers: { Cookie: secondCookie },
  }).then((response) => response.json())).find((exercise) => exercise.id === 'squat');
  assert.equal(secondSquat.isFavorite, false);

  const cannotEditOtherWorkout = await globalThis.fetch(`${apiUrl}/workouts/${workout.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: secondCookie },
    body: JSON.stringify({ name: 'Stolen workout', duration: 25 }),
  });
  assert.equal(cannotEditOtherWorkout.status, 404);

  const secondGoal = await globalThis.fetch(`${apiUrl}/fitness-goal`, {
    headers: { Cookie: secondCookie },
  });
  assert.equal(await secondGoal.json(), null);
  await fetch(`${apiUrl}/favorites/squat`, { method: 'DELETE' });

  const secondLogout = await globalThis.fetch(`${apiUrl}/auth/logout`, {
    method: 'POST',
    headers: { Cookie: secondCookie },
  });
  assert.equal(secondLogout.status, 204);
  assert.match(secondLogout.headers.get('set-cookie'), /Max-Age=0/);
});

test('search filters fitness data and notification preferences and achievements are user-scoped', async () => {
  const anonymousSearch = await globalThis.fetch(`${apiUrl}/search?q=chest`);
  assert.equal(anonymousSearch.status, 401);
  const anonymousNotifications = await globalThis.fetch(`${apiUrl}/notifications`);
  assert.equal(anonymousNotifications.status, 401);

  const initialNotifications = await fetch(`${apiUrl}/notifications?timeZone=Asia%2FManila`);
  assert.equal(initialNotifications.status, 200);
  const initialNotificationData = await initialNotifications.json();
  assert.equal(initialNotificationData.preferences.timeZone, 'Asia/Manila');
  assert.equal(initialNotificationData.preferences.hydrationEnabled, false);

  const savedPreferences = await fetch(`${apiUrl}/notifications/preferences`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      missedWorkoutTime: '18:30',
      streakReminderTime: '21:15',
      hydrationEnabled: true,
      hydrationIntervalHours: 3,
      timeZone: 'Asia/Manila',
    }),
  });
  assert.equal(savedPreferences.status, 200);
  assert.equal((await savedPreferences.json()).hydrationIntervalHours, 3);

  const invalidPreferences = await fetch(`${apiUrl}/notifications/preferences`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      missedWorkoutTime: '25:61',
      streakReminderTime: '21:15',
      hydrationEnabled: true,
      hydrationIntervalHours: 3,
      timeZone: 'Asia/Manila',
    }),
  });
  assert.equal(invalidPreferences.status, 400);

  const muscleSearch = await fetch(`${apiUrl}/search?q=chest`);
  const muscleResults = await muscleSearch.json();
  assert.ok(muscleResults.exercises.some((exercise) => exercise.name === 'Incline Push-up'));
  const popularResults = await fetch(`${apiUrl}/search`).then((response) => response.json());
  assert.equal(popularResults.popularExercises.length, 6);

  const privateExercise = await fetch(`${apiUrl}/exercises`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'api-search-private-exercise',
      name: 'Private Search Exercise',
      category: 'Lower body',
      level: 'Beginner',
      sets: 3,
      reps: '10 reps',
      instruction: 'Move with control.',
    }),
  });
  assert.equal(privateExercise.status, 201);
  const privateSearch = await fetch(`${apiUrl}/search?q=private%20search`).then((response) => response.json());
  assert.ok(privateSearch.exercises.some((exercise) => exercise.name === 'Private Search Exercise'));

  const savedWorkout = await fetch(`${apiUrl}/workouts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Search Fixture Workout', duration: 25, exercises: [] }),
  });
  assert.equal(savedWorkout.status, 201);
  const workoutSearch = await fetch(`${apiUrl}/search?q=search%20fixture`).then((response) => response.json());
  assert.ok(workoutSearch.workouts.some((workout) => workout.name === 'Search Fixture Workout'));

  const privateAccount = await globalThis.fetch(`${apiUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Search Privacy User',
      email: 'search-privacy@example.com',
      password: 'strong-test-password',
    }),
  });
  const privateCookie = privateAccount.headers.get('set-cookie').split(';')[0];
  const privateUserSearch = await globalThis.fetch(`${apiUrl}/search?q=private%20search`, {
    headers: { Cookie: privateCookie },
  }).then((response) => response.json());
  assert.equal(privateUserSearch.exercises.some((exercise) => exercise.name === 'Private Search Exercise'), false);
  const privateUserNotifications = await globalThis.fetch(`${apiUrl}/notifications`, {
    headers: { Cookie: privateCookie },
  }).then((response) => response.json());
  assert.equal(privateUserNotifications.unreadCount, 0);

  const achievementAccount = await globalThis.fetch(`${apiUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Weekly Goal User',
      email: 'weekly-goal@example.com',
      password: 'strong-test-password',
    }),
  });
  const achievementCookie = achievementAccount.headers.get('set-cookie').split(';')[0];
  const goalProfile = await globalThis.fetch(`${apiUrl}/fitness-goal`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: achievementCookie },
    body: JSON.stringify({ goal: 'Build Strength', days: '2 days per week', experience: 'Beginner' }),
  });
  assert.equal(goalProfile.status, 200);

  const currentDate = new Date();
  const weekStart = new Date(Date.UTC(
    currentDate.getUTCFullYear(),
    currentDate.getUTCMonth(),
    currentDate.getUTCDate() - ((currentDate.getUTCDay() + 6) % 7),
  ));
  for (let offset = 0; offset < 2; offset += 1) {
    const workoutDate = new Date(weekStart);
    workoutDate.setUTCDate(weekStart.getUTCDate() + offset);
    const workoutResponse = await globalThis.fetch(`${apiUrl}/workouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: achievementCookie },
      body: JSON.stringify({
        name: `Goal Workout ${offset + 1}`,
        date: workoutDate.toISOString().slice(0, 10),
        duration: 20,
        exercises: [],
      }),
    });
    assert.equal(workoutResponse.status, 201);
  }
  const achievementNotifications = await globalThis.fetch(`${apiUrl}/notifications`, {
    headers: { Cookie: achievementCookie },
  }).then((response) => response.json());
  assert.equal(achievementNotifications.unreadCount, 1);
  assert.equal(achievementNotifications.notifications[0].type, 'achievement');

  const markedRead = await globalThis.fetch(
    `${apiUrl}/notifications/${achievementNotifications.notifications[0].id}/read`,
    { method: 'PATCH', headers: { Cookie: achievementCookie } },
  );
  assert.equal(markedRead.status, 204);
  const readAll = await globalThis.fetch(`${apiUrl}/notifications/read-all`, {
    method: 'POST',
    headers: { Cookie: achievementCookie },
  });
  assert.equal(readAll.status, 204);
});
