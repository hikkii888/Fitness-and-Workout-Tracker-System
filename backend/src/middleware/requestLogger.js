/** One line per API request: method, path without the query string, status, time. */
export function requestLogger(request, response, next) {
  const started = Date.now();
  response.on('finish', () => {
    console.log(`${request.method} ${request.originalUrl.split('?')[0]} ${response.statusCode} ${Date.now() - started}ms`);
  });
  next();
}
