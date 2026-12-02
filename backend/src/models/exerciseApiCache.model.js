import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const ExerciseApiCache = sequelize.define('ExerciseApiCache', {
  cache_key: { type: DataTypes.TEXT, primaryKey: true },
  body: { type: DataTypes.TEXT, allowNull: false },
  fetched_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: 'exercise_api_cache', timestamps: false });
