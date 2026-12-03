import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient as newClient, createDatabase, json, runSql, startServer } from './helpers.js';

// Strict request bodies, table locations, and dates that come from PostgreSQL.

let database;
let server;
let apiUrl;
const admin = newClient(() => apiUrl);
const send = (method, path, body) => admin.fetch(path, { method, body: typeof body === 'string' ? body : json(body) });

const exercise = { name: 'Lift', category: 'Core', level: 'Beginner', sets: 3, reps: '10 reps', instruction: 'Lift.' };
const external = { externalId: 'x', name: 'Ext', category: 'core', level: 'beginner', instruction: 'Do.' };
const workout = { name: 'W', duration: 20, exercises: [{ name: 'Squat', sets: [{ completed: true, reps: 5 }] }] };
const routine = { name: 'R', exercises: [{ name: 'Squat', sets: 3, reps: '10 reps' }] };
const catalogExercise = { name: 'Catalog', targetMuscleGroup: 'Back', equipment: 'Barbell', difficulty: 'Beginner', formCues: 'Pull.' };

/** Every endpoint that takes a body: method, path, a valid body, and a field set to the wrong type. */
const endpoints = [
  ['POST', '/auth/register', { name: 'Reg', email: 'reg@example.com', password: 'reg-password' }, { name: 5 }],
  ['POST', '/auth/login', { email: 'a@example.com', password: 'some-password' }, { password: 12345678 }],
  ['PATCH', '/auth/profile', { age: 30 }, { age: '23' }],
  ['PATCH', '/auth/password', { currentPassword: 'a', newPassword: 'new-password' }, { newPassword: 12345678 }],
  ['DELETE', '/auth/account', { password: 'x' }, { password: 5 }],
  ['POST', '/exercises', exercise, { sets: '3' }],
  ['PUT', '/exercises/none', exercise, { sets: '3' }],
  ['POST', '/favorites/external-exercises', external, { name: 5 }],
  ['POST', '/plan/external-exercises', external, { instruction: ['Do.'] }],
  ['POST', '/workouts', workout, { duration: '20' }],
  ['PUT', '/workouts/1', { name: 'W', duration: 20 }, { duration: '20' }],
  ['POST', '/routines', routine, { days: 'Monday' }],
  ['PUT', '/routines/1', routine, { exercises: {} }],
  ['PUT', '/fitness-goal', { goal: 'Stay Active', days: '2 days per week', experience: 'Beginner' }, { days: 2 }],
  ['PUT', '/workout-plan', { profile: {}, generatedAt: '2026-01-01', recoveryDays: [], sessions: [] }, { profile: { days: 2 } }],
  ['PUT', '/challenge', { targetWorkouts: 5, startDate: '2026-12-01' }, { targetWorkouts: '5' }],
  ['PUT', '/body-weights/2026-01-01', { weightKg: 80 }, { weightKg: '80' }],
  ['PUT', '/body-measurements/2026-01-01', { waistCm: 80 }, { waistCm: '80' }],
  ['PUT', '/notifications/preferences', {
    missedWorkoutTime: '18:00', streakReminderTime: '21:00', hydrationEnabled: true, hydrationIntervalHours: 2, timeZone: 'UTC',
  }, { hydrationEnabled: 'true' }],
  ['POST', '/feedback', { category: 'idea', message: 'A good idea.' }, { message: 12345 }],
  ['POST', '/admin/exercises', catalogExercise, { formCues: 5 }],
  ['PUT', '/admin/exercises/none', catalogExercise, { equipment: ['Barbell'] }],
  ['PUT', '/admin/clients/1/plan', { templateId: 'strength-foundations' }, { templateId: 5 }],
  ['POST', '/admin/users', { name: 'New', email: 'new@example.com' }, { isAdmin: 'true' }],
  ['PATCH', '/admin/users/1', { name: 'New' }, { disabled: 'false' }],
  ['PUT', '/admin/settings', { loginMaxAttempts: 10 }, { loginMaxAttempts: '10' }],
  ['POST', '/admin/announcements', { title: 'T', message: 'M' }, { endsAt: 'tomorrow' }],
  ['PUT', '/admin/announcements/none', { title: 'T', message: 'M' }, { title: 5 }],
  ['PATCH', '/admin/feedback/none', { status: 'done' }, { reply: 5 }],
];

before(async () => {
  database = await createDatabase();
  server = await startServer(database.url, { ADMIN_EMAILS: 'admin@example.com' });
  ({ apiUrl } = server);
  const registered = await send('POST', '/auth/register', { name: 'Admin', email: 'admin@example.com', password: 'admin-password' });
  assert.equal(registered.status, 201);
});

after(async () => {
  await server?.stop();
  await database?.drop();
});

