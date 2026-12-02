import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const FavoriteExercise = sequelize.define('FavoriteExercise', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'users', key: 'id' } },
  exercise_id: { type: DataTypes.TEXT, primaryKey: true, references: { model: 'exercises', key: 'id' } },
}, { tableName: 'user_favorite_exercises', updatedAt: false });
