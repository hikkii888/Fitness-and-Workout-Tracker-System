import * as routineService from '../services/routine.service.js';
import { badRequest } from '../utils/HttpError.js';
import { parseId } from '../utils/validation.js';

export async function list(request, response) {
  response.json(await routineService.listRoutines(request.user.id));
}

export async function create(request, response) {
  response.status(201).json(await routineService.createRoutine(request.user.id, request.validated));
}

export async function update(request, response) {
  const id = parseId(request.params.id);
  if (!id) throw badRequest('Routine id must be a positive integer.');
  response.json(await routineService.updateRoutine(request.user.id, id, request.validated));
}

export async function remove(request, response) {
  await routineService.deleteRoutine(request.user.id, parseId(request.params.id));
  response.status(204).end();
}
