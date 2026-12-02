/** "YYYY-MM-DD HH:MM:SS" in UTC: the timestamp format the frontend already expects for created/updated times. */
export const toTimestamp = (date) => (date ? new Date(date).toISOString().replace('T', ' ').slice(0, 19) : null);

/** Monday 00:00 UTC of the week that contains `date`. */
export function currentUtcWeekStart(date = new Date()) {
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday;
}

export const utcDateKey = (date) => date.toISOString().slice(0, 10);
