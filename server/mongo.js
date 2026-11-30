import { MongoClient, ObjectId } from 'mongodb';

// MongoDB holds the admin side of the app: audit log, announcements, feedback, usage events,
// ExerciseAPI usage counters, and app settings. Member data (accounts, workouts) stays in SQLite.
// MongoDB is optional: without MONGODB_URI the app runs and these features answer 503.

export const DEFAULT_SETTINGS = Object.freeze({
  signupsEnabled: true,
  feedbackEnabled: true,
  loginMaxAttempts: 10,
  loginWindowMinutes: 15,
});

let client = null;
let db = null;
let lastError = null;
let settings = { ...DEFAULT_SETTINGS };

export function mongoStatus() {
  return {
    configured: Boolean(process.env.MONGODB_URI),
    connected: Boolean(db),
    database: db?.databaseName || null,
    error: lastError,
  };
}

export const mongoDb = () => db;

export async function connectMongo(uri = process.env.MONGODB_URI, dbName = process.env.MONGODB_DB || 'form_admin') {
  if (!uri) return null;
  try {
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000, appName: 'form-fitness-tracker' });
    await client.connect();
    const connected = client.db(dbName);
    await Promise.all([
      connected.collection('audit_logs').createIndex({ at: -1 }),
      connected.collection('audit_logs').createIndex({ action: 1, at: -1 }),
      connected.collection('events').createIndex({ at: -1 }),
      connected.collection('events').createIndex({ type: 1, at: -1 }),
      connected.collection('feedback').createIndex({ userId: 1, createdAt: -1 }),
      connected.collection('feedback').createIndex({ status: 1, createdAt: -1 }),
      connected.collection('announcements').createIndex({ startsAt: 1, endsAt: 1 }),
      connected.collection('api_usage').createIndex({ date: 1 }, { unique: true }),
    ]);
    db = connected;
    lastError = null;
    await loadSettings();
    return db;
  } catch (error) {
    lastError = error.message;
    await client?.close().catch(() => {});
    client = null;
    db = null;
    throw error;
  }
}

export async function closeMongo() {
  await client?.close();
  client = null;
  db = null;
}

/** Express middleware: answer 503 with setup help when MongoDB is not connected. */
export function requireMongo(_request, response, next) {
  if (db) return next();
  return response.status(503).json({
    error: process.env.MONGODB_URI
      ? 'MongoDB is configured but not connected. Check MONGODB_URI and that the database is reachable, then restart.'
      : 'MongoDB is not set up yet. Add MONGODB_URI to .env and restart the server.',
  });
}

export function toObjectId(value) {
  return typeof value === 'string' && ObjectId.isValid(value) && String(new ObjectId(value)) === value ? new ObjectId(value) : null;
}

/** Fire-and-forget usage event; never blocks or breaks the request that triggered it. */
export function trackEvent(type, userId, data = {}) {
  db?.collection('events').insertOne({ type, userId: userId ?? null, at: new Date(), ...data })
    .catch((error) => console.error('Could not record event:', error.message));
}

export async function recordAudit(admin, action, target = {}, details = {}) {
  if (!db) return;
  await db.collection('audit_logs').insertOne({
    at: new Date(),
    action,
    adminId: admin.id,
    adminEmail: admin.email,
    target,
    details,
  });
}

/** Count one ExerciseAPI.dev proxy request by cache state (HIT, MISS, STALE, ERROR) for today. */
export function countApiUsage(state, now = new Date()) {
  const date = now.toISOString().slice(0, 10);
  db?.collection('api_usage').updateOne(
    { date },
    { $inc: { [state.toLowerCase()]: 1 }, $setOnInsert: { date } },
    { upsert: true },
  ).catch((error) => console.error('Could not count API usage:', error.message));
}

export const getSettings = () => settings;

async function loadSettings() {
  const saved = await db.collection('settings').findOne({ _id: 'app' });
  settings = { ...DEFAULT_SETTINGS, ...pickSettings(saved || {}) };
}

/** Keep only known settings with valid values. Returns an error message or the cleaned patch. */
export function validateSettings(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { error: 'Send settings as an object.' };
  const clean = pickSettings(patch);
  for (const key of Object.keys(patch)) {
    if (!(key in DEFAULT_SETTINGS)) return { error: `Unknown setting: ${key}.` };
    if (!(key in clean)) return { error: `Invalid value for ${key}.` };
  }
  return { settings: clean };
}

function pickSettings(source) {
  const clean = {};
  for (const key of ['signupsEnabled', 'feedbackEnabled']) {
    if (typeof source[key] === 'boolean') clean[key] = source[key];
  }
  if (Number.isInteger(source.loginMaxAttempts) && source.loginMaxAttempts >= 3 && source.loginMaxAttempts <= 50) {
    clean.loginMaxAttempts = source.loginMaxAttempts;
  }
  if (Number.isInteger(source.loginWindowMinutes) && source.loginWindowMinutes >= 1 && source.loginWindowMinutes <= 1440) {
    clean.loginWindowMinutes = source.loginWindowMinutes;
  }
  return clean;
}

export async function saveSettings(patch) {
  settings = { ...settings, ...patch };
  await db.collection('settings').updateOne({ _id: 'app' }, { $set: { ...settings, updatedAt: new Date() } }, { upsert: true });
  return settings;
}
