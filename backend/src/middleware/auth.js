import { findSessionUser } from '../services/auth.service.js';
import { isAdminUser } from '../services/user.service.js';
import { readSessionToken } from '../utils/sessionCookie.js';

export async function requireAuth(request, response, next) {
  const user = await findSessionUser(readSessionToken(request));
  if (!user) return response.status(401).json({ error: 'Please sign in to continue.' });
  request.user = user;
  return next();
}

export function requireAdmin(request, response, next) {
  if (!isAdminUser(request.user)) return response.status(403).json({ error: 'Admin access is required.' });
  return next();
}
