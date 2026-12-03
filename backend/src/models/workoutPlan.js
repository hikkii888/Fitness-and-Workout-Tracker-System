import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const WorkoutPlan = sequelize.define('WorkoutPlan', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  plan: { type: DataTypes.JSONB, allowNull: false },
  created_at: DataTypes.DATE,
  updated_at: DataTypes.DATE,
}, { tableName: 'user_generated_workout_plan', schema: 'public' });
