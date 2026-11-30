import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupsForExercise, groupsFromMuscleText, muscleSetsByGroup, pickExercisesForGroups } from './muscles.js';

test('maps anatomical muscle names to body-map groups', () => {
  assert.deepEqual(groupsFromMuscleText('Pectoralis Major Sternal Head, Deltoid Anterior'), ['chest', 'shoulders']);
  assert.deepEqual(groupsFromMuscleText('biceps femoris, semitendinosus'), ['hamstrings'], 'biceps femoris is a hamstring');
  assert.deepEqual(groupsFromMuscleText('Biceps Brachii Short Head'), ['biceps']);
  assert.deepEqual(groupsFromMuscleText('Rectus Femoris, Vastus Lateralis'), ['quadriceps']);
  assert.deepEqual(groupsFromMuscleText('latissimus dorsi, trapezius middle'), ['back']);
  assert.deepEqual(groupsFromMuscleText('Legs'), ['quadriceps', 'hamstrings', 'glutes']);
  assert.deepEqual(groupsFromMuscleText(''), []);
});

test('falls back to the exercise name when muscles were not stored', () => {
  assert.deepEqual(groupsForExercise({ name: 'Barbell Bench Press' }), ['chest', 'triceps']);
  assert.deepEqual(groupsForExercise({ name: 'Bodyweight Squat' }), ['quadriceps', 'glutes']);
  assert.deepEqual(groupsForExercise({ name: 'Seated Cable Row' }), ['back', 'biceps']);
  assert.deepEqual(groupsForExercise({ name: 'Mystery Move' }), []);
  assert.deepEqual(groupsForExercise({ name: 'Bench Press', muscles: 'Triceps Brachii Long Head' }), ['triceps'], 'stored muscles win');
});

test('counts completed sets per muscle group in the window', () => {
  const today = new Date(2026, 10, 28, 12);
  const workouts = [
    { date: '2026-11-27T10:00:00', exercises: [
      { name: 'Bench Press', muscles: 'Pectoralis Major Sternal Head', sets: [{ completed: true }, { completed: true }, { completed: false }] },
      { name: 'Squat', sets: [{ completed: true }] },
    ] },
    { date: '2026-11-10T10:00:00', exercises: [{ name: 'Bench Press', muscles: 'Pectoralis Major', sets: [{ completed: true }] }] },
  ];
  const result = muscleSetsByGroup(workouts, 7, today);
  assert.equal(result.totals.chest, 2);
  assert.equal(result.totals.quadriceps, 1);
  assert.equal(result.totals.glutes, 1);
  assert.equal(result.max, 2);
  assert.deepEqual(result.trained.map((group) => group.id), ['chest', 'glutes', 'quadriceps']);
});

test('picks distinct exercises per selected group, compound first', () => {
  const picked = pickExercisesForGroups(['chest', 'triceps'], {
    chest: [{ name: 'Cable Fly', mechanic: 'isolation' }, { name: 'Bench Press', mechanic: 'compound' }, { name: 'Dips', mechanic: 'compound' }],
    triceps: [{ name: 'Dips', mechanic: 'compound' }, { name: 'Pushdown', mechanic: 'isolation' }],
  }, 2);
  assert.deepEqual(picked.map((exercise) => [exercise.group, exercise.name]), [['chest', 'Bench Press'], ['chest', 'Dips'], ['triceps', 'Pushdown']]);
});

test('prefers common equipment and video demos over specialty picks', () => {
  const video = [{ url: 'https://example.test/v.mp4' }];
  const picked = pickExercisesForGroups(['shoulders'], {
    shoulders: [
      { name: 'Anti-Gravity Press', mechanic: 'compound', equipment: 'barbell' },
      { name: 'Band Pull Apart', mechanic: 'isolation', equipment: 'resistance band' },
      { name: 'Dumbbell Lateral Raise', mechanic: 'isolation', equipment: 'dumbbell', videos: video },
      { name: 'Dumbbell Shoulder Press', mechanic: 'compound', equipment: 'dumbbell', videos: video },
    ],
  }, 2);
  assert.deepEqual(picked.map((exercise) => exercise.name), ['Dumbbell Shoulder Press', 'Dumbbell Lateral Raise']);
});
