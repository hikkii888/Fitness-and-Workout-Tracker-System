import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const PlanTemplate = sequelize.define('PlanTemplate', {
  id: { type: DataTypes.TEXT, primaryKey: true },
  name: { type: DataTypes.TEXT, allowNull: false, unique: true },
  description: { type: DataTypes.TEXT, allowNull: false },
  plan: { type: DataTypes.JSONB, allowNull: false },
  created_at: DataTypes.DATE,
  updated_at: DataTypes.DATE,
}, { tableName: 'admin_workout_plan_template', schema: 'public' });
