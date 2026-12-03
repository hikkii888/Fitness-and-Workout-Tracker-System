// ExerciseAPI.dev returns image *paths* such as "Barbell_Curl/0.jpg" but does not document
// a public image host. The same paths are published by the public-domain (Unlicense)
// free-exercise-db dataset on GitHub, so images are loaded from there.
export const EXERCISE_IMAGE_BASE_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises';

export function isPushUpDemoExercise(exercise) {
  const name = String(typeof exercise === 'string' ? exercise : exercise?.name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return name === 'decline push up';
}

export function pushUpVideoEmbedUrl() {
  return '/media/push-up-demo.mp4';
}

export function pushUpVideoThumbnailUrl() {
  return '/media/push-up-thumbnail.jpg';
}

export function exerciseImageUrl(exercise) {
  if (isPushUpDemoExercise(exercise)) return pushUpVideoThumbnailUrl();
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
