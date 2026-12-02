/** Runs a validator (body, params) -> { error } or { value }. The clean value lands on request.validated. */
export const validate = (validator) => (request, response, next) => {
  const { error, value } = validator(request.body, request.params);
  if (error) return response.status(400).json({ error });
  request.validated = value;
  return next();
};
