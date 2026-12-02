export const DEFAULT_SETTINGS = Object.freeze({
  signupsEnabled: true,
  feedbackEnabled: true,
  loginMaxAttempts: 10,
  loginWindowMinutes: 15,
});

/** Keep only known settings with valid values. Returns { error } or { value }. */
export function validateSettings(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { error: 'Send settings as an object.' };
  const clean = pickSettings(patch);
  for (const key of Object.keys(patch)) {
    if (!(key in DEFAULT_SETTINGS)) return { error: `Unknown setting: ${key}.` };
    if (!(key in clean)) return { error: `Invalid value for ${key}.` };
  }
  return { value: clean };
}

export function pickSettings(source) {
  const clean = {};
  for (const key of ['signupsEnabled', 'feedbackEnabled']) {
    if (typeof source[key] === 'boolean') clean[key] = source[key];
  }
  if (Number.isInteger(source.loginMaxAttempts) && source.loginMaxAttempts >= 3 && source.loginMaxAttempts <= 50) {
    clean.loginMaxAttempts = source.loginMaxAttempts;
  }
  if (Number.isInteger(source.loginWindowMinutes) && source.loginWindowMinutes >= 1 && source.loginWindowMinutes <= 1440) {
    clean.loginWindowMinutes = source.loginWindowMinutes;
  }
  return clean;
}
