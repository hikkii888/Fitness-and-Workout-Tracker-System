import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMeasurement, fromDisplay, toDisplay } from './measurements.js';

test('converts body measurements between cm and inches', () => {
  assert.equal(toDisplay('waistCm', 81.3, 'lb'), 32);
  assert.equal(toDisplay('waistCm', 81.3, 'kg'), 81.3);
  assert.equal(fromDisplay('waistCm', '32', 'lb'), 81.3);
  assert.equal(fromDisplay('bodyFatPct', '18,5', 'lb'), 18.5);
  assert.equal(fromDisplay('armCm', '', 'kg'), null);
  assert.ok(Number.isNaN(fromDisplay('armCm', 'abc', 'kg')));
  assert.equal(formatMeasurement('bodyFatPct', 18, 'lb'), '18%');
  assert.equal(formatMeasurement('neckCm', null, 'kg'), '—');
});
