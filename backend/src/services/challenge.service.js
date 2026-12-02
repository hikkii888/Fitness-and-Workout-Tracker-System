import { sequelize } from '../config/database.js';
import { Challenge, User } from '../models/index.js';
import { toTimestamp } from '../utils/dates.js';
import { notFound } from '../utils/HttpError.js';
import { trackEvent } from './activity.service.js';

const toChallenge = (row) => ({
  id: row.id,
  targetWorkouts: row.target_workouts,
  lengthDays: row.length_days,
  startDate: row.start_date,
  endedAt: toTimestamp(row.ended_at),
  createdAt: toTimestamp(row.created_at),
});

const endActive = (userId, transaction) => Challenge.update(
  { ended_at: new Date() },
  { where: { user_id: userId, ended_at: null }, transaction },
);

export async function getChallenge(userId) {
  const row = await Challenge.findOne({ where: { user_id: userId, ended_at: null }, order: [['id', 'DESC']] });
  return row && toChallenge(row);
}

/** Only one active goal at a time: starting a new one ends the previous one. */
export async function startChallenge(userId, { targetWorkouts, lengthDays, startDate }) {
  const row = await sequelize.transaction(async (transaction) => {
    // Two starts at the same time must not leave two active goals.
    await User.findByPk(userId, { attributes: ['id'], lock: true, transaction });
    await endActive(userId, transaction);
    return Challenge.create({
      user_id: userId, target_workouts: targetWorkouts, length_days: lengthDays, start_date: startDate,
    }, { transaction });
  });
  trackEvent('challenge_started', userId, { targetWorkouts, lengthDays });
  return toChallenge(row);
}

export async function endChallenge(userId) {
  const [changes] = await endActive(userId);
  if (!changes) throw notFound('No active goal.');
}
