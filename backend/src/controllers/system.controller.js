import { sequelize } from '../config/database.js';
import { listCurrentAnnouncements } from '../services/announcement.service.js';
import { getSettings } from '../services/settings.service.js';

export async function health(_request, response) {
  try {
    await sequelize.authenticate();
    response.json({ status: 'ok', database: 'connected' });
  } catch {
    response.status(503).json({ status: 'error', database: 'not connected' });
  }
}

/** Public app settings the sign-in screen and app need before or after sign-in. */
export function publicSettings(_request, response) {
  const { signupsEnabled, feedbackEnabled } = getSettings();
  response.json({ signupsEnabled, feedbackEnabled });
}

export async function currentAnnouncements(_request, response) {
  response.json(await listCurrentAnnouncements());
}
