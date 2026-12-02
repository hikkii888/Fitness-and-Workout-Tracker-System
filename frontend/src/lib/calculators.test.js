import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_PLATES, PERCENT_TABLE, oneRepMax, platesPerSide } from './calculators.js';

test('one-rep max formulas', () => {
  const result = oneRepMax(100, 5);
  assert.ok(Math.abs(result.epley - 116.667) < 0.01);
  assert.ok(Math.abs(result.brzycki - 112.5) < 0.01);
  assert.equal(oneRepMax(140, 1).average, 140);
  assert.equal(oneRepMax(0, 5), null);
  assert.equal(oneRepMax(100, 0), null);
  assert.equal(PERCENT_TABLE[0].reps, 1);
});

test('plate calculator loads the largest plates first, per side', () => {
  assert.deepEqual(platesPerSide(100, 20, DEFAULT_PLATES.kg), { perSide: [{ plate: 25, count: 1 }, { plate: 15, count: 1 }], achieved: 100, leftoverPerSide: 0 });
  assert.deepEqual(platesPerSide(225, 45, DEFAULT_PLATES.lb).perSide, [{ plate: 45, count: 2 }]);
  const odd = platesPerSide(101, 20, DEFAULT_PLATES.kg);
  assert.equal(odd.achieved, 100);
  assert.equal(odd.leftoverPerSide, 0.5);
  assert.ok(platesPerSide(10, 20, DEFAULT_PLATES.kg).error);
  assert.deepEqual(platesPerSide(20, 20, DEFAULT_PLATES.kg).perSide, []);
});
