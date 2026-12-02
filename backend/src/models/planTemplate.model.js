import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const PlanTemplate = sequelize.define('PlanTemplate', {
  id: { type: DataTypes.TEXT, primaryKey: true },
  name: { type: DataTypes.TEXT, allowNull: false, unique: true },
  description: { type: DataTypes.TEXT, allowNull: false },
  plan: { type: DataTypes.JSONB, allowNull: false },
}, { tableName: 'admin_workout_plan_templates' });
