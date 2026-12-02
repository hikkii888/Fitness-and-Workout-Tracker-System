import { listBodyMeasurements, listBodyWeights } from './body.service.js';
import { listExercises } from './exercise.service.js';
import { getFitnessGoal, getWorkoutPlan } from './plan.service.js';
import { listRoutines } from './routine.service.js';
import { publicUser } from './user.service.js';
import { listWorkouts } from './workout.service.js';

/** Everything stored for the account. */
export async function exportAccount(user) {
  const exercises = await listExercises(user.id);
  return {
    format: 'form-fitness-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    account: publicUser(user),
    fitnessGoal: await getFitnessGoal(user.id),
    workoutPlan: await getWorkoutPlan(user.id),
    workouts: await listWorkouts(user.id),
    bodyWeights: await listBodyWeights(user.id),
    bodyMeasurements: await listBodyMeasurements(user.id),
    routines: await listRoutines(user.id, [['id', 'ASC']]),
    customExercises: exercises.filter((exercise) => exercise.isCustom),
    favorites: exercises.filter((exercise) => exercise.isFavorite).map(({ id, name }) => ({ id, name })),
  };
}
