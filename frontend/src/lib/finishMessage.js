// Congratulation shown when a workout is finished, matched to how fast it went.

// Rough time one rep takes, used to estimate how long the completed sets should have taken.
const SECONDS_PER_REP = 3;
const DEFAULT_REST_SECONDS = 90;
// Faster than 60% of the estimate is "fast"; slower than 150% is "slow".
const FAST_RATIO = 0.6;
const SLOW_RATIO = 1.5;

const messages = {
  fast: [
    'Speedy session! Next time, take your full rest so every rep stays strong.',
    'That was quick! Slow the lowering part of each rep a little to get more from every set.',
    'Fast finish! Make sure your form stayed clean; quality beats speed.',
    'You flew through that! Try a slightly harder variation next time.',
  ],
  steady: [
    'Great work! Right on pace from start to finish.',
    'Nailed it! Steady effort and smart rests.',
    'Another one done. Your pacing was spot on!',
    'Well done! That was a perfectly paced workout.',
  ],
  slow: [
    'You finished, and that’s what counts! Try a rest timer to keep the pace up next time.',
    'Done and dusted! Shorter breaks between sets will make the next one quicker.',
    'You stuck with it to the end. Great job! Keep rests near the suggested time to save time.',
    'Workout complete! Taking your time is fine; a steady rhythm will help even more.',
  ],
};

/** Seconds the completed sets should roughly take: work time plus the rest after each set. */
export function expectedSeconds(session) {
  let total = 0;
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      if (!set.completed) continue;
      const work = set.durationSeconds || (Number(set.reps) || 0) * SECONDS_PER_REP;
      total += work + (exercise.restSeconds ?? DEFAULT_REST_SECONDS);
    }
  }
  return total;
}

/** 'fast', 'steady' or 'slow' compared with the estimate. */
export function workoutPace(actualSeconds, expected) {
  if (!expected) return 'steady';
  const ratio = actualSeconds / expected;
  if (ratio < FAST_RATIO) return 'fast';
  if (ratio > SLOW_RATIO) return 'slow';
  return 'steady';
}

/** A message for the pace, never the same as `lastMessage` (the one shown after the previous workout). */
export function pickFinishMessage(pace, lastMessage, random = Math.random) {
  const pool = messages[pace] || messages.steady;
  const options = pool.filter((message) => message !== lastMessage);
  return options[Math.floor(random() * options.length)];
}

const lastMessageKey = 'form.lastFinishMessage';

export function readLastFinishMessage() {
  try {
    return window.localStorage.getItem(lastMessageKey);
  } catch {
    return null;
  }
}

export function saveLastFinishMessage(message) {
  try {
    window.localStorage.setItem(lastMessageKey, message);
  } catch {
    // Storage unavailable: the next message may repeat, nothing else breaks.
  }
}
