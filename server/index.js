import express from 'express';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assignAdminWorkoutPlan,
  database,
  claimLegacyData,
  getExercise,
  getAdminClientProgress,
  getAdminExercise,
  getAdminOverview,
  getProgressBalance,
  getProgressStats,
  listAdminClients,
  listAdminExercises,
  listAdminWorkoutPlanTemplates,
  listExercises,
  listWorkouts,
  searchFitnessData,
} from './database.js';
import { adminRouter } from './admin.js';
import {
  DuplicateEmailError, checkDatabaseLink, createSession, createUser, createUserIndexes, deleteSession,
  deleteUser, deleteUserSessions, findSession, findUserByEmail, findUserById, listUserSummaries, migrateUsersToMongo, updateUser,
} from './users.js';
import {
  connectMongo, countApiUsage, getSettings, mongoDb, mongoStatus, requireMongo, trackEvent,
} from './mongo.js';
import {
  createWeeklyGoalNotification,
  isValidTimeZone,
  runScheduledNotificationChecks,
} from './notificationService.js';

const app = express();
const port = Number(process.env.PORT) || 3001;
const rootDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// EXERCISEAPI_BASE_URL exists only so tests can point the proxy at a local fake server.
const exerciseApiBaseUrl = process.env.EXERCISEAPI_BASE_URL || 'https://api.exerciseapi.dev/v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const sessionCookieName = 'fitness_session';
const sessionDurationSeconds = 30 * 24 * 60 * 60;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const genderOptions = new Set(['Woman', 'Man', 'Non-binary', 'Self-describe', 'Prefer not to say']);
const FITNESS_GOALS = ['Build Strength', 'Build Muscle', 'Lose Weight', 'Improve Endurance', 'Get Abs', 'Stay Active'];
const EXPERIENCE_LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const TRAINING_SPLITS = ['auto', 'full-body', 'upper-lower', 'ppl'];
const DIFFICULTIES = ['too-easy', 'just-right', 'too-hard', 'unfinished'];

app.disable('x-powered-by');
app.use((_request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'same-origin');
  next();
});
const adminExerciseMuscleGroups = new Set(['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio']);
const adminExerciseEquipment = new Set(['Bodyweight', 'Dumbbells', 'Barbell', 'Machine']);
const adminExerciseLevels = new Set(['Beginner', 'Intermediate', 'Advanced']);
app.use(express.json({ limit: '800kb' }));

// CSRF guard: browsers can only send cross-site requests with "simple" form content types
// (no JSON without a CORS preflight, and this API does not allow CORS). Reject those types
// on state-changing API requests.
app.use('/api', (request, response, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next();
  const type = (request.get('content-type') || '').toLowerCase();
  if (/^(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)/.test(type)) {
    return response.status(415).json({ error: 'Send JSON request bodies.' });
  }
  return next();
});

function isNonEmptyString(value, maxLength = 100) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

function isNumberInRange(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isOptionalString(value, maxLength) {
  return value === undefined || value === null || (typeof value === 'string' && value.length <= maxLength);
}

function isValidDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
}

function isValidClockTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function badRequest(response, message) {
  return response.status(400).json({ error: message });
}

function notFound(response, message) {
  return response.status(404).json({ error: message });
}

