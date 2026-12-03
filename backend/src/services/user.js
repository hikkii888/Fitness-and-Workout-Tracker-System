import { UniqueConstraintError } from 'sequelize';
import { query } from '../config/database.js';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { toTimestamp } from '../utils/dates.js';
import { HttpError } from '../utils/HttpError.js';
import { likePattern } from '../utils/validation.js';

/** The stored user as a plain object, with dates in the formats the API has always returned. */
const toUser = (row) => row && {
  ...row.get({ plain: true }),
  created_at: toTimestamp(row.created_at),
  disabled_at: row.disabled_at?.toISOString() ?? null,
};

async function rejectDuplicateEmail(write) {
  try {
    return await write();
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new HttpError(409, 'An account with that email already exists.');
    throw error;
  }
}

export const isAdminEmail = (email) => env.adminEmails.includes(email.toLowerCase());

/** Admins come from ADMIN_EMAILS (cannot be revoked in the app) or are granted in the admin portal. */
export const isAdminUser = (user) => isAdminEmail(user.email) || Boolean(user.is_admin);

export const findUserById = async (id) => toUser(await User.findByPk(id));
export const findUserByEmail = async (email) => toUser(await User.findOne({ where: { email } }));

/** Throws a 409 error on a taken email. */
export const createUser = (fields) => rejectDuplicateEmail(async () => toUser(await User.create(fields)));

/** Update stored fields; returns the updated user. Throws a 409 error on a taken email. */
export const updateUser = (id, fields) => rejectDuplicateEmail(async () => {
  await User.update(fields, { where: { id } });
  return findUserById(id);
});

/** Deletes the account; the database cascades to everything the user owns. */
export const deleteUser = (id) => User.destroy({ where: { id } });

/** Search by name or email (case-insensitive), newest first, with workout counts. */
export async function listUsers({ q, limit, offset }) {
  const where = "WHERE ($q = '' OR u.name ILIKE $like OR u.email ILIKE $like)";
  const bind = { q, like: likePattern(q) };
  const [items, [{ total }]] = await Promise.all([
    query(`
      SELECT u.id, u.name, u.email, u.is_admin, u.disabled_at, u.created_at, w.workouts, w.last_workout
      FROM auth.user u
      CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS workouts, MAX(date) AS last_workout FROM public.workout_session WHERE user_id = u.id
      ) w
      ${where}
      ORDER BY u.created_at DESC, u.id DESC LIMIT $limit OFFSET $offset
    `, { ...bind, limit, offset }),
    query(`SELECT COUNT(*)::int AS total FROM auth.user u ${where}`, bind),
  ]);
  return { total, items: items.map((user) => ({ ...user, created_at: toTimestamp(user.created_at) })) };
}

export function publicUser(user) {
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
    units: user.units,
    theme: user.theme,
    weeklyMinutesGoal: user.weekly_minutes_goal,
    heightCm: user.height_cm,
    targetWeightKg: user.target_weight_kg,
    workoutTime: user.workout_time,
    reminderMinutes: user.reminder_minutes,
  };
}
