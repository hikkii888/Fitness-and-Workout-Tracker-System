import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  linkWithNext, removeExercise, restAfterSet, supersetInfo, unlinkExercise, updateExercise,
  addSet, adjustRest, createSession, elapsedSeconds, parseTarget, pauseSession, removeSet, restRemainingSeconds,
  resumeSession, sessionProgress, setWeightWithFill, startRest, toWorkoutPayload, updateSet,
} from './workoutSession.js';

const planExercise = { id: 'Bench_Press', source: 'ExerciseAPI', name: 'Bench Press', category: 'strength', sets: 3, reps: '8-12 reps', restSeconds: 90, role: 'workout' };
const plank = { id: 'plank', name: 'Plank Hold', category: 'Core', sets: 2, reps: '30 sec' };

test('parses rep and time targets', () => {
  assert.deepEqual(parseTarget('8-12 reps'), { mode: 'reps', reps: 8, durationSeconds: null });
  assert.deepEqual(parseTarget('30 sec'), { mode: 'time', reps: 0, durationSeconds: 30 });
  assert.equal(parseTarget('2 min').durationSeconds, 120);
});

test('creates a session from plan exercises with prefilled previous weights', () => {
  const session = createSession({
    name: 'Push', exercises: [planExercise, plank], now: 0,
    previousFor: (name) => (name === 'Bench Press' ? { allSets: [{ reps: 10, weight: 50 }] } : null),
  });
  const [benchExercise, plankExercise] = session.exercises;
  assert.equal(benchExercise.exerciseId, 'exerciseapi:Bench_Press');
  assert.equal(benchExercise.sets.length, 3);
  assert.equal(benchExercise.sets[0].weight, 50);
  assert.equal(benchExercise.sets[0].reps, 10);
  assert.equal(benchExercise.sets[1].reps, 8);
  assert.equal(plankExercise.mode, 'time');
  assert.equal(plankExercise.sets[0].durationSeconds, 30);
});

test('timer pauses and resumes, including the rest timer', () => {
  let session = createSession({ name: 'Test', exercises: [planExercise], now: 0 });
  session = startRest(session, 60, 10_000);
  assert.equal(elapsedSeconds(session, 30_000), 30);
  session = pauseSession(session, 30_000);
  assert.equal(elapsedSeconds(session, 90_000), 30, 'paused time does not count');
  assert.equal(restRemainingSeconds(session, 90_000), 40, 'rest is frozen while paused');
  session = resumeSession(session, 90_000);
  assert.equal(elapsedSeconds(session, 100_000), 40);
  assert.equal(restRemainingSeconds(session, 100_000), 30);
  session = adjustRest(session, 15, 100_000);
  assert.equal(restRemainingSeconds(session, 100_000), 45);
});

test('edits sets, fills weights, and builds the API payload', () => {
  let session = createSession({ name: 'Test', exercises: [planExercise], now: 0 });
  const exercise = session.exercises[0];
  session = setWeightWithFill(session, exercise.uid, exercise.sets[0].uid, 4);
  session = setWeightWithFill(session, exercise.uid, exercise.sets[0].uid, 40);
  assert.deepEqual(session.exercises[0].sets.map((set) => set.weight), [40, 40, 40]);
  session = updateSet(session, exercise.uid, exercise.sets[0].uid, { completed: true });
  session = addSet(session, exercise.uid);
  assert.equal(session.exercises[0].sets.length, 4);
  assert.equal(session.exercises[0].sets[3].weight, 40);
  session = removeSet(session, exercise.uid, exercise.sets[1].uid);
  assert.deepEqual(sessionProgress(session), { done: 1, total: 3 });

  const payload = toWorkoutPayload(session, { difficulty: 'just-right', notes: '  good  ', now: 125_000 });
  assert.equal(payload.duration, 2);
  assert.equal(payload.status, 'Modified');
  assert.equal(payload.notes, 'good');
  assert.equal(payload.exercises[0].exerciseId, 'exerciseapi:Bench_Press');
  assert.deepEqual(payload.exercises[0].sets[0], { completed: true, reps: 8, weight: 40, durationSeconds: null });
});

test('prefills sets from a progressive-overload suggestion', () => {
  const session = createSession({
    name: 'Push',
    exercises: [planExercise],
    now: 0,
    previousFor: () => ({ allSets: [{ reps: 8, weight: 60 }] }),
    suggestFor: (info) => (info.name === 'Bench Press' ? { type: 'increase', weightKg: 62.5, reps: 8, reason: 'test' } : null),
  });
  const [exercise] = session.exercises;
  assert.equal(exercise.suggestion.type, 'increase');
  assert.deepEqual(exercise.sets.map((set) => [set.weight, set.reps]), [[62.5, 8], [62.5, 8], [62.5, 8]]);
});

test('links exercises into supersets and circuits and times rest after the group', () => {
  const ex = (name, restSeconds) => ({ name, sets: 3, reps: '10 reps', restSeconds });
  let session = createSession({ name: 'Supersets', exercises: [ex('Bench', 90), ex('Row', 120), ex('Curl', 60), ex('Plank', 30)], now: 0 });
  const [bench, row, curl, plank] = session.exercises.map((exercise) => exercise.uid);
  session = linkWithNext(session, bench);
  let info = supersetInfo(session);
  assert.deepEqual([info[bench].label, info[bench].kind, info[row].isLast], ['A', 'Superset', true]);
  assert.equal(restAfterSet(session, bench), 0, 'no rest between superset exercises');
  assert.equal(restAfterSet(session, row), 120, 'longest rest of the group after the last one');
  assert.equal(restAfterSet(session, curl), 60, 'normal rest outside a superset');

  session = linkWithNext(session, row);
  info = supersetInfo(session);
  assert.equal(info[curl].kind, 'Circuit');
  assert.equal(info[curl].size, 3);

  session = unlinkExercise(session, row);
  info = supersetInfo(session);
  assert.equal(info[bench], undefined, 'a single exercise is no longer a superset');
  assert.equal(info[row], undefined);
  assert.equal(info[curl], undefined);

  session = linkWithNext(session, curl);
  assert.equal(supersetInfo(session)[plank].label, 'A', 'labels are re-lettered from A');
  session = removeExercise(session, plank);
  assert.equal(supersetInfo(session)[curl], undefined, 'removing a partner dissolves the superset');
});

test('payload carries RPE, notes, and superset labels', () => {
  let session = createSession({ name: 'Test', exercises: [planExercise, plank], now: 0 });
  const [first, second] = session.exercises;
  session = linkWithNext(session, first.uid);
  session = updateSet(session, first.uid, first.sets[0].uid, { completed: true, rpe: 8 });
  session = updateExercise(session, first.uid, (exercise) => ({ ...exercise, notes: '  felt easy ' }));
  const payload = toWorkoutPayload(session, { now: 60_000 });
  assert.equal(payload.exercises[0].sets[0].rpe, 8);
  assert.equal(payload.exercises[0].sets[1].rpe, undefined);
  assert.equal(payload.exercises[0].notes, 'felt easy');
  assert.deepEqual(payload.exercises.map((exercise) => exercise.supersetGroup), ['A', 'A']);
  assert.equal(second.notes, '');
});
