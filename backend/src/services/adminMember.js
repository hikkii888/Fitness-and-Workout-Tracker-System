import { randomBytes } from 'node:crypto';
import { dbNow, query } from '../config/database.js';
import { badRequest, notFound } from '../utils/HttpError.js';
import { passwordFields } from '../utils/password.js';
import { parseId } from '../utils/validation.js';
import { recordAudit } from './activity.js';
import { endUserSessions, setPassword } from './auth.js';
import {
  createUser, deleteUser, findUserById, isAdminEmail, isAdminUser, listUsers, updateUser,
} from './user.js';

const memberRow = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  createdAt: user.created_at,
  disabled: Boolean(user.disabled_at),
  disabledAt: user.disabled_at,
  isAdmin: isAdminUser(user),
  adminFromEnv: isAdminEmail(user.email),
  workouts: user.workouts,
  lastWorkoutAt: user.last_workout ?? null,
});

async function findMember(idParam) {
  const id = parseId(idParam);
  const user = id && await findUserById(id);
  if (!user) throw notFound('Member not found.');
  return user;
}

const temporaryPasswordFor = () => randomBytes(9).toString('base64url');

export async function listMembers(options) {
  const { total, items } = await listUsers(options);
  return { total, items: items.map(memberRow) };
}

/** Without a password, a one-time temporary password is generated and returned. */
export async function createMember(admin, { name, email, password, isAdmin }) {
  const temporaryPassword = password ? null : temporaryPasswordFor();
  const user = await createUser({ name, email, is_admin: isAdmin, ...passwordFields(password || temporaryPassword) });
  await recordAudit(admin, 'user.create', { userId: user.id, email: user.email }, { isAdmin });
  return { member: memberRow({ ...user, workouts: 0 }), temporaryPassword };
}

export async function getMember(idParam) {
  const user = await findMember(idParam);
  const userId = user.id;
  const [recentWorkouts, [profile], [counts]] = await Promise.all([
    query(`
      SELECT w.id, w.name, w.date, w.duration, w.status,
        (SELECT COUNT(*) FROM public.session_exercise e WHERE e.session_id = w.id)::int AS exercises
      FROM public.workout_session w WHERE w.user_id = $userId ORDER BY w.date DESC LIMIT 10
    `, { userId }),
    query(`
      SELECT goal, days, experience, split, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS "updatedAt"
      FROM public.user_fitness_profile WHERE user_id = $userId
    `, { userId }),
    query(`
      SELECT (SELECT COUNT(*) FROM public.workout_session WHERE user_id = $userId)::int AS workouts,
        (SELECT COUNT(*) FROM public.user_routine WHERE user_id = $userId)::int AS routines,
        (SELECT COUNT(*) FROM public.exercise WHERE owner_id = $userId)::int AS "customExercises",
        (SELECT COUNT(*) FROM public.body_weight WHERE user_id = $userId)::int AS "bodyWeights"
    `, { userId }),
  ]);
  const { workouts, ...otherCounts } = counts;
  return {
    ...memberRow({ ...user, workouts, last_workout: recentWorkouts[0]?.date }),
    profile: profile ?? null,
    counts: otherCounts,
    recentWorkouts,
  };
}

/** Update name, email, disabled, isAdmin (any combination). */
export async function updateMember(admin, idParam, { name, email, disabled, isAdmin }) {
  const user = await findMember(idParam);
  if (user.id === admin.id && (disabled === true || isAdmin === false)) {
    throw badRequest('You cannot disable your own account or remove your own admin access.');
  }
  if (isAdmin === false && isAdminEmail(user.email)) {
    throw badRequest('This admin is set in ADMIN_EMAILS on the server. Remove the address there instead.');
  }
  const fields = {};
  const changes = [];
  if (name !== undefined && name !== user.name) { fields.name = name; changes.push('name'); }
  if (email !== undefined && email !== user.email) { fields.email = email; changes.push('email'); }
  if (disabled !== undefined && disabled !== Boolean(user.disabled_at)) fields.disabled_at = disabled ? dbNow : null;
  if (isAdmin !== undefined && isAdmin !== user.is_admin && !isAdminEmail(user.email)) fields.is_admin = isAdmin;
  const updated = Object.keys(fields).length ? await updateUser(user.id, fields) : user;

  const target = { userId: user.id, email: updated.email };
  if (changes.length) await recordAudit(admin, 'user.update', target, { changed: changes, ...(fields.email ? { previousEmail: user.email } : {}) });
  if ('disabled_at' in fields) {
    if (disabled) await endUserSessions(user.id);
    await recordAudit(admin, disabled ? 'user.disable' : 'user.enable', target);
  }
  if ('is_admin' in fields) await recordAudit(admin, isAdmin ? 'user.grant_admin' : 'user.revoke_admin', target);
  return memberRow(updated);
}

/** The temporary password is shown to the admin once; never stored or logged in plain text. */
export async function resetMemberPassword(admin, idParam) {
  const user = await findMember(idParam);
  const temporaryPassword = temporaryPasswordFor();
  await setPassword(user.id, temporaryPassword);
  await endUserSessions(user.id);
  await recordAudit(admin, 'user.reset_password', { userId: user.id, email: user.email });
  return { temporaryPassword };
}

export async function deleteMember(admin, idParam) {
  const user = await findMember(idParam);
  if (user.id === admin.id) throw badRequest('You cannot delete your own account here.');
  await deleteUser(user.id);
  await recordAudit(admin, 'user.delete', { userId: user.id, email: user.email }, { name: user.name });
}
