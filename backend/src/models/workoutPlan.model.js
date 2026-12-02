import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const WorkoutPlan = sequelize.define('WorkoutPlan', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'users', key: 'id' } },
  plan: { type: DataTypes.JSONB, allowNull: false },
}, { tableName: 'user_generated_workout_plans' });