function exerciseApiError(response, status, code, message, hint, details = {}) {
  return response.status(status).json({
    error: {
      code,
      message,
      hint,
      docs_url: `https://exerciseapi.dev/docs/errors#${code}`,
      details,
    },
  });
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function hashPassword(password, salt) {
  return scryptSync(password, salt, 64).toString('hex');
}

/**
 * Checks a password against a stored user. Accounts created by the earlier upgrade build
 * store "scrypt$N$r$p$salt$key" without a separate salt; those are verified too.
 */
function passwordMatches(user, password) {
  if (!user) {
    hashPassword(password, 'timing-equaliser-salt');
    return false;
  }
  if (!user.password_salt && String(user.password_hash).startsWith('scrypt$')) {
    const [, N, r, p, saltText, keyText] = user.password_hash.split('$');
    const expected = Buffer.from(keyText || '', 'base64');
    if (!expected.length) return false;
    const actual = scryptSync(password, Buffer.from(saltText, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
    return timingSafeEqual(expected, actual);
  }
  const candidate = Buffer.from(hashPassword(password, user.password_salt || ''));
  const stored = Buffer.from(String(user.password_hash));
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

function setPassword(userId, password) {
  const salt = randomBytes(16).toString('hex');
  return updateUser(userId, { password_salt: salt, password_hash: hashPassword(password, salt) });
}

// Simple in-memory limiter for repeated failed sign-ins. Limits come from the admin settings.
const failedAttempts = new Map();
const attemptWindowMs = () => getSettings().loginWindowMinutes * 60 * 1000;
function attemptKey(request, email) {
  return `${request.ip}|${String(email || '').trim().toLowerCase()}`;
}
function isRateLimited(key) {
  const entry = failedAttempts.get(key);
  return Boolean(entry && Date.now() - entry.first < attemptWindowMs() && entry.count >= getSettings().loginMaxAttempts);
}
function recordFailedAttempt(key) {
  const entry = failedAttempts.get(key);
  if (!entry || Date.now() - entry.first >= attemptWindowMs()) failedAttempts.set(key, { first: Date.now(), count: 1 });
  else entry.count += 1;
}

function configuredAdminEmails() {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((adminEmail) => adminEmail.trim().toLowerCase())
    .filter(Boolean);
}

function isAdminEmail(email) {
  return configuredAdminEmails().includes(email.toLowerCase());
}

/** Admins come from ADMIN_EMAILS (cannot be revoked in the app) or are granted in the admin portal. */
function isAdminUser(user) {
  return isAdminEmail(user.email) || Boolean(user.is_admin);
}

/** Names and emails for the admin client views: id -> { name, email, isAdmin } (accounts live in MongoDB). */
async function adminClientPeople() {
  const people = await listUserSummaries();
  return new Map(people.map((user) => [user.id, { name: user.name, email: user.email, isAdmin: isAdminUser(user) }]));
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isAdmin: isAdminUser(user),
    createdAt: user.created_at,
    age: user.age,
    gender: user.gender,
    avatarDataUrl: user.avatar_data_url,
    phone: user.phone,
    addressLine1: user.address_line1,
    addressLine2: user.address_line2,
    city: user.city,
    region: user.region,
    postalCode: user.postal_code,
    country: user.country,
    units: user.units || 'kg',
    theme: user.theme || 'system',
    weeklyMinutesGoal: user.weekly_minutes_goal ?? 150,
    heightCm: user.height_cm ?? null,
    targetWeightKg: user.target_weight_kg ?? null,
    workoutTime: user.workout_time || null,
    reminderMinutes: user.reminder_minutes ?? 15,
  };
}

function readSessionToken(request) {
  const cookie = request.headers.cookie?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookieName}=`));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice(sessionCookieName.length + 1));
  } catch {
    return null;
  }
}

function sessionCookie(token, secure) {
  return [
    `${sessionCookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${sessionDurationSeconds}`,
    'HttpOnly',
    'SameSite=Lax',
    secure ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

function clearSessionCookie(secure) {
  return [
    `${sessionCookieName}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Lax',
    secure ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

async function findSessionUser(request) {
  const token = readSessionToken(request);
  if (!token) return null;
  const session = await findSession(hashToken(token));
  // The TTL index removes expired sessions eventually; this check covers the gap.
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;
  const user = await findUserById(session.userId);
  // Disabled accounts lose access immediately, even with an existing session.
  return user && !user.disabled_at ? user : null;
}

async function requireAuth(request, response, next) {
  const user = await findSessionUser(request);
  if (!user) return response.status(401).json({ error: 'Please sign in to continue.' });
  request.user = user;
  request.sessionToken = readSessionToken(request);
  return next();
}

function requireAdmin(request, response, next) {
  const checkAdmin = () => {
    if (!isAdminUser(request.user)) {
      return response.status(403).json({ error: 'Admin access is required.' });
    }
    return next();
  };
  if (request.user) return checkAdmin();
  return requireAuth(request, response, checkAdmin);
}

function normalizeAdminExercise(body) {
  const {
    name,
    targetMuscleGroup,
    equipment,
    difficulty,
    mediaUrl = '',
    formCues,
  } = body ?? {};
  if (!isNonEmptyString(name)
    || !adminExerciseMuscleGroups.has(targetMuscleGroup)
    || !adminExerciseEquipment.has(equipment)
    || !adminExerciseLevels.has(difficulty)
    || !isNonEmptyString(formCues, 1000)
    || typeof mediaUrl !== 'string'
    || mediaUrl.trim().length > 2000) {
    return null;
  }
  const trimmedMediaUrl = mediaUrl.trim();
  if (trimmedMediaUrl) {
    try {
      const parsedUrl = new URL(trimmedMediaUrl);
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) return null;
    } catch {
      return null;
    }
  }
  const category = ['Chest', 'Back', 'Shoulders', 'Arms'].includes(targetMuscleGroup)
    ? 'Upper body'
    : targetMuscleGroup === 'Legs' ? 'Lower body' : targetMuscleGroup;
  return {
    name: name.trim(),
    targetMuscleGroup,
    equipment,
    difficulty,
    mediaUrl: trimmedMediaUrl,
    formCues: formCues.trim(),
    category,
  };
}

function isValidPlanExercise(exercise, roles) {
  return Boolean(
    exercise
    && isNonEmptyString(exercise.id, 160)
    && exercise.source === 'ExerciseAPI'
    && isNonEmptyString(exercise.name)
    && isNonEmptyString(exercise.category, 60)
    && isNonEmptyString(exercise.level, 40)
    && isNonEmptyString(exercise.equipment, 100)
    && Array.isArray(exercise.primaryMuscles)
    && exercise.primaryMuscles.length > 0
    && exercise.primaryMuscles.every((muscle) => isNonEmptyString(muscle, 100))
    && Array.isArray(exercise.instructions)
    && exercise.instructions.length > 0
    && exercise.instructions.length <= 20
    && exercise.instructions.every((instruction) => isNonEmptyString(instruction, 1000))
    && Number.isInteger(exercise.sets)
    && exercise.sets >= 1
    && exercise.sets <= 10
    && isNonEmptyString(exercise.reps, 40)
    && Number.isInteger(exercise.restSeconds)
    && exercise.restSeconds >= 0
    && exercise.restSeconds <= 600
    && roles.includes(exercise.role)
    && exercise.prescriptionSource === 'Application recommendation'
    && typeof exercise.completed === 'boolean',
  );
}

function isValidGeneratedPlan(plan) {
  const validDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const goals = FITNESS_GOALS;
  const experienceLevels = EXPERIENCE_LEVELS;
  const trainingDays = Number(plan?.profile?.days?.match(/\d/)?.[0]);
  return Boolean(
    plan
    && typeof plan.generatedAt === 'string'
    && !Number.isNaN(Date.parse(plan.generatedAt))
    && goals.includes(plan.profile?.goal)
    && [2, 3, 4, 5, 6].includes(trainingDays)
    && plan.profile.days === `${trainingDays} days per week`
    && experienceLevels.includes(plan.profile?.experience)
    && (plan.profile.split === undefined || TRAINING_SPLITS.includes(plan.profile.split))
    && Array.isArray(plan.sessions)
    && plan.sessions.length === trainingDays
    && plan.sessions.every((session) => (
      isNonEmptyString(session.id, 80)
      && validDays.includes(session.day)
      && isNonEmptyString(session.name, 120)
      && isNonEmptyString(session.focus, 80)
      && Array.isArray(session.warmup)
      && session.warmup.length > 0
      && session.warmup.every((exercise) => isValidPlanExercise(exercise, ['warm-up']))
      && Array.isArray(session.exercises)
      && session.exercises.length >= 1
      && session.exercises.length <= 10
      && session.exercises.every((exercise) => isValidPlanExercise(exercise, ['workout']))
      && Array.isArray(session.cooldown)
      && session.cooldown.length > 0
      && session.cooldown.every((exercise) => isValidPlanExercise(exercise, ['cool-down']))
    ))
    && Array.isArray(plan.recoveryDays)
    && plan.recoveryDays.every((day) => validDays.includes(day)),
  );
}

const allowedExerciseApiParams = new Set([
  'q', 'category', 'muscle', 'equipment', 'level', 'force', 'mechanic', 'hasVideo', 'random', 'limit', 'offset',
]);

async function proxyExerciseApi(request, response, resourcePath) {
  const apiKey = process.env.EXERCISEAPI_KEY;
  if (!apiKey) {
    return exerciseApiError(
      response,
      503,
      'API_NOT_CONFIGURED',
      'ExerciseAPI.dev is not configured yet.',
      'Create an API key in the ExerciseAPI.dev dashboard, add EXERCISEAPI_KEY to .env, then restart the app.',
      { setup_url: 'https://exerciseapi.dev/dashboard' },
    );
  }

  const upstreamUrl = new URL(`${exerciseApiBaseUrl}${resourcePath}`);
  const params = Object.entries(request.query)
    .filter(([key, value]) => allowedExerciseApiParams.has(key) && typeof value === 'string' && value.length <= 200)
    .sort(([first], [second]) => first.localeCompare(second));
  for (const [key, value] of params) upstreamUrl.searchParams.set(key, value);

  // Shared server-side cache: one user's search helps everyone and saves the daily quota.
  // Random result sets are never cached. Detail and reference data change rarely.
  const cacheable = !params.some(([key, value]) => key === 'random' && value === 'true');
  const cacheKey = `${resourcePath}?${new URLSearchParams(params).toString()}`;
  const ttl = resourcePath === '/exercises' ? DAY_MS : 7 * DAY_MS;
  const cached = cacheable
    ? database.prepare('SELECT body, fetched_at FROM exercise_api_cache WHERE cache_key = ?').get(cacheKey)
    : null;
  const sendCached = (state) => {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('X-Cache', state);
    countApiUsage(state);
    return response.status(200).send(cached.body);
  };
  if (cached && Date.now() - cached.fetched_at < ttl) return sendCached('HIT');

  try {
    const upstreamResponse = await fetch(upstreamUrl, {
      headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    const body = await upstreamResponse.text();
    // When the API is rate-limited or failing, older cached data is better than an error.
    if (cached && (upstreamResponse.status === 429 || upstreamResponse.status >= 500)) return sendCached('STALE');
    if (cacheable && upstreamResponse.ok && (upstreamResponse.headers.get('content-type') || '').includes('json')) {
      database.prepare(`
        INSERT INTO exercise_api_cache (cache_key, body, fetched_at) VALUES (?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at
      `).run(cacheKey, body, Date.now());
    }
    response.status(upstreamResponse.status);
    for (const header of ['content-type', 'retry-after', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset']) {
      const value = upstreamResponse.headers.get(header);
      if (value) response.setHeader(header, value);
    }
    response.setHeader('X-Cache', 'MISS');
    countApiUsage('MISS');
    return response.send(body);
  } catch (error) {
    if (cached) return sendCached('STALE');
    console.error('ExerciseAPI.dev request failed:', error);
    countApiUsage('ERROR');
    return exerciseApiError(
      response,
      502,
      'EXTERNAL_API_UNAVAILABLE',
      'ExerciseAPI.dev could not be reached.',
      'Check your internet connection and try again in a moment.',
    );
  }
}

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', database: 'connected', mongodb: mongoStatus().connected ? 'connected' : 'not connected' });
});

/** Public app settings the sign-in screen and app need before or after sign-in. */
app.get('/api/settings', (_request, response) => {
  const { signupsEnabled, feedbackEnabled } = getSettings();
  response.json({ signupsEnabled, feedbackEnabled });
});

app.get('/api/admin/overview', requireAdmin, async (_request, response) => {
  response.json(getAdminOverview(await adminClientPeople()));
});

app.use('/api/admin', adminRouter({ requireAdmin, setPassword, hashPassword, isAdminEmail }));

async function startSession(response, userId) {
  const token = randomBytes(32).toString('base64url');
  await createSession(hashToken(token), userId, Date.now() + sessionDurationSeconds * 1000);
  response.setHeader('Set-Cookie', sessionCookie(token, process.env.NODE_ENV === 'production'));
}

app.post('/api/auth/register', async (request, response) => {
  const { name, email, password } = request.body ?? {};
  if (!getSettings().signupsEnabled) {
    return response.status(403).json({ error: 'New sign-ups are closed right now. Please try again later.' });
  }
  if (isRateLimited(attemptKey(request, email))) {
    return response.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
  }
  const normalizedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (normalizedName.length < 2 || normalizedName.length > 100) {
    return response.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
  }
  if (normalizedEmail.length > 254 || !emailPattern.test(normalizedEmail)) {
    return response.status(400).json({ error: 'Enter a valid email address.' });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return response.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
  }

  const salt = randomBytes(16).toString('hex');
  try {
    const user = await createUser({ name: normalizedName, email: normalizedEmail, passwordSalt: salt, passwordHash: hashPassword(password, salt) });
    claimLegacyData(user.id);
    await startSession(response, user.id);
    trackEvent('signup', user.id);
    return response.status(201).json({ user: publicUser(user) });
  } catch (error) {
    if (error instanceof DuplicateEmailError) {
      recordFailedAttempt(attemptKey(request, email));
      return response.status(409).json({ error: 'An account with that email already exists.' });
    }
    throw error;
  }
});

app.post('/api/auth/login', async (request, response) => {
  const { email, password } = request.body ?? {};
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail || typeof password !== 'string' || password.length > 128) {
    return response.status(401).json({ error: 'Email or password is incorrect.' });
  }
  const key = attemptKey(request, normalizedEmail);
  if (isRateLimited(key)) {
    return response.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
  }
  const user = await findUserByEmail(normalizedEmail);
  if (!passwordMatches(user, password)) {
    recordFailedAttempt(key);
    return response.status(401).json({ error: 'Email or password is incorrect.' });
  }
  if (user.disabled_at) {
    return response.status(403).json({ error: 'This account has been disabled. Contact the site administrator.' });
  }
  failedAttempts.delete(key);
  trackEvent('login', user.id);
  // Upgrade passwords stored in the earlier build's format to the current format.
  if (!user.password_salt) await setPassword(user.id, password);
  await startSession(response, user.id);
  return response.json({ user: publicUser(user) });
});

app.get('/api/auth/me', async (request, response) => {
  const user = await findSessionUser(request);
  if (!user && readSessionToken(request)) {
    response.setHeader('Set-Cookie', clearSessionCookie(process.env.NODE_ENV === 'production'));
  }
  return response.json({ user: user ? publicUser(user) : null });
});

app.post('/api/auth/logout', async (request, response) => {
  const token = readSessionToken(request);
  if (token) await deleteSession(hashToken(token));
  response.setHeader('Set-Cookie', clearSessionCookie(process.env.NODE_ENV === 'production'));
  return response.status(204).end();
});

app.patch('/api/auth/profile', requireAuth, async (request, response) => {
  const body = request.body ?? {};
  const columns = {
    name: ['name', (value) => value.trim()],
    email: ['email', (value) => value.trim().toLowerCase()],
    age: ['age', (value) => value],
    gender: ['gender', (value) => value],
    avatarDataUrl: ['avatar_data_url', (value) => value],
    phone: ['phone', (value) => value?.trim() || null],
    addressLine1: ['address_line1', (value) => value?.trim() || null],
    addressLine2: ['address_line2', (value) => value?.trim() || null],
    city: ['city', (value) => value?.trim() || null],
    region: ['region', (value) => value?.trim() || null],
    postalCode: ['postal_code', (value) => value?.trim() || null],
    country: ['country', (value) => value?.trim() || null],
    units: ['units', (value) => value],
    theme: ['theme', (value) => value],
    weeklyMinutesGoal: ['weekly_minutes_goal', (value) => value],
    heightCm: ['height_cm', (value) => value],
    targetWeightKg: ['target_weight_kg', (value) => (value === null ? null : Math.round(value * 10) / 10)],
    workoutTime: ['workout_time', (value) => value],
    reminderMinutes: ['reminder_minutes', (value) => value],
  };
  const keys = Object.keys(body);
  if (!keys.length || keys.some((key) => !columns[key])) {
    return response.status(400).json({ error: 'Provide valid profile fields to update.' });
  }
  if ('name' in body && (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 100)) {
    return response.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
  }
  if ('email' in body && (typeof body.email !== 'string' || body.email.trim().length > 254 || !emailPattern.test(body.email.trim()))) {
    return response.status(400).json({ error: 'Enter a valid email address.' });
  }
  if ('age' in body && body.age !== null && (!Number.isInteger(body.age) || body.age < 13 || body.age > 120)) {
    return response.status(400).json({ error: 'Age must be between 13 and 120, or left blank.' });
  }
  if ('workoutTime' in body && body.workoutTime !== null && !isValidClockTime(body.workoutTime)) {
    return response.status(400).json({ error: 'Workout time must look like 18:30.' });
  }
  if ('reminderMinutes' in body && (!Number.isInteger(body.reminderMinutes) || body.reminderMinutes < 0 || body.reminderMinutes > 240)) {
    return response.status(400).json({ error: 'Reminder must be between 0 and 240 minutes before.' });
  }
  if ('units' in body && !['kg', 'lb'].includes(body.units)) {
    return response.status(400).json({ error: 'Units must be kg or lb.' });
  }
  if ('theme' in body && !['system', 'light', 'dark'].includes(body.theme)) {
    return response.status(400).json({ error: 'Theme must be system, light, or dark.' });
  }
  if ('weeklyMinutesGoal' in body && (!Number.isInteger(body.weeklyMinutesGoal) || body.weeklyMinutesGoal < 10 || body.weeklyMinutesGoal > 2000)) {
    return response.status(400).json({ error: 'Weekly active-minutes goal must be a whole number from 10 to 2000.' });
  }
  if ('heightCm' in body && body.heightCm !== null && !isNumberInRange(body.heightCm, 50, 260)) {
    return response.status(400).json({ error: 'Height must be between 50 and 260 cm.' });
  }
  if ('targetWeightKg' in body && body.targetWeightKg !== null && !isNumberInRange(body.targetWeightKg, 20, 400)) {
    return response.status(400).json({ error: 'Target weight must be between 20 and 400 kg.' });
  }
  if ('gender' in body && body.gender !== null && !genderOptions.has(body.gender)) {
    return response.status(400).json({ error: 'Choose a valid gender option.' });
  }
  const textFields = [
    ['phone', 'Phone number', 30],
    ['addressLine1', 'Street address', 160],
    ['addressLine2', 'Address line 2', 160],
    ['city', 'City', 100],
    ['region', 'State or province', 100],
    ['postalCode', 'Postal code', 24],
    ['country', 'Country', 100],
  ];
  for (const [field, label, maxLength] of textFields) {
    if (field in body && body[field] !== null && (
      typeof body[field] !== 'string' || body[field].trim().length > maxLength
    )) {
      return response.status(400).json({ error: `${label} must be no more than ${maxLength} characters.` });
    }
  }
  if ('phone' in body && body.phone !== null && body.phone.trim()
    && !/^[+()\d.\-\s]{7,30}$/.test(body.phone.trim())) {
    return response.status(400).json({ error: 'Enter a valid phone number.' });
  }
  if ('avatarDataUrl' in body && body.avatarDataUrl !== null) {
    const avatar = typeof body.avatarDataUrl === 'string'
      ? /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(body.avatarDataUrl)
      : null;
    if (!avatar || Buffer.from(avatar[1], 'base64').length > 512 * 1024) {
      return response.status(400).json({ error: 'Avatar must be a PNG, JPEG, or WebP image under 512 KB.' });
    }
  }

  try {
    const user = await updateUser(request.user.id, Object.fromEntries(keys.map((key) => [columns[key][0], columns[key][1](body[key])])));
    return response.json({ user: publicUser(user) });
  } catch (error) {
    if (error instanceof DuplicateEmailError) return response.status(409).json({ error: error.message });
    throw error;
  }
});

app.patch('/api/auth/password', requireAuth, async (request, response) => {
  const { currentPassword, newPassword } = request.body ?? {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string'
    || currentPassword.length > 128 || newPassword.length < 8 || newPassword.length > 128) {
    return response.status(400).json({ error: 'Enter your current password and a new password of 8 to 128 characters.' });
  }
  if (!passwordMatches(request.user, currentPassword)) {
    return response.status(401).json({ error: 'Current password is incorrect.' });
  }
  await setPassword(request.user.id, newPassword);
  await deleteUserSessions(request.user.id);
  await startSession(response, request.user.id);
  return response.json({ message: 'Your password has been changed.' });
});

app.use('/api', requireAuth);

// ---------------------------------------------------------------------------
// Account deletion and body weight
// ---------------------------------------------------------------------------
app.delete('/api/auth/account', async (request, response) => {
  const { password } = request.body ?? {};
  if (typeof password !== 'string' || !passwordMatches(request.user, password)) {
    return response.status(401).json({ error: 'Password is incorrect.' });
  }
  await deleteUser(request.user.id);
  response.setHeader('Set-Cookie', clearSessionCookie(process.env.NODE_ENV === 'production'));
  return response.status(204).end();
});

// ---------------------------------------------------------------------------
// Announcements and feedback (stored in MongoDB)
// ---------------------------------------------------------------------------
app.get('/api/announcements', async (_request, response) => {
  const mongo = mongoDb();
  if (!mongo) return response.json([]);
  const now = new Date();
  const items = await mongo.collection('announcements')
    .find({ startsAt: { $lte: now }, $or: [{ endsAt: null }, { endsAt: { $gt: now } }] })
    .sort({ startsAt: -1 }).limit(5).toArray();
  return response.json(items.map(({ _id, title, message, level, startsAt }) => ({ id: String(_id), title, message, level, startsAt })));
});

const FEEDBACK_CATEGORIES = ['bug', 'idea', 'other'];

app.get('/api/feedback', requireMongo, async (request, response) => {
  const items = await mongoDb().collection('feedback').find({ userId: request.user.id }).sort({ createdAt: -1 }).limit(50).toArray();
  response.json(items.map(({ _id, category, message, status, reply, repliedAt, createdAt }) => ({
    id: String(_id), category, message, status, reply, repliedAt, createdAt,
  })));
});

app.post('/api/feedback', requireMongo, async (request, response) => {
  if (!getSettings().feedbackEnabled) return response.status(403).json({ error: 'Feedback is turned off right now.' });
  const { category, message } = request.body ?? {};
  if (!FEEDBACK_CATEGORIES.includes(category)) return badRequest(response, `Category must be one of: ${FEEDBACK_CATEGORIES.join(', ')}.`);
  if (typeof message !== 'string' || message.trim().length < 5 || message.trim().length > 2000) {
    return badRequest(response, 'Message must be 5 to 2000 characters.');
  }
  const document = {
    userId: request.user.id,
    userName: request.user.name,
    userEmail: request.user.email,
    category,
    message: message.trim(),
    status: 'open',
    reply: null,
    repliedAt: null,
    createdAt: new Date(),
  };
  const { insertedId } = await mongoDb().collection('feedback').insertOne(document);
  trackEvent('feedback_sent', request.user.id, { category });
  return response.status(201).json({ id: String(insertedId), category, message: document.message, status: 'open', reply: null, repliedAt: null, createdAt: document.createdAt });
});

app.get('/api/body-weights', (request, response) => {
  response.json(database.prepare(`
    SELECT date, weight_kg AS weightKg FROM body_weights WHERE user_id = ? ORDER BY date
  `).all(request.user.id));
});

app.put('/api/body-weights/:date', (request, response) => {
  const { date } = request.params;
  const { weightKg } = request.body ?? {};
  if (!isValidDateKey(date)) return badRequest(response, 'Date must use the YYYY-MM-DD format.');
  if (!isNumberInRange(weightKg, 20, 400)) return badRequest(response, 'Body weight must be between 20 and 400 kg.');
  const rounded = Math.round(weightKg * 100) / 100;
  database.prepare(`
    INSERT INTO body_weights (user_id, date, weight_kg) VALUES (?, ?, ?)
    ON CONFLICT(user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg
  `).run(request.user.id, date, rounded);
  return response.json({ date, weightKg: rounded });
});

app.delete('/api/body-weights/:date', (request, response) => {
  const result = database.prepare('DELETE FROM body_weights WHERE user_id = ? AND date = ?').run(request.user.id, request.params.date);
  if (!result.changes) return notFound(response, 'No body weight entry for that date.');
  return response.status(204).end();
});

const MEASUREMENT_FIELDS = {
  waistCm: ['waist_cm', 'Waist', 30, 250],
  chestCm: ['chest_cm', 'Chest', 40, 250],
  hipsCm: ['hips_cm', 'Hips', 40, 250],
  armCm: ['arm_cm', 'Arm', 10, 100],
  thighCm: ['thigh_cm', 'Thigh', 20, 150],
  neckCm: ['neck_cm', 'Neck', 15, 80],
  bodyFatPct: ['body_fat_pct', 'Body fat', 2, 75],
};
const measurementColumns = Object.entries(MEASUREMENT_FIELDS).map(([key, [column]]) => `${column} AS ${key}`).join(', ');

app.get('/api/body-measurements', (request, response) => {
  response.json(database.prepare(`
    SELECT date, ${measurementColumns} FROM body_measurements WHERE user_id = ? ORDER BY date
  `).all(request.user.id));
});

app.put('/api/body-measurements/:date', (request, response) => {
  const { date } = request.params;
  if (!isValidDateKey(date)) return badRequest(response, 'Date must use the YYYY-MM-DD format.');
  const body = request.body ?? {};
  const values = {};
  for (const [key, [, label, min, max]] of Object.entries(MEASUREMENT_FIELDS)) {
    const value = body[key] ?? null;
    if (value !== null && !isNumberInRange(value, min, max)) {
      return badRequest(response, `${label} must be between ${min} and ${max}${key === 'bodyFatPct' ? '%' : ' cm'}.`);
    }
    values[key] = value === null ? null : Math.round(value * 10) / 10;
  }
  if (Object.values(values).every((value) => value === null)) return badRequest(response, 'Enter at least one measurement.');
  const columns = Object.values(MEASUREMENT_FIELDS).map(([column]) => column);
  database.prepare(`
    INSERT INTO body_measurements (user_id, date, ${columns.join(', ')}) VALUES (?, ?, ${columns.map(() => '?').join(', ')})
    ON CONFLICT(user_id, date) DO UPDATE SET ${columns.map((column) => `${column} = excluded.${column}`).join(', ')}
  `).run(request.user.id, date, ...Object.values(values));
  return response.json({ date, ...values });
});

app.delete('/api/body-measurements/:date', (request, response) => {
  const result = database.prepare('DELETE FROM body_measurements WHERE user_id = ? AND date = ?').run(request.user.id, request.params.date);
  if (!result.changes) return notFound(response, 'No measurements for that date.');
  return response.status(204).end();
});

// ---------------------------------------------------------------------------
// Fitness goal and generated plan
// ---------------------------------------------------------------------------
function getNotificationPreferences(userId, requestedTimeZone) {
  const serverTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const timeZone = isValidTimeZone(requestedTimeZone) ? requestedTimeZone : serverTimeZone;
  database.prepare(`
    INSERT INTO notification_preferences (user_id, time_zone)
    VALUES (?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      time_zone = excluded.time_zone,
      updated_at = CURRENT_TIMESTAMP
  `).run(userId, timeZone);
  const preferences = database.prepare(`
    SELECT missed_workout_time, streak_reminder_time, hydration_enabled,
      hydration_interval_hours, time_zone
    FROM notification_preferences
    WHERE user_id = ?
  `).get(userId);
  return {
    missedWorkoutTime: preferences.missed_workout_time,
    streakReminderTime: preferences.streak_reminder_time,
    hydrationEnabled: Boolean(preferences.hydration_enabled),
    hydrationIntervalHours: preferences.hydration_interval_hours,
    timeZone: preferences.time_zone,
  };
}

app.get('/api/search', (request, response) => {
  const searchTerm = typeof request.query.q === 'string' ? request.query.q.trim().slice(0, 100) : '';
  return response.json(searchFitnessData(request.user.id, searchTerm));
});

app.get('/api/notifications', (request, response) => {
  const preferences = getNotificationPreferences(request.user.id, request.query.timeZone);
  const notifications = database.prepare(`
    SELECT id, type, title, message, read_at AS readAt, created_at AS createdAt
    FROM notifications
    WHERE user_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT 50
  `).all(request.user.id);
  const unreadCount = database.prepare(`
    SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL
  `).get(request.user.id).count;
  return response.json({ notifications, unreadCount, preferences });
});

app.put('/api/notifications/preferences', (request, response) => {
  const {
    missedWorkoutTime,
    streakReminderTime,
    hydrationEnabled,
    hydrationIntervalHours,
    timeZone,
  } = request.body ?? {};
  const validTime = (time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  if (!validTime(missedWorkoutTime)
    || !validTime(streakReminderTime)
    || typeof hydrationEnabled !== 'boolean'
    || ![1, 2, 3, 4, 6].includes(hydrationIntervalHours)
    || !isValidTimeZone(timeZone)) {
    return response.status(400).json({ error: 'Provide valid reminder times, a hydration interval, and a time zone.' });
  }
  database.prepare(`
    INSERT INTO notification_preferences (
      user_id, missed_workout_time, streak_reminder_time,
      hydration_enabled, hydration_interval_hours, time_zone, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET
      missed_workout_time = excluded.missed_workout_time,
      streak_reminder_time = excluded.streak_reminder_time,
      hydration_enabled = excluded.hydration_enabled,
      hydration_interval_hours = excluded.hydration_interval_hours,
      time_zone = excluded.time_zone,
      updated_at = CURRENT_TIMESTAMP
  `).run(
    request.user.id,
    missedWorkoutTime,
    streakReminderTime,
    Number(hydrationEnabled),
    hydrationIntervalHours,
    timeZone,
  );
  return response.json(getNotificationPreferences(request.user.id, timeZone));
});

app.post('/api/notifications/read-all', (request, response) => {
  database.prepare(`
    UPDATE notifications SET read_at = CURRENT_TIMESTAMP
    WHERE user_id = ? AND read_at IS NULL
  `).run(request.user.id);
  return response.status(204).end();
});

app.patch('/api/notifications/:id/read', (request, response) => {
  const id = Number(request.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return response.status(400).json({ error: 'Notification id must be a positive integer.' });
  }
  const result = database.prepare(`
    UPDATE notifications SET read_at = CURRENT_TIMESTAMP
    WHERE id = ? AND user_id = ? AND read_at IS NULL
  `).run(id, request.user.id);
  if (!result.changes && !database.prepare(
    'SELECT id FROM notifications WHERE id = ? AND user_id = ?',
  ).get(id, request.user.id)) {
    return notFound(response, 'Notification not found.');
  }
  return response.status(204).end();
});

app.get('/api/admin/exercises', requireAdmin, (_request, response) => {
  response.json(listAdminExercises());
});

app.post('/api/admin/exercises', requireAdmin, (request, response) => {
  const exercise = normalizeAdminExercise(request.body);
  if (!exercise) {
    return response.status(400).json({
      error: 'Provide a valid exercise name, target muscle group, equipment, difficulty, media URL, and form cues.',
    });
  }
  const slug = exercise.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  const exerciseId = `admin-${slug || 'exercise'}-${randomBytes(4).toString('hex')}`;
  try {
    database.prepare(`
      INSERT INTO exercises (
        id, name, category, level, sets, reps, instruction, equipment,
        target_muscle_group, media_url, owner_id
      )
      VALUES (?, ?, ?, ?, 3, '10 reps', ?, ?, ?, ?, NULL)
    `).run(
      exerciseId,
      exercise.name,
      exercise.category,
      exercise.difficulty,
      exercise.formCues,
      exercise.equipment,
      exercise.targetMuscleGroup,
      exercise.mediaUrl,
    );
    return response.status(201).json(getAdminExercise(exerciseId));
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return response.status(409).json({ error: 'An exercise with that name already exists.' });
    }
    throw error;
  }
});

app.put('/api/admin/exercises/:exerciseId', requireAdmin, (request, response) => {
  const exercise = normalizeAdminExercise(request.body);
  if (!exercise) {
    return response.status(400).json({
      error: 'Provide a valid exercise name, target muscle group, equipment, difficulty, media URL, and form cues.',
    });
  }
  try {
    const result = database.prepare(`
      UPDATE exercises
      SET name = ?, category = ?, level = ?, instruction = ?, equipment = ?,
        target_muscle_group = ?, media_url = ?
      WHERE id = ? AND owner_id IS NULL
    `).run(
      exercise.name,
      exercise.category,
      exercise.difficulty,
      exercise.formCues,
      exercise.equipment,
      exercise.targetMuscleGroup,
      exercise.mediaUrl,
      request.params.exerciseId,
    );
    if (!result.changes) return notFound(response, 'Exercise not found.');
    return response.json(getAdminExercise(request.params.exerciseId));
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return response.status(409).json({ error: 'An exercise with that name already exists.' });
    }
    throw error;
  }
});

app.delete('/api/admin/exercises/:exerciseId', requireAdmin, (request, response) => {
  const result = database.prepare('DELETE FROM exercises WHERE id = ? AND owner_id IS NULL')
    .run(request.params.exerciseId);
  if (!result.changes) return notFound(response, 'Exercise not found.');
  return response.status(204).end();
});

app.get('/api/admin/plans', requireAdmin, (_request, response) => {
  response.json(listAdminWorkoutPlanTemplates());
});

app.get('/api/admin/clients', requireAdmin, async (_request, response) => {
  response.json(listAdminClients(await adminClientPeople()));
});

app.get('/api/admin/clients/:id/progress', requireAdmin, async (request, response) => {
  const userId = Number(request.params.id);
  if (!Number.isInteger(userId) || userId < 1) {
    return response.status(400).json({ error: 'Client id must be a positive integer.' });
  }
  const progress = getAdminClientProgress(userId, await adminClientPeople());
  if (!progress) return notFound(response, 'Client not found.');
  return response.json(progress);
});

app.put('/api/admin/clients/:id/plan', requireAdmin, async (request, response) => {
  const userId = Number(request.params.id);
  const { templateId } = request.body ?? {};
  if (!Number.isInteger(userId) || userId < 1 || !isNonEmptyString(templateId, 100)) {
    return response.status(400).json({ error: 'Provide a valid client id and workout plan template.' });
  }
  const client = await findUserById(userId);
  if (!client || isAdminUser(client)) return notFound(response, 'Client not found.');

  const result = assignAdminWorkoutPlan(userId, templateId.trim(), request.user.id);
  if (result.error === 'Workout plan template not found.') {
    return notFound(response, result.error);
  }
  if (result.error) return notFound(response, result.error);
  const updatedClient = listAdminClients(await adminClientPeople()).find((item) => item.id === userId);
  return response.json(updatedClient);
});

app.get('/api/fitness-goal', (request, response) => {
  const profile = database.prepare(`
    SELECT goal, days, experience, split FROM user_fitness_profiles WHERE user_id = ?
  `).get(request.user.id);
  response.json(profile ?? null);
});

app.put('/api/fitness-goal', (request, response) => {
  const { goal, days, experience, split = 'auto' } = request.body ?? {};
  const validTrainingDays = [2, 3, 4, 5, 6].map((count) => `${count} days per week`);
  if (!FITNESS_GOALS.includes(goal) || !validTrainingDays.includes(days) || !EXPERIENCE_LEVELS.includes(experience)
    || !TRAINING_SPLITS.includes(split)) {
    return badRequest(response, 'Provide a valid fitness goal, training frequency, experience level, and training split.');
  }
  database.prepare(`
    INSERT INTO user_fitness_profiles (user_id, goal, days, experience, split, updated_at)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET
      goal = excluded.goal, days = excluded.days, experience = excluded.experience,
      split = excluded.split, updated_at = CURRENT_TIMESTAMP
  `).run(request.user.id, goal, days, experience, split);
  return response.json({ goal, days, experience, split });
});

app.get('/api/workout-plan', (request, response) => {
  const savedPlan = database.prepare('SELECT plan_json FROM user_generated_workout_plans WHERE user_id = ?')
    .get(request.user.id);
  return response.json(savedPlan ? JSON.parse(savedPlan.plan_json) : null);
});

app.put('/api/workout-plan', (request, response) => {
  const plan = request.body;
  if (!isValidGeneratedPlan(plan)) {
    return badRequest(response, 'Provide a complete generated plan with valid ExerciseAPI exercises, prescriptions, sessions, and recovery days.');
  }
  database.prepare(`
    INSERT INTO user_generated_workout_plans (user_id, plan_json, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET plan_json = excluded.plan_json, updated_at = CURRENT_TIMESTAMP
  `).run(request.user.id, JSON.stringify(plan));
  return response.json(plan);
});

// ---------------------------------------------------------------------------
// ExerciseAPI.dev proxy (signed-in users only; key never leaves the server)
// ---------------------------------------------------------------------------
app.get('/api/exercise-api/status', (_request, response) => {
  response.json({ configured: Boolean(process.env.EXERCISEAPI_KEY) });
});
app.get('/api/exercise-api/exercises', (request, response) => proxyExerciseApi(request, response, '/exercises'));
app.get('/api/exercise-api/exercises/:exerciseId', (request, response) => (
  proxyExerciseApi(request, response, `/exercises/${encodeURIComponent(request.params.exerciseId)}`)
));
app.get('/api/exercise-api/categories', (request, response) => proxyExerciseApi(request, response, '/categories'));
app.get('/api/exercise-api/muscles', (request, response) => proxyExerciseApi(request, response, '/muscles'));
app.get('/api/exercise-api/equipment', (request, response) => proxyExerciseApi(request, response, '/equipment'));

// ---------------------------------------------------------------------------
// Local catalog: shared exercises plus each user's private custom exercises
// ---------------------------------------------------------------------------
function readQueryString(value, maxLength = 100) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

app.get('/api/exercises', (request, response) => {
  response.json(listExercises(request.user.id, {
    search: readQueryString(request.query.search),
    category: readQueryString(request.query.category),
    level: readQueryString(request.query.level),
    equipment: readQueryString(request.query.equipment),
  }));
});

app.get('/api/exercises/:exerciseId', (request, response) => {
  const exercise = getExercise(request.user.id, request.params.exerciseId);
  if (!exercise) return notFound(response, 'Exercise not found.');
  return response.json(exercise);
});

function validateCustomExercise(body) {
  const { name, category, level, sets, reps, instruction, equipment = 'No equipment', muscle = null } = body ?? {};
  if (!isNonEmptyString(name, 80)) return 'Exercise name must be 1 to 80 characters.';
  if (!isNonEmptyString(category, 40)) return 'Choose a category.';
  if (!isNonEmptyString(level, 40)) return 'Choose a difficulty level.';
  if (!Number.isInteger(sets) || sets < 1 || sets > 20) return 'Sets must be a whole number from 1 to 20.';
  if (!isNonEmptyString(reps, 40)) return 'Enter a rep or time target, e.g. "10 reps" or "30 sec".';
  if (!isNonEmptyString(instruction, 1000)) return 'Add a short instruction (up to 1000 characters).';
  if (!isNonEmptyString(equipment, 60)) return 'Equipment must be 1 to 60 characters.';
  if (muscle !== null && !isNonEmptyString(muscle, 60)) return 'Target muscle must be up to 60 characters.';
  return null;
}

app.post('/api/exercises', (request, response) => {
  const validationError = validateCustomExercise(request.body);
  if (validationError) return badRequest(response, validationError);
  const { id, name, category, level, sets, reps, instruction, equipment = 'No equipment', muscle = null } = request.body;
  if (id !== undefined && !isNonEmptyString(id, 80)) return badRequest(response, 'Exercise id must be 1 to 80 characters.');
  const exerciseId = id?.trim() || `custom-${randomBytes(8).toString('hex')}`;
  try {
    database.prepare(`
      INSERT INTO exercises (id, name, category, level, sets, reps, instruction, equipment, muscle, owner_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(exerciseId, name.trim(), category.trim(), level.trim(), sets, reps.trim(), instruction.trim(),
      equipment.trim(), muscle?.trim() || null, request.user.id);
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
      return response.status(409).json({ error: 'An exercise with that name already exists in the catalog. Try a different name.' });
    }
    throw error;
  }
  return response.status(201).json(getExercise(request.user.id, exerciseId));
});

app.put('/api/exercises/:exerciseId', (request, response) => {
  const validationError = validateCustomExercise(request.body);
  if (validationError) return badRequest(response, validationError);
  const { name, category, level, sets, reps, instruction, equipment = 'No equipment', muscle = null } = request.body;
  try {
    const result = database.prepare(`
      UPDATE exercises SET name = ?, category = ?, level = ?, sets = ?, reps = ?, instruction = ?, equipment = ?, muscle = ?
      WHERE id = ? AND owner_id = ?
    `).run(name.trim(), category.trim(), level.trim(), sets, reps.trim(), instruction.trim(), equipment.trim(),
      muscle?.trim() || null, request.params.exerciseId, request.user.id);
    if (!result.changes) return notFound(response, 'Exercise not found.');
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return response.status(409).json({ error: 'An exercise with that name already exists in the catalog. Try a different name.' });
    }
    throw error;
  }
  return response.json(getExercise(request.user.id, request.params.exerciseId));
});

app.delete('/api/exercises/:exerciseId', (request, response) => {
  const result = database.prepare('DELETE FROM exercises WHERE id = ? AND owner_id = ?')
    .run(request.params.exerciseId, request.user.id);
  if (!result.changes) return notFound(response, 'Exercise not found.');
  return response.status(204).end();
});

function visibleExerciseId(request, response) {
  const exercise = database.prepare('SELECT id FROM exercises WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)')
    .get(request.params.exerciseId, request.user.id);
  if (!exercise) notFound(response, 'Exercise not found.');
  return exercise?.id;
}

app.get('/api/favorites', (request, response) => {
  response.json(listExercises(request.user.id).filter((exercise) => exercise.isFavorite));
});

app.put('/api/favorites/:exerciseId', (request, response) => {
  const id = visibleExerciseId(request, response);
  if (!id) return undefined;
  database.prepare('INSERT OR IGNORE INTO user_favorite_exercises (user_id, exercise_id) VALUES (?, ?)').run(request.user.id, id);
  return response.status(204).end();
});

app.delete('/api/favorites/:exerciseId', (request, response) => {
  database.prepare('DELETE FROM user_favorite_exercises WHERE user_id = ? AND exercise_id = ?').run(request.user.id, request.params.exerciseId);
  return response.status(204).end();
});

app.get('/api/plan/exercises', (request, response) => {
  response.json(listExercises(request.user.id).filter((exercise) => exercise.isAdded));
});

app.put('/api/plan/exercises/:exerciseId', (request, response) => {
  const id = visibleExerciseId(request, response);
  if (!id) return undefined;
  database.prepare('INSERT OR IGNORE INTO user_plan_exercises (user_id, exercise_id) VALUES (?, ?)').run(request.user.id, id);
  return response.status(204).end();
});

app.delete('/api/plan/exercises/:exerciseId', (request, response) => {
  database.prepare('DELETE FROM user_plan_exercises WHERE user_id = ? AND exercise_id = ?').run(request.user.id, request.params.exerciseId);
  return response.status(204).end();
});

/**
 * Saves an ExerciseAPI.dev exercise into the shared local catalog (catalog metadata only)
 * and links it to the current user's saved list and/or favorites.
 */
function importExternalExercise(request, response, { addToPlan = true, favorite = false } = {}) {
  const { externalId, name, category, level, equipment = 'No equipment', instruction, muscle = null } = request.body ?? {};
  if (!isNonEmptyString(externalId, 160) || !isNonEmptyString(name) || !isNonEmptyString(category, 60)
    || !isNonEmptyString(level, 40) || !isNonEmptyString(equipment, 100) || !isNonEmptyString(instruction, 500)
    || (muscle !== null && !isNonEmptyString(muscle, 100))) {
    return badRequest(response, 'Provide a valid external exercise id, name, category, level, equipment, and instruction.');
  }
  const externalExerciseId = `exerciseapi:${externalId.trim()}`;
  const saved = database.transaction(() => {
    let exercise = database.prepare('SELECT id FROM exercises WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)')
      .get(externalExerciseId, request.user.id);
    if (!exercise) {
      exercise = database.prepare('SELECT id FROM exercises WHERE name = ? AND (owner_id IS NULL OR owner_id = ?)')
        .get(name.trim(), request.user.id);
    }
    if (!exercise) {
      const nameTaken = database.prepare('SELECT 1 FROM exercises WHERE name = ?').get(name.trim());
      database.prepare(`
        INSERT INTO exercises (id, name, category, level, sets, reps, instruction, equipment, muscle)
        VALUES (?, ?, ?, ?, 3, '10 reps', ?, ?, ?)
      `).run(externalExerciseId, nameTaken ? `${name.trim()} (ExerciseAPI)` : name.trim(), category.trim(),
        level.trim(), instruction.trim(), equipment.trim(), muscle?.trim() || null);
      exercise = { id: externalExerciseId };
    }
    let added = false;
    if (addToPlan) {
      added = database.prepare('INSERT OR IGNORE INTO user_plan_exercises (user_id, exercise_id) VALUES (?, ?)')
        .run(request.user.id, exercise.id).changes > 0;
    }
    if (favorite) {
      added = database.prepare('INSERT OR IGNORE INTO user_favorite_exercises (user_id, exercise_id) VALUES (?, ?)')
        .run(request.user.id, exercise.id).changes > 0 || added;
    }
    return { exercise: getExercise(request.user.id, exercise.id), added };
  })();
  return response.status(saved.added ? 201 : 200).json(saved.exercise);
}

app.post('/api/plan/external-exercises', (request, response) => importExternalExercise(request, response, { addToPlan: true }));
app.post('/api/favorites/external-exercises', (request, response) => (
  importExternalExercise(request, response, { addToPlan: false, favorite: true })
));

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------
/** Validates and normalizes the exercises/sets of a workout. Returns { error } or { exercises }. */
function normalizeWorkoutExercises(exercises) {
  if (!Array.isArray(exercises) || exercises.length > 100) return { error: 'Provide a list of at most 100 exercises.' };
  const normalized = [];
  for (const exercise of exercises) {
    if (!isNonEmptyString(exercise?.name, 120) || !Array.isArray(exercise.sets) || exercise.sets.length > 50) {
      return { error: 'Each workout exercise needs a name and a sets list (up to 50 sets).' };
    }
    if (!isOptionalString(exercise.exerciseId, 160) || !isOptionalString(exercise.category, 60) || !isOptionalString(exercise.muscles, 300)) {
      return { error: 'Exercise id, category, or muscles are invalid.' };
    }
    if (!isOptionalString(exercise.notes, 500)) return { error: 'Exercise notes must be at most 500 characters.' };
    if (exercise.supersetGroup !== undefined && exercise.supersetGroup !== null
      && !(typeof exercise.supersetGroup === 'string' && /^[A-Za-z0-9-]{1,12}$/.test(exercise.supersetGroup))) {
      return { error: 'Superset group must be a short label.' };
    }
    const sets = [];
    for (const set of exercise.sets) {
      const reps = set?.reps ?? 0;
      const weight = set?.weight ?? null;
      const durationSeconds = set?.durationSeconds ?? null;
      const rpe = set?.rpe ?? null;
      if (!Number.isInteger(reps) || reps < 0 || reps > 1000) return { error: 'Reps must be a whole number from 0 to 1000.' };
      if (rpe !== null && !(isNumberInRange(rpe, 1, 10) && Number.isInteger(rpe * 2))) {
        return { error: 'Effort (RPE) must be between 1 and 10 in half steps.' };
      }
      if (weight !== null && !isNumberInRange(weight, 0, 1000)) return { error: 'Weight must be between 0 and 1000 kg.' };
      if (durationSeconds !== null && (!Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 36000)) {
        return { error: 'Set duration must be between 0 and 36000 seconds.' };
      }
      sets.push({
        completed: Boolean(set?.completed),
        reps,
        weight: weight === null ? null : Math.round(weight * 100) / 100,
        durationSeconds,
        ...(rpe === null ? {} : { rpe }),
      });
    }
    normalized.push({
      name: exercise.name.trim(),
      exerciseId: exercise.exerciseId?.trim() || null,
      category: exercise.category?.trim() || null,
      muscles: exercise.muscles?.trim() || null,
      notes: exercise.notes?.trim() || null,
      supersetGroup: exercise.supersetGroup || null,
      sets,
    });
  }
  return { exercises: normalized };
}

function insertWorkoutExercises(sessionId, exercises) {
  const insert = database.prepare(`
    INSERT INTO session_exercises (session_id, exercise_name, exercise_id, category, muscles, notes, superset_group, sets_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const exercise of exercises) {
    insert.run(sessionId, exercise.name, exercise.exerciseId, exercise.category, exercise.muscles, exercise.notes,
      exercise.supersetGroup, JSON.stringify(exercise.sets));
  }
}

app.get('/api/workouts', (request, response) => {
  response.json(listWorkouts(request.user.id));
});

app.get('/api/workouts/:id', (request, response) => {
  const id = Number(request.params.id);
  if (!Number.isInteger(id) || id < 1) return badRequest(response, 'Workout id must be a positive integer.');
  const [workout] = listWorkouts(request.user.id, id);
  if (!workout) return notFound(response, 'Workout not found.');
  return response.json(workout);
});

app.post('/api/workouts', (request, response) => {
  const {
    name, date, duration, status = 'Completed', difficulty = null, feltPain = false, notes = '', exercises = [],
  } = request.body ?? {};
  if (!isNonEmptyString(name, 120) || !Number.isInteger(duration) || duration < 1 || duration > 1440
    || !['Completed', 'Modified'].includes(status)
    || (difficulty !== null && !DIFFICULTIES.includes(difficulty))
    || typeof feltPain !== 'boolean'
    || !isOptionalString(notes, 2000)
    || (date !== undefined && (typeof date !== 'string' || Number.isNaN(Date.parse(date))))) {
    return badRequest(response, 'Provide a valid workout name, date, duration, status, feedback, and exercises list.');
  }
  const { error, exercises: normalizedExercises } = normalizeWorkoutExercises(exercises);
  if (error) return badRequest(response, error);
  const savedDate = date ? new Date(date).toISOString() : new Date().toISOString();
  const sessionId = database.transaction(() => {
    const result = database.prepare(`
      INSERT INTO workout_sessions (user_id, name, date, duration, status, difficulty, felt_pain, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(request.user.id, name.trim(), savedDate, duration,
      status, difficulty, Number(feltPain), notes?.trim() || null);
    insertWorkoutExercises(result.lastInsertRowid, normalizedExercises);
    createWeeklyGoalNotification(database, request.user.id, savedDate);
    return Number(result.lastInsertRowid);
  })();
  trackEvent('workout_saved', request.user.id, { exercises: normalizedExercises.length });
  return response.status(201).json(listWorkouts(request.user.id, sessionId)[0]);
});

app.put('/api/workouts/:id', (request, response) => {
  const id = Number(request.params.id);
  const { name, duration, date, notes, difficulty, exercises } = request.body ?? {};
  if (!Number.isInteger(id) || id < 1 || !isNonEmptyString(name, 120) || !Number.isInteger(duration) || duration < 1 || duration > 1440) {
    return badRequest(response, 'Provide a valid workout id, name, and duration.');
  }
  if (date !== undefined && (typeof date !== 'string' || Number.isNaN(Date.parse(date)))) return badRequest(response, 'Date is invalid.');
  if (!isOptionalString(notes, 2000)) return badRequest(response, 'Notes must be at most 2000 characters.');
  if (difficulty !== undefined && difficulty !== null && !DIFFICULTIES.includes(difficulty)) return badRequest(response, 'Difficulty is invalid.');
  let normalizedExercises = null;
  if (exercises !== undefined) {
    const result = normalizeWorkoutExercises(exercises);
    if (result.error) return badRequest(response, result.error);
    normalizedExercises = result.exercises;
  }
  const existing = database.prepare('SELECT * FROM workout_sessions WHERE id = ? AND user_id = ?').get(id, request.user.id);
  if (!existing) return notFound(response, 'Workout not found.');
  database.transaction(() => {
    database.prepare(`
      UPDATE workout_sessions SET name = ?, duration = ?, date = ?, notes = ?, difficulty = ?, status = ?
      WHERE id = ? AND user_id = ?
    `).run(
      name.trim(),
      duration,
      date ? new Date(date).toISOString() : existing.date,
      notes === undefined ? existing.notes : (notes?.trim() || null),
      difficulty === undefined ? existing.difficulty : difficulty,
      normalizedExercises ? 'Modified' : existing.status,
      id,
      request.user.id,
    );
    if (normalizedExercises) {
      database.prepare('DELETE FROM session_exercises WHERE session_id = ?').run(id);
      insertWorkoutExercises(id, normalizedExercises);
    }
  })();
  return response.json(listWorkouts(request.user.id, id)[0]);
});

app.delete('/api/workouts/:id', (request, response) => {
  const id = Number(request.params.id);
  if (!Number.isInteger(id) || id < 1) return badRequest(response, 'Workout id must be a positive integer.');
  const result = database.prepare('DELETE FROM workout_sessions WHERE id = ? AND user_id = ?').run(id, request.user.id);
  if (!result.changes) return notFound(response, 'Workout not found.');
  return response.status(204).end();
});

// ---------------------------------------------------------------------------
// Saved routines (reusable workout templates)
// ---------------------------------------------------------------------------
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function normalizeRoutine(body) {
  const { name, notes = '', exercises, days = [], time = null } = body ?? {};
  if (!isNonEmptyString(name, 80)) return { error: 'Routine name must be 1 to 80 characters.' };
  if (time !== null && !isValidClockTime(time)) return { error: 'Routine time must look like 18:30.' };
  if (!Array.isArray(days) || days.some((day) => !WEEKDAY_NAMES.includes(day))) {
    return { error: 'Scheduled days must be weekday names, e.g. "Monday".' };
  }
  if (!isOptionalString(notes, 1000)) return { error: 'Notes must be at most 1000 characters.' };
  if (!Array.isArray(exercises) || exercises.length < 1 || exercises.length > 30) {
    return { error: 'Add between 1 and 30 exercises to the routine.' };
  }
  const normalized = [];
  for (const exercise of exercises) {
    const restSeconds = exercise?.restSeconds ?? 90;
    if (!isNonEmptyString(exercise?.name, 120)
      || !Number.isInteger(exercise.sets) || exercise.sets < 1 || exercise.sets > 10
      || !isNonEmptyString(exercise.reps, 40)
      || !Number.isInteger(restSeconds) || restSeconds < 0 || restSeconds > 600
      || !isOptionalString(exercise.exerciseId, 160) || !isOptionalString(exercise.category, 60)
      || !isOptionalString(exercise.muscle, 300)
      || (exercise.supersetGroup !== undefined && exercise.supersetGroup !== null
        && !(typeof exercise.supersetGroup === 'string' && /^[A-Za-z0-9-]{1,12}$/.test(exercise.supersetGroup)))
      || (exercise.images !== undefined && (!Array.isArray(exercise.images) || exercise.images.length > 2
        || !exercise.images.every((image) => isNonEmptyString(image, 200))))) {
      return { error: 'Each routine exercise needs a name, 1–10 sets, a target (e.g. "10 reps"), and a rest time up to 600 seconds.' };
    }
    normalized.push({
      name: exercise.name.trim(),
      exerciseId: exercise.exerciseId?.trim() || null,
      category: exercise.category?.trim() || null,
      muscle: exercise.muscle?.trim() || null,
      supersetGroup: exercise.supersetGroup || null,
      sets: exercise.sets,
      reps: exercise.reps.trim(),
      restSeconds,
      images: exercise.images || [],
    });
  }
  const scheduledDays = WEEKDAY_NAMES.filter((day) => days.includes(day));
  return { routine: { name: name.trim(), notes: notes?.trim() || '', exercises: normalized, days: scheduledDays, time } };
}

function routineRow(row) {
  return {
    id: row.id,
    name: row.name,
    notes: row.notes || '',
    exercises: JSON.parse(row.exercises_json),
    days: JSON.parse(row.days_json || '[]'),
    time: row.time || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.get('/api/routines', (request, response) => {
  response.json(database.prepare('SELECT * FROM user_routines WHERE user_id = ? ORDER BY updated_at DESC, id DESC')
    .all(request.user.id).map(routineRow));
});

app.post('/api/routines', (request, response) => {
  const { error, routine } = normalizeRoutine(request.body);
  if (error) return badRequest(response, error);
  const count = database.prepare('SELECT COUNT(*) AS count FROM user_routines WHERE user_id = ?').get(request.user.id).count;
  if (count >= 50) return badRequest(response, 'You can save up to 50 routines. Delete one to add another.');
  const result = database.prepare('INSERT INTO user_routines (user_id, name, notes, exercises_json, days_json, time) VALUES (?, ?, ?, ?, ?, ?)')
    .run(request.user.id, routine.name, routine.notes, JSON.stringify(routine.exercises), JSON.stringify(routine.days), routine.time);
  return response.status(201).json(routineRow(database.prepare('SELECT * FROM user_routines WHERE id = ?').get(result.lastInsertRowid)));
});

app.put('/api/routines/:id', (request, response) => {
  const id = Number(request.params.id);
  if (!Number.isInteger(id) || id < 1) return badRequest(response, 'Routine id must be a positive integer.');
  const { error, routine } = normalizeRoutine(request.body);
  if (error) return badRequest(response, error);
  const result = database.prepare(`
    UPDATE user_routines SET name = ?, notes = ?, exercises_json = ?, days_json = ?, time = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND user_id = ?
  `).run(routine.name, routine.notes, JSON.stringify(routine.exercises), JSON.stringify(routine.days), routine.time, id, request.user.id);
  if (!result.changes) return notFound(response, 'Routine not found.');
  return response.json(routineRow(database.prepare('SELECT * FROM user_routines WHERE id = ?').get(id)));
});

app.delete('/api/routines/:id', (request, response) => {
  const result = database.prepare('DELETE FROM user_routines WHERE id = ? AND user_id = ?').run(Number(request.params.id), request.user.id);
  if (!result.changes) return notFound(response, 'Routine not found.');
  return response.status(204).end();
});

// ---------------------------------------------------------------------------
// Data export (everything stored for the signed-in account)
// ---------------------------------------------------------------------------
app.get('/api/export', (request, response) => {
  const userId = request.user.id;
  const plan = database.prepare('SELECT plan_json FROM user_generated_workout_plans WHERE user_id = ?').get(userId);
  const data = {
    format: 'form-fitness-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    account: publicUser(request.user),
    fitnessGoal: database.prepare('SELECT goal, days, experience, split FROM user_fitness_profiles WHERE user_id = ?').get(userId) ?? null,
    workoutPlan: plan ? JSON.parse(plan.plan_json) : null,
    workouts: listWorkouts(userId),
    bodyWeights: database.prepare('SELECT date, weight_kg AS weightKg FROM body_weights WHERE user_id = ? ORDER BY date').all(userId),
    bodyMeasurements: database.prepare(`SELECT date, ${measurementColumns} FROM body_measurements WHERE user_id = ? ORDER BY date`).all(userId),
    routines: database.prepare('SELECT * FROM user_routines WHERE user_id = ? ORDER BY id').all(userId).map(routineRow),
    customExercises: listExercises(userId).filter((exercise) => exercise.isCustom),
    favorites: listExercises(userId).filter((exercise) => exercise.isFavorite).map((exercise) => ({ id: exercise.id, name: exercise.name })),
  };
  response.setHeader('Content-Disposition', `attachment; filename="form-export-${new Date().toISOString().slice(0, 10)}.json"`);
  response.setHeader('Cache-Control', 'no-store');
  return response.json(data);
});

// ---------------------------------------------------------------------------
// 30-day (or custom-length) workout goal
// ---------------------------------------------------------------------------
function challengeRow(row) {
  return row ? {
    id: row.id,
    targetWorkouts: row.target_workouts,
    lengthDays: row.length_days,
    startDate: row.start_date,
    endedAt: row.ended_at || null,
    createdAt: row.created_at,
  } : null;
}

app.get('/api/challenge', (request, response) => {
  const row = database.prepare(`
    SELECT * FROM user_challenges WHERE user_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1
  `).get(request.user.id);
  response.json(challengeRow(row));
});

app.put('/api/challenge', (request, response) => {
  const { targetWorkouts, lengthDays = 30, startDate } = request.body ?? {};
  if (!Number.isInteger(targetWorkouts) || targetWorkouts < 1 || targetWorkouts > 200) {
    return badRequest(response, 'Choose a target between 1 and 200 workouts.');
  }
  if (!Number.isInteger(lengthDays) || lengthDays < 7 || lengthDays > 120) return badRequest(response, 'Goal length must be 7 to 120 days.');
  if (!isValidDateKey(startDate)) return badRequest(response, 'Start date must use the YYYY-MM-DD format.');
  const saved = database.transaction(() => {
    // Only one active goal at a time: starting a new one ends the previous one.
    database.prepare("UPDATE user_challenges SET ended_at = CURRENT_TIMESTAMP WHERE user_id = ? AND ended_at IS NULL").run(request.user.id);
    const result = database.prepare('INSERT INTO user_challenges (user_id, target_workouts, length_days, start_date) VALUES (?, ?, ?, ?)')
      .run(request.user.id, targetWorkouts, lengthDays, startDate);
    return database.prepare('SELECT * FROM user_challenges WHERE id = ?').get(result.lastInsertRowid);
  })();
  trackEvent('challenge_started', request.user.id, { targetWorkouts, lengthDays });
  return response.json(challengeRow(saved));
});

app.delete('/api/challenge', (request, response) => {
  const result = database.prepare("UPDATE user_challenges SET ended_at = CURRENT_TIMESTAMP WHERE user_id = ? AND ended_at IS NULL").run(request.user.id);
  if (!result.changes) return notFound(response, 'No active goal.');
  return response.status(204).end();
});

app.get('/api/progress', (request, response) => {
  response.json(getProgressStats(request.user.id));
});

app.get('/api/progress/balance', (request, response) => {
  response.json(getProgressBalance(request.user.id));
});

app.use('/api', (_request, response) => {
  response.status(404).json({ error: 'API endpoint not found.' });
});

if (existsSync(resolve(rootDirectory, 'dist'))) {
  const adminBuildDirectory = resolve(rootDirectory, 'dist/admin');
  if (existsSync(adminBuildDirectory)) {
    app.use('/admin', express.static(adminBuildDirectory));
  }
  app.use(express.static(resolve(rootDirectory, 'dist')));
  app.get('/{*path}', (request, response, next) => {
    if (request.path.startsWith('/api/')) return next();
    return response.sendFile(resolve(rootDirectory, 'dist/index.html'));
  });
}

app.use((error, _request, response, _next) => {
  if (error instanceof SyntaxError && 'body' in error) {
    return response.status(400).json({ error: 'Request body must be valid JSON.' });
  }
  if (error?.type === 'entity.too.large') {
    return response.status(413).json({ error: 'Request body is too large.' });
  }
  console.error(error);
  return response.status(500).json({ error: 'An unexpected server error occurred.' });
});

function checkScheduledNotifications() {
  try {
    runScheduledNotificationChecks(database);
  } catch (error) {
    console.error('Scheduled notification check failed:', error);
  }
}

checkScheduledNotifications();
const notificationInterval = setInterval(checkScheduledNotifications, 60 * 1000);
notificationInterval.unref();

// Remove expired sessions periodically.
const removeExpiredSessions = () => {
  database.prepare('DELETE FROM exercise_api_cache WHERE fetched_at <= ?').run(Date.now() - 30 * DAY_MS);
};
removeExpiredSessions();
setInterval(removeExpiredSessions, 6 * 60 * 60 * 1000).unref();

// Accounts live in MongoDB, so the API only starts once MongoDB is connected and existing accounts are moved over.
async function start() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not set. Accounts are stored in MongoDB: add MONGODB_URI to .env (see docs/MONGODB.md) and restart.');
    process.exit(1);
  }
  try {
    const db = await connectMongo();
    await createUserIndexes();
    await checkDatabaseLink();
    const { migrated, backup } = await migrateUsersToMongo();
    if (migrated) console.log(`Moved ${migrated} account(s) from SQLite to MongoDB. SQLite backup: ${backup || 'none (in-memory database)'}`);
    console.log(`MongoDB connected (database "${db.databaseName}").`);
  } catch (error) {
    console.error(`MongoDB start-up failed: ${error.message}`);
    process.exit(1);
  }
  const server = app.listen(port, '127.0.0.1', () => {
    console.log(`Workout API listening on http://127.0.0.1:${port}`);
  });
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use — the app is probably already running in another terminal. Stop it (Ctrl+C) or set PORT to another value.`);
    } else {
      console.error(error);
    }
    process.exit(1);
  });
}
start();
