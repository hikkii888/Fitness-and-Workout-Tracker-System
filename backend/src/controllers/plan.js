import * as planService from '../services/plan.js';

export async function getGoal(request, response) {
  response.json(await planService.getFitnessGoal(request.user.id));
}

export async function saveGoal(request, response) {
  response.json(await planService.saveFitnessGoal(request.user.id, request.validated));
}

export async function getPlan(request, response) {
  response.json(await planService.getWorkoutPlan(request.user.id));
}

export async function savePlan(request, response) {
  response.json(await planService.saveWorkoutPlan(request.user.id, request.validated));
}

export async function getChallenge(request, response) {
  response.json(await planService.getChallenge(request.user.id));
}

export async function startChallenge(request, response) {
  response.json(await planService.startChallenge(request.user.id, request.validated));
}

export async function endChallenge(request, response) {
  await planService.endChallenge(request.user.id);
  response.status(204).end();
}
