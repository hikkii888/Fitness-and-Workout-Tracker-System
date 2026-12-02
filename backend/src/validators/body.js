import { isNumberInRange, isValidDateKey } from '../utils/validation.js';

export function validateBodyWeight(body, params) {
  const { weightKg } = body;
  if (!isValidDateKey(params.date)) return { error: 'Date must use the YYYY-MM-DD format.' };
  if (!isNumberInRange(weightKg, 20, 400)) return { error: 'Body weight must be between 20 and 400 kg.' };
  return { value: { weightKg: Math.round(weightKg * 100) / 100 } };
}
validateBodyWeight.fields = ['weightKg'];

// Request field -> [column, label, minimum, maximum].
export const MEASUREMENT_FIELDS = {
  waistCm: ['waist_cm', 'Waist', 30, 250],
  chestCm: ['chest_cm', 'Chest', 40, 250],
  hipsCm: ['hips_cm', 'Hips', 40, 250],
  armCm: ['arm_cm', 'Arm', 10, 100],
  thighCm: ['thigh_cm', 'Thigh', 20, 150],
  neckCm: ['neck_cm', 'Neck', 15, 80],
  bodyFatPct: ['body_fat_pct', 'Body fat', 2, 75],
};

export function validateBodyMeasurement(body, params) {
  if (!isValidDateKey(params.date)) return { error: 'Date must use the YYYY-MM-DD format.' };
  const values = {};
  for (const [key, [, label, min, max]] of Object.entries(MEASUREMENT_FIELDS)) {
    const value = body[key] ?? null;
    if (value !== null && !isNumberInRange(value, min, max)) {
      return { error: `${label} must be between ${min} and ${max}${key === 'bodyFatPct' ? '%' : ' cm'}.` };
    }
    values[key] = value === null ? null : Math.round(value * 10) / 10;
  }
  if (Object.values(values).every((value) => value === null)) return { error: 'Enter at least one measurement.' };
  return { value: values };
}
validateBodyMeasurement.fields = Object.keys(MEASUREMENT_FIELDS);
