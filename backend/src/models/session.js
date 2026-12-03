import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Session = sequelize.define('Session', {
  token_hash: { type: DataTypes.TEXT, primaryKey: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  expires_at: { type: DataTypes.DATE, allowNull: false },
  created_at: DataTypes.DATE,
}, { tableName: 'session', schema: 'auth' });
