import * as authService from '../services/auth.service.js';
import { deleteUser, publicUser, updateUser } from '../services/user.service.js';
import { HttpError } from '../utils/HttpError.js';
import { passwordMatches } from '../utils/password.js';
import { clearSessionCookie, readSessionToken, sessionCookie } from '../utils/sessionCookie.js';

const setSession = (response, token) => response.setHeader('Set-Cookie', sessionCookie(token));
const clearSession = (response) => response.setHeader('Set-Cookie', clearSessionCookie());

export function checkSignupAllowed(request, _response, next) {
  authService.checkSignupAllowed(request.ip, request.body?.email);
  next();
}

export async function register(request, response) {
  const user = await authService.register(request.validated, request.ip);
  setSession(response, await authService.startSession(user.id));
  response.status(201).json({ user: publicUser(user) });
}

export async function login(request, response) {
  const user = await authService.login(request.body, request.ip);
  setSession(response, await authService.startSession(user.id));
  response.json({ user: publicUser(user) });
}

export async function me(request, response) {
  const token = readSessionToken(request);
  const user = await authService.findSessionUser(token);
  if (!user && token) clearSession(response);
  response.json({ user: user ? publicUser(user) : null });
}

export async function logout(request, response) {
  const token = readSessionToken(request);
  if (token) await authService.endSession(token);
  clearSession(response);
  response.status(204).end();
}

export async function updateProfile(request, response) {
  response.json({ user: publicUser(await updateUser(request.user.id, request.validated)) });
}

export async function changePassword(request, response) {
  setSession(response, await authService.changePassword(request.user, request.validated));
  response.json({ message: 'Your password has been changed.' });
}

export async function deleteAccount(request, response) {
  const { password } = request.body ?? {};
  if (typeof password !== 'string' || !passwordMatches(request.user, password)) throw new HttpError(401, 'Password is incorrect.');
  await deleteUser(request.user.id);
  clearSession(response);
  response.status(204).end();
}
