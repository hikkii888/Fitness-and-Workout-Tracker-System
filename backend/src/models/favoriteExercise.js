import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const FavoriteExercise = sequelize.define('FavoriteExercise', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  exercise_id: { type: DataTypes.TEXT, primaryKey: true, references: { model: { tableName: 'exercise', schema: 'public' }, key: 'id' } },
  created_at: DataTypes.DATE,
}, { tableName: 'user_favorite_exercise', schema: 'public' });
