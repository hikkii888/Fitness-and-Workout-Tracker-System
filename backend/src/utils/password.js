import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function hashPassword(password, salt) {
  return scryptSync(password, salt, 64).toString('hex');
}

/**
 * Checks a password against a stored user. Accounts created by the earlier upgrade build
 * store "scrypt$N$r$p$salt$key" without a separate salt; those are verified too.
 */
export function passwordMatches(user, password) {
  if (!user) {
    hashPassword(password, 'timing-equaliser-salt');
    return false;
  }
  if (!user.password_salt && String(user.password_hash).startsWith('scrypt$')) {
    const [, N, r, p, saltText, keyText] = user.password_hash.split('$');
    const expected = Buffer.from(keyText || '', 'base64');
    if (!expected.length) return false;
    const actual = scryptSync(password, Buffer.from(saltText, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
    return timingSafeEqual(expected, actual);
  }
  const candidate = Buffer.from(hashPassword(password, user.password_salt || ''));
  const stored = Buffer.from(String(user.password_hash));
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

/** The stored fields for a new password. */
export function passwordFields(password) {
  const salt = randomBytes(16).toString('hex');
  return { password_salt: salt, password_hash: hashPassword(password, salt) };
}
