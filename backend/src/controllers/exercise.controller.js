import * as exerciseService from '../services/exercise.service.js';
import { readQueryString } from '../utils/validation.js';

export async function list(request, response) {
  response.json(await exerciseService.listExercises(request.user.id, {
    search: readQueryString(request.query.search),
    category: readQueryString(request.query.category),
    level: readQueryString(request.query.level),
    equipment: readQueryString(request.query.equipment),
  }));
}

export async function get(request, response) {
  response.json(await exerciseService.getExercise(request.user.id, request.params.exerciseId));
}

export async function create(request, response) {
  response.status(201).json(await exerciseService.createCustomExercise(request.user.id, request.validated));
}

export async function update(request, response) {
  response.json(await exerciseService.updateCustomExercise(request.user.id, request.params.exerciseId, request.validated));
}

export async function remove(request, response) {
  await exerciseService.deleteCustomExercise(request.user.id, request.params.exerciseId);
  response.status(204).end();
}

export async function listFavorites(request, response) {
  response.json(await exerciseService.listFavorites(request.user.id));
}

export async function addFavorite(request, response) {
  await exerciseService.addFavorite(request.user.id, request.params.exerciseId);
  response.status(204).end();
}

export async function removeFavorite(request, response) {
  await exerciseService.removeFavorite(request.user.id, request.params.exerciseId);
  response.status(204).end();
}

export async function importFavorite(request, response) {
  const { exercise, added } = await exerciseService.importFavorite(request.user.id, request.validated);
  response.status(added ? 201 : 200).json(exercise);
}

export async function listPlanExercises(request, response) {
  response.json(await exerciseService.listPlanExercises(request.user.id));
}

export async function addPlanExercise(request, response) {
  await exerciseService.addPlanExercise(request.user.id, request.params.exerciseId);
  response.status(204).end();
}

export async function removePlanExercise(request, response) {
  await exerciseService.removePlanExercise(request.user.id, request.params.exerciseId);
  response.status(204).end();
}

export async function importPlanExercise(request, response) {
  const { exercise, added } = await exerciseService.importPlanExercise(request.user.id, request.validated);
  response.status(added ? 201 : 200).json(exercise);
}
