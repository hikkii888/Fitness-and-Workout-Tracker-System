import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const PlanExercise = sequelize.define('PlanExercise', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'users', key: 'id' } },
  exercise_id: { type: DataTypes.TEXT, primaryKey: true, references: { model: 'exercises', key: 'id' } },
  added_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: 'user_plan_exercises', timestamps: false });
