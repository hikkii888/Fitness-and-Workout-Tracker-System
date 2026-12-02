import * as challengeService from '../services/challenge.service.js';

export async function get(request, response) {
  response.json(await challengeService.getChallenge(request.user.id));
}

export async function start(request, response) {
  response.json(await challengeService.startChallenge(request.user.id, request.validated));
}

export async function end(request, response) {
  await challengeService.endChallenge(request.user.id);
  response.status(204).end();
}
