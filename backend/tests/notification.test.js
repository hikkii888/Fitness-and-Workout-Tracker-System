import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createDatabase } from './helpers.js';
import { getZonedDateParts, isValidTimeZone } from '../src/utils/timeZone.js';

let database;
let models;
let sequelize;
let createWeeklyGoalNotification;
let runScheduledNotificationChecks;

before(async () => {
  database = await createDatabase({ seed: false });
  // The service connects on import, so it is loaded once the test database exists.
  process.env.DATABASE_URL = database.url;
  models = await import('../src/models/index.js');
  ({ sequelize } = await import('../src/config/database.js'));
  ({ createWeeklyGoalNotification, runScheduledNotificationChecks } = await import('../src/services/notification.service.js'));
});

after(async () => {
  await sequelize?.close();
  await database?.drop();
});

beforeEach(() => models.User.destroy({ where: {} }));

const addWorkout = (userId, date) => models.Workout.create({ user_id: userId, name: 'Workout', date, duration: 30 });

async function addUser(id, { hydrationEnabled = false, hydrationIntervalHours = 2, plan = null } = {}) {
  await models.User.create({ id, name: 'Test User', email: `user-${id}@example.com`, password_hash: 'x' });
  await models.NotificationPreference.create({
    user_id: id,
    hydration_enabled: hydrationEnabled,
    hydration_interval_hours: hydrationIntervalHours,
    time_zone: 'Asia/Manila',
  });
  if (plan) await models.WorkoutPlan.create({ user_id: id, plan });
}

const getNotifications = (userId) => models.Notification.findAll({ where: { user_id: userId }, order: ['id'] });

test('missed workout and streak reminders are local-time based and deduplicated', async () => {
  await addUser(1, {
    plan: { sessions: [{ day: 'Tuesday', name: 'Leg day' }] },
  });
  await addUser(2);
  await addWorkout(2, '2026-11-30T10:00:00.000Z');

  await runScheduledNotificationChecks(new Date('2026-12-01T10:00:00.000Z'));
  await runScheduledNotificationChecks(new Date('2026-12-01T10:00:00.000Z'));

  const missed = await getNotifications(1);
  assert.equal(missed.length, 1);
  assert.equal(missed[0].type, 'missed-workout');
  assert.match(missed[0].message, /Leg day/);

  await runScheduledNotificationChecks(new Date('2026-12-01T13:00:00.000Z'));
  const streak = await getNotifications(2);
  assert.equal(streak.length, 1);
  assert.equal(streak[0].type, 'streak');
  assert.match(streak[0].message, /1-day streak/);
});

test('hydration reminders follow the configured interval within the local reminder window', async () => {
  await addUser(1, { hydrationEnabled: true, hydrationIntervalHours: 2 });

  await runScheduledNotificationChecks(new Date('2026-12-01T00:00:00.000Z'));
  await runScheduledNotificationChecks(new Date('2026-12-01T02:00:00.000Z'));
  await runScheduledNotificationChecks(new Date('2026-12-01T01:00:00.000Z'));

  const notifications = await getNotifications(1);
  assert.equal(notifications.length, 2);
  assert.deepEqual(notifications.map((notification) => notification.dedupe_key), [
    'hydration:2026-12-01:08',
    'hydration:2026-12-01:10',
  ]);});

test('weekly workout goal notification fires once after the configured workout count', async () => {
  await addUser(1);
  await models.FitnessProfile.create({ user_id: 1, goal: 'Stay Active', days: '2 days per week', experience: 'Beginner' });
  await addWorkout(1, '2026-12-01T10:00:00.000Z');
  await addWorkout(1, '2026-12-02T10:00:00.000Z');

  assert.equal(await createWeeklyGoalNotification(1, '2026-12-02T10:00:00.000Z'), true);
  assert.equal(await createWeeklyGoalNotification(1, '2026-12-02T10:00:00.000Z'), false);
  assert.equal((await getNotifications(1))[0].type, 'achievement');});

test('time zone helpers accept valid zones and calculate local calendar parts', () => {
  assert.equal(isValidTimeZone('Asia/Manila'), true);
  assert.equal(isValidTimeZone('Not/AZone'), false);
  assert.deepEqual(getZonedDateParts(new Date('2026-12-01T10:00:00.000Z'), 'Asia/Manila'), {
    date: '2026-12-01',
    weekday: 'Tuesday',
    hour: 18,
    minute: 0,
  });
});
