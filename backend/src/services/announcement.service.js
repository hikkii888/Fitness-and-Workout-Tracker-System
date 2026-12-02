import { Op } from 'sequelize';
import { Announcement } from '../models/index.js';
import { notFound } from '../utils/HttpError.js';
import { recordAudit } from './activity.service.js';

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
const toColumns = ({ title, message, level, startsAt, endsAt }) => ({ title, message, level, starts_at: startsAt, ends_at: endsAt });

async function findAnnouncement(id) {
  const row = await Announcement.findByPk(id);
  if (!row) throw notFound('Announcement not found.');
  return row;
}

/** What members see right now. */
export async function listCurrentAnnouncements() {
  const now = new Date();
  const rows = await Announcement.findAll({
    where: { starts_at: { [Op.lte]: now }, ends_at: { [Op.or]: [{ [Op.is]: null }, { [Op.gt]: now }] } },
    order: [['starts_at', 'DESC']],
    limit: 5,
  });
  return rows.map((row) => ({ id: row.id, title: row.title, message: row.message, level: row.level, startsAt: row.starts_at }));
}

export async function listAnnouncements() {
  return (await Announcement.findAll({ order: [['starts_at', 'DESC']], limit: 100 })).map(toAnnouncement);
}

export async function createAnnouncement(admin, announcement) {
  const row = await Announcement.create({ ...toColumns(announcement), created_by: admin.email });
  await recordAudit(admin, 'announcement.create', { announcementId: row.id }, { title: row.title });
  return toAnnouncement(row);
}

export async function updateAnnouncement(admin, id, announcement) {
  const row = await findAnnouncement(id);
  await row.update({ ...toColumns(announcement), updated_at: new Date() });
  await recordAudit(admin, 'announcement.update', { announcementId: id }, { title: row.title });
  return toAnnouncement(row);
}

export async function deleteAnnouncement(admin, id) {
  const row = await findAnnouncement(id);
  await row.destroy();
  await recordAudit(admin, 'announcement.delete', { announcementId: id }, { title: row.title });
}
