import { kgToUnit, unitToKg } from './format.js';

/**
 * Progressive-overload suggestion for the next session of an exercise, based on the
 * last one or two sessions. Simple, transparent rules a beginner can follow:
 *  - hit every target rep on every set  → add a small amount of weight (or one more rep / 5 s)
 *  - missed reps once                   → repeat the same weight
 *  - missed reps two sessions in a row  → drop about 10% and build back up
 */

const LOWER_BODY = /squat|deadlift|lunge|leg|quad|hamstring|glute|calf|calves|hip|thigh|step-up|rectus femoris|adductor|abductor/i;

function roundTo(value, step) {
  return Math.round(value / step) * step;
}

function sessionHitTarget(row, targetSets, targetReps, mode) {
  if (!row) return false;
  const sets = row.allSets || [];
  if (sets.length < targetSets) return false;
  if (mode === 'time') return sets.every((set) => (Number(set.durationSeconds) || 0) >= targetReps);
  return sets.every((set) => (Number(set.reps) || 0) >= targetReps);
}

function workingWeight(row) {
  return Math.max(0, ...(row?.allSets || []).map((set) => Number(set.weight) || 0));
}

/**
 * @param exercise { name, category?, muscle?, mode: 'reps'|'time', targetSets, targetReps }
 *   targetReps is seconds when mode is 'time'.
 * @param history rows from exerciseHistory() (oldest first)
 * @param units 'kg' | 'lb'
 */
export function suggestNext(exercise, history = [], units = 'kg') {
  const last = history.at(-1);
  if (!last) return null;
  const previous = history.at(-2);
  const targetSets = Math.max(1, Number(exercise.targetSets) || 3);
  const targetReps = Math.max(1, Number(exercise.targetReps) || 10);
  const mode = exercise.mode === 'time' ? 'time' : 'reps';
  const hit = sessionHitTarget(last, targetSets, targetReps, mode);

  if (mode === 'time') {
    const best = Math.max(0, ...(last.allSets || []).map((set) => Number(set.durationSeconds) || 0));
    if (!best) return null;
    return hit
      ? { type: 'increase', durationSeconds: best + 5, reps: 0, weightKg: null, reason: 'You held every set last time — add 5 seconds.' }
      : { type: 'repeat', durationSeconds: best, reps: 0, weightKg: null, reason: 'Repeat last time’s hold and aim to finish every set.' };
  }

  const weight = workingWeight(last);
  if (!weight) {
    const bestReps = Math.max(0, ...(last.allSets || []).map((set) => Number(set.reps) || 0));
    if (!bestReps) return null;
    return hit
      ? { type: 'increase', reps: Math.min(bestReps + 1, 50), weightKg: null, durationSeconds: null, reason: 'You hit every rep last time — try one more rep per set.' }
      : { type: 'repeat', reps: bestReps, weightKg: null, durationSeconds: null, reason: 'Repeat last time and aim to hit every rep.' };
  }

  const lowerBody = LOWER_BODY.test(`${exercise.name} ${exercise.category || ''} ${exercise.muscle || ''}`);
  const step = units === 'lb' ? (lowerBody ? 10 : 5) : (lowerBody ? 5 : 2.5);
  const plate = units === 'lb' ? 5 : 2.5;
  const current = kgToUnit(weight, units);

  if (hit) {
    // Add exactly one step, then snap to the smallest loadable jump (two of the smallest plates).
    const next = roundTo(current + step, plate / 2);
    return { type: 'increase', weightKg: unitToKg(next, units), reps: targetReps, durationSeconds: null, reason: `You hit every rep last time — add ${step} ${units}.` };
  }
  const missedTwice = previous && !sessionHitTarget(previous, targetSets, targetReps, mode)
    && Math.abs(workingWeight(previous) - weight) < 0.01;
  if (missedTwice) {
    const next = Math.max(plate, roundTo(current * 0.9, plate));
    return { type: 'deload', weightKg: unitToKg(next, units), reps: targetReps, durationSeconds: null, reason: 'Missed reps two sessions in a row — drop about 10% and build back up.' };
  }
  return { type: 'repeat', weightKg: weight, reps: targetReps, durationSeconds: null, reason: 'Repeat this weight and aim to hit every rep.' };
}
