import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const PlanExercise = sequelize.define('PlanExercise', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  exercise_id: { type: DataTypes.TEXT, primaryKey: true, references: { model: { tableName: 'exercise', schema: 'public' }, key: 'id' } },
  added_at: DataTypes.DATE,
}, { tableName: 'user_plan_exercise', schema: 'public' });
