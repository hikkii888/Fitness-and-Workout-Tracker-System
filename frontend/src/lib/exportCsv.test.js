import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workoutsToCsv } from './exportCsv.js';

test('exports one CSV row per set with weights in the chosen unit', () => {
  const csv = workoutsToCsv([{
    date: '2026-01-05T10:00:00.000Z',
    name: 'Push, heavy',
    duration: 40,
    status: 'Completed',
    difficulty: 'just-right',
    notes: '=HYPERLINK("x")',
    exercises: [{
      name: 'Bench "Press"',
      supersetGroup: 'A',
      notes: 'grip wide',
      sets: [{ completed: true, reps: 5, weight: 100, rpe: 8 }, { completed: false, reps: 5, weight: null }],
    }],
  }], 'lb');
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'date,workout,duration_min,status,difficulty,exercise,superset,set,completed,reps,weight_lb,seconds,rpe,exercise_notes,notes');
  const first = lines[1];
  assert.ok(first.startsWith('2026-01-05T10:00:00.000Z,"Push, heavy",40,Completed,just-right,"Bench ""Press""",A,1,yes,5,220.5,,8,grip wide,'));
  // Formula-looking notes are neutralised with a leading apostrophe.
  assert.ok(first.endsWith(`"'=HYPERLINK(""x"")"`));
  assert.match(lines[2], /,A,2,no,5,,,,,$/);
});
