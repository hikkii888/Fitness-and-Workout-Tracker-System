// Where the API runs, e.g. http://localhost:3001. Empty means the same origin as the page.
const apiUrl = import.meta.env.VITE_API_URL || '';

export async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${apiUrl}/api${path}`, {
      credentials: 'include',
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        'X-Requested-With': 'fetch',
        ...options.headers,
      },
    });
  } catch {
    const error = new Error('Could not reach the server. Check that the app is running and try again.');
    error.status = 0;
    throw error;
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const apiError = body?.error;
    const error = new Error(
      typeof apiError === 'string'
        ? apiError
        : apiError?.message || `Request failed (${response.status}).`,
    );
    error.status = response.status;
    error.code = apiError?.code;
    error.hint = apiError?.hint;
    error.docsUrl = apiError?.docs_url;
    error.details = apiError?.details;
    error.retryAfter = response.headers.get('retry-after');
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw error;
  }

  if (response.status === 204) return null;
  return response.json();
}

export function sendJson(path, method, body) {
  return apiRequest(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

export async function exerciseApiRequest(path, options) {
  return apiRequest(`/exercise-api${path}`, options);
}

export function toExerciseNames(exercises = []) {
  return exercises.map((exercise) => typeof exercise === 'string' ? exercise : exercise.name);
}
