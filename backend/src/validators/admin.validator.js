import { ANNOUNCEMENT_LEVELS } from '../utils/constants.js';
import { emailPattern } from '../utils/validation.js';

export const isText = (value, min, max) => typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
export const readInt = (value, fallback, min, max) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
};
export const readDate = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value) : null);
const validName = (name) => isText(name, 2, 100);
const validEmail = (email) => typeof email === 'string' && email.trim().length <= 254 && emailPattern.test(email.trim());

export function validateNewMember(body) {
  const { name, email, password, isAdmin = false } = body ?? {};
  if (!validName(name)) return { error: 'Name must be between 2 and 100 characters.' };
  if (!validEmail(email)) return { error: 'Enter a valid email address.' };
  if (password !== undefined && password !== '' && (typeof password !== 'string' || password.length < 8 || password.length > 128)) {
    return { error: 'Password must be between 8 and 128 characters, or leave it empty to generate one.' };
  }
  if (typeof isAdmin !== 'boolean') return { error: 'isAdmin must be true or false.' };
  return { value: { name: name.trim(), email: email.trim().toLowerCase(), password, isAdmin } };
}

export function validateMemberUpdate(body) {
  const { name, email, disabled, isAdmin } = body ?? {};
  if ([name, email, disabled, isAdmin].every((value) => value === undefined)) {
    return { error: 'Send at least one of: name, email, disabled, isAdmin.' };
  }
  if ((disabled !== undefined && typeof disabled !== 'boolean') || (isAdmin !== undefined && typeof isAdmin !== 'boolean')) {
    return { error: 'disabled and isAdmin must be true or false.' };
  }
  if (name !== undefined && !validName(name)) return { error: 'Name must be between 2 and 100 characters.' };
  if (email !== undefined && !validEmail(email)) return { error: 'Enter a valid email address.' };
  return { value: { name: name?.trim(), email: email?.trim().toLowerCase(), disabled, isAdmin } };
}

/** Validate an announcement body. Returns { error } or { value }. */
export function validateAnnouncement(body, now = new Date()) {
  const { title, message, level = 'info', startsAt, endsAt = null } = body ?? {};
  if (!isText(title, 1, 100)) return { error: 'Title must be 1 to 100 characters.' };
  if (!isText(message, 1, 1000)) return { error: 'Message must be 1 to 1000 characters.' };
  if (!ANNOUNCEMENT_LEVELS.includes(level)) return { error: `Level must be one of: ${ANNOUNCEMENT_LEVELS.join(', ')}.` };
  const start = startsAt === undefined || startsAt === null || startsAt === '' ? now : readDate(startsAt);
  if (!start) return { error: 'Start must be a valid date.' };
  const end = endsAt === null || endsAt === '' ? null : readDate(endsAt);
  if (endsAt !== null && endsAt !== '' && !end) return { error: 'End must be a valid date.' };
  if (end && end <= start) return { error: 'End must be after the start.' };
  return { value: { title: title.trim(), message: message.trim(), level, startsAt: start, endsAt: end } };
}
