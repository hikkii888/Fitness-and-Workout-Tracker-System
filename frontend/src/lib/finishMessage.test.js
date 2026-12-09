import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expectedSeconds, pickFinishMessage, workoutPace } from './finishMessage.js';

const session = {
  exercises: [
    // 2 done sets of 10 reps: (30 s work + 60 s rest) × 2 = 180 s. The unfinished set is ignored.
    { restSeconds: 60, sets: [{ completed: true, reps: 10 }, { completed: true, reps: 10 }, { completed: false, reps: 10 }] },
    // 1 done 30-second hold with the default 90 s rest = 120 s.
    { sets: [{ completed: true, reps: 0, durationSeconds: 30 }] },
  ],
};

test('estimates time from completed sets only', () => {
  assert.equal(expectedSeconds(session), 300);
  assert.equal(expectedSeconds({ exercises: [] }), 0);
});

test('classifies pace against the estimate', () => {
  assert.equal(workoutPace(100, 300), 'fast');
  assert.equal(workoutPace(300, 300), 'steady');
  assert.equal(workoutPace(180, 300), 'steady');
  assert.equal(workoutPace(450, 300), 'steady');
  assert.equal(workoutPace(500, 300), 'slow');
  assert.equal(workoutPace(500, 0), 'steady');
});

test('never repeats the previous message and gives each pace its own messages', () => {
  const first = pickFinishMessage('fast', null, () => 0);
  for (let index = 0; index < 20; index += 1) {
    assert.notEqual(pickFinishMessage('fast', first, () => index / 20), first);
  }
  const slow = new Set(Array.from({ length: 20 }, (_, index) => pickFinishMessage('slow', null, () => index / 20)));
  assert.equal(slow.has(first), false);
  assert.ok(slow.size > 1);
});
