import { Setting } from '../models/index.js';
import { DEFAULT_SETTINGS } from '../validators/settings.validator.js';

// Kept in memory because every sign-in reads them.
let settings = { ...DEFAULT_SETTINGS };

export const getSettings = () => settings;

export async function loadSettings() {
  const saved = await Setting.findByPk('app');
  if (!saved) return;
  settings = {
    signupsEnabled: saved.signups_enabled,
    feedbackEnabled: saved.feedback_enabled,
    loginMaxAttempts: saved.login_max_attempts,
    loginWindowMinutes: saved.login_window_minutes,
  };
}

export async function saveSettings(patch) {
  const next = { ...settings, ...patch };
  await Setting.upsert({
    id: 'app',
    signups_enabled: next.signupsEnabled,
    feedback_enabled: next.feedbackEnabled,
    login_max_attempts: next.loginMaxAttempts,
    login_window_minutes: next.loginWindowMinutes,
  });
  settings = next;
  return settings;
}
