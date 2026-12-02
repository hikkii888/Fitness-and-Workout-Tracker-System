import { createHash } from 'node:crypto';
import { env } from '../config/env.js';

const sessionCookieName = 'fitness_session';
export const sessionDurationSeconds = 30 * 24 * 60 * 60;

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function readSessionToken(request) {
  const cookie = request.headers.cookie?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookieName}=`));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice(sessionCookieName.length + 1));
  } catch {
    return null;
  }
}

export function sessionCookie(token) {
  return [
    `${sessionCookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${sessionDurationSeconds}`,
    'HttpOnly',
    'SameSite=Lax',
    env.isProduction ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

export function clearSessionCookie() {
  return [
    `${sessionCookieName}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Lax',
    env.isProduction ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}
