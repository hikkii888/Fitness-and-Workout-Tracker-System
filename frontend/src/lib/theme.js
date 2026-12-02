const THEME_KEY = 'form.theme';

export function readStoredTheme() {
  try {
    return window.localStorage.getItem(THEME_KEY) || 'system';
  } catch {
    return 'system';
  }
}

export function resolveTheme(preference) {
  if (preference === 'light' || preference === 'dark') return preference;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(preference) {
  const resolved = resolveTheme(preference);
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0a0e0c' : '#f4f6f2');
  try {
    window.localStorage.setItem(THEME_KEY, preference);
  } catch {
    // ignore storage failures
  }
  return resolved;
}
