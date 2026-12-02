import { Op } from 'sequelize';
import { dbNow, readDatabaseTime } from '../config/database.js';
import { Announcement, Setting } from '../models/index.js';
import { badRequest, notFound } from '../utils/HttpError.js';
import { DEFAULT_SETTINGS } from '../validators/admin.js';
import { recordAudit } from './activity.js';

// App settings
// Kept in memory because every sign-in reads them.
let settings = { ...DEFAULT_SETTINGS };

export const getSettings = () => settings;

export async function loadSettings() {
  const saved = await Setting.findByPk('app');
  if (!saved) return;
  settings = {
    signupsEnabled: saved.signups_enabled,
    feedbackEnabled: saved.feedback_enabled,
    loginMaxAttempts: saved.login_max_attempts,
    loginWindowMinutes: saved.login_window_minutes,
  };
}

export async function saveSettings(patch) {
  const next = { ...settings, ...patch };
  await Setting.upsert({
    id: 'app',
    signups_enabled: next.signupsEnabled,
    feedback_enabled: next.feedbackEnabled,
    login_max_attempts: next.loginMaxAttempts,
    login_window_minutes: next.loginWindowMinutes,
  });
  settings = next;
  return settings;
}

// Announcements
const toAnnouncement = (row) => ({
  id: row.id,
  title: row.title,
  message: row.message,
  level: row.level,
  startsAt: row.starts_at,
  endsAt: row.ends_at,
  createdAt: row.created_at,
  createdBy: row.created_by,
  updatedAt: row.updated_at,
});
/** Without a start date, the announcement starts now. */
async function toColumns({ title, message, level, startsAt, endsAt }) {
  const start = startsAt ?? await readDatabaseTime();
  if (endsAt && endsAt <= start) throw badRequest('End must be after the start.');
  return { title, message, level, starts_at: start, ends_at: endsAt };
}

async function findAnnouncement(id) {
  const row = await Announcement.findByPk(id);
  if (!row) throw notFound('Announcement not found.');
  return row;
}

/** What members see right now. */
export async function listCurrentAnnouncements() {
  const rows = await Announcement.findAll({
    where: { starts_at: { [Op.lte]: dbNow }, ends_at: { [Op.or]: [{ [Op.is]: null }, { [Op.gt]: dbNow }] } },
    order: [['starts_at', 'DESC']],
    limit: 5,
  });
  return rows.map((row) => ({ id: row.id, title: row.title, message: row.message, level: row.level, startsAt: row.starts_at }));
}

export async function listAnnouncements() {
  return (await Announcement.findAll({ order: [['starts_at', 'DESC']], limit: 100 })).map(toAnnouncement);
}

export async function createAnnouncement(admin, announcement) {
  const row = await Announcement.create({ ...await toColumns(announcement), created_by: admin.email });
  await recordAudit(admin, 'announcement.create', { announcementId: row.id }, { title: row.title });
  return toAnnouncement(row);
}

export async function updateAnnouncement(admin, id, announcement) {
  const row = await findAnnouncement(id);
  await row.update({ ...await toColumns(announcement), updated_at: dbNow }, { returning: true });
  await recordAudit(admin, 'announcement.update', { announcementId: id }, { title: row.title });
  return toAnnouncement(row);
}

export async function deleteAnnouncement(admin, id) {
  const row = await findAnnouncement(id);
  await row.destroy();
  await recordAudit(admin, 'announcement.delete', { announcementId: id }, { title: row.title });
}
