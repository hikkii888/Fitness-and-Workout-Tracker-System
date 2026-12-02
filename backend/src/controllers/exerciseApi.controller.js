import { env } from '../config/env.js';
import { fetchExerciseApi } from '../services/exerciseApi.service.js';

export function status(_request, response) {
  response.json({ configured: Boolean(env.exerciseApiKey) });
}

/** Passes a request on to ExerciseAPI.dev; the key never leaves the server. */
export const proxy = (resourcePath) => async (request, response) => {
  const path = typeof resourcePath === 'function' ? resourcePath(request.params) : resourcePath;
  const { status: code, headers, body } = await fetchExerciseApi(path, request.query);
  response.status(code).set(headers).send(body);
};
