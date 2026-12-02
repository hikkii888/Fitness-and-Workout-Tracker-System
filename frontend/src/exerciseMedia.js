// ExerciseAPI.dev returns image *paths* such as "Barbell_Curl/0.jpg" but does not document
// a public image host. The same paths are published by the public-domain (Unlicense)
// free-exercise-db dataset on GitHub, so images are loaded from there.
export const EXERCISE_IMAGE_BASE_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises';

export function exerciseImageUrl(exercise) {
  const image = typeof exercise === 'string' ? exercise : exercise?.images?.[0];
  if (!image || typeof image !== 'string') return '';
  if (/^https:\/\//i.test(image)) return image;
  // Reject other schemes, protocol-relative URLs, and path traversal.
  if (/^[a-z][a-z\d+.-]*:/i.test(image) || image.startsWith('//') || image.split('/').includes('..')) return '';
  return `${EXERCISE_IMAGE_BASE_URL}/${image.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
}

/** A YouTube search for a form tutorial; works for every exercise without an API key. */
export function tutorialSearchUrl(name) {
  const query = `${String(name || '').trim()} exercise proper form tutorial`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}
