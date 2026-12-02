import { isNumberInRange, isValidClockTime, isValidEmail, isValidName, isValidPassword } from '../utils/validation.js';

const genderOptions = new Set(['Woman', 'Man', 'Non-binary', 'Self-describe', 'Prefer not to say']);

export function validateRegistration(body) {
  const { name, email, password } = body;
  if (!isValidName(name)) return { error: 'Name must be between 2 and 100 characters.' };
  if (!isValidEmail(email)) return { error: 'Enter a valid email address.' };
  if (!isValidPassword(password)) return { error: 'Password must be between 8 and 128 characters.' };
  return { value: { name: name.trim(), email: email.trim().toLowerCase(), password } };
}
validateRegistration.fields = ['name', 'email', 'password'];

export function validateLogin({ email, password }) {
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    return { error: 'Enter your email and password.' };
  }
  return { value: { email: email.trim().toLowerCase(), password } };
}
validateLogin.fields = ['email', 'password'];

export function validateAccountDeletion({ password }) {
  if (typeof password !== 'string' || !password) return { error: 'Enter your password.' };
  return { value: { password } };
}
validateAccountDeletion.fields = ['password'];

export function validatePasswordChange(body) {
  const { currentPassword, newPassword } = body;
  if (typeof currentPassword !== 'string' || currentPassword.length > 128 || !isValidPassword(newPassword)) {
    return { error: 'Enter your current password and a new password of 8 to 128 characters.' };
  }
  return { value: { currentPassword, newPassword } };
}
validatePasswordChange.fields = ['currentPassword', 'newPassword'];

// Request field -> column and how to clean the value.
const profileColumns = {
  name: ['name', (value) => value.trim()],
  email: ['email', (value) => value.trim().toLowerCase()],
  age: ['age', (value) => value],
  gender: ['gender', (value) => value],
  avatarDataUrl: ['avatar_data_url', (value) => value],
  phone: ['phone', (value) => value?.trim() || null],
  addressLine1: ['address_line1', (value) => value?.trim() || null],
  addressLine2: ['address_line2', (value) => value?.trim() || null],
  city: ['city', (value) => value?.trim() || null],
  region: ['region', (value) => value?.trim() || null],
  postalCode: ['postal_code', (value) => value?.trim() || null],
  country: ['country', (value) => value?.trim() || null],
  units: ['units', (value) => value],
  theme: ['theme', (value) => value],
  weeklyMinutesGoal: ['weekly_minutes_goal', (value) => value],
  heightCm: ['height_cm', (value) => value],
  targetWeightKg: ['target_weight_kg', (value) => (value === null ? null : Math.round(value * 10) / 10)],
  workoutTime: ['workout_time', (value) => value],
  reminderMinutes: ['reminder_minutes', (value) => value],
};

/** Returns the columns to update. */
export function validateProfile(body) {
  const keys = Object.keys(body);
  if (!keys.length) return { error: 'Provide valid profile fields to update.' };
  if ('name' in body && !isValidName(body.name)) {
    return { error: 'Name must be between 2 and 100 characters.' };
  }
  if ('email' in body && !isValidEmail(body.email)) {
    return { error: 'Enter a valid email address.' };
  }
  if ('age' in body && body.age !== null && (!Number.isInteger(body.age) || body.age < 13 || body.age > 120)) {
    return { error: 'Age must be between 13 and 120, or left blank.' };
  }
  if ('workoutTime' in body && body.workoutTime !== null && !isValidClockTime(body.workoutTime)) {
    return { error: 'Workout time must look like 18:30.' };
  }
  if ('reminderMinutes' in body && (!Number.isInteger(body.reminderMinutes) || body.reminderMinutes < 0 || body.reminderMinutes > 240)) {
    return { error: 'Reminder must be between 0 and 240 minutes before.' };
  }
  if ('units' in body && !['kg', 'lb'].includes(body.units)) {
    return { error: 'Units must be kg or lb.' };
  }
  if ('theme' in body && !['system', 'light', 'dark'].includes(body.theme)) {
    return { error: 'Theme must be system, light, or dark.' };
  }
  if ('weeklyMinutesGoal' in body && (!Number.isInteger(body.weeklyMinutesGoal) || body.weeklyMinutesGoal < 10 || body.weeklyMinutesGoal > 2000)) {
    return { error: 'Weekly active-minutes goal must be a whole number from 10 to 2000.' };
  }
  if ('heightCm' in body && body.heightCm !== null && !isNumberInRange(body.heightCm, 50, 260)) {
    return { error: 'Height must be between 50 and 260 cm.' };
  }
  if ('targetWeightKg' in body && body.targetWeightKg !== null && !isNumberInRange(body.targetWeightKg, 20, 400)) {
    return { error: 'Target weight must be between 20 and 400 kg.' };
  }
  if ('gender' in body && body.gender !== null && !genderOptions.has(body.gender)) {
    return { error: 'Choose a valid gender option.' };
  }
  const textFields = [
    ['phone', 'Phone number', 30],
    ['addressLine1', 'Street address', 160],
    ['addressLine2', 'Address line 2', 160],
    ['city', 'City', 100],
    ['region', 'State or province', 100],
    ['postalCode', 'Postal code', 24],
    ['country', 'Country', 100],
  ];
  for (const [field, label, maxLength] of textFields) {
    if (field in body && body[field] !== null && (
      typeof body[field] !== 'string' || body[field].trim().length > maxLength
    )) {
      return { error: `${label} must be no more than ${maxLength} characters.` };
    }
  }
  if ('phone' in body && body.phone !== null && body.phone.trim()
    && !/^[+()\d.\-\s]{7,30}$/.test(body.phone.trim())) {
    return { error: 'Enter a valid phone number.' };
  }
  if ('avatarDataUrl' in body && body.avatarDataUrl !== null) {
    const avatar = typeof body.avatarDataUrl === 'string'
      ? /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(body.avatarDataUrl)
      : null;
    if (!avatar || Buffer.from(avatar[1], 'base64').length > 512 * 1024) {
      return { error: 'Avatar must be a PNG, JPEG, or WebP image under 512 KB.' };
    }
  }
  return { value: Object.fromEntries(keys.map((key) => [profileColumns[key][0], profileColumns[key][1](body[key])])) };
}
validateProfile.fields = Object.keys(profileColumns);
