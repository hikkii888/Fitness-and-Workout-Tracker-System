import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Setting = sequelize.define('Setting', {
  id: { type: DataTypes.TEXT, primaryKey: true },
  signups_enabled: { type: DataTypes.BOOLEAN, allowNull: false },
  feedback_enabled: { type: DataTypes.BOOLEAN, allowNull: false },
  login_max_attempts: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 3, max: 50 } },
  login_window_minutes: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 1, max: 1440 } },
  updated_at: DataTypes.DATE,
}, { tableName: 'setting', schema: 'admin' });
