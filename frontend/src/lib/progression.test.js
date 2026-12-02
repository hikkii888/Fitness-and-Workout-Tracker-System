import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestNext } from './progression.js';

const row = (sets) => ({ allSets: sets.map(([reps, weight, durationSeconds]) => ({ completed: true, reps, weight, durationSeconds })) });
const bench = { name: 'Bench Press', category: 'strength', mode: 'reps', targetSets: 3, targetReps: 8 };

test('adds weight after hitting every target rep', () => {
  const next = suggestNext(bench, [row([[8, 60], [8, 60], [9, 60]])], 'kg');
  assert.equal(next.type, 'increase');
  assert.equal(next.weightKg, 62.5);
  assert.equal(next.reps, 8);
});

test('uses bigger jumps for lower-body lifts and works in pounds', () => {
  const squat = { ...bench, name: 'Back Squat' };
  assert.equal(suggestNext(squat, [row([[8, 100], [8, 100], [8, 100]])], 'kg').weightKg, 105);
  const lb = suggestNext(bench, [row([[8, 61.235], [8, 61.235], [8, 61.235]])], 'lb'); // 135 lb
  assert.ok(Math.abs(lb.weightKg / 0.45359237 - 140) < 0.01);
});

test('repeats after a miss and deloads after two misses at the same weight', () => {
  const missed = row([[8, 60], [6, 60], [5, 60]]);
  assert.equal(suggestNext(bench, [missed], 'kg').type, 'repeat');
  assert.equal(suggestNext(bench, [missed], 'kg').weightKg, 60);
  const deload = suggestNext(bench, [missed, missed], 'kg');
  assert.equal(deload.type, 'deload');
  assert.equal(deload.weightKg, 55);
});

test('adds exactly one step even from an unusual starting weight', () => {
  const squat = { ...bench, name: 'Deadlift' };
  const fromOdd = suggestNext(squat, [row([[8, 92.5 * 0.45359237], [8, 92.5 * 0.45359237], [8, 92.5 * 0.45359237]])], 'lb');
  assert.ok(Math.abs(fromOdd.weightKg / 0.45359237 - 102.5) < 0.01);
});

test('counts too few sets as a miss', () => {
  assert.equal(suggestNext(bench, [row([[8, 60], [8, 60]])], 'kg').type, 'repeat');
});

test('bodyweight and timed exercises progress by reps or seconds', () => {
  const pushUps = { name: 'Push-up', mode: 'reps', targetSets: 3, targetReps: 10 };
  assert.equal(suggestNext(pushUps, [row([[10, null], [11, null], [10, null]])]).reps, 12);
  const plank = { name: 'Plank', mode: 'time', targetSets: 2, targetReps: 30 };
  assert.equal(suggestNext(plank, [row([[0, null, 30], [0, null, 35]])]).durationSeconds, 40);
  assert.equal(suggestNext(plank, [row([[0, null, 20], [0, null, 30]])]).type, 'repeat');
});

test('returns nothing without history', () => {
  assert.equal(suggestNext(bench, []), null);
});
