export function isNonEmptyString(value, maxLength = 100) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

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


export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
