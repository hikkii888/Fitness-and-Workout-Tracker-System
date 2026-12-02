import { HttpError } from '../utils/HttpError.js';

export function apiNotFound(_request, response) {
  response.status(404).json({ error: 'API endpoint not found.' });
}

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) return next(error);
  if (error instanceof HttpError) return response.status(error.status).json({ error: error.message });
  if (error instanceof SyntaxError && 'body' in error) {
    return response.status(400).json({ error: 'Request body must be valid JSON.' });
  }
  if (error?.type === 'entity.too.large') return response.status(413).json({ error: 'Request body is too large.' });
  // PostgreSQL class 22: a value the column type cannot hold (e.g. a NUL character or a date out of range).
  if (error?.original?.code?.startsWith('22')) return response.status(400).json({ error: 'A value in the request is not valid.' });
  console.error(error);
  return response.status(500).json({ error: 'An unexpected server error occurred.' });
}
