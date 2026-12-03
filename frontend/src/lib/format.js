export const KG_PER_LB = 0.45359237;

export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Converts a stored workout date (ISO timestamp or YYYY-MM-DD) to a local Date. */
export function parseWorkoutDate(value) {
  if (typeof value !== 'string') return new Date(NaN);
  return value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
}

export function workoutDateKey(value) {
  const date = parseWorkoutDate(value);
  return Number.isNaN(date.getTime()) ? '' : localDateKey(date);
}

export function startOfWeek(date) {
  const result = new Date(date);
  result.setHours(12, 0, 0, 0);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

export function addDays(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

export function formatDate(value, options = { weekday: 'short', month: 'short', day: 'numeric' }) {
  const date = value instanceof Date ? value : parseWorkoutDate(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, options);
}

export function formatTime(value) {
  const date = value instanceof Date ? value : parseWorkoutDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${String(minutes).padStart(2, '0')}:${rest}`;
}

export function formatMinutes(minutes) {
  const value = Math.round(minutes || 0);
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function kgToUnit(kg, units) {
  if (kg === null || kg === undefined || Number.isNaN(kg)) return null;
  return units === 'lb' ? kg / KG_PER_LB : kg;
}

export function unitToKg(value, units) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) return null;
  return units === 'lb' ? Number(value) * KG_PER_LB : Number(value);
}

/** Rounds a weight for display: one decimal for small numbers, whole numbers above 1000. */
export function roundWeight(value) {
  if (value === null || value === undefined) return null;
  return Math.abs(value) >= 1000 ? Math.round(value) : Math.round(value * 10) / 10;
}

export function formatWeight(kg, units, { withUnit = true } = {}) {
  const value = roundWeight(kgToUnit(kg, units));
  if (value === null) return '—';
  return `${value.toLocaleString()}${withUnit ? ` ${units}` : ''}`;
}

/** Large volumes (kg·reps) read better in tonnes / thousands of pounds. */
export function formatVolume(kg, units) {
  const value = kgToUnit(kg, units) || 0;
  if (value >= 10000) return `${(value / 1000).toFixed(1)}k ${units}`;
  return `${Math.round(value).toLocaleString()} ${units}`;
}

export function pluralize(count, word, plural = `${word}s`) {
  return `${count} ${count === 1 ? word : plural}`;
}

export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts.at(-1)[0] : (parts[0] || '?').slice(0, 2)).toUpperCase();
}
