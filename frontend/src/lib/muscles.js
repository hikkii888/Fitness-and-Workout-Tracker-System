import { workoutDateKey, localDateKey, addDays } from './format.js';

/**
 * Body-map muscle groups. Ids match ExerciseAPI.dev "displayGroup" values, so a selected
 * group can be used directly as the API's `muscle` filter.
 */
export const MUSCLE_GROUPS = [
  { id: 'chest', label: 'Chest', side: 'front' },
  { id: 'shoulders', label: 'Shoulders', side: 'both' },
  { id: 'biceps', label: 'Biceps', side: 'front' },
  { id: 'triceps', label: 'Triceps', side: 'back' },
  { id: 'forearms', label: 'Forearms', side: 'both' },
  { id: 'core', label: 'Core', side: 'front' },
  { id: 'back', label: 'Back', side: 'back' },
  { id: 'glutes', label: 'Glutes', side: 'back' },
  { id: 'quadriceps', label: 'Quads', side: 'front' },
  { id: 'adductors', label: 'Inner thighs', side: 'front' },
  { id: 'hamstrings', label: 'Hamstrings', side: 'back' },
  { id: 'calves', label: 'Calves', side: 'both' },
];

export const MUSCLE_LABELS = Object.fromEntries(MUSCLE_GROUPS.map((group) => [group.id, group.label]));

// Anatomical names (as returned by ExerciseAPI.dev) and plain-English labels → body-map group.
// Order matters: "biceps femoris" is a hamstring, so it is checked before "biceps".
const MUSCLE_PATTERNS = [
  ['hamstrings', /biceps femoris|semitendinosus|semimembranosus|hamstring/],
  ['chest', /pectoral|\bchest\b/],
  ['shoulders', /deltoid|rotator cuff|serratus|shoulder/],
  ['triceps', /triceps/],
  ['biceps', /biceps|brachialis\b|\bbicep/],
  ['forearms', /brachioradialis|wrist|forearm|grip/],
  ['core', /abdominis|oblique|\bcore\b|\babs?\b/],
  ['back', /latissimus|trapezius|rhomboid|teres|erector|\blats?\b|\bback\b|\btraps?\b|neck|levator|sternocleidomastoid/],
  ['glutes', /glute|tensor fasciae|abductor|\bhip\b/],
  ['quadriceps', /vastus|rectus femoris|quadricep|\bquads?\b|iliopsoas|hip flexor/],
  ['adductors', /adductor|gracilis|inner thigh/],
  ['calves', /gastrocnemius|soleus|\bcalf\b|calves|tibialis/],
];

// Fallback for exercises logged without muscle data (older workouts, custom names).
const NAME_PATTERNS = [
  [/bench|push[- ]?up|chest|fly|flye|dip/, ['chest', 'triceps']],
  [/overhead press|shoulder press|military|lateral raise|front raise|arnold|upright row/, ['shoulders']],
  [/squat|lunge|step[- ]?up|leg press|leg extension|split/, ['quadriceps', 'glutes']],
  [/deadlift|hinge|good morning|leg curl|romanian|\brdl\b/, ['hamstrings', 'glutes', 'back']],
  [/bridge|hip thrust|kickback|clamshell/, ['glutes']],
  [/pull[- ]?up|chin[- ]?up|row|pulldown|pull[- ]?down|face pull|shrug/, ['back', 'biceps']],
  [/curl/, ['biceps', 'forearms']],
  [/skull|pushdown|tricep|close[- ]?grip/, ['triceps']],
  [/plank|crunch|sit[- ]?up|dead bug|bird dog|twist|leg raise|hollow|ab /, ['core']],
  [/calf/, ['calves']],
];

const LEGS_WORDS = /\blegs?\b|lower body/;

