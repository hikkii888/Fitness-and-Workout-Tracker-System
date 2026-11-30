import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { database } from './database.js';
import { mongoDb } from './mongo.js';

// Accounts and sign-in sessions live in MongoDB (`users`, `sessions`). Workouts, plans, routines and
// other member data stay in SQLite and point at the user's numeric `id`. SQLite keeps a "link row"
// per user (id only, no personal data) so its foreign keys and ON DELETE CASCADE keep working.

// Profile fields stored on a user document (same names as the old SQLite columns).
export const PROFILE_FIELDS = [
  'name', 'email', 'age', 'gender', 'avatar_data_url', 'phone', 'address_line1', 'address_line2', 'city', 'region',
  'postal_code', 'country', 'units', 'theme', 'weekly_minutes_goal', 'height_cm', 'target_weight_kg', 'workout_time',
  'reminder_minutes',
];
const NULLABLE_SQLITE_COLUMNS = [
  'age', 'gender', 'avatar_data_url', 'phone', 'address_line1', 'address_line2', 'city', 'region', 'postal_code',
  'country', 'height_cm', 'target_weight_kg', 'workout_time', 'disabled_at',
];

const users = () => mongoDb().collection('users');
const sessions = () => mongoDb().collection('sessions');
const projection = { projection: { _id: 0 } };

export class DuplicateEmailError extends Error {
  constructor() {
    super('An account with that email already exists.');
  }
}
const isDuplicateKey = (error) => error?.code === 11000;
const linkEmail = (id) => `user-${id}@users.mongodb`;
const sqliteTimestamp = (date = new Date()) => date.toISOString().replace('T', ' ').slice(0, 19);
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function insertLinkRow(id, createdAt) {
  database.prepare('INSERT OR IGNORE INTO users (id, name, email, password_salt, password_hash, created_at) VALUES (?, \'\', ?, \'\', \'\', ?)')
    .run(id, linkEmail(id), createdAt);
}

export async function createUserIndexes() {
  await Promise.all([
    users().createIndex({ id: 1 }, { unique: true }),
    users().createIndex({ email: 1 }, { unique: true }),
    users().createIndex({ created_at: -1 }),
    sessions().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    sessions().createIndex({ userId: 1 }),
  ]);
}

/**
 * One MongoDB database must belong to one SQLite database: user ids are shared between them.
 * The first start-up links them; a different SQLite file (e.g. a teammate's) is refused.
 */
