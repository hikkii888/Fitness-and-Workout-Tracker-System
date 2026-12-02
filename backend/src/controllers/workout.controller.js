import * as workoutService from '../services/workout.service.js';
import { badRequest } from '../utils/HttpError.js';
import { parseId } from '../utils/validation.js';

function readId(request) {
  const id = parseId(request.params.id);
  if (!id) throw badRequest('Workout id must be a positive integer.');
  return id;
}

export async function list(request, response) {
  response.json(await workoutService.listWorkouts(request.user.id));
}

export async function get(request, response) {
  response.json(await workoutService.getWorkout(request.user.id, readId(request)));
}

export async function create(request, response) {
  response.status(201).json(await workoutService.createWorkout(request.user.id, request.validated));
}

export async function update(request, response) {
  response.json(await workoutService.updateWorkout(request.user.id, readId(request), request.validated));
}

export async function remove(request, response) {
  await workoutService.deleteWorkout(request.user.id, readId(request));
  response.status(204).end();
}
