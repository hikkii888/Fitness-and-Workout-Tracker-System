import assert from 'node:assert/strict';
import test from 'node:test';
import { isPushUpDemoExercise } from './exerciseMedia.js';

test('limits the custom video demo to decline push-ups only', () => {
  assert.equal(isPushUpDemoExercise({ name: 'Decline Push-up' }), true);
  assert.equal(isPushUpDemoExercise('decline push up'), true);
  assert.equal(isPushUpDemoExercise({ name: 'Push-up' }), false);
  assert.equal(isPushUpDemoExercise({ name: 'Incline Push-up' }), false);
  assert.equal(isPushUpDemoExercise({ name: 'Bench Press' }), false);
});
