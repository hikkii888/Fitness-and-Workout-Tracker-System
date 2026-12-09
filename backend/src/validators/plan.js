import { EQUIPMENT_OPTIONS, EXPERIENCE_LEVELS, FITNESS_GOALS, TRAINING_SPLITS, WEEKDAY_NAMES } from '../utils/constants.js';
import { hasOnly, isNonEmptyString, isOptionalString, isValidDateKey, readDate } from '../utils/validation.js';

export function validateFitnessGoal(body) {
  const { goal, days, experience, split = 'auto', equipment = 'any' } = body;
  const validTrainingDays = [2, 3, 4, 5, 6].map((count) => `${count} days per week`);
  if (!FITNESS_GOALS.includes(goal) || !validTrainingDays.includes(days) || !EXPERIENCE_LEVELS.includes(experience)
    || !TRAINING_SPLITS.includes(split) || !EQUIPMENT_OPTIONS.includes(equipment)) {
    return { error: 'Provide a valid fitness goal, training frequency, experience level, training split, and equipment.' };
  }
  return { value: { goal, days, experience, split, equipment } };
}
validateFitnessGoal.fields = ['goal', 'days', 'experience', 'split', 'equipment'];

const planExerciseFields = [
  'id', 'source', 'name', 'category', 'level', 'equipment', 'primaryMuscles', 'secondaryMuscles', 'images', 'instructions', 'overview',
  'sets', 'reps', 'restSeconds', 'role', 'prescriptionSource', 'completed',
];
const isTextList = (value, maxLength) => value === undefined
  || (Array.isArray(value) && value.every((item) => isNonEmptyString(item, maxLength)));

function isValidPlanExercise(exercise, roles) {
  return Boolean(
    isNonEmptyString(exercise?.id, 160)
    && hasOnly(exercise, planExerciseFields)
    && exercise.source === 'ExerciseAPI'
    && isNonEmptyString(exercise.name)
    && isNonEmptyString(exercise.category, 60)
    && isNonEmptyString(exercise.level, 40)
    && isNonEmptyString(exercise.equipment, 100)
    && Array.isArray(exercise.primaryMuscles)
    && exercise.primaryMuscles.length > 0
    && exercise.primaryMuscles.every((muscle) => isNonEmptyString(muscle, 100))
    && isTextList(exercise.secondaryMuscles, 100)
    && isTextList(exercise.images, 200)
    && isOptionalString(exercise.overview, 20000)
    && Array.isArray(exercise.instructions)
    && exercise.instructions.length > 0
    && exercise.instructions.length <= 20
    && exercise.instructions.every((instruction) => isNonEmptyString(instruction, 1000))
    && Number.isInteger(exercise.sets)
    && exercise.sets >= 1
    && exercise.sets <= 10
    && isNonEmptyString(exercise.reps, 40)
    && Number.isInteger(exercise.restSeconds)
    && exercise.restSeconds >= 0
    && exercise.restSeconds <= 600
    && roles.includes(exercise.role)
    && exercise.prescriptionSource === 'Application recommendation'
    && typeof exercise.completed === 'boolean',
  );
}

function isValidGeneratedPlan(plan) {
  const days = plan.profile?.days;
  const trainingDays = typeof days === 'string' ? Number(days.match(/\d/)?.[0]) : NaN;
  return Boolean(
    readDate(plan.generatedAt)
    && isOptionalString(plan.templateId, 100)
    && isOptionalString(plan.templateName, 120)
    && FITNESS_GOALS.includes(plan.profile?.goal)
    && hasOnly(plan.profile, ['goal', 'days', 'experience', 'split', 'equipment'])
    && (plan.profile.equipment === undefined || EQUIPMENT_OPTIONS.includes(plan.profile.equipment))
    && [2, 3, 4, 5, 6].includes(trainingDays)
    && plan.profile.days === `${trainingDays} days per week`
    && EXPERIENCE_LEVELS.includes(plan.profile?.experience)
    && (plan.profile.split === undefined || TRAINING_SPLITS.includes(plan.profile.split))
    && Array.isArray(plan.sessions)
    && plan.sessions.length === trainingDays
    && plan.sessions.every((session) => (
      isNonEmptyString(session?.id, 80)
      && hasOnly(session, ['id', 'day', 'name', 'focus', 'warmup', 'exercises', 'cooldown'])
      && WEEKDAY_NAMES.includes(session.day)
      && isNonEmptyString(session.name, 120)
      && isNonEmptyString(session.focus, 80)
      && Array.isArray(session.warmup)
      && session.warmup.length > 0
      && session.warmup.every((exercise) => isValidPlanExercise(exercise, ['warm-up']))
      && Array.isArray(session.exercises)
      && session.exercises.length >= 1
      && session.exercises.length <= 10
      && session.exercises.every((exercise) => isValidPlanExercise(exercise, ['workout']))
      && Array.isArray(session.cooldown)
      && session.cooldown.length > 0
      && session.cooldown.every((exercise) => isValidPlanExercise(exercise, ['cool-down']))
    ))
    && Array.isArray(plan.recoveryDays)
    && plan.recoveryDays.every((day) => WEEKDAY_NAMES.includes(day)),
  );
}

export function validateWorkoutPlan(body) {
  return isValidGeneratedPlan(body)
    ? { value: body }
    : { error: 'Provide a complete generated plan with valid ExerciseAPI exercises, prescriptions, sessions, and recovery days.' };
}
validateWorkoutPlan.fields = ['profile', 'generatedAt', 'recoveryDays', 'sessions', 'templateId', 'templateName'];

export function validateChallenge(body) {
  const { targetWorkouts, lengthDays = 30, startDate } = body;
  if (!Number.isInteger(targetWorkouts) || targetWorkouts < 1 || targetWorkouts > 200) {
    return { error: 'Choose a target between 1 and 200 workouts.' };
  }
  if (!Number.isInteger(lengthDays) || lengthDays < 7 || lengthDays > 120) return { error: 'Goal length must be 7 to 120 days.' };
  if (!isValidDateKey(startDate)) return { error: 'Start date must use the YYYY-MM-DD format.' };
  return { value: { targetWorkouts, lengthDays, startDate } };
}
validateChallenge.fields = ['targetWorkouts', 'lengthDays', 'startDate'];
