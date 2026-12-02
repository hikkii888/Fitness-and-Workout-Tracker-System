import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const PlanAssignment = sequelize.define('PlanAssignment', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'users', key: 'id' } },
  template_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'admin_workout_plan_templates', key: 'id' } },
  assigned_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
  assigned_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, { tableName: 'user_plan_assignments', timestamps: false });