/** Body-map groups for a muscle description such as "Rectus Femoris, Vastus Lateralis" or "Legs". */
export function groupsFromMuscleText(text) {
  const value = String(text || '').toLowerCase();
  if (!value.trim()) return [];
  const groups = new Set();
  for (const part of value.split(/[,;/]+/)) {
    for (const [group, pattern] of MUSCLE_PATTERNS) {
      if (pattern.test(part)) {
        groups.add(group);
        break;
      }
    }
    if (LEGS_WORDS.test(part)) ['quadriceps', 'hamstrings', 'glutes'].forEach((group) => groups.add(group));
  }
  return [...groups];
}

/** Body-map groups an exercise trains, using stored muscles first and its name as a fallback. */
export function groupsForExercise(exercise) {
  const fromMuscles = groupsFromMuscleText(exercise?.muscles ?? exercise?.muscle ?? exercise?.primaryMuscles?.join(', '));
  if (fromMuscles.length) return fromMuscles;
  const name = ` ${String(exercise?.name || '').toLowerCase()} `;
  for (const [pattern, groups] of NAME_PATTERNS) if (pattern.test(name)) return groups;
  return [];
}

/**
 * Completed sets per muscle group over the last `days` days (today included).
 * Returns { totals: { [group]: sets }, max, trained: [{ id, label, sets }] }.
 */
export function muscleSetsByGroup(workouts = [], days = 7, today = new Date()) {
  const since = localDateKey(addDays(today, -(days - 1)));
  const until = localDateKey(today);
  const totals = Object.fromEntries(MUSCLE_GROUPS.map((group) => [group.id, 0]));
  for (const workout of workouts) {
    const key = workoutDateKey(workout.date);
    if (!key || key < since || key > until) continue;
    for (const exercise of workout.exercises || []) {
      const done = (exercise.sets || []).filter((set) => set.completed).length;
      if (!done) continue;
      for (const group of groupsForExercise(exercise)) totals[group] += done;
    }
  }
  const trained = MUSCLE_GROUPS
    .map((group) => ({ id: group.id, label: group.label, sets: totals[group.id] }))
    .filter((group) => group.sets > 0)
    .sort((a, b) => b.sets - a.sets);
  return { totals, max: Math.max(0, ...Object.values(totals)), trained };
}

/**
 * Picks exercises for "train by muscle": `perGroup` per selected group from candidate lists,
 * preferring compound movements and never repeating an exercise.
 */
// Everyday gym equipment ranks above specialty gear (bands, sleds, odd barbell variations).
const EQUIPMENT_SCORE = { dumbbell: 2, cable: 1.5, machine: 1.5, 'leverage machine': 1.5, 'body only': 1, barbell: 1, 'ez curl bar': 1 };

/** Higher is a better default pick: compound, has a video demo, common equipment. */
export function exerciseScore(exercise) {
  const hasVideo = exercise.videos?.some((video) => /^https:\/\//i.test(video?.url || ''));
  return (exercise.category === 'strength' ? 1 : 0) + (exercise.mechanic === 'compound' ? 2 : 0) + (hasVideo ? 2 : 0) + (EQUIPMENT_SCORE[String(exercise.equipment || '').toLowerCase()] || 0);
}

/** `random` adds variety between equally good picks; pass () => 0 for a fixed order. */
export function pickExercisesForGroups(selected, candidatesByGroup, perGroup = 2, random = () => 0) {
  const used = new Set();
  const picked = [];
  for (const group of selected) {
    const candidates = (candidatesByGroup[group] || [])
      .map((exercise) => ({ exercise, score: exerciseScore(exercise) + random() * 1.5 }))
      .sort((a, b) => b.score - a.score)
      .map(({ exercise }) => exercise);
    let count = 0;
    for (const exercise of candidates) {
      if (count >= perGroup) break;
      const key = exercise.name.toLowerCase();
      if (used.has(key)) continue;
      used.add(key);
      picked.push({ ...exercise, group });
      count += 1;
    }
  }
  return picked;
}
