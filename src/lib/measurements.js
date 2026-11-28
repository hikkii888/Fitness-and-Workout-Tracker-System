// Body measurements are stored in centimetres (body fat in %). Users with pound units see inches.
export const CM_PER_INCH = 2.54;

export const MEASUREMENTS = [
  { key: 'waistCm', label: 'Waist' },
  { key: 'chestCm', label: 'Chest' },
  { key: 'hipsCm', label: 'Hips' },
  { key: 'armCm', label: 'Arm' },
  { key: 'thighCm', label: 'Thigh' },
  { key: 'neckCm', label: 'Neck' },
  { key: 'bodyFatPct', label: 'Body fat', percent: true },
];

export function lengthUnit(units) {
  return units === 'lb' ? 'in' : 'cm';
}

/** Stored value → display value (cm→in for pound users, % unchanged), rounded to 0.1. */
export function toDisplay(key, value, units) {
  if (value === null || value === undefined) return null;
  const converted = key === 'bodyFatPct' || units !== 'lb' ? value : value / CM_PER_INCH;
  return Math.round(converted * 10) / 10;
}

/** Display text from a form → stored value, or null when empty. NaN when invalid. */
export function fromDisplay(key, text, units) {
  const trimmed = String(text ?? '').trim().replace(',', '.');
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return Number.NaN;
  const stored = key === 'bodyFatPct' || units !== 'lb' ? value : value * CM_PER_INCH;
  return Math.round(stored * 10) / 10;
}

export function formatMeasurement(key, value, units) {
  const display = toDisplay(key, value, units);
  if (display === null) return '—';
  return key === 'bodyFatPct' ? `${display}%` : `${display} ${lengthUnit(units)}`;
}