export async function checkDatabaseLink() {
  database.exec('CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  let local = database.prepare("SELECT value FROM app_meta WHERE key = 'instance_id'").get()?.value;
  if (!local) {
    local = randomBytes(12).toString('hex');
    database.prepare("INSERT INTO app_meta (key, value) VALUES ('instance_id', ?)").run(local);
  }
  const link = await mongoDb().collection('meta').findOneAndUpdate(
    { _id: 'sqlite-link' },
    { $setOnInsert: { instanceId: local, linkedAt: new Date() } },
    { upsert: true, returnDocument: 'after' },
  );
  if (link.instanceId !== local) {
    throw new Error(`MongoDB database "${mongoDb().databaseName}" already holds the users of a different SQLite database. `
      + 'Set MONGODB_DB to a new name in .env (one MongoDB database per SQLite file), then restart.');
  }
}

/**
 * Copy accounts (and live sessions) from SQLite into MongoDB once, then reduce the SQLite rows to link rows.
 * A backup of the SQLite file is written first. Safe to run on every start-up: already-moved rows are skipped.
 */
export async function migrateUsersToMongo() {
  const pending = database.prepare("SELECT * FROM users WHERE password_hash != ''").all();
  if (!pending.length) return { migrated: 0, backup: null };

  let backup = null;
  if (database.name && database.name !== ':memory:') {
    backup = join(dirname(database.name), `fitness.backup-before-mongo-users-${Date.now()}.sqlite`);
    await database.backup(backup);
  }

  for (const row of pending) {
    const document = {
      ...Object.fromEntries(PROFILE_FIELDS.map((field) => [field, row[field] ?? null])),
      id: row.id,
      email: String(row.email).toLowerCase(),
      password_salt: row.password_salt || null,
      password_hash: row.password_hash,
      is_admin: Boolean(row.is_admin),
      disabled_at: row.disabled_at ?? null,
      created_at: row.created_at,
      units: row.units || 'kg',
      theme: row.theme || 'system',
      weekly_minutes_goal: row.weekly_minutes_goal ?? 150,
      reminder_minutes: row.reminder_minutes ?? 15,
    };
    const existing = await users().findOne({ id: row.id });
    if (existing && existing.email !== document.email) {
      throw new Error(`User id ${row.id} is already used by another account in MongoDB. Nothing was changed; use a new MONGODB_DB.`);
    }
    if (!existing) {
      try {
        await users().insertOne(document);
      } catch (error) {
        if (isDuplicateKey(error)) throw new Error(`The email of user id ${row.id} already exists in MongoDB. Nothing was changed in SQLite.`);
        throw error;
      }
    }
  }
  const maxId = Math.max(...pending.map((row) => row.id), 0);
  await mongoDb().collection('counters').updateOne({ _id: 'users' }, { $max: { seq: maxId } }, { upsert: true });

  const liveSessions = database.prepare('SELECT token_hash, user_id, expires_at FROM auth_sessions WHERE expires_at > ?').all(Date.now());
  for (const session of liveSessions) {
    await sessions().updateOne(
      { _id: session.token_hash },
      { $setOnInsert: { userId: session.user_id, expiresAt: new Date(session.expires_at) } },
      { upsert: true },
    );
  }

  database.transaction(() => {
    const scrub = database.prepare(`
      UPDATE users SET name = '', email = ?, password_salt = '', password_hash = '', is_admin = 0,
        ${NULLABLE_SQLITE_COLUMNS.map((column) => `${column} = NULL`).join(', ')}
      WHERE id = ?
    `);
    for (const row of pending) scrub.run(linkEmail(row.id), row.id);
    database.prepare('DELETE FROM auth_sessions').run();
  })();
  return { migrated: pending.length, backup };
}

// ---------------------------------------------------------------------------
// Users (CRUD)
// ---------------------------------------------------------------------------
export const findUserById = (id) => users().findOne({ id }, projection);
export const findUserByEmail = (email) => users().findOne({ email: String(email).trim().toLowerCase() }, projection);
export const countUsers = (filter = {}) => users().countDocuments(filter);

export async function createUser({ name, email, passwordSalt, passwordHash, isAdmin = false }) {
  const { seq: id } = await mongoDb().collection('counters').findOneAndUpdate(
    { _id: 'users' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' },
  );
  const createdAt = sqliteTimestamp();
  const document = {
    ...Object.fromEntries(PROFILE_FIELDS.map((field) => [field, null])),
    id,
    name,
    email: email.toLowerCase(),
    password_salt: passwordSalt,
    password_hash: passwordHash,
    units: 'kg',
    theme: 'system',
    weekly_minutes_goal: 150,
    reminder_minutes: 15,
    is_admin: Boolean(isAdmin),
    disabled_at: null,
    created_at: createdAt,
  };
  try {
    await users().insertOne(document);
  } catch (error) {
    if (isDuplicateKey(error)) throw new DuplicateEmailError();
    throw error;
  }
  insertLinkRow(id, createdAt);
  const { _id, ...user } = document;
  return user;
}

/** Update stored fields; returns the updated user or null. Throws DuplicateEmailError on a taken email. */
export async function updateUser(id, fields) {
  try {
    return await users().findOneAndUpdate({ id }, { $set: { ...fields, updated_at: new Date() } }, { returnDocument: 'after', ...projection });
  } catch (error) {
    if (isDuplicateKey(error)) throw new DuplicateEmailError();
    throw error;
  }
}

/** Delete the account everywhere: MongoDB user, sessions, feedback, events; SQLite data via the link row's cascade. */
export async function deleteUser(id) {
  database.prepare('DELETE FROM users WHERE id = ?').run(id);
  await Promise.all([
    users().deleteOne({ id }),
    sessions().deleteMany({ userId: id }),
    mongoDb().collection('feedback').deleteMany({ userId: id }),
    mongoDb().collection('events').deleteMany({ userId: id }),
  ]);
}

/** Search by name or email (case-insensitive), newest first, with workout counts from SQLite. */
export async function listUsers({ q = '', limit = 25, offset = 0 } = {}) {
  const filter = q ? { $or: [{ name: { $regex: escapeRegex(q), $options: 'i' } }, { email: { $regex: escapeRegex(q), $options: 'i' } }] } : {};
  const [items, total] = await Promise.all([
    users().find(filter, projection).sort({ created_at: -1, id: -1 }).skip(offset).limit(limit).toArray(),
    users().countDocuments(filter),
  ]);
  const stats = items.length
    ? database.prepare(`SELECT user_id, COUNT(*) AS workouts, MAX(date) AS last_workout FROM workout_sessions WHERE user_id IN (${items.map(() => '?').join(',')}) GROUP BY user_id`)
      .all(...items.map((user) => user.id))
    : [];
  const byId = new Map(stats.map((row) => [row.user_id, row]));
  return { total, items: items.map((user) => ({ ...user, workouts: byId.get(user.id)?.workouts ?? 0, last_workout: byId.get(user.id)?.last_workout ?? null })) };
}

export const listUserSummaries = () => users().find({}, { projection: { _id: 0, id: 1, name: 1, email: 1, is_admin: 1 } }).toArray();

export async function usersByIds(ids) {
  const list = await users().find({ id: { $in: [...new Set(ids)] } }, { projection: { _id: 0, id: 1, name: 1, email: 1 } }).toArray();
  return new Map(list.map((user) => [user.id, user]));
}

export const signupDates = (since) => users().find({ created_at: { $gte: since } }, { projection: { _id: 0, created_at: 1 } }).toArray();

// ---------------------------------------------------------------------------
// Sessions (expired ones are removed by the TTL index on expiresAt)
// ---------------------------------------------------------------------------
export const createSession = (tokenHash, userId, expiresAt) => sessions().insertOne({ _id: tokenHash, userId, expiresAt: new Date(expiresAt) });
export const findSession = (tokenHash) => sessions().findOne({ _id: tokenHash });
export const deleteSession = (tokenHash) => sessions().deleteOne({ _id: tokenHash });
export const deleteUserSessions = (userId) => sessions().deleteMany({ userId });
