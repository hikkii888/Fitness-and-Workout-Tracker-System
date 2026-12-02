import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Challenge = sequelize.define('Challenge', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  target_workouts: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 1, max: 200 } },
  length_days: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 30, validate: { min: 7, max: 120 } },
  start_date: { type: DataTypes.DATEONLY, allowNull: false },
  ended_at: DataTypes.DATE,
  created_at: DataTypes.DATE,
}, { tableName: 'user_challenge', schema: 'public' });
