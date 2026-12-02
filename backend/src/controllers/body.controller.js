import * as bodyService from '../services/body.service.js';

export async function listWeights(request, response) {
  response.json(await bodyService.listBodyWeights(request.user.id));
}

export async function saveWeight(request, response) {
  response.json(await bodyService.saveBodyWeight(request.user.id, request.params.date, request.validated));
}

export async function deleteWeight(request, response) {
  await bodyService.deleteBodyWeight(request.user.id, request.params.date);
  response.status(204).end();
}

export async function listMeasurements(request, response) {
  response.json(await bodyService.listBodyMeasurements(request.user.id));
}

export async function saveMeasurement(request, response) {
  response.json(await bodyService.saveBodyMeasurement(request.user.id, request.params.date, request.validated));
}

export async function deleteMeasurement(request, response) {
  await bodyService.deleteBodyMeasurement(request.user.id, request.params.date);
  response.status(204).end();
}
