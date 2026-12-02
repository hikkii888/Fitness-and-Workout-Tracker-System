import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeAchievements, computeStreaks, consistencyGrid, estimateOneRepMax, exerciseHistory, monthlySeries,
  newRecordsInWorkout, personalRecords, summarize, weeklySeries, workoutTotals,
} from './stats.js';
import { formatVolume, formatWeight, kgToUnit, unitToKg } from './format.js';

const day = (dateKey, extra = {}) => ({ id: dateKey, name: 'Session', date: `${dateKey}T10:00:00`, duration: 30, exercises: [], ...extra });
const bench = (sets) => ({ name: 'Bench Press', sets });

test('totals only count completed sets', () => {
  const totals = workoutTotals({ exercises: [bench([
    { completed: true, reps: 8, weight: 60 },
    { completed: false, reps: 8, weight: 60 },
    { completed: true, reps: 6, weight: 70 },
  ])] });
  assert.deepEqual(totals, { exercises: 1, sets: 2, plannedSets: 3, reps: 14, volume: 900, timedSeconds: 0 });
  assert.equal(summarize([day('2026-01-01', { duration: 20 }), day('2026-01-02', { duration: 40 })]).minutes, 60);
});

test('daily streak allows today to be empty, and tracks longest and weekly streaks', () => {
  const today = new Date(2026, 10, 28, 9); // Saturday
  const workouts = ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13'].map((key) => day(key));
  const streaks = computeStreaks(workouts, today);
  assert.equal(streaks.current, 3);
  assert.equal(streaks.longest, 4);
  assert.equal(streaks.weekly, 1); // week of Nov 16 has no workout
  assert.equal(computeStreaks([], today).current, 0);
});

test('weekly, monthly and heatmap buckets line up with dates', () => {
  const today = new Date(2026, 10, 28, 9);
  const workouts = [day('2026-11-23', { duration: 45 }), day('2026-11-24', { duration: 15 }), day('2026-10-05')];
  const weeks = weeklySeries(workouts, 8, today);
  assert.equal(weeks.length, 8);
  assert.equal(weeks.at(-1).workouts, 2);
  assert.equal(weeks.at(-1).minutes, 60);
  const months = monthlySeries(workouts, 3, today);
  assert.deepEqual(months.map((month) => month.workouts), [0, 1, 2]);
  const grid = consistencyGrid(workouts, 2, today);
  assert.equal(grid.length, 2);
  assert.equal(grid[1][0].count, 1); // Monday of the current week
  assert.equal(grid[1][6].future, true); // Sunday is after Saturday
});

test('personal records and new-record detection', () => {
  const earlier = day('2026-11-01', { id: 1, exercises: [bench([{ completed: true, reps: 5, weight: 80 }])] });
  const later = day('2026-11-08', { id: 2, exercises: [bench([{ completed: true, reps: 3, weight: 85 }, { completed: false, reps: 1, weight: 120 }])] });
  const [record] = personalRecords([earlier, later]);
  assert.equal(record.maxWeight.value, 85);
  assert.equal(record.sessions, 2);
  assert.ok(Math.abs(record.bestOneRepMax.value - estimateOneRepMax(85, 3)) < 0.001);
  assert.deepEqual(newRecordsInWorkout(later, [earlier]).map((item) => item.type), ['Heaviest weight']);
  assert.deepEqual(newRecordsInWorkout(earlier, []), [], 'first time is not a record');
  const history = exerciseHistory([later, earlier], 'bench press');
  assert.deepEqual(history.map((row) => row.maxWeight), [80, 85]);
});

test('achievements are derived from real data', () => {
  const none = computeAchievements([]);
  assert.ok(none.every((item) => !item.unlocked));
  const one = computeAchievements([day('2026-11-01', { duration: 65 })]);
  assert.equal(one.find((item) => item.id === 'first').unlocked, true);
  assert.equal(one.find((item) => item.id === 'hour').unlocked, true);
  assert.equal(one.find((item) => item.id === 'ten').progress, 1);
});

test('unit conversion round-trips and formats', () => {
  assert.ok(Math.abs(unitToKg(kgToUnit(100, 'lb'), 'lb') - 100) < 1e-9);
  assert.equal(formatWeight(100, 'lb'), '220.5 lb');
  assert.equal(formatWeight(null, 'kg'), '—');
  assert.equal(unitToKg('', 'kg'), null);
  assert.equal(formatVolume(12500, 'kg'), '12.5k kg');
});
