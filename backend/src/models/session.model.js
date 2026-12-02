import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Session = sequelize.define('Session', {
  token_hash: { type: DataTypes.TEXT, primaryKey: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  expires_at: { type: DataTypes.DATE, allowNull: false },
}, { tableName: 'sessions', updatedAt: false });
