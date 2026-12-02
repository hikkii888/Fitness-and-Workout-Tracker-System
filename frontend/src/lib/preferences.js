// Per-browser display preferences (not account data). Storage can be unavailable, so every
// access is guarded and falls back to the default.
const SHOW_GENERATED_KEY = 'form.showGeneratedPlan';

export function isGeneratedPlanShown() {
  try {
    return window.localStorage.getItem(SHOW_GENERATED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setGeneratedPlanShown(value) {
  try {
    window.localStorage.setItem(SHOW_GENERATED_KEY, value ? '1' : '0');
  } catch {
    // ignore storage failures
  }
}
