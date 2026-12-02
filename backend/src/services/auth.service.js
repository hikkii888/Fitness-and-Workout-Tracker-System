import { randomBytes } from 'node:crypto';
import { Op } from 'sequelize';
import { Session } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { passwordFields, passwordMatches } from '../utils/password.js';
import { hashToken, sessionDurationSeconds } from '../utils/sessionCookie.js';
import { trackEvent } from './activity.service.js';
import { getSettings } from './settings.service.js';
import { createUser, findUserByEmail, findUserById, updateUser } from './user.service.js';

// Simple in-memory limiter for repeated failed sign-ins. Limits come from the admin settings.
const failedAttempts = new Map();
const attemptWindowMs = () => getSettings().loginWindowMinutes * 60 * 1000;
const attemptKey = (ip, email) => `${ip}|${String(email || '').trim().toLowerCase()}`;
function isRateLimited(key) {
  const entry = failedAttempts.get(key);
  return Boolean(entry && Date.now() - entry.first < attemptWindowMs() && entry.count >= getSettings().loginMaxAttempts);
}
function recordFailedAttempt(key) {
  const entry = failedAttempts.get(key);
  if (!entry || Date.now() - entry.first >= attemptWindowMs()) failedAttempts.set(key, { first: Date.now(), count: 1 });
  else entry.count += 1;
}

/** Starts a session and returns its token. Only the token's hash is stored. */
export async function startSession(userId) {
  const token = randomBytes(32).toString('base64url');
  await Session.create({
    token_hash: hashToken(token),
    user_id: userId,
    expires_at: new Date(Date.now() + sessionDurationSeconds * 1000),
  });
  return token;
}

export async function findSessionUser(token) {
  if (!token) return null;
  const session = await Session.findByPk(hashToken(token));
  // Expired sessions are removed periodically; this check covers the gap.
  if (!session || session.expires_at.getTime() <= Date.now()) return null;
  const user = await findUserById(session.user_id);
  // Disabled accounts lose access immediately, even with an existing session.
  return user && !user.disabled_at ? user : null;
}

export const endSession = (token) => Session.destroy({ where: { token_hash: hashToken(token) } });
export const endUserSessions = (userId) => Session.destroy({ where: { user_id: userId } });
export const removeExpiredSessions = () => Session.destroy({ where: { expires_at: { [Op.lte]: new Date() } } });

export function checkSignupAllowed(ip, email) {
  if (!getSettings().signupsEnabled) {
    throw new HttpError(403, 'New sign-ups are closed right now. Please try again later.');
  }
  if (isRateLimited(attemptKey(ip, email))) {
    throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
  }
}

export async function register({ name, email, password }, ip) {
  try {
    const user = await createUser({ name, email, ...passwordFields(password) });
    trackEvent('signup', user.id);
    return user;
  } catch (error) {
    if (error.status === 409) recordFailedAttempt(attemptKey(ip, email));
    throw error;
  }
}

export const setPassword = (userId, password) => updateUser(userId, passwordFields(password));

export async function login({ email, password } = {}, ip) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail || typeof password !== 'string' || password.length > 128) {
    throw new HttpError(401, 'Email or password is incorrect.');
  }
  const key = attemptKey(ip, normalizedEmail);
  if (isRateLimited(key)) {
    throw new HttpError(429, 'Too many sign-in attempts. Please wait a few minutes and try again.');
  }
  const user = await findUserByEmail(normalizedEmail);
  if (!passwordMatches(user, password)) {
    recordFailedAttempt(key);
    throw new HttpError(401, 'Email or password is incorrect.');
  }
  if (user.disabled_at) {
    throw new HttpError(403, 'This account has been disabled. Contact the site administrator.');
  }
  failedAttempts.delete(key);
  trackEvent('login', user.id);
  // Upgrade passwords stored in the earlier build's format to the current format.
  if (!user.password_salt) await setPassword(user.id, password);
  return user;
}

/** Changes the password, signs out every session, and returns a new session token. */
export async function changePassword(user, { currentPassword, newPassword }) {
  if (!passwordMatches(user, currentPassword)) throw new HttpError(401, 'Current password is incorrect.');
  await setPassword(user.id, newPassword);
  await endUserSessions(user.id);
  return startSession(user.id);
}