for (const [method, path, valid, wrongType] of endpoints) {
  test(`${method} ${path} rejects missing, malformed, unknown and wrongly typed input`, async () => {
    const error = async (body) => {
      const response = await (body === undefined ? admin.fetch(path, { method }) : send(method, path, body));
      assert.equal(response.status, 400, json(body));
      return (await response.json()).error;
    };
    assert.equal(await error(undefined), 'Send a JSON object as the request body.');
    assert.equal(await error([valid]), 'Send a JSON object as the request body.');
    assert.equal(await error('{bad json'), 'Request body must be valid JSON.');
    assert.equal(await error({ ...valid, surprise: 1 }), 'Unknown field: surprise.');
    assert.notEqual(await error({ ...valid, ...wrongType }), '');
    if (path !== '/admin/settings') assert.notEqual(await error({}), '');
  });
}

test('nested fields are checked too', async () => {
  const withSet = (set) => ({ ...workout, exercises: [{ name: 'Squat', sets: [set] }] });
  for (const body of [withSet({ completed: 'true' }), withSet({ reps: '5' }), withSet({ extra: 1 }), withSet(null),
    { ...workout, exercises: [{ name: 'Squat', sets: [], extra: 1 }] }, { ...workout, date: '2026-02-31' }, { ...workout, date: '1' }]) {
    assert.equal((await send('POST', '/workouts', body)).status, 400, json(body));
  }
  assert.equal((await send('POST', '/routines', { ...routine, exercises: [{ ...routine.exercises[0], extra: 1 }] })).status, 400);
});

test('endpoints without input reject a body', async () => {
  for (const [method, path] of [['POST', '/auth/logout'], ['POST', '/notifications/read-all'], ['PATCH', '/notifications/1/read'],
    ['POST', '/admin/users/1/reset-password'], ['PUT', '/favorites/squat'], ['PUT', '/plan/exercises/squat']]) {
    assert.equal((await send(method, path, { surprise: 1 })).status, 400, path);
  }
  assert.equal((await admin.fetch('/favorites/squat', { method: 'PUT' })).status, 204);
});

test('every protected endpoint asks for a sign-in before it looks at the body', async () => {
  const open = ['/auth/register', '/auth/login'];
  for (const [method, path, valid] of endpoints.filter((endpoint) => !open.includes(endpoint[1]))) {
    const response = await fetch(`${apiUrl}${path}`, { method, body: json(valid), headers: { 'Content-Type': 'application/json' } });
    assert.equal(response.status, 401, `${method} ${path}`);
  }
});

test('the custom exercise form may send the whole exercise back', async () => {
  const created = await (await send('POST', '/exercises', exercise)).json();
  const updated = await send('PUT', `/exercises/${created.id}`, { ...created, name: 'Lift 2' });
  assert.equal((await updated.json()).name, 'Lift 2');
});

test('tables are grouped in schemas', async () => {
  const rows = await runSql(database.url, `
    SELECT table_schema AS schema, COUNT(*)::int AS tables FROM information_schema.tables
    WHERE table_schema IN ('auth', 'admin', 'public') GROUP BY 1 ORDER BY 1
  `);
  // public includes sequelize-cli's SequelizeMeta.
  assert.deepEqual(rows, [{ schema: 'admin', tables: 6 }, { schema: 'auth', tables: 2 }, { schema: 'public', tables: 18 }]);
});

test('PostgreSQL decides when things happened', async () => {
  const sent = await (await send('POST', '/workouts', { ...workout, date: '2001-01-01T00:00:00.000Z' })).json();
  const [stored] = await runSql(database.url, `
    SELECT abs(extract(epoch FROM created_at - date) - 20 * 60) < 5 AS "startedBeforeSaving", created_at = updated_at AS "untouched"
    FROM public.workout_session WHERE id = $1
  `, [sent.id]);
  assert.deepEqual(stored, { startedBeforeSaving: true, untouched: true });

  const edited = await (await send('PUT', `/workouts/${sent.id}`, { name: 'W', duration: 20, date: '2026-03-01T10:00:00.000Z' })).json();
  assert.equal(edited.date, '2026-03-01T10:00:00.000Z', 'a date the user picks afterwards is kept');
  const [after] = await runSql(database.url, 'SELECT updated_at > created_at AS stamped FROM public.workout_session WHERE id = $1', [sent.id]);
  assert.equal(after.stamped, true, 'the trigger stamps updated_at');

  const [session] = await runSql(database.url, "SELECT expires_at = created_at + interval '30 days' AS exact FROM auth.session LIMIT 1");
  assert.equal(session.exact, true);
  await runSql(database.url, "UPDATE auth.session SET expires_at = now() - interval '1 second'");
  assert.equal((await admin.fetch('/workouts')).status, 401, 'an expired session no longer works');
});
