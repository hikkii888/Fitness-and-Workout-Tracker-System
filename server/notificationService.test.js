import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { test } from 'node:test';
import {
  createWeeklyGoalNotification,
  getZonedDateParts,
  isValidTimeZone,
  runScheduledNotificationChecks,
} from './notificationService.js';

function createTestDatabase() {
  const database = new Database(':memory:');
  database.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY);
    CREATE TABLE notification_preferences (
      user_id INTEGER PRIMARY KEY,
      missed_workout_time TEXT,
      streak_reminder_time TEXT,
      hydration_enabled INTEGER,
      hydration_interval_hours INTEGER,
      time_zone TEXT
    );
    CREATE TABLE notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      dedupe_key TEXT NOT NULL,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, dedupe_key)
    );
    CREATE TABLE user_generated_workout_plans (user_id INTEGER PRIMARY KEY, plan_json TEXT NOT NULL);
    CREATE TABLE user_fitness_profiles (user_id INTEGER PRIMARY KEY, days TEXT NOT NULL);
    CREATE TABLE workout_sessions (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, date TEXT NOT NULL);
  `);
  return database;
}

function addUser(database, id, {
  missedWorkoutTime = '18:00',
  streakReminderTime = '21:00',
  hydrationEnabled = false,
  hydrationIntervalHours = 2,
  timeZone = 'Asia/Manila',
  plan = null,
} = {}) {
  database.prepare('INSERT INTO users (id) VALUES (?)').run(id);
  database.prepare(`
    INSERT INTO notification_preferences (
      user_id, missed_workout_time, streak_reminder_time,
      hydration_enabled, hydration_interval_hours, time_zone
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, missedWorkoutTime, streakReminderTime, Number(hydrationEnabled), hydrationIntervalHours, timeZone);
  if (plan) {
    database.prepare('INSERT INTO user_generated_workout_plans (user_id, plan_json) VALUES (?, ?)')
      .run(id, JSON.stringify(plan));
  }
}

function getNotifications(database, userId) {
  return database.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id').all(userId);
}

test('missed workout and streak reminders are local-time based and deduplicated', () => {
  const database = createTestDatabase();
  addUser(database, 1, {
    plan: { sessions: [{ day: 'Tuesday', name: 'Leg day' }] },
  });
  addUser(database, 2);
  database.prepare('INSERT INTO workout_sessions (user_id, date) VALUES (?, ?)').run(2, '2026-11-30T10:00:00.000Z');

  runScheduledNotificationChecks(database, new Date('2026-12-01T10:00:00.000Z'));
  runScheduledNotificationChecks(database, new Date('2026-12-01T10:00:00.000Z'));

  const missed = getNotifications(database, 1);
  assert.equal(missed.length, 1);
  assert.equal(missed[0].type, 'missed-workout');
  assert.match(missed[0].message, /Leg day/);

  runScheduledNotificationChecks(database, new Date('2026-12-01T13:00:00.000Z'));
  const streak = getNotifications(database, 2);
  assert.equal(streak.length, 1);
  assert.equal(streak[0].type, 'streak');
  assert.match(streak[0].message, /1-day streak/);

  database.close();
});

test('hydration reminders follow the configured interval within the local reminder window', () => {
  const database = createTestDatabase();
  addUser(database, 1, { hydrationEnabled: true, hydrationIntervalHours: 2 });

  runScheduledNotificationChecks(database, new Date('2026-12-01T00:00:00.000Z'));
  runScheduledNotificationChecks(database, new Date('2026-12-01T02:00:00.000Z'));
  runScheduledNotificationChecks(database, new Date('2026-12-01T01:00:00.000Z'));

  const notifications = getNotifications(database, 1);
  assert.equal(notifications.length, 2);
  assert.deepEqual(notifications.map((notification) => notification.dedupe_key), [
    'hydration:2026-12-01:08',
    'hydration:2026-12-01:10',
  ]);
  database.close();
});

test('weekly workout goal notification fires once after the configured workout count', () => {
  const database = createTestDatabase();
  database.prepare('INSERT INTO users (id) VALUES (1)').run();
  database.prepare('INSERT INTO user_fitness_profiles (user_id, days) VALUES (1, ?)').run('2 days per week');
  database.prepare('INSERT INTO workout_sessions (user_id, date) VALUES (1, ?), (1, ?)').run(
    '2026-12-01T10:00:00.000Z',
    '2026-12-02T10:00:00.000Z',
  );

  assert.equal(createWeeklyGoalNotification(database, 1, '2026-12-02T10:00:00.000Z'), true);
  assert.equal(createWeeklyGoalNotification(database, 1, '2026-12-02T10:00:00.000Z'), false);
  assert.equal(getNotifications(database, 1)[0].type, 'achievement');
  database.close();
});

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
