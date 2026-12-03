export function isText(value, min, max) {
  return typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
}

export const isNonEmptyString = (value, maxLength = 100) => isText(value, 1, maxLength);

export function isNumberInRange(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function isOptionalString(value, maxLength) {
  return value === undefined || value === null || (typeof value === 'string' && value.length <= maxLength);
}

export function isValidDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // Date.parse accepts days that do not exist (2026-02-31); PostgreSQL does not.
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isValidClockTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** The Date for an ISO date or date-time text, or null. */
export function readDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(value)) return null;
  const date = new Date(value);
  return isValidDateKey(value.slice(0, 10)) && !Number.isNaN(date.getTime()) ? date : null;
}

export const isValidName = (value) => isText(value, 2, 100);
export const isValidEmail = (value) => isText(value, 1, 254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const isValidPassword = (value) => typeof value === 'string' && value.length >= 8 && value.length <= 128;
export const isSupersetGroup = (value) => typeof value === 'string' && /^[A-Za-z0-9-]{1,12}$/.test(value);

/** True when every field of the object is one of `fields`. */
export const hasOnly = (object, fields) => Object.keys(object).every((key) => fields.includes(key));

/** A positive integer id that fits PostgreSQL's INTEGER, or null. */
export function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id >= 1 && id <= 2147483647 ? id : null;
}

export function readQueryString(value, maxLength = 100) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

/** Escape LIKE wildcards so a search is literal. */
export const likePattern = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
