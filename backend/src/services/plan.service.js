import { FitnessProfile, WorkoutPlan } from '../models/index.js';

export async function getFitnessGoal(userId) {
  return FitnessProfile.findByPk(userId, { attributes: ['goal', 'days', 'experience', 'split'], raw: true });
}

export async function saveFitnessGoal(userId, goal) {
  await FitnessProfile.upsert({ user_id: userId, ...goal });
  return goal;
}

export async function getWorkoutPlan(userId) {
  return (await WorkoutPlan.findByPk(userId))?.plan ?? null;
}

export async function saveWorkoutPlan(userId, plan) {
  await WorkoutPlan.upsert({ user_id: userId, plan });
  return plan;
}
