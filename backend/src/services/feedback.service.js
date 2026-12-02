import { query } from '../config/database.js';
import { Feedback } from '../models/index.js';
import { FEEDBACK_STATUSES } from '../utils/constants.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { recordAudit, trackEvent } from './activity.service.js';
import { getSettings } from './settings.service.js';

const toFeedback = (row) => ({
  id: row.id,
  category: row.category,
  message: row.message,
  status: row.status,
  reply: row.reply ?? null,
  repliedAt: row.replied_at ?? null,
  createdAt: row.created_at,
});
const toAdminFeedback = (row) => ({
  ...toFeedback(row),
  userId: row.user_id,
  userName: row.user_name,
  userEmail: row.user_email,
  repliedBy: row.replied_by,
  updatedAt: row.updated_at,
});

export async function listOwnFeedback(userId) {
  const rows = await Feedback.findAll({ where: { user_id: userId }, order: [['created_at', 'DESC']], limit: 50 });
  return rows.map(toFeedback);
}

export function checkFeedbackEnabled() {
  if (!getSettings().feedbackEnabled) throw new HttpError(403, 'Feedback is turned off right now.');
}

export async function sendFeedback(user, { category, message }) {
  const row = await Feedback.create({ user_id: user.id, user_name: user.name, user_email: user.email, category, message });
  trackEvent('feedback_sent', user.id, { category });
  return toFeedback(row);
}

export async function listFeedback(status) {
  const rows = await Feedback.findAll({ where: status ? { status } : {}, order: [['created_at', 'DESC']], limit: 200 });
  const counts = Object.fromEntries(FEEDBACK_STATUSES.map((name) => [name, 0]));
  for (const row of await query('SELECT status, COUNT(*)::int AS count FROM feedback GROUP BY status')) counts[row.status] = row.count;
  return { counts, items: rows.map(toAdminFeedback) };
}

export async function updateFeedback(admin, id, { status, reply }) {
  const row = await Feedback.findByPk(id);
  if (!row) throw notFound('Feedback not found.');
  const fields = { updated_at: new Date() };
  if (status !== undefined) fields.status = status;
  if (reply !== undefined) {
    Object.assign(fields, reply
      ? { reply, replied_at: new Date(), replied_by: admin.name }
      : { reply: null, replied_at: null, replied_by: null });
  }
  await row.update(fields);
  await recordAudit(admin, 'feedback.update', { feedbackId: id, userId: row.user_id }, { status: fields.status, replied: reply !== undefined });
  return toAdminFeedback(row);
}
