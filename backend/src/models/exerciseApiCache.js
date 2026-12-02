import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const ExerciseApiCache = sequelize.define('ExerciseApiCache', {
  cache_key: { type: DataTypes.TEXT, primaryKey: true },
  body: { type: DataTypes.TEXT, allowNull: false },
  fetched_at: DataTypes.DATE,
}, { tableName: 'exercise_api_cache', schema: 'public' });
