import { EXPERIENCE_LEVELS, FITNESS_GOALS, TRAINING_SPLITS } from '../utils/constants.js';
import { isNonEmptyString } from '../utils/validation.js';

export function validateFitnessGoal(body) {
  const { goal, days, experience, split = 'auto' } = body ?? {};
  const validTrainingDays = [2, 3, 4, 5, 6].map((count) => `${count} days per week`);
  if (!FITNESS_GOALS.includes(goal) || !validTrainingDays.includes(days) || !EXPERIENCE_LEVELS.includes(experience)
    || !TRAINING_SPLITS.includes(split)) {
    return { error: 'Provide a valid fitness goal, training frequency, experience level, and training split.' };
  }
  return { value: { goal, days, experience, split } };
}

function isValidPlanExercise(exercise, roles) {
  return Boolean(
    exercise
    && isNonEmptyString(exercise.id, 160)
    && exercise.source === 'ExerciseAPI'
    && isNonEmptyString(exercise.name)
    && isNonEmptyString(exercise.category, 60)
    && isNonEmptyString(exercise.level, 40)
    && isNonEmptyString(exercise.equipment, 100)
    && Array.isArray(exercise.primaryMuscles)
    && exercise.primaryMuscles.length > 0
    && exercise.primaryMuscles.every((muscle) => isNonEmptyString(muscle, 100))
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
  const validDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const goals = FITNESS_GOALS;
  const experienceLevels = EXPERIENCE_LEVELS;
  const trainingDays = Number(plan?.profile?.days?.match(/\d/)?.[0]);
  return Boolean(
    plan
    && typeof plan.generatedAt === 'string'
    && !Number.isNaN(Date.parse(plan.generatedAt))
    && goals.includes(plan.profile?.goal)
    && [2, 3, 4, 5, 6].includes(trainingDays)
    && plan.profile.days === `${trainingDays} days per week`
    && experienceLevels.includes(plan.profile?.experience)
    && (plan.profile.split === undefined || TRAINING_SPLITS.includes(plan.profile.split))
    && Array.isArray(plan.sessions)
    && plan.sessions.length === trainingDays
    && plan.sessions.every((session) => (
      isNonEmptyString(session.id, 80)
      && validDays.includes(session.day)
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
    && plan.recoveryDays.every((day) => validDays.includes(day)),
  );
}

export function validateWorkoutPlan(body) {
  return isValidGeneratedPlan(body)
    ? { value: body }
    : { error: 'Provide a complete generated plan with valid ExerciseAPI exercises, prescriptions, sessions, and recovery days.' };
}
