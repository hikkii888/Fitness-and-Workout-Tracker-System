import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { validateAnnouncement } from './admin.js';

// Admin portal API against a real, throwaway MongoDB (mongodb-memory-server) and a temp SQLite file.

let apiProcess;
let apiUrl;
let mongoServer;
let temporaryDirectory;
let processOutput = '';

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
        headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...options.headers },
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return response;
    },
  };
}

const json = (body) => JSON.stringify(body);
const admin = createClient();
const member = createClient();
const other = createClient();
let memberId;
let otherId;

const register = (client, name, email, password) => client.fetch('/auth/register', { method: 'POST', body: json({ name, email, password }) });

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  temporaryDirectory = await mkdtemp(join(tmpdir(), 'fitness-admin-api-'));
  const port = await getAvailablePort();
  apiUrl = `http://127.0.0.1:${port}/api`;
  apiProcess = spawn(process.execPath, [fileURLToPath(new URL('./index.js', import.meta.url))], {
    env: {
      ...process.env,
      DATABASE_PATH: join(temporaryDirectory, 'test.sqlite'),
      MONGODB_URI: mongoServer.getUri(),
      MONGODB_DB: 'form_admin_test',
      ADMIN_EMAILS: 'boss@example.com',
      EXERCISEAPI_KEY: '',
      PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProcess.stdout.on('data', (data) => { processOutput += data.toString(); });
  apiProcess.stderr.on('data', (data) => { processOutput += data.toString(); });
  const deadline = Date.now() + 20000;
  while (!processOutput.includes('MongoDB connected')) {
    if (apiProcess.exitCode !== null || Date.now() > deadline) throw new Error(`API did not connect to MongoDB: ${processOutput}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal((await register(admin, 'Boss', 'boss@example.com', 'boss-password')).status, 201);
  memberId = (await (await register(member, 'Mia', 'mia@example.com', 'mia-password')).json()).user.id;
  otherId = (await (await register(other, 'Omar', 'omar@example.com', 'omar-password')).json()).user.id;
});

after(async () => {
  if (apiProcess && apiProcess.exitCode === null) {
    apiProcess.kill('SIGTERM');
    await once(apiProcess, 'exit');
  }
  await mongoServer?.stop();
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

test('admin endpoints reject members and report MongoDB status to admins', async () => {
  assert.equal((await member.fetch('/admin/users')).status, 403);
  const status = await (await admin.fetch('/admin/status')).json();
  assert.equal(status.mongodb.connected, true);
  assert.equal(status.mongodb.database, 'form_admin_test');
});

test('members list, search, and detail', async () => {
  const all = await (await admin.fetch('/admin/users')).json();
  assert.equal(all.total, 3);
  const found = await (await admin.fetch('/admin/users?q=mia')).json();
  assert.deepEqual(found.items.map((user) => user.email), ['mia@example.com']);
  const wildcard = await (await admin.fetch(`/admin/users?q=${encodeURIComponent('%')}`)).json();
  assert.equal(wildcard.total, 0, 'LIKE wildcards in the search are literal');
  const detail = await (await admin.fetch(`/admin/users/${memberId}`)).json();
  assert.equal(detail.name, 'Mia');
  assert.deepEqual(detail.counts, { routines: 0, customExercises: 0, bodyWeights: 0 });
});

test('disabling a member signs them out and blocks sign-in; every action is audited', async () => {
  const disabled = await admin.fetch(`/admin/users/${otherId}`, { method: 'PATCH', body: json({ disabled: true }) });
  assert.equal((await disabled.json()).disabled, true);
  assert.equal((await other.fetch('/auth/me').then((response) => response.json())).user, null, 'existing session no longer works');
  const login = await other.fetch('/auth/login', { method: 'POST', body: json({ email: 'omar@example.com', password: 'omar-password' }) });
  assert.equal(login.status, 403);

  assert.equal((await admin.fetch(`/admin/users/${otherId}`, { method: 'PATCH', body: json({ disabled: false }) })).status, 200);
  const relogin = await other.fetch('/auth/login', { method: 'POST', body: json({ email: 'omar@example.com', password: 'omar-password' }) });
  assert.equal(relogin.status, 200);

  const self = await admin.fetch('/admin/users');
  const bossId = (await self.json()).items.find((user) => user.email === 'boss@example.com').id;
  assert.equal((await admin.fetch(`/admin/users/${bossId}`, { method: 'PATCH', body: json({ disabled: true }) })).status, 400);

  const audit = await (await admin.fetch('/admin/audit')).json();
  assert.deepEqual(audit.slice(0, 2).map((entry) => entry.action), ['user.enable', 'user.disable']);
  assert.equal(audit[0].adminEmail, 'boss@example.com');
  assert.equal(audit[0].target.email, 'omar@example.com');
});

test('granting admin and resetting a password', async () => {
  await admin.fetch(`/admin/users/${memberId}`, { method: 'PATCH', body: json({ isAdmin: true }) });
  assert.equal((await member.fetch('/admin/users')).status, 200, 'granted admin can use the portal');
  await admin.fetch(`/admin/users/${memberId}`, { method: 'PATCH', body: json({ isAdmin: false }) });
  assert.equal((await member.fetch('/admin/users')).status, 403);

  const { temporaryPassword } = await (await admin.fetch(`/admin/users/${memberId}/reset-password`, { method: 'POST' })).json();
  assert.equal(temporaryPassword.length, 12);
  assert.equal((await member.fetch('/workouts')).status, 401, 'old sessions end after a reset');
  const login = await member.fetch('/auth/login', { method: 'POST', body: json({ email: 'mia@example.com', password: temporaryPassword }) });
  assert.equal(login.status, 200);
  const audit = await (await admin.fetch('/admin/audit?action=user.reset_password')).json();
  assert.equal(audit.length, 1);
  assert.ok(!JSON.stringify(audit).includes(temporaryPassword), 'the temporary password is never stored');
});

test('announcements: only active ones reach members', async () => {
  const past = new Date(Date.now() - 2 * 86400000).toISOString();
  const yesterday = new Date(Date.now() - 86400000).toISOString();
  const tomorrow = new Date(Date.now() + 86400000).toISOString();
  const create = (body) => admin.fetch('/admin/announcements', { method: 'POST', body: json(body) });
  assert.equal((await create({ title: 'Now', message: 'Gym closed Friday', level: 'warning' })).status, 201);
  assert.equal((await create({ title: 'Later', message: 'Coming soon', startsAt: tomorrow })).status, 201);
  assert.equal((await create({ title: 'Over', message: 'Old news', startsAt: past, endsAt: yesterday })).status, 201);
  assert.equal((await create({ title: '', message: 'x' })).status, 400);

  const visible = await (await member.fetch('/announcements')).json();
  assert.deepEqual(visible.map((item) => item.title), ['Now']);
  const all = await (await admin.fetch('/admin/announcements')).json();
  assert.equal(all.length, 3);
  const now = all.find((item) => item.title === 'Now');
  const updated = await admin.fetch(`/admin/announcements/${now.id}`, { method: 'PUT', body: json({ ...now, title: 'Now (updated)' }) });
  assert.equal((await updated.json()).title, 'Now (updated)');
  assert.equal((await admin.fetch(`/admin/announcements/${now.id}`, { method: 'DELETE' })).status, 204);
  assert.deepEqual(await (await member.fetch('/announcements')).json(), []);
  assert.equal((await admin.fetch('/admin/announcements/not-an-id', { method: 'DELETE' })).status, 404);
});

test('feedback: member sends, admin replies, member sees the reply', async () => {
  assert.equal((await member.fetch('/feedback', { method: 'POST', body: json({ category: 'bug', message: 'no' }) })).status, 400);
  const sent = await member.fetch('/feedback', { method: 'POST', body: json({ category: 'idea', message: 'Please add a dark mode toggle on the workout page.' }) });
  assert.equal(sent.status, 201);
  const { id } = await sent.json();

  const list = await (await admin.fetch('/admin/feedback?status=open')).json();
  assert.equal(list.counts.open, 1);
  assert.equal(list.items[0].userEmail, 'mia@example.com');
  const replied = await admin.fetch(`/admin/feedback/${id}`, { method: 'PATCH', body: json({ status: 'done', reply: 'Added — thanks!' }) });
  assert.equal((await replied.json()).status, 'done');

  const mine = await (await member.fetch('/feedback')).json();
  assert.equal(mine[0].reply, 'Added — thanks!');
  assert.equal(mine[0].status, 'done');
  assert.deepEqual(await (await other.fetch('/feedback')).json(), [], 'members only see their own feedback');
});

test('settings: closing sign-ups and turning off feedback take effect immediately', async () => {
  assert.equal((await admin.fetch('/admin/settings', { method: 'PUT', body: json({ signupsEnabled: 'no' }) })).status, 400);
  assert.equal((await admin.fetch('/admin/settings', { method: 'PUT', body: json({ unknown: true }) })).status, 400);
  const saved = await admin.fetch('/admin/settings', { method: 'PUT', body: json({ signupsEnabled: false, feedbackEnabled: false }) });
  assert.equal((await saved.json()).settings.signupsEnabled, false);
  assert.deepEqual(await (await fetch(`${apiUrl}/settings`)).json(), { signupsEnabled: false, feedbackEnabled: false });
  assert.equal((await register(createClient(), 'Late', 'late@example.com', 'late-password')).status, 403);
  assert.equal((await member.fetch('/feedback', { method: 'POST', body: json({ category: 'other', message: 'Hello there admin' }) })).status, 403);
  await admin.fetch('/admin/settings', { method: 'PUT', body: json({ signupsEnabled: true, feedbackEnabled: true }) });
  assert.equal((await register(createClient(), 'Late', 'late@example.com', 'late-password')).status, 201);
});

test('analytics combine SQLite totals with MongoDB events', async () => {
  await member.fetch('/workouts', { method: 'POST', body: json({ name: 'Arms', duration: 30, exercises: [{ name: 'Dumbbell Curl', sets: [{ reps: 10, weight: 8, completed: true }] }] }) });
  const analytics = await (await admin.fetch('/admin/analytics')).json();
  assert.equal(analytics.totals.workouts, 1);
  assert.equal(analytics.activeMembers7, 1);
  assert.equal(analytics.signupsByWeek.length, 12);
  assert.equal(analytics.signupsByWeek.at(-1).count, 4);
  assert.equal(analytics.workoutsByDay.length, 30);
  assert.equal(analytics.workoutsByDay.at(-1).count, 1);
  assert.deepEqual(analytics.topExercises, [{ label: 'Dumbbell Curl', count: 1 }]);
  assert.ok(analytics.mongo.signedIn7 >= 3);
  assert.ok(analytics.mongo.eventsByType.some((event) => event.label === 'workout_saved'));
});

test('custom exercise moderation and deleting a member clean up', async () => {
  await member.fetch('/exercises', { method: 'POST', body: json({ name: 'Spam Lift', category: 'Upper body', level: 'Beginner', sets: 3, reps: '10 reps', instruction: 'Do it.' }) });
  const exercises = await (await admin.fetch('/admin/custom-exercises?q=spam')).json();
  assert.equal(exercises[0].ownerEmail, 'mia@example.com');
  assert.equal((await admin.fetch(`/admin/custom-exercises/${exercises[0].id}`, { method: 'DELETE' })).status, 204);
  assert.deepEqual(await (await admin.fetch('/admin/custom-exercises?q=spam')).json(), []);

  assert.equal((await admin.fetch(`/admin/users/${memberId}`, { method: 'DELETE' })).status, 204);
  assert.equal((await admin.fetch(`/admin/users/${memberId}`)).status, 404);
  const feedback = await (await admin.fetch('/admin/feedback')).json();
  assert.equal(feedback.items.length, 0, "the deleted member's feedback is removed");
  const actions = (await (await admin.fetch('/admin/audit?limit=100')).json()).map((entry) => entry.action);
  for (const action of ['exercise.delete', 'user.delete', 'settings.update', 'feedback.update', 'announcement.create']) {
    assert.ok(actions.includes(action), `${action} is audited`);
  }
});

test('announcement validation', () => {
  const now = new Date('2026-11-29T10:00:00Z');
  assert.equal(validateAnnouncement({ title: 'A', message: 'B' }, now).announcement.startsAt, now);
  assert.match(validateAnnouncement({ title: 'A', message: 'B', level: 'loud' }).error, /Level/);
  assert.match(validateAnnouncement({ title: 'A', message: 'B', startsAt: '2026-12-02', endsAt: '2026-12-01' }).error, /after/);
});

test('admin creates and edits members stored in MongoDB (full CRUD)', async () => {
  const created = await admin.fetch('/admin/users', { method: 'POST', body: json({ name: 'Nina New', email: 'Nina@Example.com' }) });
  assert.equal(created.status, 201);
  const { member, temporaryPassword } = await created.json();
  assert.equal(member.email, 'nina@example.com');
  assert.equal(temporaryPassword.length, 12);
  assert.equal((await admin.fetch('/admin/users', { method: 'POST', body: json({ name: 'Dup', email: 'nina@example.com' }) })).status, 409);
  assert.equal((await admin.fetch('/admin/users', { method: 'POST', body: json({ name: 'X', email: 'bad' }) })).status, 400);

  const nina = createClient();
  const login = await nina.fetch('/auth/login', { method: 'POST', body: json({ email: 'nina@example.com', password: temporaryPassword }) });
  assert.equal(login.status, 200);
  assert.equal((await nina.fetch('/workouts', { method: 'POST', body: json({ name: 'First', duration: 20, exercises: [] }) })).status, 201, 'SQLite data links to the MongoDB user id');

  const edited = await admin.fetch(`/admin/users/${member.id}`, { method: 'PATCH', body: json({ name: 'Nina Renamed', email: 'nina.r@example.com' }) });
  assert.equal(edited.status, 200);
  assert.deepEqual(await edited.json().then(({ name, email }) => ({ name, email })), { name: 'Nina Renamed', email: 'nina.r@example.com' });
  assert.equal((await admin.fetch(`/admin/users/${member.id}`, { method: 'PATCH', body: json({ email: 'omar@example.com' }) })).status, 409);
  const me = await (await nina.fetch('/auth/me')).json();
  assert.equal(me.user.name, 'Nina Renamed', 'the member sees the change on their next request');

  const audit = (await (await admin.fetch('/admin/audit?limit=100')).json()).map((entry) => entry.action);
  assert.ok(audit.includes('user.create') && audit.includes('user.update'));
  assert.equal((await admin.fetch(`/admin/users/${member.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await nina.fetch('/workouts')).status, 401, 'deleted member is signed out');
});
