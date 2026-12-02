import { literal, Op } from 'sequelize';
import { dbNow, query } from '../config/database.js';
import { env } from '../config/env.js';
import { ExerciseApiCache } from '../models/index.js';
import { countApiUsage } from './activity.js';

const allowedExerciseApiParams = new Set([
  'q', 'category', 'muscle', 'equipment', 'level', 'force', 'mechanic', 'hasVideo', 'random', 'limit', 'offset',
]);

const apiError = (status, code, message, hint, details = {}) => ({
  status,
  headers: {},
  body: { error: { code, message, hint, docs_url: `https://exerciseapi.dev/docs/errors#${code}`, details } },
});

/** Fetches from ExerciseAPI.dev through the shared cache. Returns { status, headers, body }. */
export async function fetchExerciseApi(resourcePath, queryParams) {
  if (!env.exerciseApiKey) {
    return apiError(
      503,
      'API_NOT_CONFIGURED',
      'ExerciseAPI.dev is not configured yet.',
      'Create an API key in the ExerciseAPI.dev dashboard, add EXERCISEAPI_KEY to .env, then restart the app.',
      { setup_url: 'https://exerciseapi.dev/dashboard' },
    );
  }

  const upstreamUrl = new URL(`${env.exerciseApiBaseUrl}${resourcePath}`);
  const params = Object.entries(queryParams)
    .filter(([key, value]) => allowedExerciseApiParams.has(key) && typeof value === 'string' && value.length <= 200)
    .sort(([first], [second]) => first.localeCompare(second));
  for (const [key, value] of params) upstreamUrl.searchParams.set(key, value);

  // Shared server-side cache: one user's search helps everyone and saves the daily quota.
  // Random result sets are never cached. Detail and reference data change rarely.
  const cacheable = !params.some(([key, value]) => key === 'random' && value === 'true');
  const cacheKey = `${resourcePath}?${new URLSearchParams(params).toString()}`;
  const freshDays = resourcePath === '/exercises' ? 1 : 7;
  const [cached] = cacheable ? await query(`
    SELECT body, fetched_at > now() - make_interval(days => $freshDays) AS fresh
    FROM public.exercise_api_cache WHERE cache_key = $cacheKey
  `, { freshDays, cacheKey }) : [];
  const fromCache = (state) => {
    countApiUsage(state);
    return { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Cache': state }, body: cached.body };
  };
  if (cached?.fresh) return fromCache('HIT');

  let upstream;
  let body;
  try {
    upstream = await fetch(upstreamUrl, {
      headers: { 'X-API-Key': env.exerciseApiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    body = await upstream.text();
  } catch (error) {
    if (cached) return fromCache('STALE');
    console.error('ExerciseAPI.dev request failed:', error);
    countApiUsage('ERROR');
    return apiError(
      502,
      'EXTERNAL_API_UNAVAILABLE',
      'ExerciseAPI.dev could not be reached.',
      'Check your internet connection and try again in a moment.',
    );
  }
  // When the API is rate-limited or failing, older cached data is better than an error.
  if (cached && (upstream.status === 429 || upstream.status >= 500)) return fromCache('STALE');
  if (cacheable && upstream.ok && (upstream.headers.get('content-type') || '').includes('json')) {
    await ExerciseApiCache.upsert({ cache_key: cacheKey, body, fetched_at: dbNow });
  }
  const headers = { 'X-Cache': 'MISS' };
  for (const header of ['content-type', 'retry-after', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset']) {
    const value = upstream.headers.get(header);
    if (value) headers[header] = value;
  }
  countApiUsage('MISS');
  return { status: upstream.status, headers, body };
}

export const removeOldCache = () => ExerciseApiCache.destroy({ where: { fetched_at: { [Op.lte]: literal("now() - interval '30 days'") } } });
export const clearCache = () => ExerciseApiCache.destroy({ where: {} });
