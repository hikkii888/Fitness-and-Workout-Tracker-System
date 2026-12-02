import { fn, QueryTypes, Sequelize } from 'sequelize';
import { env } from './env.js';

if (!env.databaseUrl) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env, set DATABASE_URL, and restart.');
  process.exit(1);
}

export const sequelize = new Sequelize(env.databaseUrl, {
  dialect: 'postgres',
  logging: false,
  // PostgreSQL stamps created_at (column default) and updated_at (trigger).
  define: { timestamps: false },
});

/** Run a read query (or a write with RETURNING) with bound parameters ($name) and get its rows. */
export const query = (sql, bind = {}, transaction = undefined) => (
  sequelize.query(sql, { bind, type: QueryTypes.SELECT, transaction })
);

/** Use as a column value or in a condition: the current time, decided by PostgreSQL. */
export const dbNow = fn('now');

/** The current time according to PostgreSQL, for calculations in JavaScript. */
export async function readDatabaseTime(transaction = undefined) {
  const [{ now }] = await query('SELECT now()', {}, transaction);
  return now;
}
