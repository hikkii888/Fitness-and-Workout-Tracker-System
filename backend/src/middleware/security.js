import { env } from '../config/env.js';

export function securityHeaders(_request, response, next) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'same-origin');
  // The API only returns JSON, so nothing in a response may load scripts, styles or frames.
  response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  // Browsers ignore HSTS over plain HTTP; send it only where production runs on HTTPS.
  if (env.isProduction) response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

/** Lets only the configured frontends call the API with the session cookie. */
export function cors(request, response, next) {
  const origin = request.get('origin');
  response.vary('Origin');
  if (origin && env.corsOrigins.includes(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Credentials', 'true');
    response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type,X-Requested-With');
    response.setHeader('Access-Control-Expose-Headers', 'Retry-After,X-Cache');
  }
  if (request.method === 'OPTIONS') return response.status(204).end();
  return next();
}

// CSRF guard: without a CORS preflight, other sites can only send "simple" form content types.
// Reject those types on state-changing API requests.
export function rejectFormBodies(request, response, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next();
  const type = (request.get('content-type') || '').toLowerCase();
  if (/^(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)/.test(type)) {
    return response.status(415).json({ error: 'Send JSON request bodies.' });
  }
  return next();
}
