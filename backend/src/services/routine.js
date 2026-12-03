import { dbNow } from '../config/database.js';
import { Routine } from '../models/index.js';
import { toTimestamp } from '../utils/dates.js';
import { badRequest, notFound } from '../utils/HttpError.js';

const toRoutine = (row) => ({
  id: row.id,
  name: row.name,
  notes: row.notes || '',
  exercises: row.exercises,
  days: row.days,
  time: row.time,
  createdAt: toTimestamp(row.created_at),
  updatedAt: toTimestamp(row.updated_at),
});

export async function listRoutines(userId, order = [['updated_at', 'DESC'], ['id', 'DESC']]) {
  return (await Routine.findAll({ where: { user_id: userId }, order })).map(toRoutine);
}

export async function createRoutine(userId, routine) {
  if (await Routine.count({ where: { user_id: userId } }) >= 50) {
    throw badRequest('You can save up to 50 routines. Delete one to add another.');
  }
  return toRoutine(await Routine.create({ ...routine, user_id: userId }));
}

export async function updateRoutine(userId, id, routine) {
  const row = await Routine.findOne({ where: { id, user_id: userId } });
  if (!row) throw notFound('Routine not found.');
  // Saving always counts as an update, even when nothing differs.
  return toRoutine(await row.update({ ...routine, updated_at: dbNow }, { returning: true }));
}

export async function deleteRoutine(userId, id) {
  const changes = id && await Routine.destroy({ where: { id, user_id: userId } });
  if (!changes) throw notFound('Routine not found.');
}
