import { ANNOUNCEMENT_LEVELS } from '../utils/constants.js';
import { isNonEmptyString, isText, isValidEmail, isValidName, isValidPassword, parseId, readDate } from '../utils/validation.js';

export const readInt = (value, fallback, min, max) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
};

export function validateNewMember(body) {
  const { name, email, password, isAdmin = false } = body;
  if (!isValidName(name)) return { error: 'Name must be between 2 and 100 characters.' };
  if (!isValidEmail(email)) return { error: 'Enter a valid email address.' };
  if (password !== undefined && password !== '' && !isValidPassword(password)) {
    return { error: 'Password must be between 8 and 128 characters, or leave it empty to generate one.' };
  }
  if (typeof isAdmin !== 'boolean') return { error: 'isAdmin must be true or false.' };
  return { value: { name: name.trim(), email: email.trim().toLowerCase(), password, isAdmin } };
}
validateNewMember.fields = ['name', 'email', 'password', 'isAdmin'];

export function validateMemberUpdate(body) {
  const { name, email, disabled, isAdmin } = body;
  if ([name, email, disabled, isAdmin].every((value) => value === undefined)) {
    return { error: 'Send at least one of: name, email, disabled, isAdmin.' };
  }
  if ((disabled !== undefined && typeof disabled !== 'boolean') || (isAdmin !== undefined && typeof isAdmin !== 'boolean')) {
    return { error: 'disabled and isAdmin must be true or false.' };
  }
  if (name !== undefined && !isValidName(name)) return { error: 'Name must be between 2 and 100 characters.' };
  if (email !== undefined && !isValidEmail(email)) return { error: 'Enter a valid email address.' };
  return { value: { name: name?.trim(), email: email?.trim().toLowerCase(), disabled, isAdmin } };
}
validateMemberUpdate.fields = ['name', 'email', 'disabled', 'isAdmin'];

/** A missing start means "now", which the database decides when the announcement is saved. */
export function validateAnnouncement(body) {
  const { title, message, level = 'info', startsAt, endsAt = null } = body;
  if (!isText(title, 1, 100)) return { error: 'Title must be 1 to 100 characters.' };
  if (!isText(message, 1, 1000)) return { error: 'Message must be 1 to 1000 characters.' };
  if (!ANNOUNCEMENT_LEVELS.includes(level)) return { error: `Level must be one of: ${ANNOUNCEMENT_LEVELS.join(', ')}.` };
  const startsNow = startsAt === undefined || startsAt === null || startsAt === '';
  const start = startsNow ? null : readDate(startsAt);
  if (!startsNow && !start) return { error: 'Start must be a valid date.' };
  const end = endsAt === null || endsAt === '' ? null : readDate(endsAt);
  if (endsAt !== null && endsAt !== '' && !end) return { error: 'End must be a valid date.' };
  if (start && end && end <= start) return { error: 'End must be after the start.' };
  return { value: { title: title.trim(), message: message.trim(), level, startsAt: start, endsAt: end } };
}
validateAnnouncement.fields = ['title', 'message', 'level', 'startsAt', 'endsAt'];

export const DEFAULT_SETTINGS = Object.freeze({
  signupsEnabled: true,
  feedbackEnabled: true,
  loginMaxAttempts: 10,
  loginWindowMinutes: 15,
});

export function validateSettings(body) {
  for (const key of ['signupsEnabled', 'feedbackEnabled']) {
    if (key in body && typeof body[key] !== 'boolean') return { error: `${key} must be true or false.` };
  }
  for (const [key, min, max] of [['loginMaxAttempts', 3, 50], ['loginWindowMinutes', 1, 1440]]) {
    if (key in body && !(Number.isInteger(body[key]) && body[key] >= min && body[key] <= max)) {
      return { error: `${key} must be a whole number from ${min} to ${max}.` };
    }
  }
  return { value: body };
}
validateSettings.fields = Object.keys(DEFAULT_SETTINGS);

export function validatePlanAssignment({ templateId }, params) {
  if (!parseId(params.id) || !isNonEmptyString(templateId, 100)) return { error: 'Provide a valid client id and workout plan template.' };
  return { value: { templateId: templateId.trim() } };
}
validatePlanAssignment.fields = ['templateId'];
