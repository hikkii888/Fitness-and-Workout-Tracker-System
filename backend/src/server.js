import { app } from './app.js';
import { sequelize } from './config/database.js';
import { env } from './config/env.js';
import { removeExpiredSessions } from './services/auth.service.js';
import { removeOldCache } from './services/exerciseApi.service.js';
import { runScheduledNotificationChecks } from './services/notification.service.js';
import { loadSettings } from './services/settings.service.js';

async function checkScheduledNotifications() {
  try {
    await runScheduledNotificationChecks();
  } catch (error) {
    console.error('Scheduled notification check failed:', error);
  }
}

async function cleanUp() {
  try {
    await removeExpiredSessions();
    await removeOldCache();
  } catch (error) {
    console.error('Clean-up failed:', error);
  }
}

try {
  await sequelize.authenticate();
  await loadSettings();
} catch (error) {
  console.error(`PostgreSQL start-up failed: ${error.message}`);
  console.error('Check that PostgreSQL is running, DATABASE_URL in .env is right, and "npm run db:migrate" has been run.');
  process.exit(1);
}

await checkScheduledNotifications();
setInterval(checkScheduledNotifications, 60 * 1000).unref();
await cleanUp();
setInterval(cleanUp, 6 * 60 * 60 * 1000).unref();

const server = app.listen(env.port, '127.0.0.1', () => {
  console.log(`Workout API listening on http://localhost:${env.port}`);
});
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${env.port} is already in use — the app is probably already running in another terminal. Stop it (Ctrl+C) or set PORT to another value.`);
  } else {
    console.error(error);
  }
  process.exit(1);
});
