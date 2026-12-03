import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const NotificationPreference = sequelize.define('NotificationPreference', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  missed_workout_time: { type: DataTypes.TEXT, allowNull: false, defaultValue: '18:00' },
  streak_reminder_time: { type: DataTypes.TEXT, allowNull: false, defaultValue: '21:00' },
  hydration_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  hydration_interval_hours: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 2, validate: { isIn: [[1, 2, 3, 4, 6]] } },
  time_zone: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'UTC' },
  created_at: DataTypes.DATE,
  updated_at: DataTypes.DATE,
}, { tableName: 'notification_preference', schema: 'public' });
