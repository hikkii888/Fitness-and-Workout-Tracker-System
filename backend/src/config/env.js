const list = (value) => (value || '').split(',').map((item) => item.trim()).filter(Boolean);

export const env = {
  port: Number(process.env.PORT) || 3001,
  isProduction: process.env.NODE_ENV === 'production',
  // Number of reverse proxies in front of the API (e.g. 1 on Render). 0 trusts no X-Forwarded-For header.
  trustProxyHops: Number(process.env.TRUST_PROXY_HOPS) || 0,
  databaseUrl: process.env.DATABASE_URL,
  corsOrigins: list(process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:5174'),
  adminEmails: list(process.env.ADMIN_EMAILS).map((email) => email.toLowerCase()),
  exerciseApiKey: process.env.EXERCISEAPI_KEY,
  // EXERCISEAPI_BASE_URL exists only so tests can point the proxy at a local fake server.
  exerciseApiBaseUrl: process.env.EXERCISEAPI_BASE_URL || 'https://api.exerciseapi.dev/v1',
};
