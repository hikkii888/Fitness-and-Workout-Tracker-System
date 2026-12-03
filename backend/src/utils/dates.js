/** "YYYY-MM-DD HH:MM:SS" in UTC: the timestamp format the frontend already expects for created/updated times. */
export const toTimestamp = (date) => (date ? new Date(date).toISOString().replace('T', ' ').slice(0, 19) : null);

/** Monday 00:00 UTC of the week that contains `date`. */
export function currentUtcWeekStart(date) {
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday;
}

export const utcDateKey = (date) => date.toISOString().slice(0, 10);

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function getZonedDateParts(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).map(({ type, value }) => [type, value]));

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

export function shiftDateKey(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function getWeekStart(dateKey) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  return shiftDateKey(dateKey, -mondayOffset);
}
