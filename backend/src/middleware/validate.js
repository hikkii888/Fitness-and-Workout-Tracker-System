const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Runs a validator (body, params) -> { error } or { value }. The clean value lands on request.validated.
 * The body must be a JSON object with no fields other than `validator.fields`.
 */
export const validate = (validator) => (request, response, next) => {
  const { body } = request;
  if (!isObject(body)) return response.status(400).json({ error: 'Send a JSON object as the request body.' });
  const unknown = Object.keys(body).find((key) => !validator.fields.includes(key));
  if (unknown !== undefined) return response.status(400).json({ error: `Unknown field: ${unknown}.` });
  const { error, value } = validator(body, request.params);
  if (error) return response.status(400).json({ error });
  request.validated = value;
  return next();
};

/** For endpoints that change data but take no body. An empty object is allowed. */
export function rejectBody(request, response, next) {
  const { body } = request;
  if (body !== undefined && !(isObject(body) && !Object.keys(body).length)) {
    return response.status(400).json({ error: 'This endpoint does not take a request body.' });
  }
  return next();
}
