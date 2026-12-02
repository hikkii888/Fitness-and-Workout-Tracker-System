import { QueryTypes, Sequelize } from 'sequelize';
import { env } from './env.js';

if (!env.databaseUrl) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env, set DATABASE_URL, and restart.');
  process.exit(1);
}

export const sequelize = new Sequelize(env.databaseUrl, {
  dialect: 'postgres',
  logging: false,
  define: { createdAt: 'created_at', updatedAt: 'updated_at' },
});

/** Run a read query (or a write with RETURNING) with bound parameters ($name) and get its rows. */
export const query = (sql, bind = {}, transaction = undefined) => (
  sequelize.query(sql, { bind, type: QueryTypes.SELECT, transaction })
);
